# 传感器告警去重设计（2026-12-05）

## 背景

传感器值停在阈值附近小幅抖动时，`_evaluate()` 会「越界 → 恢复 → 再越界」反复新建 `DeviceAlert`，而 `post_reading` 每次上报都会把新建行全部推送一次。实测 FG-ESP32-001（阈值 35%，值在 34.7–34.9 之间）：18 分钟内产生 20 条告警、约 18 次推送。

用户诉求：传感器突破阈值后不要在短时间内反复推送预警。

## 目标

1. 阈值边缘的小幅抖动不再产生新的告警行（治本）。
2. 即使仍然产生新的告警行，短时间内不重复推送（兜底）。
3. 真正的风险升级（warn → danger）必须立刻送达。

## 非目标

- 不改 `durationSeconds` 防抖语义（越界持续多久才建告警）。
- 不改长期预警（`PlantDrynessAlert` / Expo 轮询）链路。
- 不改 App 端任何代码。
- 不做按用户/设备的静默时段（勿扰模式）。

## 方案（用户已选 C = 回差 + 推送静默窗口）

### 一、回差（hysteresis）

恢复判定加余量，余量 = `max(1.0, 区间宽度 × 5%)`：

| 指标 | 区间 | 余量 | 触发后恢复条件 |
|---|---|---|---|
| 土壤湿度 | 35–70 % | 1.75 | below 需 ≥ 36.75；above 需 ≤ 68.25 |
| 土壤温度 | 12–30 ℃ | 1.0 | below 需 ≥ 13；above 需 ≤ 29 |
| 空气温度 | 5–35 ℃ | 1.5 | below 需 ≥ 6.5；above 需 ≤ 33.5 |
| 空气湿度 | 20–90 % | 3.5 | below 需 ≥ 23.5；above 需 ≤ 86.5 |
| 光照 | 500–30000 lx | 1475 | below 需 ≥ 1975；above 需 ≤ 28525 |

只有已存在活动告警（同指标）时才用回差判断；无告警时仍按原阈值判断是否进入，避免把进入门槛也抬高。

### 二、推送静默窗口

- 常量 `ALERT_PUSH_COOLDOWN_SECONDS = 1800`（30 分钟）。
- 记账键：`(metric, direction)`，存在 `devices.alert_pushed_at`（JSON，与 `alert_pending` 同模式；`main.py` 的 `_DEVICE_COLUMNS` 自动补列）。
- 窗口内同键不推送，但仍正常入库。
- 级别升级（warn → danger）穿透窗口立即推送。
- 只有确认送达（WS 返回 True 或 Expo ticket status == ok）才写入时间戳；未送达不记账，下次上报继续尝试。
- 手动告警（后台 `send_manual_alert`）不受窗口约束。

## 影响面

- `backend/app/api/endpoints/devices.py`：`_evaluate` 恢复判定加回差；`_push_new_alerts` 加窗口判断与记账；新增 `_alert_hysteresis` 辅助。
- `backend/app/models/device.py`：`Device.alert_pushed_at = Column(JSON, default=dict, nullable=False)`。
- `backend/app/main.py`：`_DEVICE_COLUMNS` 增加 `("alert_pushed_at", "JSON NOT NULL DEFAULT '{}'")`。
- `backend/tests/test_device_alerts.py`：`:82` 的 `report(monitor, 80, 35)` 改为 37（35 卡在阈值上，回差后不算恢复）。
- 新增用例：回差不误恢复 / 窗口内不重推 / 升级穿透 / 未送达可重试。
- App 端、管理后台、数据库 schema 之外的东西均无改动。

## 已验证的现值约束

- `DEFAULT_ALERT_DURATION_SECONDS = 60`（`models/device.py:22`），被 3 个既有用例固化，不动。
- `ThresholdPayload.durationSeconds` 范围 `0–86400`（`schemas/device.py:90`），不动。
- `_evaluate` 返回新建行列表，`post_reading:201` 接收，`:209` 传给 `_push_new_alerts`。
- `_push_new_alerts` 在 `devices.py:944`，逐行 `db.refresh` → WS → Expo 兜底。
