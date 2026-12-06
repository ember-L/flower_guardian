# 预警机制说明

> 适用范围：当前仓库实现（后端 FastAPI + APP React Native/Expo + 固件 ESP32-S3）。
> 本文只描述**代码里真实存在**的判定与推送路径，不包含规划中的功能。
> 相关代码入口：`backend/app/api/endpoints/devices.py`、`backend/app/services/plant_dryness.py`、`backend/app/tasks/dryness_tasks.py`、`backend/app/services/connection_manager.py`、`APP/src/services/pushChannel.ts`。

---

## 0. 一页速览

一次设备上报会同时触发**三套互相独立的判定引擎**，产生**两张不同的表**，走**两条不同的推送路径**：

```
ESP32 上报  POST /api/devices/{code}/readings
        │
        ▼
devices.py:136  post_reading()
        │  宽容解析 JSON（NaN / Infinity → null）
        │
        ├─① _evaluate()            → DeviceAlert 表        「短期」秒级越界
        ├─② evaluate_dryness()     → PlantDrynessAlert 表  「长期」按天缺水
        └─③ evaluate_environment() → PlantDrynessAlert 表  「长期」按小时环境越界
        │
        ├─ _push_new_alerts()      → WebSocket 在线直推，失败转 Expo Push   （仅 ①）
        └─ notify_device_reading() → 通知 APP 刷新花盆列表
                                        
后台每 30 秒 deliver_dryness_alerts() → 只发 Expo Push                （仅 ②③）
```

| 维度 | 短期预警 ① | 长期预警 ②③ |
|------|------------|-------------|
| 落库表 | `device_alerts` | `plant_dryness_alerts` |
| 判定时机 | 每次上报同步判定 | 每次上报同步判定，推送异步 |
| 时间尺度 | 秒（默认连续 60 秒） | 小时 / 天 |
| 推送通道 | WebSocket 优先，Expo Push 兜底 | 仅 Expo Push（每 30 秒轮询） |
| 节流 | 同「指标+方向」30 分钟静默 | 每条事件只推一次（`push_sent_at`） |
| 抗抖动 | 持续时长 + 5% 回差 | 持续时长本身就是抗抖动 |

> ⚠️ 注意：① 与 ②③ 之间**互不感知**。土壤过干会先被 ① 在 60 秒后报一次「土壤湿度偏低」，3 天后再被 ② 报一次「植物持续缺水预警」，这是设计如此，不是重复 bug。

---

## 1. 短期预警（秒级越界）

### 1.1 代码位置

| 作用 | 位置 |
|------|------|
| 判定主函数 | `backend/app/api/endpoints/devices.py:852` `_evaluate()` |
| 传感器规则表 | `backend/app/api/endpoints/devices.py:815` `_SENSOR_RULES` |
| 阈值默认值 | `backend/app/models/device.py:46-57` |
| 阈值读取 | `backend/app/services/plant_dryness.py:33` `sensor_thresholds()` |
| 离线巡检 | `backend/app/api/endpoints/devices.py:1036` `_sync_offline_alerts()` |
| 推送节流 | `backend/app/api/endpoints/devices.py:977` `_push_blocked_by_cooldown()` |

### 1.2 各传感器阈值

阈值按**每台设备**独立存储（`devices` 表字段），后台可改；下表是建表默认值。

| 传感器 | metric | 默认下限 | 默认上限 | 单位 | 触发后级别 |
|--------|--------|---------:|---------:|------|-----------|
| 土壤湿度 | `soil_moisture` | 35 | 70 | % | 低于 → **danger**；高于 → warn |
| 土壤温度 | `soil_temp` | 12 | 30 | ℃ | warn |
| 空气温度 | `air_temp` | 5 | 35 | ℃ | warn |
| 空气湿度 | `air_humidity` | 20 | 90 | % | warn |
| 光照 | `light_lux` | 500 | 30000 | lx | warn |
| 在线状态 | `online` | — | — | — | 离线 → **danger** |

> 只有「土壤过干」和「设备离线」是 `danger` 级别，其余都是 `warn`（见 `devices.py:913`）。
> 阈值来源：`Device.moisture_min/moisture_max/temp_min/temp_max/air_temp_min/air_temp_max/air_humidity_min/air_humidity_max/lux_min/lux_max`。

### 1.3 判定规则

一条告警要真正落库，必须同时满足：

1. **越界**：读数 < 下限 或 > 上限（`direction` 为 `below` / `above`）。
2. **持续**：连续越界时长 ≥ `durationSeconds`，默认 **60 秒**。
   - 常量：`DEFAULT_ALERT_DURATION_SECONDS = 60`（`backend/app/models/device.py:22`）
   - 接口可调范围：`ge=0, le=86400`（`backend/app/schemas/device.py:90`）
   - 未满时长时只累计在 `device.alert_pending`，不落库。
3. **未断流**：两次上报间隔不得超过 `3 × report_interval`（默认 10 秒 → **30 秒**），超过即清空 pending，断电不续计（`devices.py:864`）。
4. **非模拟值**：`soil_moisture_simulated` / `soil_temp_simulated` 为 `true` 时对应指标直接跳过（`devices.py:873`）。
5. **光照额外条件**：只在白天判定，`DAYLIGHT_START_HOUR = 6`、`DAYLIGHT_END_HOUR = 20`、`ALERT_TIMEZONE = Asia/Shanghai`（`devices.py:68-70`）；夜间不判缺光。

### 1.4 恢复与防抖

- **回差（hysteresis）**：`margin = max(1.0, (上限 - 下限) × 5%)`，读数必须回到「阈值 ± margin」以内才算恢复（`devices.py:824` `_alert_margin`），避免在阈值附近反复触发/恢复。
- **方向保持**：`_breach_direction`（`devices.py:829`）会记住当前 `held` 方向，读数在两个方向之间跳变时不会来回切。
- **恢复落库**：恢复时写 `resolved_at`，事件保留供历史查询。

### 1.5 离线告警

- 巡检函数：`_sync_offline_alerts`（`devices.py:1036`），在管理端列表、设备详情等接口调用时顺带执行。
- 判定窗口：`ONLINE_WINDOW_SECONDS = 60`（`devices.py:66`）——超过 **60 秒**没有上报即认为离线。
- 落库内容：`metric="online"`、`direction="offline"`、`level="danger"`，提示文案「超过 60 秒未收到上报，检查供电与 WiFi」。
- 恢复：设备重新上报时自动写 `offline.resolved_at = now`（`devices.py:857`）。

### 1.6 推送节流

- 常量：`ALERT_PUSH_COOLDOWN_SECONDS = 1800`（30 分钟），`devices.py:970`。
- 节流键：`f"{row.metric}:{row.direction}"`，即「同一指标 + 同一方向」30 分钟内只推一次。
- 穿透规则：级别从 `warn` 升级为 `danger` 时**强制推送**，不受静默窗口限制（`devices.py:988`）。
- 静默只影响推送，不影响落库：告警照常写入 `device_alerts`，管理端仍可看到全部记录。

---

## 2. 长期预警（小时 / 天级）

两类长期事件共用 `plant_dryness_alerts` 表，靠 `metric` 是否为空区分：
`metric IS NULL` → 缺水事件；`metric` 有值 → 环境越界事件。

### 2.1 长期缺水（metric 为 NULL）

**代码**：`backend/app/services/plant_dryness.py:70` `evaluate_dryness()`
**规则表**：`plant_dryness.py:12-19` `RULES`

| 类型 | `plant_style` | 关键词（`plant_name` 正则） | 湿度阈值 | 持续天数 |
|------|---------------|------------------------------|---------:|---------:|
| 蕨类 | `fern` | 蕨 | 40% | 1 天 |
| 开花植物 | `flower` | 花 / 月季 / 茉莉… | 35% | 2 天 |
| 藤蔓 | `pothos` | 绿萝 / 藤 | 30% | 3 天 |
| 大叶观叶 | `fig` | 龟背竹 / 橡皮树 / 琴叶榕 | 30% | 4 天 |
| 虎皮兰类 | `snake` | 虎皮兰 / 龙舌兰 | 20% | 5 天 |
| 多肉 | `succulent` | 多肉 / 仙人掌 / 景天 | 15% | 7 天 |
| **通用（匹配不到）** | — | — | **30%** | **3 天** |

**匹配优先级**（`plant_dryness.py:50` `rule_for`）：先看 `device.plant_style` 是否命中，否则按 `plant_name` 正则匹配，顺序为 `succulent → fern → snake → pothos → fig → flower`。

**触发条件**：
- 已绑定用户（`device.user_id` 非空）、`plant_name` 非空、`device.enabled`、`device.alarm_enabled` 全为真，否则状态直接清零。
- 土壤湿度连续低于阈值满 N 天（`now - started_at >= timedelta(days=N)`）。
- 断流重置：上报间隔超过 `max(300, 3 × report_interval)` 秒（至少 5 分钟）即重新计时（`plant_dryness.py:61` `sample_gap`）。

**状态机**：存 `device.dryness_state`，`observing → alert`（带 `event_id`）；恢复正常时 `_resolve_event` 写 `resolved_at`。

### 2.2 长期环境越界（metric 非 NULL）

**代码**：`plant_dryness.py:127` `evaluate_environment()`
**规则表**：`plant_dryness.py:23-29` `ENVIRONMENT_RULES`

| 传感器 | 告警名 | 判定区间 | 低值持续 | 高值持续 |
|--------|--------|----------|---------:|---------:|
| 土壤湿度 | 土壤过湿 | > `moisture_max`（默认 70%） | —（无下限） | **24 小时** |
| 土壤温度 | 土壤温度 | < 12℃ 或 > 30℃ | 2 小时 | 2 小时 |
| 空气温度 | 空气温度 | < 5℃ 或 > 35℃ | **30 分钟** | 30 分钟 |
| 空气湿度 | 空气湿度 | < 20% 或 > 90% | 2 小时 | 2 小时 |
| 光照 | 光照 | < 500 lx（仅白天） | **4 小时** | — |
| 光照 | 光照 | > 30000 lx | — | 30 分钟 |

**补充规则**：
- 光照「缺光」的 key 追加当日日期（`local.date().isoformat()`，`plant_dryness.py:163`），因此**每天最多一条缺光告警**。
- 有效值校验（`plant_dryness.py:148`）：土壤湿度 / 空气湿度须在 0–100，光照须 ≥ 0，温度类须在 −40~125，脏数据不参与计时。
- 状态存 `device.environment_state`，按 `metric` 分键。

### 2.3 短期与长期的分工

> **短期**管「现在这一刻不对劲」：60 秒级、抗抖动、可即时打扰。
> **长期**管「一直不对劲」：小时/天级、抗抖动、只在确实持续时提醒一次。

同一现象被两套盯住是有意为之：土壤过干 60 秒内就应让用户知道（否则植物可能撑不到第 3 天），而「持续缺水」表达的是养护习惯问题。

---

## 3. 消息推送手段

三条通道并存，各自适用范围不同：

| # | 通道 | 使用者 | 在线 | 离线 | 实现位置 |
|---|------|--------|:----:|:----:|----------|
| 1 | **WebSocket 实时** | 短期告警、手动告警、养护提醒 | ✅ | ❌ 直接丢弃 | `connection_manager.py:98` `push_notification()` |
| 2 | **Expo Push** | 短期告警兜底、长期告警（唯一） | ✅ | ✅ 系统通知栏 | `devices.py:947` / `dryness_tasks.py:60` |
| 3 | **定时轮询** | 长期告警专用 | — | ✅ | `dryness_tasks.py:18`，每 30 秒 |

### 3.1 通道 1：WebSocket 实时

- 连接端点：`GET /ws/push?token=<JWT>`（`backend/app/api/endpoints/websocket.py:99`），APP 侧 `APP/src/services/websocketService.ts:192`。
- 帧格式：`{"type": "push", ...data, "timestamp", "seq"}`。
- 短期告警 payload（`devices.py:923` `_alert_push_payload`）：

```json
{
  "action": "alert",
  "data": {
    "type": "device_alert",
    "reminder_type": "device_alert",
    "id": 123,
    "title": "土壤湿度偏低",
    "body": "绿萝 · 土壤偏干，建议浇水",
    "level": "danger",
    "device_code": "FG-ESP32-001"
  }
}
```

- APP 落地：`APP/src/services/pushChannel.ts:16` `startPushChannel()` → `notificationService.triggerNotification()` → `Notifications.scheduleNotificationAsync` 弹本地通知，同时写入 App 内通知历史。
- 用户无 `/ws/push` 连接时 `push_notification` 返回 `False`，短期告警随即落到通道 2。

### 3.2 通道 2：Expo Push

**短期告警兜底**（`devices.py:947` `_send_expo_alert`）：
- 仅在 WebSocket 未送达且用户有 `expo_push_token` 时调用。
- `POST https://exp.host/--/api/v2/push/send`，超时 3 秒，`channelId="default"`、`sound="default"`、`data={"type","alert_id"}`。

**长期告警主通道**（`dryness_tasks.py:60`）：
- 环境类：标题 `"{label}预警"`，正文 `"{植物名}的{label}已连续 {N} 分钟{高于/低于} {阈值}{单位}。"`
- 缺水类：标题 `"植物持续缺水预警"`，正文 `"{植物名}的土壤湿度已连续 {N} 天低于 {阈值}%，请检查盆土。"`
- `data.type` 分别为 `plant_environment` / `plant_dryness`，`data.alert_id` 为事件 ID。
- `DeviceNotRegistered` 时自动清空该用户的 `expo_push_token`（`dryness_tasks.py:77-80`），避免无限重试。

### 3.3 通道 3：定时轮询（长期告警专用）

**调度**：`backend/app/main.py:228`

```python
scheduler.add_job(deliver_dryness_alerts, "interval", seconds=30,
                  id="plant_dryness_push", replace_existing=True)
```

**筛选条件**（`dryness_tasks.py:24-30`）：
- `resolved_at IS NULL`（未恢复）
- `push_sent_at IS NULL`（未推送过）
- `triggered_at >= now - 1 天`（只推 24 小时内的事件）
- `push_attempted_at IS NULL OR push_attempted_at <= now - 5 分钟`（失败重试间隔）
- `Device.user_id == event.user_id`、`Device.enabled`、`Device.alarm_enabled`
- `User.expo_push_token IS NOT NULL`

**并发与幂等**：
- 每轮最多处理 **20 条**。
- `with_for_update(of=PlantDrynessAlert, skip_locked=True)` 防多实例并发重复推送。
- **推送前二次复核 `still_active`**：设备最近上报在 `sample_gap` 内，且状态里的 `event_id` 仍指向这条事件；不满足则不发（避免「已经浇过水了还推一条缺水」）。

### 3.4 APP 端接收与能力边界

- Token 注册：`APP/src/services/notificationService.ts:142` `syncPushRegistration()` → `POST /api/users/push-token`。
- `canUseRemotePush()`（`notificationService.ts:50`）在 **Expo Go 中恒为 false**（SDK 53 起 Android 移除远程推送），因此开发期只有 dev build / release APK 能收到 Expo Push。
- **已知缺口**：`notificationService.ts:185` 的 `addNotificationResponseReceivedListener` 回调为空，点击通知只会打开 App，**不会跳转到对应花盆详情**。若要做「点预警直达」，这是唯一入口。

---

## 4. 用户可见的查询与展示

| 端 | 位置 | 说明 |
|----|------|------|
| 后端 | `devices.py:689` `GET /api/devices/dryness-report` | 转发到 `plant_dryness.py:183` `dryness_report()` |
| APP | `APP/src/services/deviceService.ts:179` `getPlantAlertReport()` | 拉取上述接口 |
| APP | `APP/src/screens/GardenScreen.tsx:88`、`:601-655` | 花园页渲染预警报告 |
| 管理端 | `devices.py:1308` `GET /api/device-alerts` | 分页 20，可按已确认 / 指标筛选 |
| 管理端 | `devices.py:1339` `POST /api/device-alerts` | 手动发告警（`metric="manual"`，走 WebSocket） |
| 管理端 | `devices.py:1375` `POST /api/device-alerts/{id}/acknowledge` | 人工确认 |
| Web | `web/src/admin/views/Alerts.tsx:73` | 后台告警列表页 |

`dryness-report` 返回结构：

```jsonc
{
  "pots": [{
    "device_code": "FG-ESP32-001",
    "plant_name": "绿萝",
    "rule_name": "藤蔓",
    "threshold": 30,
    "duration_days": 3,
    "status": "observing | alert | normal | unavailable | disabled",
    "elapsed_seconds": 12345,
    "environment": [{
      "metric": "air_temp", "label": "空气温度", "unit": "℃",
      "minimum": 5, "maximum": 35,
      "low_seconds": 1800, "high_seconds": 1800,
      "status": "observing | alert | normal",
      "direction": "below | above",
      "elapsed_seconds": 600
    }]
  }],
  "events": [],              // 缺水事件，最近 30 条
  "environment_events": []   // 环境事件，最近 30 条
}
```

---

## 5. 其它定时任务（对照参考）

`backend/app/main.py:197-228`：

| 任务 | 触发 | 说明 |
|------|------|------|
| `check_upcoming_reminders` | 每小时 :00 | 检查即将到期的养护提醒（只记日志） |
| `send_daily_reminders` | 每日 09:00 | 发送当天到期提醒 |
| `send_overdue_reminders` | 每 3 小时 | 发送已逾期提醒 |
| `refresh_weather_factors` | 每 6 小时 | 刷新天气影响系数 |
| `deliver_dryness_alerts` | 每 30 秒 | 推送长期预警（本文 3.3） |

**养护提醒**（`backend/app/tasks/reminder_tasks.py:98`）与预警机制相互独立：
- 只走 WebSocket `push_notification`，**不落库、不发 Expo Push**，离线用户错过即丢失。
- payload：`{"action":"reminder","data":{"id","title":"🌱 养护提醒","body":"您的\"{植物名}\"需要{浇水|施肥|修剪}啦！","reminder_type","plant_name"}}`。

---

## 6. 调参与运维提示

| 想调整 | 改哪里 | 说明 |
|--------|--------|------|
| 某台设备的阈值 | `devices` 表对应字段 / 后台设备管理页 | 每台独立，不动代码 |
| 短期告警持续时长 | `device.alert_duration_seconds` | 默认 60 秒，范围 0–86400 |
| 短期推送静默窗口 | `ALERT_PUSH_COOLDOWN_SECONDS`（`devices.py:970`） | 全局常量，默认 1800 秒 |
| 离线判定窗口 | `ONLINE_WINDOW_SECONDS`（`devices.py:66`） | 全局常量，默认 60 秒 |
| 植物缺水规则 | `RULES`（`plant_dryness.py:12`） | 含阈值、天数、匹配正则 |
| 环境越界规则 | `ENVIRONMENT_RULES`（`plant_dryness.py:23`） | 含持续秒数 |
| 长期推送轮询间隔 | `main.py:228` 的 `seconds=30` | 影响推送延迟与 DB 压力 |

### 已知的行为特点（非 bug，但会影响体感）

1. **长期告警不走 WebSocket**。用户开着 App 时，长期预警仍需等 Expo Push；没有 token（如 Expo Go 调试）时完全收不到——开发期长期预警实际是静默的。
2. **养护提醒只走 WebSocket**，离线用户收不到，也不落库。
3. **短期与长期会重复打扰**：土壤过干先 60 秒报 danger，3 天后再报一次「持续缺水」，两次文案与入口都不同。
4. **土壤过湿要 24 小时才报，过干 60 秒就报**——刻意不对称（烂根是慢过程，干死是快过程），但 70% 的上限对多肉这类植物偏松。
5. **离线 60 秒即判 danger**，对 WiFi 抖动 / 路由器重启较敏感，是当前最容易产生噪音的一条。

---

## 7. 与既有文档的关系

- `docs/push-notification-design.md` 是**早期设计稿**，其中提到的 JPush、FCM、APNs 在代码中均未实现，实际只有 Expo Push + WebSocket 两条真实通道。以本文为准。
- 分层与代码风格约定见 `docs/ARCHITECTURE_STYLE.md`。
