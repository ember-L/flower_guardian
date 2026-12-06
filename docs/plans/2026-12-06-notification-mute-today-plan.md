# 通知「今日不再提醒」实施计划

> For agentic workers: 本计划按 Task 顺序执行，每个 Task 是一个可独立测试、值得一次 reviewer gate 的单元。每个 Step 用 `- [ ]` 复选框，按「先写会失败的测试 → 跑测试确认失败 → 最小实现 → 跑通 → 记录进度」推进。不要跳到下一个 Task，直到当前 Task 的验证命令通过。

> **本次执行禁用 git 提交**：不要运行 `git add` / `git commit` / `git stash` / `git checkout` / `git reset` 等任何写操作；只允许 `git status`、`git diff` 这类只读查询。每个 Task 结束把改动文件与验证输出写进 `.superpowers/sdd/2026-12-06-notification-mute-today-plan/progress.md`，由控制器决定后续如何入库。

**Goal**: 在设备告警类通知（立即预警 + 长期预警）上提供「今日不再提醒」按钮；点击后当天剩余时间不再收到这类通知，包括 App 在后台/锁屏时的远程推送；次日 00:00 自动恢复。

**Architecture**: 静音状态以后端 `users.alert_muted_until`（UTC 绝对时间）为唯一权威，客户端 AsyncStorage 只做展示兜底。后端在两条推送出口各加一道静音闸：立即预警在 `_push_new_alerts` 早退（告警照常入库），长期预警在 `send_pending_dryness_alerts` 的查询里排除静音用户（事件保持 `push_sent_at IS NULL`，静音结束后若仍活跃会补推）。客户端负责注册通知分类、给告警通知挂 `categoryIdentifier`、在响应回调里写静音。

**Tech Stack**: FastAPI + SQLAlchemy 2（PostgreSQL 生产 / SQLite 测试）、Expo SDK 58 + expo-notifications 58 + AsyncStorage。

**Spec**: `docs/plans/2026-12-06-notification-mute-today-design.md`

## Global Constraints

- 静音只影响**推送**：`DeviceAlert` / `PlantDrynessAlert` 该入库照常入库，花园页 `GET /api/devices/dryness-report` 与后台告警列表的行为不变。
- 静音范围仅限预警类通知（`device_alert` / `plant_dryness` / `plant_environment`）；用户自设的浇水/施肥提醒（`reminder`）不受影响。
- 「今天」的时间边界由**客户端**按手机本地时区算成绝对 UTC ISO 上报；服务端只做 `now < alert_muted_until` 比较，不做时区推断。
- 任何静音相关的读写异常都不得中断设备上报或推送轮询：后端用早退与查询过滤表达，客户端把网络调用包在 try/catch 里。
- 不改管理后台，不新增设置页开关，不改 `APP/src/screens/IdentifyScreen.tsx`。
- 本任务只提交计划点名的文件；工作区里其他未提交改动不得混入 commit。

## Review Focus

1. 静音期间告警是否仍然入库、`dryness-report` 是否仍能看到（不能顺手把入库也拦掉）。
2. 静音到期后推送是否自动恢复，长期预警是否会补推静音期内触发的事件。
3. 客户端静音兜底是否覆盖「App 在前台收到远程推送」这条路径，而不只是本地通知。
4. 时间比较是否全程 UTC，没有混入本地时间字符串。

## Task 1: 后端静音字段与上报端点

**Files**
- Modify: `backend/app/models/user.py`
- Modify: `backend/app/main.py`
- Modify: `backend/app/schemas/user.py`
- Modify: `backend/app/api/endpoints/users.py`
- Create: `backend/tests/test_alert_mute.py`

**Interfaces**
- Produces: `User.alert_muted_until: Optional[datetime]`（UTC，可空）。
- Produces: `AlertMuteUpdate(muted_until: Optional[datetime] = None)`。
- Produces: `POST /api/users/alert-mute` → `{"alert_muted_until": str | None}`，需要登录（`get_current_user`）。

### Step 1: 写会失败的测试

- [ ] 创建 `backend/tests/test_alert_mute.py`：

```python
import sys
from datetime import datetime
from pathlib import Path

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.api.endpoints import users
from app.models.user import User


@pytest.fixture
def api():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    User.__table__.create(engine)
    with Session(engine) as session:
        session.add(User(id=1, username="ember", email="ember@example.com", password_hash="x"))
        session.commit()
    app = FastAPI()
    app.include_router(users.router)

    def db():
        with Session(engine) as session:
            yield session

    def current_user(session: Session = Depends(users.get_db)) -> User:
        return session.query(User).filter_by(id=1).one()

    app.dependency_overrides[users.get_db] = db
    app.dependency_overrides[users.get_current_user] = current_user
    with TestClient(app) as client:
        yield client, engine
    engine.dispose()


def test_alert_mute_endpoint_sets_and_clears_the_deadline(api):
    client, engine = api
    until = "2026-12-06T15:59:59.999000"
    response = client.post("/api/users/alert-mute", json={"muted_until": until})
    assert response.status_code == 200
    assert response.json()["alert_muted_until"] == until
    with Session(engine) as session:
        assert session.get(User, 1).alert_muted_until == datetime(2026, 12, 6, 15, 59, 59, 999000)

    assert client.post("/api/users/alert-mute", json={"muted_until": None}).json()["alert_muted_until"] is None
    with Session(engine) as session:
        assert session.get(User, 1).alert_muted_until is None


def test_alert_mute_rejects_a_malformed_deadline(api):
    client, _ = api
    assert client.post("/api/users/alert-mute", json={"muted_until": "tomorrow"}).status_code == 422


def test_alert_mute_requires_login(api):
    client, _ = api
    client.app.dependency_overrides.pop(users.get_current_user)
    assert client.post("/api/users/alert-mute", json={"muted_until": None}).status_code == 401
```

### Step 2: 跑测试确认失败

- [ ] `cd backend && python3 -m pytest tests/test_alert_mute.py -q`
- [ ] 期望：3 条全部 FAIL。前两条 404（路由不存在）；第三条同样 404（路由不存在优先于鉴权）。若出现 ImportError（`AlertMuteUpdate` 不存在）也算符合预期。

### Step 3: 最小实现

- [ ] `backend/app/models/user.py`：在 `expo_push_token` 之后加一列

```python
    alert_muted_until = Column(DateTime, nullable=True)  # 「今日不再提醒」截止时间（UTC）
```

- [ ] `backend/app/main.py`：现有 users 迁移块（`ALTER TABLE users ADD COLUMN phone ...`）用的是一个 try/except，**列已存在就整体跳过**。因此必须**另起一个独立的 try/except 块**放在它后面，否则老库上永远不会补这一列：

```python
# 告警静音截止时间（「今日不再提醒」），同样需要独立 try：与 phone 共用 try 时，
# phone 已存在会抛异常跳过整块，新列就永远补不上。
with engine.connect() as conn:
    try:
        conn.execute(text("ALTER TABLE users ADD COLUMN alert_muted_until TIMESTAMP"))
        conn.commit()
        logger.info("users 表已新增 alert_muted_until 列")
    except Exception:
        pass
```

- [ ] `backend/app/schemas/user.py`：在 `PushTokenUpdate` 之后加

```python
class AlertMuteUpdate(BaseModel):
    muted_until: Optional[datetime] = None
```

- [ ] `backend/app/api/endpoints/users.py`：import 里补 `AlertMuteUpdate` 与 `timezone`，在 `update_push_token` 之后加端点。**必须把带偏移的输入归一到 naive UTC 再写库**：列是 `TIMESTAMP WITHOUT TIME ZONE`，psycopg2 会把 aware 值当 `timestamptz` 交给 PostgreSQL，按会话 `TimeZone` 转换（会话是 Asia/Shanghai 时 15:59Z 会存成 23:59），静音会多 8 小时。

```python
@router.post("/alert-mute")
def update_alert_mute(
    payload: AlertMuteUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """记录「今日不再提醒」的截止时间；传 null 表示取消静音。"""
    until = payload.muted_until
    if until is not None and until.tzinfo is not None:
        until = until.astimezone(timezone.utc).replace(tzinfo=None)
    current_user.alert_muted_until = until
    db.commit()
    db.refresh(current_user)
    until = current_user.alert_muted_until
    return {"alert_muted_until": until.isoformat() if until else None}
```

### Step 4: 跑测试确认通过

- [ ] 再补两条归一化用例（`...Z` 与 `...+08:00` 都必须落成 `datetime(2026, 12, 6, 15, 59, 59, 999000)`），共 5 条。
- [ ] `cd backend && python3 -m pytest tests/test_alert_mute.py -q` → 期望 **5 passed**。
- [ ] `cd backend && python3 -m pytest tests/test_device_alerts.py -q -k "not socket"` → 期望仍是 **61 passed, 2 deselected**（本 Task 不改推送逻辑，不得有波动）。

### Step 5: 记录进度（不提交）

- [ ] 不提交。在 `.superpowers/sdd/2026-12-06-notification-mute-today-plan/progress.md` 追加 Task 1 记录：改动文件清单、`pytest tests/test_alert_mute.py -q` 与 `pytest tests/test_device_alerts.py -q -k "not socket"` 的实际输出。

## Task 2: 后端两道推送闸生效

**Files**
- Modify: `backend/app/api/endpoints/devices.py`
- Modify: `backend/app/tasks/dryness_tasks.py`
- Modify: `backend/tests/test_device_alerts.py`

**Interfaces**
- Consumes: `User.alert_muted_until`（Task 1）。
- Produces: `_alert_mute_active(owner: Optional[User], now: datetime) -> bool`（`backend/app/api/endpoints/devices.py`）。
- Produces: `_expo_alert_body(token: str, data: dict) -> dict`，返回的 Expo 请求体含 `"categoryId": "alert_actions"`。
- 静音常量：`"categoryId": "alert_actions"` 与客户端 `ALERT_ACTION_CATEGORY_ID = "alert_actions"` 必须一致（Task 3）。

### Step 1: 写会失败的测试

- [ ] `backend/tests/test_device_alerts.py` 追加三条用例（放在 `test_breach_falls_back_to_expo_push_when_the_app_is_not_connected` 之后）：

```python
def test_muted_owner_keeps_the_alert_but_skips_the_push(monitor, monkeypatch):
    """静音只关推送，告警仍然入库——花园页与后台列表都还要能看见。"""
    from app.services import connection_manager as manager_module

    client, _, start = monitor
    report(monitor, 0, 45)
    client = own_pot(monitor)
    client.put("/api/admin/devices/FG-ALERT-01", json={"thresholds": {"durationSeconds": 0}})
    with next(client.app.dependency_overrides[devices.get_db]()) as db:
        db.add(User(id=1, username="ember", email="ember@example.com", password_hash="x",
                   expo_push_token="ExpoPushToken[owner]", alert_muted_until=start + timedelta(hours=8)))
        db.commit()
    calls = []

    async def fake_push(user_id, data):
        calls.append(user_id)
        return True

    monkeypatch.setattr(manager_module.connection_manager, "push_notification", fake_push)
    report(monitor, 10, 15)
    assert calls == []
    assert alerts(monitor)[0]["metric"] == "soil_moisture"


def test_push_resumes_after_the_mute_deadline(monitor, monkeypatch):
    from app.services import connection_manager as manager_module

    client, _, start = monitor
    report(monitor, 0, 45)
    client = own_pot(monitor)
    client.put("/api/admin/devices/FG-ALERT-01", json={"thresholds": {"durationSeconds": 0}})
    with next(client.app.dependency_overrides[devices.get_db]()) as db:
        db.add(User(id=1, username="ember", email="ember@example.com", password_hash="x",
                   alert_muted_until=start - timedelta(seconds=1)))
        db.commit()
    calls = []

    async def fake_push(user_id, data):
        calls.append(user_id)
        return True

    monkeypatch.setattr(manager_module.connection_manager, "push_notification", fake_push)
    report(monitor, 10, 15)
    assert calls == [1]


def test_dryness_poll_spares_muted_owners(queued_push):
    db, _, now = queued_push
    db.get(User, 1).alert_muted_until = now + timedelta(hours=1)
    db.commit()
    with httpx.Client(transport=httpx.MockTransport(lambda request: pytest.fail("must not send to Expo"))) as client:
        assert send_pending_dryness_alerts(db, client, now) == 0
    assert db.query(PlantDrynessAlert).one().push_sent_at is None

    db.get(User, 1).alert_muted_until = None
    db.commit()
    with httpx.Client(transport=httpx.MockTransport(
            lambda request: httpx.Response(200, json={"data": {"status": "ok", "id": "ticket-1"}}))) as client:
        assert send_pending_dryness_alerts(db, client, now) == 1


def test_expo_alert_body_requests_the_alert_category():
    body = devices._expo_alert_body(
        "ExpoPushToken[x]", {"title": "t", "body": "b", "type": "device_alert", "id": 7})
    assert body["categoryId"] == "alert_actions"
    assert body["data"] == {"type": "device_alert", "alert_id": 7}
```

- [ ] 同时给既有用例 `test_dryness_push_is_addressed_to_owner_and_sent_once`（`backend/tests/test_device_alerts.py:430`）补一行断言，紧跟 `assert payload["data"] == {...}` 之后：

```python
    assert payload["categoryId"] == "alert_actions"
```

### Step 2: 跑测试确认失败

- [ ] `cd backend && python3 -m pytest tests/test_device_alerts.py -q -k "not socket"`
- [ ] 期望：新增 4 条 FAIL —— 前两条 `calls` 断言为 `[1]` 而非 `[]`/`[]` 的反面（静音未生效，照常推送）；`test_dryness_poll_spares_muted_owners` 触发 `must not send to Expo`；`test_expo_alert_body_requests_the_alert_category` 报 `AttributeError: module ... has no attribute '_expo_alert_body'`；改过的既有用例因缺 `categoryId` 失败。

### Step 3: 最小实现

- [ ] `backend/app/api/endpoints/devices.py`：在 `_push_blocked_by_cooldown` 之前加

```python
def _alert_mute_active(owner: Optional[User], now: datetime) -> bool:
    """用户点过「今日不再提醒」且还没到期：只入库、不推送。"""
    until = owner.alert_muted_until if owner else None
    return until is not None and now < until
```

- [ ] `_push_new_alerts`（`devices.py:999`）里把 `now` 提前，并在 owner/token 之后插入静音早退。改动后开头是

```python
    if not rows or device.user_id is None:
        return
    owner = db.get(User, device.user_id)
    token = owner.expo_push_token if owner else None
    now = datetime.utcnow()
    if _alert_mute_active(owner, now):
        logger.info("设备 %s 的告警已静音（截止 %s），本次只入库", device.code, owner.alert_muted_until)
        return
    raw_pushed_at = device.alert_pushed_at
```

（原来的 `now = datetime.utcnow()` 行随之下移删除，不要重复定义。）

- [ ] `devices.py`：把 `_send_expo_alert` 的请求体抽成独立函数，并补 `categoryId`

```python
def _expo_alert_body(token: str, data: dict) -> dict:
    """Expo Push 请求体；categoryId 让锁屏的远程通知也带「今日不再提醒」按钮。"""
    return {
        "to": token, "title": data["title"], "body": data["body"],
        "channelId": "default", "sound": "default",
        "categoryId": "alert_actions",
        "data": {"type": data["type"], "alert_id": data["id"]},
    }
```

`_send_expo_alert` 内改为 `response = await client.post(EXPO_PUSH_URL, json=_expo_alert_body(token, payload["data"]))`，其余异常处理不动。

- [ ] `backend/app/tasks/dryness_tasks.py`：查询过滤里加一条（放在 `User.expo_push_token.is_not(None)` 之后）

```python
            or_(User.alert_muted_until.is_(None), User.alert_muted_until <= now),
```

并在 `client.post(EXPO_PUSH_URL, json={...})` 的字段里加 `"categoryId": "alert_actions",`（`"channelId"` 那一行之后）。

### Step 4: 跑测试确认通过

- [ ] `cd backend && python3 -m pytest tests/test_device_alerts.py -q -k "not socket"` → 期望 **65 passed, 2 deselected**（61 + 4）。
- [ ] `cd backend && python3 -m pytest tests/test_alert_mute.py -q` → 仍 3 passed。

### Step 5: 记录进度（不提交）

- [ ] 不提交。在 progress.md 追加 Task 2 记录：改动文件清单、`pytest tests/test_device_alerts.py -q -k "not socket"` 与 `pytest tests/test_alert_mute.py -q` 的实际输出。

## Task 3: 客户端分类、按钮与静音兜底

**Files**
- Create: `APP/src/utils/alertMuteWindow.ts`
- Create: `APP/src/services/alertMute.ts`
- Modify: `APP/src/services/notificationService.ts`
- Create: `APP/tests/alertMuteWindow.test.ts`
- Create: `APP/tests/alertMute.test.ts`

**Interfaces**
- Produces（纯函数，可被 node 测试直接 import）：
  - `ALERT_ACTION_CATEGORY_ID = "alert_actions"`
  - `MUTE_TODAY_ACTION_ID = "mute_today"`
  - `endOfTodayIso(now?: Date): string`
  - `isMutedUntil(value: string | null | undefined, now?: Date): boolean`
  - `isAlertNotification(data: { type?: string } | null | undefined): boolean`
- Produces（有 I/O，只做源码级守卫）：
  - `muteAlertsToday(): Promise<string>`
  - `clearAlertMute(): Promise<void>`
  - `isAlertMutedToday(): Promise<boolean>`

### Step 1: 写会失败的测试

- [ ] 创建 `APP/tests/alertMuteWindow.test.ts`：

```ts
// @ts-ignore
import test from "node:test";
// @ts-ignore
import assert from "node:assert/strict";
// @ts-ignore
import {
  ALERT_ACTION_CATEGORY_ID, MUTE_TODAY_ACTION_ID, endOfTodayIso, isAlertNotification, isMutedUntil,
} from "../src/utils/alertMuteWindow.ts";

test("end of today is local midnight minus one millisecond in UTC", () => {
  const iso = endOfTodayIso(new Date(2026, 11, 6, 9, 30, 0));
  const parsed = new Date(iso);
  assert.equal(parsed.getFullYear(), 2026);
  assert.equal(parsed.getMonth(), 11);
  assert.equal(parsed.getDate(), 6);
  assert.equal(parsed.getHours(), 23);
  assert.equal(parsed.getMinutes(), 59);
  assert.equal(parsed.getSeconds(), 59);
  assert.ok(iso.endsWith("Z"));
});

test("mute window compares absolute times and tolerates junk", () => {
  const now = new Date("2026-12-06T10:00:00Z");
  assert.equal(isMutedUntil("2026-12-06T15:59:59.999Z", now), true);
  assert.equal(isMutedUntil("2026-12-06T09:00:00Z", now), false);
  assert.equal(isMutedUntil(null, now), false);
  assert.equal(isMutedUntil("", now), false);
  assert.equal(isMutedUntil("not-a-date", now), false);
});

test("only warning notifications are muted", () => {
  assert.equal(isAlertNotification({ type: "device_alert" }), true);
  assert.equal(isAlertNotification({ type: "plant_dryness" }), true);
  assert.equal(isAlertNotification({ type: "plant_environment" }), true);
  assert.equal(isAlertNotification({ type: "reminder" }), false);
  assert.equal(isAlertNotification(null), false);
  assert.equal(ALERT_ACTION_CATEGORY_ID, "alert_actions");
  assert.equal(MUTE_TODAY_ACTION_ID, "mute_today");
});
```

- [ ] 创建 `APP/tests/alertMute.test.ts`（源码级守卫，沿用 `APP/tests/pushChannel.test.ts` 的 readFileSync 范式）：

```ts
// @ts-ignore
import test from "node:test";
// @ts-ignore
import assert from "node:assert/strict";
// @ts-ignore
import { readFileSync } from "node:fs";

const read = (name: string) => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const mute = read("src/services/alertMute.ts");
const service = read("src/services/notificationService.ts");

test("alert mute service persists the deadline and reports it to the backend", () => {
  assert.match(mute, /@react-native-async-storage\/async-storage/);
  assert.match(mute, /export const muteAlertsToday/);
  assert.match(mute, /export const isAlertMutedToday/);
  assert.match(mute, /export const clearAlertMute/);
  assert.match(mute, /\/api\/users\/alert-mute/);
  assert.match(mute, /muted_until/);
});

test("alert mute service persists the deadline before reporting it", () => {
  // 「先落本机再上报」：setItem 必须出现在 axios.post 之前。
  assert.ok(mute.indexOf("AsyncStorage.setItem(") >= 0, "missing AsyncStorage.setItem");
  assert.ok(
    mute.indexOf("AsyncStorage.setItem(") < mute.indexOf("axios.post("),
    "local persist must happen before the backend call",
  );
});

test("notification service registers the action, tags alerts and handles the tap", () => {
  assert.match(service, /setNotificationCategoryAsync\(\s*ALERT_ACTION_CATEGORY_ID/);
  assert.match(service, /identifier: MUTE_TODAY_ACTION_ID/);
  assert.match(service, /categoryIdentifier: ALERT_ACTION_CATEGORY_ID/);
  assert.match(service, /response\.actionIdentifier === MUTE_TODAY_ACTION_ID/);
  assert.match(service, /isAlertMutedToday\(\)/);
  assert.match(service, /muteAlertsToday\(\)/);
});

test("cold start from the action button still applies the mute", () => {
  assert.match(service, /getLastNotificationResponseAsync\(\)/);
  const start = service.indexOf("getLastNotificationResponseAsync()");
  const end = service.indexOf("clearLastNotificationResponseAsync()");
  assert.ok(start >= 0 && end > start, "cold-start recovery must clear the stored response");
  const slice = service.slice(start, end);
  assert.match(slice, /MUTE_TODAY_ACTION_ID/);
  // 只有普通点开（DEFAULT action）不能被静音。
  assert.match(slice, /last\.actionIdentifier === MUTE_TODAY_ACTION_ID/);
});
```

### Step 2: 跑测试确认失败

- [ ] `cd APP && node --test --experimental-strip-types tests/alertMuteWindow.test.ts tests/alertMute.test.ts`
- [ ] 期望：两条文件都因 `Cannot find module .../alertMuteWindow.ts` / `alertMute.ts` 抛错而 FAIL。

### Step 3: 最小实现

- [ ] 创建 `APP/src/utils/alertMuteWindow.ts`（纯函数，不 import 任何 RN 模块，否则 node 测试跑不了）：

```ts
export const ALERT_ACTION_CATEGORY_ID = "alert_actions";
export const MUTE_TODAY_ACTION_ID = "mute_today";

const ALERT_TYPES = ["device_alert", "plant_dryness", "plant_environment"];

/** 手机本地时区今天 23:59:59.999 对应的绝对时间（UTC ISO）。 */
export const endOfTodayIso = (now: Date = new Date()): string =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).toISOString();

export const isMutedUntil = (value: string | null | undefined, now: Date = new Date()): boolean => {
  if (!value) return false;
  const until = new Date(value);
  if (Number.isNaN(until.getTime())) return false;
  return until.getTime() > now.getTime();
};

export const isAlertNotification = (data: { type?: string } | null | undefined): boolean =>
  !!data && typeof data.type === "string" && ALERT_TYPES.includes(data.type);
```

- [ ] 创建 `APP/src/services/alertMute.ts`：

```ts
import AsyncStorage from "@react-native-async-storage/async-storage";
import axios from "axios";
import { API_BASE_URL } from "./config";
import { getToken } from "./auth";
import { endOfTodayIso, isMutedUntil } from "../utils/alertMuteWindow";

const ALERT_MUTE_STORAGE_KEY = "alert_muted_until";

export const muteAlertsToday = async (): Promise<string> => {
  const until = endOfTodayIso();
  // 本机落盘也要包在 try 里：调用点是 `void muteAlertsToday()`，
  // 存储写失败若冒泡会变成 unhandled rejection。
  try {
    await AsyncStorage.setItem(ALERT_MUTE_STORAGE_KEY, until);
  } catch (error) {
    console.warn("[AlertMute] 写入本机静音时间失败:", error);
  }
  try {
    const token = await getToken();
    if (token) {
      await axios.post(`${API_BASE_URL}/api/users/alert-mute`, { muted_until: until },
        { headers: { Authorization: `Bearer ${token}` }, timeout: 5000 });
    }
  } catch {
    console.warn("[AlertMute] 静音时间未能同步到服务器，本机仍会静音");
  }
  return until;
};

export const isAlertMutedToday = async (): Promise<boolean> => {
  try {
    return isMutedUntil(await AsyncStorage.getItem(ALERT_MUTE_STORAGE_KEY));
  } catch {
    return false;
  }
};

export const clearAlertMute = async (): Promise<void> => {
  try {
    await AsyncStorage.removeItem(ALERT_MUTE_STORAGE_KEY);
  } catch (error) {
    console.warn("[AlertMute] 清除本机静音时间失败:", error);
  }
  try {
    const token = await getToken();
    if (token) {
      await axios.post(`${API_BASE_URL}/api/users/alert-mute`, { muted_until: null },
        { headers: { Authorization: `Bearer ${token}` }, timeout: 5000 });
    }
  } catch {
    console.warn("[AlertMute] 取消静音未能同步到服务器");
  }
};
```

- [ ] `APP/src/services/notificationService.ts` 四处改动：
  1. import 区加 `import { ALERT_ACTION_CATEGORY_ID, MUTE_TODAY_ACTION_ID, isAlertNotification } from "../utils/alertMuteWindow";` 与 `import { isAlertMutedToday, muteAlertsToday } from "./alertMute";`。
  2. `setNotificationHandler` 的 `handleNotification` 改成 async，并对静音期内的告警返回全 false（这条覆盖「App 在前台收到远程推送」）：

```ts
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const data = notification.request.content.data as { type?: string } | null;
    if (isAlertNotification(data) && await isAlertMutedToday()) {
      return { shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: false, shouldShowList: false };
    }
    return { shouldPlaySound: true, shouldSetBadge: true, shouldShowBanner: true, shouldShowList: true };
  },
});
```

  3. `initialize()` 里在请求权限之前注册分类（`Platform.OS !== "web"` 时，用 try/catch 包住，失败只 `console.warn`）：

```ts
      if (Platform.OS !== "web") {
        try {
          await Notifications.setNotificationCategoryAsync(ALERT_ACTION_CATEGORY_ID, [
            { identifier: MUTE_TODAY_ACTION_ID, buttonTitle: "今日不再提醒", options: { opensAppToForeground: true } },
          ]);
        } catch (error) {
          console.warn("[NotificationService] 注册通知操作失败:", error);
        }
      }
```

  4. `triggerNotification` 里：静音期内不再本地排程，并在非静音时给告警通知挂分类；`addNotificationResponseReceivedListener` 里处理按钮点击。改写后的 `triggerNotification` 前半段与回调分别是

```ts
  triggerNotification = async (title: string, body: string, data: NotificationData) => {
    try {
      const alert = isAlertNotification(data);
      const muted = alert && await isAlertMutedToday();
      if (Platform.OS !== "web" && !muted) {
        const useAndroidChannel = Platform.OS === "android" && !isRunningInExpoGo();
        if (useAndroidChannel) await this.init();
        await Notifications.scheduleNotificationAsync({
          content: {
            title,
            body,
            data,
            sound: true,
            ...(alert ? { categoryIdentifier: ALERT_ACTION_CATEGORY_ID } : {}),
          },
          trigger: useAndroidChannel ? { channelId: "default" } : null,
        });
      }
      // 历史记录部分保持不变（静音期内仍能在通知页看到这条）
```

```ts
    const responseSubscription = Notifications.addNotificationResponseReceivedListener(response => {
      if (response.actionIdentifier === MUTE_TODAY_ACTION_ID) {
        void muteAlertsToday();
      }
    });
```

  5. **冷启动回收**：从锁屏按钮直接打开 App 时，响应早于任何 JS 监听器到达，由原生层缓存（iOS `lastResponse` / Android `lastNotificationResponseBundle`），必须主动取一次。紧接上面的监听器之后：

```ts
    // 冷启动：从通知按钮直接打开 App 时，响应早于监听器注册，需要主动回收。
    void (async () => {
      try {
        const last = await Notifications.getLastNotificationResponseAsync();
        if (last && last.actionIdentifier === MUTE_TODAY_ACTION_ID) {
          await muteAlertsToday();
          await Notifications.clearLastNotificationResponseAsync();
        }
      } catch (error) {
        console.warn("[NotificationService] 读取上次通知操作失败:", error);
      }
    })();
```

  只认 `MUTE_TODAY_ACTION_ID`：普通点开通知的 actionIdentifier 是 `expo.modules.notifications.actions.DEFAULT`，绝不能静音。处理完必须 `clearLastNotificationResponseAsync()`，否则每次启动都会重复处理。

### Step 4: 跑测试确认通过

- [ ] `cd APP && node --test --experimental-strip-types tests/alertMuteWindow.test.ts tests/alertMute.test.ts` → 期望 **7 tests / 7 pass**（3 条纯函数 + 4 条源码守卫）。
- [ ] `cd APP && npm test` → 既有两条无关失败（`APP/tests/theme.test.ts:152` 指向 `APP/src/screens/IdentifyScreen.tsx:1416`，以及 `APP/tests/androidPush.test.ts` 对 `config.ts` fallback 的陈旧断言）；除这两条外不得新增失败，**不要改** `IdentifyScreen.tsx` 与 `config.ts`。
- [ ] `cd APP && npx tsc --noEmit` → 源码零错误；残留诊断只允许来自未装测试依赖的 `__tests__/App.test.tsx` 与 `__tests__/Recognition.test.tsx`。

### Step 5: 记录进度（不提交）

- [ ] 不提交。在 progress.md 追加 Task 3 记录：改动文件清单、两个新测试文件的输出、`npm test` 与 `npx tsc --noEmit` 的实际输出。

## Task 4: 文档与整体回归

**Files**
- Modify: `backend/README.md`
- Modify: `APP/README.md`

**Interfaces**
- Consumes: Task 1 的 `POST /api/users/alert-mute`、Task 2 的两道闸、Task 3 的客户端按钮。

### Step 1: 文档

- [ ] `backend/README.md`：在「## 🔔 告警去抖」小节之后新增「## 🔕 今日不再提醒」5 行内说明：`users.alert_muted_until` 是唯一权威；`POST /api/users/alert-mute`（body `{"muted_until": "2026-12-06T15:59:59.999Z"}`，传 null 取消）需要登录；静音期内立即预警只入库不推送、长期预警轮询跳过该用户且事件保留待补推。
- [ ] `APP/README.md` 推送章节补一条：通知上的「今日不再提醒」按钮由 `alert_actions` 分类提供，点击后写 AsyncStorage 并上报后端；`opensAppToForeground: true` 是刻意的（App 被杀时后台动作不会执行 JS）；远程推送上的按钮同样生效依赖后端 `categoryId`。

### Step 2: 全量回归

- [ ] `cd backend && python3 -m pytest -q` → 期望 **3 failed, 132 passed**（128 + Task 1 的 3 + Task 2 的 4，等于 135 总数时以实际为准）；三条失败必须仍是既有无关：`tests/test_device_alerts.py::test_device_alert_reaches_push_socket_while_chat_is_open`、`tests/test_recognition_api.py::TestRecognitionAPI::test_plant_recognition`、`tests/test_recognition_api.py::TestRecognitionService::test_plant_recognition_service`。出现第四条就必须停下来查。
- [ ] `cd APP && npm test` → 76 pass / 1 既有失败（同上）。
- [ ] `cd APP && npx expo export --platform ios --output-dir /tmp/fg-mute-export` → 成功产出 bundle（验证新增 import 没有循环依赖或打包期错误）。

### Step 3: 记录进度（不提交）

- [ ] 不提交。在 progress.md 追加 Task 4 记录：文档改动点、全量后端与 App 回归输出、`expo export` 结果。

## 已知风险

- iOS 模拟器无法验证远程推送（无 APNs）：按钮在本地通知上的完整链路可验证，`categoryId` 生效需真机。
- 免费个人团队签出的 Debug 包没有 `aps-environment`，远程推送本就关闭；本功能不影响该结论。
- 静音不改变「恢复不清零 30 分钟推送静默窗口」这一既有取舍。