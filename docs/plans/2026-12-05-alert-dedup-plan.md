# 传感器告警去重实现计划（回差 + 推送静默窗口）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (```- [ ]```) syntax for tracking.

**Goal:** 传感器值在阈值附近抖动时不再反复产生告警行、也不再反复推送；真正的风险升级仍然立即送达。

**Architecture:** 两层独立防护。第一层在 `_evaluate()` 的恢复判定上加回差（hysteresis），让"复位"比"触发"迟钝 5% 区间宽度，从源头减少告警行；第二层在 `_push_new_alerts()` 按 `metric:direction` 记 30 分钟静默窗口做兜底，窗口内只入库不推送。

**Tech Stack:** FastAPI + SQLAlchemy + pytest（sqlite StaticPool + 冻结时钟 `Clock`）；无前端改动。

**Spec:** `docs/plans/2026-12-05-alert-dedup-design.md`

## Global Constraints

- `DEFAULT_ALERT_DURATION_SECONDS = 60`（`backend/app/models/device.py:22`）不得修改——被 3 个既有用例固化。
- 回差余量公式固定为 `max(1.0, (upper - lower) * 0.05)`。
- 静默窗口常量固定为 `ALERT_PUSH_COOLDOWN_SECONDS = 1800`。
- 推送异常绝不能影响设备上报的 201 响应。
- 无 alembic：新列必须同时加 `Device` 模型和 `backend/app/main.py` 的 `_DEVICE_COLUMNS`。
- App 端、管理后台零改动。
- 测试一律复用 `backend/tests/test_device_alerts.py` 里已有的 `monitor` / `report` / `alerts` / `own_pot` fixture，不新建 fixture、不新建测试文件。
- **设备必须先在库里存在，`PUT /api/admin/devices/{code}` 才返回 200**（否则 404，见 `devices.py:1153`）。所以每个新用例先 `report(monitor, 0, 45)` 建设备，再改 `durationSeconds`。

## Review Focus

- 值恰好在阈值上（如 35.00）：旧代码算恢复，新代码算仍在告警——这是有意的，必须有测试钉住。
- 首次进入告警不应被回差推迟：36.5% 在 35–70 区间内，不得因为回差而误报。
- 已恢复的行必须仍带着正确的 `resolved_at`。
- 推送未送达（WS 掉线 + Expo 失败）时不得写静默时间戳，否则会永久静音。
- 后台手动告警不能被静默窗口吞掉（`send_manual_alert` 不经过 `_push_new_alerts`，需测试确认链路独立）。

---

### Task 1: 回差保护恢复判定

**Files:**
- Modify: `backend/app/api/endpoints/devices.py:830-895`（`_evaluate`）
- Test: `backend/tests/test_device_alerts.py`

**Interfaces:**
- Produces: `_alert_margin(lower: float, upper: float) -> float`；`_breach_direction(value: float, lower: float, upper: float, held: Optional[str], margin: float) -> Optional[str]`（返回 @"below"` / @"above"` / `None`）。两者均为模块级私有函数，仅 `_evaluate` 使用。

- [ ] **Step 1: 写失败测试**

在 `backend/tests/test_device_alerts.py` 末尾（`own_pot` 之后）追加：

```python
def test_hysteresis_keeps_breach_open_inside_the_margin(monitor):
    """值回到阈值以上但没越过余量时，仍算同一次越界，不新建行。"""
    client, _, _ = monitor
    report(monitor, 0, 45)
    assert client.put("/api/admin/devices/FG-ALERT-01", json={"thresholds": {"durationSeconds": 0}}).status_code == 200
    report(monitor, 10, 34)
    first, = alerts(monitor)
    assert first["direction"] == "below"
    report(monitor, 20, 36)
    still_open, = alerts(monitor)
    assert still_open["id"] == first["id"] and still_open["resolved_at"] is None
    report(monitor, 30, 37)
    recovered, = alerts(monitor)
    assert recovered["resolved_at"] is not None


def test_hysteresis_does_not_lower_the_entry_threshold(monitor):
    """没有活动告警时，36.5% 在区间内，不能因为回差而误报。"""
    client, _, _ = monitor
    report(monitor, 0, 45)
    assert client.put("/api/admin/devices/FG-ALERT-01", json={"thresholds": {"durationSeconds": 0}}).status_code == 200
    report(monitor, 10, 36.5)
    assert alerts(monitor) == []
```

**补充用例（review 反馈新增）：**

```python
def test_opposite_breach_is_recorded_while_an_alert_is_held(monitor):
    """干燥告警还开着时上报过高，必须照常产生 above 行，不能被回差吞掉。"""
    client, _, _ = monitor
    report(monitor, 0, 45)
    assert client.put("/api/admin/devices/FG-ALERT-01", json={"thresholds": {"durationSeconds": 0}}).status_code == 200
    report(monitor, 10, 15)
    dry, = alerts(monitor)
    assert dry["direction"] == "below" and dry["resolved_at"] is None
    report(monitor, 20, 75)
    rows = alerts(monitor)
    assert any(r["direction"] == "above" and r["resolved_at"] is None for r in rows)
    assert next(r for r in rows if r["id"] == dry["id"])["resolved_at"] is not None


def test_hysteresis_holds_on_the_above_side(monitor):
    """上侧对称：75 → 69 保活，68 才算恢复。"""
    client, _, _ = monitor
    report(monitor, 0, 45)
    assert client.put("/api/admin/devices/FG-ALERT-01", json={"thresholds": {"durationSeconds": 0}}).status_code == 200
    report(monitor, 10, 75)
    first, = alerts(monitor)
    assert first["direction"] == "above"
    report(monitor, 20, 69)
    still_open, = alerts(monitor)
    assert still_open["id"] == first["id"] and still_open["resolved_at"] is None
    report(monitor, 30, 68)
    recovered, = alerts(monitor)
    assert recovered["resolved_at"] is not None
```

- [ ] **Step 2: 跑测试确认失败**

Run: `cd backend && python3 -m pytest tests/test_device_alerts.py -k hysteresis -q`
Expected: 第一条 FAIL（`still_open, = alerts(...)` 因行已被 resolve 且未新建而解包失败）；第二条 PASS。

- [ ] **Step 3: 实现回差**

在 `_SENSOR_RULES` 之后、`_active_automatic_alerts` 之前加两个模块级函数：

```python
def _alert_margin(lower: float, upper: float) -> float:
    """恢复判定用的回差：区间宽度的 5%，且不小于 1 个物理单位。"""
    return max(1.0, (upper - lower) * 0.05)


def _breach_direction(value: float, lower: float, upper: float, held: Optional[str], margin: float) -> Optional[str]:
    """把读数翻译成越界方向。已有告警时按回差判断是否仍算越界，但反向越界必须照常捕获。"""
    if held == "below":
        if value < lower + margin:
            return "below"
        return "above" if value > upper else None
    if held == "above":
        if value > upper - margin:
            return "above"
        return "below" if value < lower else None
    if value < lower:
        return "below"
    if value > upper:
        return "above"
    return None
```

把 `_evaluate` 循环内的方向判定（`devices.py:859-871`）替换为下面这段，**保留原有 if/elif 结构与 hint 文案**：

```python
        lower, upper = getattr(thresholds, min_key), getattr(thresholds, max_key)
        if value is None:
            direction, limit, hint = "missing", None, "光照传感器未接入或读取失败"
        elif metric == "light_lux" and not daylight:
            direction = None
        else:
            held = row.direction if row is not None else None
            direction = _breach_direction(value, lower, upper, held, _alert_margin(lower, upper))
            if direction == "below":
                limit = lower
                hint = f"低于下限 {lower:g}{unit}" + (f"，{low_hint}" if low_hint else "")
            elif direction == "above":
                limit = upper
                hint = f"高于上限 {upper:g}{unit}" + (f"，{high_hint}" if high_hint else "")
            else:
                limit, hint = None, None
```

其余（`row.direction == direction` 只更新 value、方向变化先 `resolved_at`、`durationSeconds` 防抖、`created.append(row)`）保持不变。

- [ ] **Step 4: 修既有用例**

`backend/tests/test_device_alerts.py` 中 `test_continuous_breach_notifies_once_and_can_recur_after_recovery` 里的 `report(monitor, 80, 35)` 改为 `report(monitor, 80, 37)`（35 正好卡在阈值上，回差后不再算恢复）。

- [ ] **Step 5: 跑整个告警测试文件**

Run: `cd backend && python3 -m pytest tests/test_device_alerts.py -q`
Expected: 全部 PASS（原有 49 条 + 新增 2 条）。

- [ ] **Step 6: 提交**

```bash
git add backend/app/api/endpoints/devices.py backend/tests/test_device_alerts.py
git commit -m "feat(backend): add hysteresis to sensor alert recovery"
```

---

### Task 2: 推送静默窗口

**Files:**
- Modify: `backend/app/models/device.py:58`（新增列）
- Modify: `backend/app/main.py:93`（`_DEVICE_COLUMNS`）
- Modify: `backend/app/api/endpoints/devices.py:944-961`（`_push_new_alerts`）
- Test: `backend/tests/test_device_alerts.py`

**Interfaces:**
- Consumes: Task 1 的回差（复用 `report` 制造"恢复后再越界"的两次告警）。
- Produces: `Device.alert_pushed_at: dict`（形如 `{"soil_moisture:below": {"at": "<iso8601>", "level": "danger"}}`）；`ALERT_PUSH_COOLDOWN_SECONDS = 1800`；`_push_blocked_by_cooldown(device: Device, row: DeviceAlert, pushed_at: dict, now: datetime) -> bool`。

- [ ] **Step 1: 写失败测试**

在测试文件顶部与其他 helper 同层加：

```python
async def _always_fail(token, payload):
    return False
```

在文件末尾追加：

```python
def test_repeat_breach_within_cooldown_is_not_pushed_twice(monitor, monkeypatch):
    from app.services import connection_manager as manager_module

    client, _, _ = monitor
    report(monitor, 0, 45)
    assert client.put("/api/admin/devices/FG-ALERT-01", json={"thresholds": {"durationSeconds": 0}}).status_code == 200
    own_pot(monitor)
    calls = []

    async def fake_push(user_id, data):
        calls.append(data)
        return True

    monkeypatch.setattr(manager_module.connection_manager, "push_notification", fake_push)
    report(monitor, 10, 15)
    report(monitor, 20, 45)
    report(monitor, 30, 15)
    assert len(calls) == 1
    assert len(alerts(monitor)) == 2


def test_undelivered_alert_is_retried_inside_the_cooldown(monitor, monkeypatch):
    from app.services import connection_manager as manager_module

    client, _, _ = monitor
    report(monitor, 0, 45)
    assert client.put("/api/admin/devices/FG-ALERT-01", json={"thresholds": {"durationSeconds": 0}}).status_code == 200
    own_pot(monitor)
    attempts = []

    async def flaky_push(user_id, data):
        attempts.append(data)
        return len(attempts) > 1

    monkeypatch.setattr(manager_module.connection_manager, "push_notification", flaky_push)
    monkeypatch.setattr(devices, "_send_expo_alert", _always_fail)
    report(monitor, 10, 15)
    report(monitor, 20, 45)
    report(monitor, 30, 15)
    assert len(attempts) == 2


def test_level_escalation_pierces_the_cooldown():
    """同一 metric:direction 的级别可能被上调（warn→danger），此时必须穿透静默窗口。"""
    device = Device(code="FG-ALERT-01")
    row = DeviceAlert(metric="air_temp", direction="above", level="danger")
    pushed_at = {"air_temp:above": {"at": datetime(2026, 12, 4, 4).isoformat(), "level": "warn"}}
    now = datetime(2026, 12, 4, 4, 5)
    assert devices._push_blocked_by_cooldown(device, row, pushed_at, now) is False
    same_level = {"air_temp:above": {"at": datetime(2026, 12, 4, 4).isoformat(), "level": "danger"}}
    assert devices._push_blocked_by_cooldown(device, row, same_level, now) is True


def test_corrupt_bookkeeping_never_raises_and_never_blocks():
    """记账数据可能是历史遗留或人工改坏的，绝不能把设备上报打成 500。"""
    device = Device(code="FG-ALERT-01")
    row = DeviceAlert(metric="soil_moisture", direction="below", level="danger")
    now = datetime(2026, 12, 4, 4)
    not_a_dict = {"soil_moisture:below": "2026-12-04T03:50:00"}
    assert devices._push_blocked_by_cooldown(device, row, not_a_dict, now) is False
    missing_at = {"soil_moisture:below": {"level": "danger"}}
    assert devices._push_blocked_by_cooldown(device, row, missing_at, now) is False
    bad_at = {"soil_moisture:below": {"at": "not-a-date", "level": "danger"}}
    assert devices._push_blocked_by_cooldown(device, row, bad_at, now) is False
    tz_aware = {"soil_moisture:below": {"at": "2026-12-04T11:55:00+08:00", "level": "danger"}}
    assert devices._push_blocked_by_cooldown(device, row, tz_aware, now) is True
    future = {"soil_moisture:below": {"at": "2026-12-04T05:00:00", "level": "danger"}}
    assert devices._push_blocked_by_cooldown(device, row, future, now) is True


def test_downgrade_does_not_pierce_the_cooldown():
    """级别下调不该重新触发推送；只有升级才穿透窗口。"""
    device = Device(code="FG-ALERT-01")
    row = DeviceAlert(metric="air_temp", direction="above", level="warn")
    pushed_at = {"air_temp:above": {"at": datetime(2026, 12, 4, 4).isoformat(), "level": "danger"}}
    now = datetime(2026, 12, 4, 4, 5)
    assert devices._push_blocked_by_cooldown(device, row, pushed_at, now) is True
```

- [ ] **Step 2: 跑测试确认失败**

Run: `cd backend && python3 -m pytest tests/test_device_alerts.py -k "cooldown or undelivered or escalation" -q`
Expected: cooldown / undelivered / escalation 三条都 FAIL（前两条 `len(calls)`/`len(attempts)` 为 2；第三条 `AttributeError: module ... has no attribute _push_blocked_by_cooldown`）。新增的 corrupt / downgrade 两条是纯函数级断言，也应在实现前 FAIL（`AttributeError`）。

- [ ] **Step 3: 加列**

`backend/app/models/device.py` 在 `alert_pending` 之后加：

```python
    alert_pushed_at = Column(JSON, default=dict, nullable=False)
```

`backend/app/main.py` 的 `_DEVICE_COLUMNS` 中 `("alert_pending", "JSON NOT NULL DEFAULT '{}'")` 之后加：

```python
    ("alert_pushed_at", "JSON NOT NULL DEFAULT '{}'"),
```

- [ ] **Step 4: 实现静默窗口**

在 `_push_new_alerts` 之前加常量与辅助函数：

```python
# 同一「指标 + 方向」在窗口内只推送一次，避免传感器在阈值附近抖动时刷屏。
ALERT_PUSH_COOLDOWN_SECONDS = 1800


def _push_key(row: DeviceAlert) -> str:
    return f"{row.metric}:{row.direction}"


def _push_blocked_by_cooldown(device: Device, row: DeviceAlert, pushed_at: dict, now: datetime) -> bool:
    """判断这条告警是否落在静默窗口内；级别升级（warn→danger）穿透窗口。"""
    entry = pushed_at.get(_push_key(row))
    if not isinstance(entry, dict):
        return False
    try:
        last_at = datetime.fromisoformat(entry["at"])
    except (KeyError, TypeError, ValueError):
        return False
    if last_at.tzinfo is not None:
        last_at = last_at.astimezone(timezone.utc).replace(tzinfo=None)
    if row.level == "danger" and entry.get("level") != "danger":
        return False
    # 未来时间戳按原值比较：静默期会相应延长（方向是少推，绝不抛异常、不影响上报）。
    return (now - last_at).total_seconds() < ALERT_PUSH_COOLDOWN_SECONDS
```

把 `_push_new_alerts` 函数体替换为：

```python
async def _push_new_alerts(db: Session, device: Device, rows: List[DeviceAlert]) -> None:
    """刚入库的越界告警推给花盆主人；同一指标+方向在静默窗口内不重复推送。"""
    if not rows or device.user_id is None:
        return
    owner = db.get(User, device.user_id)
    token = owner.expo_push_token if owner else None
    raw_pushed_at = device.alert_pushed_at
    pushed_at = dict(raw_pushed_at) if isinstance(raw_pushed_at, dict) else {}
    now = datetime.utcnow()
    changed = False
    for row in rows:
        db.refresh(row)
        if _push_blocked_by_cooldown(device, row, pushed_at, now):
            logger.info("设备告警 %s 在静默窗口内，跳过推送", row.id)
            continue
        payload = _alert_push_payload(device, row)
        try:
            delivered = await connection_manager.push_notification(device.user_id, payload)
        except Exception:  # 推送失败不能影响设备上报
            logger.exception("推送设备告警失败 device=%s alert=%s", device.code, row.id)
            delivered = False
        if not delivered and token:
            try:
                delivered = await _send_expo_alert(token, payload)
            except Exception:  # Expo 兜底失败同样只记录，不影响上报
                logger.exception("Expo 推送设备告警失败 device=%s alert=%s", device.code, row.id)
                delivered = False
        if delivered:
            pushed_at[_push_key(row)] = {"at": now.isoformat(), "level": row.level}
            changed = True
        else:
            logger.info("设备告警 %s 暂未送达（已入库）", row.id)
    if changed:
        device.alert_pushed_at = pushed_at
        db.commit()
```

- [ ] **Step 5: 跑测试确认通过**

Run: `cd backend && python3 -m pytest tests/test_device_alerts.py -q -k "not socket"`
Expected: 全部 PASS（Task 1 的 4 条 + 本次 5 条 + 原有用例），实测 61 passed / 2 deselected。必须加 `-k "not socket"` —— 仓库里两条既有 socket 测试在基线就失败，与本任务无关，不得计入。

- [ ] **Step 6: 提交**

```bash
git add backend/app/api/endpoints/devices.py backend/app/models/device.py backend/app/main.py backend/tests/test_device_alerts.py
git commit -m "feat(backend): throttle repeated sensor alert pushes with a cooldown"
```

---

### Task 3: 回归与文档

**Files:**
- Modify: `backend/README.md`（无对应小节，在 `## 📄 许可证` 之前新增 `## 🔔 告警去抖`，与该文件其余小节同为 h2）
- Test: 全量后端测试

- [ ] **Step 1: 全量后端测试**

Run: `cd backend && python3 -m pytest -q`
Expected: 全量 3 failed / 128 passed（126 是 Task 2 round-3 之前的老数字，新增 2 条用例后为 128），3 条均为既有无关失败，原样保留、不得修：`tests/test_device_alerts.py::test_device_alert_reaches_push_socket_while_chat_is_open`（`str_strip_whitespace` 把 MANUAL_ALERT title 的首尾空格吃掉，实际 `'检查花盆'` vs 期望 `' 检查花盆 '`）、`tests/test_recognition_api.py::TestRecognitionAPI::test_plant_recognition`（断言 401==200）、`tests/test_recognition_api.py::TestRecognitionService::test_plant_recognition_service`（缺 `YOLO` 属性）。

- [ ] **Step 2: 更新文档**

在 `backend/README.md` 补 4 行说明：回差余量为区间宽度 5%（下限 1 个单位）；同一 `metric:direction` 30 分钟内只推一次；warn→danger 升级穿透；未送达不记账、下次上报重试。

- [ ] **Step 3: 提交**

```bash
git add backend/README.md
git commit -m "docs(backend): describe alert hysteresis and push cooldown"
```