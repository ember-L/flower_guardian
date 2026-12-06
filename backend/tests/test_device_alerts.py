import json
import sys
from datetime import datetime, timedelta
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.api.endpoints import devices
from app.models.device import Device, DeviceAlert, PlantDrynessAlert, SensorReading
from app.models.user import User
from app.services.plant_dryness import rule_for
from app.tasks.dryness_tasks import send_pending_dryness_alerts


@pytest.fixture
def monitor(monkeypatch):
    start = datetime(2026, 12, 4, 4)

    class Clock(datetime):
        current = start

        @classmethod
        def utcnow(cls):
            return cls.current

    monkeypatch.setattr(devices, "datetime", Clock)
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    for model in (User, Device, DeviceAlert, PlantDrynessAlert, SensorReading):
        model.__table__.create(engine)
    app = FastAPI()
    for router in (devices.router, devices.admin_router, devices.alert_router):
        app.include_router(router)

    def db():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[devices.get_db] = db
    app.dependency_overrides[devices.get_current_admin_user] = lambda: User(role="admin")
    with TestClient(app) as client:
        yield client, Clock, start
    engine.dispose()


def report(monitor, seconds, moisture, *, simulated=False, readings=None):
    client, clock, start = monitor
    clock.current = start + timedelta(seconds=seconds)
    response = client.post("/api/devices/FG-ALERT-01/readings", json={
        "soil_moisture": moisture, "soil_moisture_simulated": simulated, "air_temp": 24, "air_humidity": 45,
        "soil_temp": 20, "light_lux": 1000, **(readings or {}),
    })
    assert response.status_code == 201


def alerts(monitor):
    return monitor[0].get("/api/device-alerts").json()["items"]


async def _always_fail(token, payload):
    return False


def test_continuous_breach_notifies_once_and_can_recur_after_recovery(monitor):
    client, _, start = monitor
    for seconds in range(0, 60, 10):
        report(monitor, seconds, 15)
    assert alerts(monitor) == []
    report(monitor, 60, 15)
    first, = alerts(monitor)
    assert first["created_at"] == (start + timedelta(seconds=60)).isoformat()
    assert first["started_at"] == start.isoformat()
    assert client.post(f"/api/device-alerts/{first['id']}/acknowledge").status_code == 200
    report(monitor, 70, 16)
    ongoing, = alerts(monitor)
    assert ongoing["created_at"] == first["created_at"]
    assert ongoing["acknowledged"] is True
    assert ongoing["resolved_at"] is None
    report(monitor, 80, 37)
    recovered, = alerts(monitor)
    assert recovered["resolved_at"] == (start + timedelta(seconds=80)).isoformat()
    for seconds in range(90, 151, 10):
        report(monitor, seconds, 15)
    latest, previous = alerts(monitor)
    assert latest["id"] != previous["id"]
    assert not latest["acknowledged"]


def test_interruption_and_configuration_reset_pending_window(monitor):
    client, _, start = monitor
    for seconds, moisture in [(0, 15), (10, 15), (20, 45), (30, 15), (40, None), (50, 15), (100, 15), (110, 95)]:
        report(monitor, seconds, moisture)
    assert alerts(monitor) == []
    response = client.put("/api/admin/devices/FG-ALERT-01", json={"thresholds": {"durationSeconds": 20}})
    assert response.status_code == 200
    assert response.json()["thresholds"]["durationSeconds"] == 20
    report(monitor, 120, 95)
    report(monitor, 130, 95)
    assert alerts(monitor) == []
    report(monitor, 140, 95)
    alert, = alerts(monitor)
    assert alert["direction"] == "above"
    assert alert["started_at"] == (start + timedelta(seconds=120)).isoformat()
    report(monitor, 150, 45)
    recovered, = alerts(monitor)
    assert not recovered["acknowledged"]
    assert recovered["resolved_at"] is not None


@pytest.mark.parametrize("duration", [-1, 86401, 1.5, True])
def test_rejects_invalid_duration(monitor, duration):
    report(monitor, 0, 45)
    response = monitor[0].put("/api/admin/devices/FG-ALERT-01", json={"thresholds": {"durationSeconds": duration}})
    assert response.status_code == 422


def test_immediate_alerts_and_offline_recovery_are_independent(monitor):
    client, clock, start = monitor
    report(monitor, 0, 45)
    response = client.put("/api/admin/devices/FG-ALERT-01", json={"thresholds": {"durationSeconds": 0}})
    assert response.status_code == 200
    report(monitor, 10, 15)
    threshold, = alerts(monitor)
    assert threshold["metric"] == "soil_moisture"

    clock.current = start + timedelta(seconds=71)
    offline, _ = alerts(monitor)
    assert offline["direction"] == "offline"
    assert client.post(f"/api/device-alerts/{offline['id']}/acknowledge").status_code == 200
    assert [item["id"] for item in alerts(monitor)] == [offline["id"], threshold["id"]]
    report(monitor, 80, 45)
    assert all(alert["resolved_at"] for alert in alerts(monitor))
    assert client.get("/api/admin/devices/overview").json()["unacknowledged_alerts"] == 0


def test_duration_only_update_preserves_existing_thresholds(monitor):
    client = monitor[0]
    report(monitor, 0, 45)
    url = "/api/admin/devices/FG-ALERT-01"
    assert client.put(url, json={"thresholds": {"moistureMin": 24}}).status_code == 200
    response = client.put(url, json={"thresholds": {"durationSeconds": 120}})
    assert response.json()["thresholds"]["moistureMin"] == 24


MANUAL_ALERT = {
    "device_code": "FG-ALERT-01", "title": " 检查花盆 ", "message": " 请在今日检查设备接线。 ", "level": "danger",
}


def test_admin_sends_manual_alert_and_sensor_rules_leave_it_open(monitor):
    client, _, start = monitor
    report(monitor, 0, 45)
    response = client.post("/api/device-alerts", json=MANUAL_ALERT)
    assert response.status_code == 201
    sent = response.json()
    assert (sent["metric"], sent["label"], sent["hint"], sent["level"]) == (
        "manual", "检查花盆", "请在今日检查设备接线。", "danger",
    )
    assert sent["device_code"] == MANUAL_ALERT["device_code"]
    assert sent["created_at"] == start.isoformat()
    assert not sent["acknowledged"]
    assert sent["value"] is None and sent["threshold"] is None
    report(monitor, 10, 45)
    response = client.put("/api/admin/devices/FG-ALERT-01", json={"enabled": False})
    assert response.status_code == 200
    assert alerts(monitor) == [sent]
    confirmation = client.post(f"/api/device-alerts/{sent['id']}/acknowledge")
    assert confirmation.status_code == 200
    assert confirmation.json()["acknowledged"] is True
    assert confirmation.json()["resolved_at"] is None


@pytest.mark.parametrize(("patch", "status"), [
    ({"device_code": "FG-UNKNOWN"}, 404),
    ({"device_code": "FG-ALERT-01\x00"}, 422),
    ({"title": "   "}, 422),
    ({"title": "警" * 41}, 422),
    ({"message": "\n "}, 422),
    ({"message": "警" * 256}, 422),
    ({"message": "异常\x00信息"}, 422),
    ({"level": "critical"}, 422),
])
def test_manual_alert_rejects_invalid_requests(monitor, patch, status):
    report(monitor, 0, 45)
    response = monitor[0].post("/api/device-alerts", json={**MANUAL_ALERT, **patch})
    assert response.status_code == status
    assert alerts(monitor) == []


def test_manual_alert_pushes_to_the_owner_push_channel(monitor, monkeypatch):
    """手动告警原来只入库，App 端不会弹窗；现在必须走一次实时推送。"""
    from app.services import connection_manager as manager_module

    client, _, _ = monitor
    report(monitor, 0, 45)
    own_pot(monitor)
    calls = []

    async def fake_push(user_id, data):
        calls.append((user_id, data))
        return True

    monkeypatch.setattr(manager_module.connection_manager, "push_notification", fake_push)
    response = client.post("/api/device-alerts", json=MANUAL_ALERT)
    assert response.status_code == 201
    assert len(calls) == 1
    user_id, data = calls[0]
    assert user_id == 1
    assert data["action"] == "alert"
    push = data["data"]
    assert push["type"] == "device_alert"
    assert push["id"] == response.json()["id"]
    assert (push["title"], push["body"], push["level"]) == ("检查花盆", "请在今日检查设备接线。", "danger")
    assert push["device_code"] == "FG-ALERT-01"


def test_manual_alert_without_owner_skips_push(monitor, monkeypatch):
    from app.services import connection_manager as manager_module

    client, _, _ = monitor
    report(monitor, 0, 45)
    calls = []

    async def fake_push(user_id, data):
        calls.append(user_id)
        return True

    monkeypatch.setattr(manager_module.connection_manager, "push_notification", fake_push)
    assert client.post("/api/device-alerts", json=MANUAL_ALERT).status_code == 201
    assert calls == []


def test_sensor_breach_pushes_as_soon_as_the_alert_is_created(monitor, monkeypatch):
    """越界告警要在检测到的那一刻推送，而不是等下一条读数或后台任务。"""
    from app.services import connection_manager as manager_module

    client, _, _ = monitor
    report(monitor, 0, 45)
    own_pot(monitor)
    assert client.put("/api/admin/devices/FG-ALERT-01", json={"thresholds": {"durationSeconds": 0}}).status_code == 200
    calls = []

    async def fake_push(user_id, data):
        calls.append((user_id, data))
        return True

    monkeypatch.setattr(manager_module.connection_manager, "push_notification", fake_push)
    report(monitor, 10, 15)
    assert len(calls) == 1
    user_id, data = calls[0]
    assert user_id == 1
    assert data["action"] == "alert"
    push = data["data"]
    assert (push["type"], push["reminder_type"]) == ("device_alert", "device_alert")
    assert push["device_code"] == "FG-ALERT-01"
    assert push["title"] == "土壤湿度偏低"
    assert push["body"] == "绿萝 · 低于下限 35%，建议检查浇水"
    assert push["level"] == "danger"

    # 同方向持续越界只更新数值，不重复打扰
    report(monitor, 20, 14)
    assert len(calls) == 1


def test_breach_on_unbound_device_stays_in_the_admin_list_without_push(monitor, monkeypatch):
    from app.services import connection_manager as manager_module

    client, _, _ = monitor
    report(monitor, 0, 45)
    assert client.put("/api/admin/devices/FG-ALERT-01", json={"thresholds": {"durationSeconds": 0}}).status_code == 200
    calls = []

    async def fake_push(user_id, data):
        calls.append(user_id)

    monkeypatch.setattr(manager_module.connection_manager, "push_notification", fake_push)
    report(monitor, 10, 15)
    assert calls == []
    assert alerts(monitor)[0]["metric"] == "soil_moisture"


def test_push_failure_does_not_break_the_reading_upload(monitor, monkeypatch):
    from app.services import connection_manager as manager_module

    report(monitor, 0, 45)
    own_pot(monitor)
    monitor[0].put("/api/admin/devices/FG-ALERT-01", json={"thresholds": {"durationSeconds": 0}})

    async def broken(user_id, data):
        raise RuntimeError("push channel down")

    monkeypatch.setattr(manager_module.connection_manager, "push_notification", broken)
    report(monitor, 10, 15)
    assert alerts(monitor)[0]["metric"] == "soil_moisture"


def test_breach_falls_back_to_expo_push_when_the_app_is_not_connected(monitor, monkeypatch):
    """App 没连 WebSocket 时必须走 Expo，否则后台/锁屏收不到。"""
    from app.services import connection_manager as manager_module

    client, _, _ = monitor
    report(monitor, 0, 45)
    client = own_pot(monitor)
    client.put("/api/admin/devices/FG-ALERT-01", json={"thresholds": {"durationSeconds": 0}})
    with next(client.app.dependency_overrides[devices.get_db]()) as db:
        db.add(User(id=1, username="ember", email="ember@example.com", password_hash="x",
                    expo_push_token="ExpoPushToken[owner]"))
        db.commit()
    sent = []

    async def offline_push(user_id, data):
        return False

    async def fake_expo(token, payload):
        sent.append((token, payload["data"]))
        return True

    monkeypatch.setattr(manager_module.connection_manager, "push_notification", offline_push)
    monkeypatch.setattr(devices, "_send_expo_alert", fake_expo)
    report(monitor, 10, 15)
    assert len(sent) == 1
    token, push = sent[0]
    assert token == "ExpoPushToken[owner]"
    assert push["title"] == "土壤湿度偏低"
    assert push["device_code"] == "FG-ALERT-01"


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


def test_manual_alert_requires_admin(monitor):
    client, _, _ = monitor
    overrides = client.app.dependency_overrides
    overrides.pop(devices.get_current_admin_user)
    assert client.post("/api/device-alerts", json=MANUAL_ALERT).status_code == 401
    overrides[devices.get_current_user] = lambda: User(role="user")
    assert client.post("/api/device-alerts", json=MANUAL_ALERT).status_code == 403


def own_pot(monitor, style="pothos", name="绿萝"):
    client, _, _ = monitor
    with next(client.app.dependency_overrides[devices.get_db]()) as db:
        device = db.query(Device).filter_by(code="FG-ALERT-01").one()
        device.user_id = 1
        device.plant_name = name
        device.plant_style = style
        db.commit()
    client.app.dependency_overrides[devices.get_current_user] = lambda: User(id=1)
    return client


def test_dry_report_triggers_after_three_continuous_days_and_keeps_history(monitor):
    report(monitor, 0, 20)
    client = own_pot(monitor)
    url = "/api/devices/dryness-report"
    for seconds in range(300, 3 * 86400 + 300, 300):
        report(monitor, seconds, 20)
    before = client.get(url).json()
    assert before["pots"][0]["status"] == "observing"
    assert before["pots"][0]["elapsed_seconds"] == 3 * 86400 - 300
    assert before["events"] == []
    report(monitor, 3 * 86400 + 300, 20)
    report(monitor, 3 * 86400 + 600, 20)
    during = client.get(url).json()
    assert during["pots"][0]["status"] == "alert"
    event, = during["events"]
    assert event["duration_days"] == 3 and event["threshold"] == 30
    assert event["resolved_at"] is None
    report(monitor, 3 * 86400 + 900, 30)
    after = client.get(url).json()
    assert after["pots"][0]["status"] == "normal"
    assert after["events"][0]["resolved_at"] is not None
    client.app.dependency_overrides[devices.get_current_user] = lambda: User(id=2)
    assert client.get(url).json() == {"pots": [], "events": [], "environment_events": []}


def test_dry_report_applies_type_and_resets_for_missing_samples_or_gaps(monitor):
    report(monitor, 0, 20)
    client = own_pot(monitor, "succulent", "玉露")
    url = "/api/devices/dryness-report"
    report(monitor, 60, 20)
    pot, = client.get(url).json()["pots"]
    assert (pot["status"], pot["threshold"], pot["duration_days"]) == ("normal", 15, 7)
    report(monitor, 120, 10)
    report(monitor, 180, 10, simulated=True)
    assert client.get(url).json()["pots"][0]["status"] == "unavailable"
    report(monitor, 240, 10)
    report(monitor, 600, 10)
    pot, = client.get(url).json()["pots"]
    assert pot["status"] == "observing" and pot["elapsed_seconds"] == 0


@pytest.mark.parametrize(("name", "threshold", "days"), [
    ("铁线蕨", 40, 1), ("月季", 35, 2), ("绿萝", 30, 3), ("龟背竹", 30, 4),
    ("虎皮兰", 20, 5), ("石莲花", 15, 7), ("薄荷", 30, 3),
])
def test_dryness_time_and_threshold_by_plant_name(name, threshold, days):
    assert rule_for(Device(plant_name=name))[1:] == (threshold, days)


def test_dry_report_requires_login(monitor):
    assert monitor[0].get("/api/devices/dryness-report").status_code == 401


@pytest.fixture
def queued_push(monitor):
    client, clock, start = monitor
    report(monitor, 0, 20)
    own_pot(monitor)
    triggered_at = start + timedelta(days=3)
    clock.current = triggered_at
    with next(client.app.dependency_overrides[devices.get_db]()) as db:
        token = "ExpoPushToken[test-owner]"
        db.add(User(id=1, username="owner", email="owner@example.test", password_hash="test", expo_push_token=token))
        device = db.query(Device).one()
        event = PlantDrynessAlert(device_id=device.id, user_id=1, plant_name="绿萝", threshold=30,
                                  duration_days=3, started_at=start, triggered_at=triggered_at)
        db.add(event)
        db.flush()
        device.last_seen = triggered_at
        device.dryness_state = {"event_id": event.id}
        db.commit()
        yield db, token, triggered_at


def test_dryness_push_is_addressed_to_owner_and_sent_once(queued_push):
    db, token, now = queued_push
    requests = []

    def expo(request):
        requests.append(json.loads(request.content))
        return httpx.Response(200, json={"data": {"status": "ok", "id": "ticket-1"}})

    with httpx.Client(transport=httpx.MockTransport(expo)) as client:
        assert send_pending_dryness_alerts(db, client, now) == 1
        assert send_pending_dryness_alerts(db, client, now + timedelta(seconds=30)) == 0

    event = db.query(PlantDrynessAlert).one()
    payload, = requests
    assert payload["to"] == token
    assert payload["data"] == {"type": "plant_dryness", "alert_id": event.id}
    assert payload["categoryId"] == "alert_actions"
    assert "3 天低于 30%" in payload["body"]
    assert event.push_sent_at == now


def test_dryness_push_retries_failed_request_then_clears_rejected_token(queued_push):
    db, _, now = queued_push
    responses = iter([
        httpx.Response(503),
        httpx.Response(200, json={"data": {"status": "error", "details": {"error": "DeviceNotRegistered"}}}),
    ])
    with httpx.Client(transport=httpx.MockTransport(lambda request: next(responses))) as client:
        assert send_pending_dryness_alerts(db, client, now) == 0
        assert send_pending_dryness_alerts(db, client, now + timedelta(seconds=30)) == 0
        assert db.get(User, 1).expo_push_token is not None
        assert send_pending_dryness_alerts(db, client, now + timedelta(minutes=5)) == 0
        assert send_pending_dryness_alerts(db, client, now + timedelta(minutes=6)) == 0

    assert db.get(User, 1).expo_push_token is None
    assert db.query(PlantDrynessAlert).one().push_sent_at is None


@pytest.mark.parametrize("reason", ["offline", "transferred", "resolved"])
def test_dryness_push_skips_inactive_episodes(queued_push, reason):
    db, _, now = queued_push
    if reason == "offline":
        db.query(Device).one().last_seen = now - timedelta(minutes=6)
    elif reason == "transferred":
        db.query(Device).one().user_id = 2
    else:
        db.query(PlantDrynessAlert).one().resolved_at = now
    db.commit()

    with httpx.Client(transport=httpx.MockTransport(lambda request: pytest.fail("must not send to Expo"))) as client:
        assert send_pending_dryness_alerts(db, client, now) == 0


@pytest.mark.parametrize(("readings", "metric", "direction", "seconds", "threshold"), [
    ({"soil_moisture": 75}, "soil_moisture", "above", 86400, 70),
    ({"air_temp": 36}, "air_temp", "above", 1800, 35),
    ({"air_humidity": 10}, "air_humidity", "below", 7200, 20),
    ({"soil_temp": 10, "soil_temp_simulated": False}, "soil_temp", "below", 7200, 12),
    ({"light_lux": 400}, "light_lux", "below", 14400, 500),
    ({"light_lux": 32000}, "light_lux", "above", 1800, 30000),
])
def test_continuous_environment_alerts(monitor, readings, metric, direction, seconds, threshold):
    report(monitor, 0, 45)
    client = own_pot(monitor)
    url = "/api/devices/dryness-report"
    for elapsed in range(300, seconds + 300, 300):
        report(monitor, elapsed, 45, readings=readings)
    entry = next(rule for rule in client.get(url).json()["pots"][0]["environment"] if rule["metric"] == metric)
    assert entry["status"] == "observing" and entry["elapsed_seconds"] == seconds - 300
    assert not client.get(url).json()["environment_events"]
    report(monitor, seconds + 300, 45, readings=readings)
    report(monitor, seconds + 600, 45, readings=readings)
    event, = client.get(url).json()["environment_events"]
    assert (event["metric"], event["direction"], event["threshold"], event["duration_seconds"]) == (
        metric, direction, threshold, seconds,
    )
    assert event["resolved_at"] is None
    report(monitor, seconds + 900, 45, readings={"soil_temp_simulated": False})
    assert client.get(url).json()["environment_events"][0]["resolved_at"] is not None


def test_environment_ignores_night_low_light_and_simulated_values(monitor):
    client, _, _ = monitor
    report(monitor, 0, 45)
    own_pot(monitor)
    for seconds in range(8 * 3600, 12 * 3600 + 300, 300):
        report(monitor, seconds, 95, simulated=True, readings={"light_lux": 0, "soil_temp": -8})
    result = client.get("/api/devices/dryness-report").json()
    assert result["environment_events"] == []
    assert {rule["metric"]: rule["status"] for rule in result["pots"][0]["environment"]} == {
        "soil_moisture": "unavailable", "soil_temp": "unavailable", "air_temp": "normal",
        "air_humidity": "normal", "light_lux": "normal",
    }


def test_environment_push_reaches_only_current_owner_once(queued_push):
    db, token, now = queued_push
    event = db.query(PlantDrynessAlert).one()
    event.metric, event.direction, event.duration_seconds, event.threshold = "air_temp", "above", 1800, 35
    device = db.query(Device).one()
    device.dryness_state = {}
    device.environment_state = {"air_temp": {"event_id": event.id}}
    db.commit()
    requests = []

    def expo(request):
        requests.append(json.loads(request.content))
        return httpx.Response(200, json={"data": {"status": "ok"}})

    with httpx.Client(transport=httpx.MockTransport(expo)) as client:
        assert send_pending_dryness_alerts(db, client, now) == 1
        assert send_pending_dryness_alerts(db, client, now + timedelta(seconds=30)) == 0
    payload, = requests
    assert payload["to"] == token
    assert payload["data"] == {"type": "plant_environment", "alert_id": event.id}
    assert "空气温度" in payload["title"] and "30 分钟高于 35℃" in payload["body"]


def test_environment_progress_resets_on_gaps_and_threshold_changes(monitor):
    report(monitor, 0, 45)
    client = own_pot(monitor)
    hot = {"air_temp": 37}
    for seconds in (300, 600, 1200):
        report(monitor, seconds, 45, readings=hot)

    def air_temp_rule():
        pot, = client.get("/api/devices/dryness-report").json()["pots"]
        return next(sensor for sensor in pot["environment"] if sensor["metric"] == "air_temp")

    assert air_temp_rule()["elapsed_seconds"] == 0
    report(monitor, 1500, 45, readings=hot)
    assert air_temp_rule()["elapsed_seconds"] == 300
    assert client.put("/api/admin/devices/FG-ALERT-01", json={"thresholds": {"airTempMax": 39}}).status_code == 200
    report(monitor, 1800, 45, readings=hot)
    assert air_temp_rule()["status"] == "normal" and air_temp_rule()["maximum"] == 39


def test_live_readings_reach_only_the_bound_account(monitor, monkeypatch):
    from app.api.endpoints import websocket
    from app.core.security import create_access_token
    from starlette.websockets import WebSocketDisconnect

    client, _, _ = monitor
    client.app.include_router(websocket.router)
    db_dependency = client.app.dependency_overrides[devices.get_db]
    monkeypatch.setattr(websocket, "SessionLocal", lambda: next(db_dependency()), raising=False)

    report(monitor, 0, 45)
    with next(db_dependency()) as db:
        db.add_all([
            User(id=1, username="123", email="owner@example.test", password_hash="test"),
            User(id=123, username="other", email="other@example.test", password_hash="test"),
            Device(code="FG-OTHER-01", name="其他花盆", user_id=123),
        ])
        db.query(Device).filter_by(code="FG-ALERT-01").one().user_id = 1
        db.commit()

    path = "/ws/device-readings"
    owner_token = create_access_token({"sub": "123"})
    other_token = create_access_token({"sub": "other"})
    with client.websocket_connect(path) as rejected:
        rejected.send_text("invalid-token")
        with pytest.raises(WebSocketDisconnect) as denied:
            rejected.receive_text()
        assert denied.value.code == 1008

    with client.websocket_connect(path) as owner, client.websocket_connect(path) as other:
        owner.send_text(owner_token)
        other.send_text(other_token)
        assert owner.receive_json() == {"type": "ready"}
        assert other.receive_json() == {"type": "ready"}
        report(monitor, 10, 18)
        response = client.post("/api/devices/FG-OTHER-01/readings", json={"soil_moisture": 65})
        assert response.status_code == 201
        assert other.receive_json() == {"type": "device_reading", "code": "FG-OTHER-01"}
        assert owner.receive_json() == {"type": "device_reading", "code": "FG-ALERT-01"}
        headers = {"Authorization": f"Bearer {owner_token}"}
        result = client.get("/api/devices?mine=true", headers=headers)
        assert [item["code"] for item in result.json()] == ["FG-ALERT-01"]
        assert result.json()[0]["latest"]["soil_moisture"] == 18
        assert client.get("/api/devices?mine=true").status_code == 401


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


def test_opposite_breach_is_recorded_while_an_alert_is_held(monitor):
    """已有一条偏干告警时，读数冲到上限以上必须记新的偏高告警，而不是只把旧行关掉。"""
    client, _, _ = monitor
    report(monitor, 0, 45)
    assert client.put("/api/admin/devices/FG-ALERT-01", json={"thresholds": {"durationSeconds": 0}}).status_code == 200
    report(monitor, 10, 15)
    dry, = alerts(monitor)
    assert dry["direction"] == "below"
    report(monitor, 20, 75)
    above, resolved_dry = alerts(monitor)
    assert resolved_dry["id"] == dry["id"] and resolved_dry["resolved_at"] is not None
    assert above["direction"] == "above" and above["resolved_at"] is None
    assert above["threshold"] == 70


def test_hysteresis_holds_on_the_above_side(monitor):
    """偏高告警的恢复同样要越过余量：70 的上限，69 仍在告警，68 才算恢复。"""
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


def test_hysteresis_margin_floor_uses_one_unit_on_a_narrow_band(monitor):
    """窄区间时区间宽度的 5% 不足 1，回差要取 1：30 的上限，29.5 仍告警，28.9 才恢复。"""
    client, _, _ = monitor
    report(monitor, 0, 45)
    response = client.put(
        "/api/admin/devices/FG-ALERT-01",
        json={"thresholds": {"durationSeconds": 0, "tempMin": 12, "tempMax": 30}},
    )
    assert response.status_code == 200
    report(monitor, 10, 45, readings={"soil_temp": 31, "soil_temp_simulated": False})
    first, = alerts(monitor)
    assert first["metric"] == "soil_temp" and first["direction"] == "above"
    report(monitor, 20, 45, readings={"soil_temp": 29.5, "soil_temp_simulated": False})
    still_open, = alerts(monitor)
    assert still_open["id"] == first["id"] and still_open["resolved_at"] is None
    report(monitor, 30, 45, readings={"soil_temp": 28.9, "soil_temp_simulated": False})
    recovered, = alerts(monitor)
    assert recovered["resolved_at"] is not None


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


def test_cooldown_tolerates_corrupt_bookkeeping():
    """记账数据脏了只能当作「没有记录」，不能把设备上报接口打成 500。"""
    device = Device(code="FG-ALERT-01")
    row = DeviceAlert(metric="soil_moisture", direction="below", level="danger")
    now = datetime(2026, 12, 4, 4)
    corrupt = {"soil_moisture:below": "2026-12-04T03:50:00"}
    assert devices._push_blocked_by_cooldown(device, row, corrupt, now) is False
    assert devices._push_blocked_by_cooldown(device, row, {"soil_moisture:below": {"level": "danger"}}, now) is False
    assert devices._push_blocked_by_cooldown(
        device, row, {"soil_moisture:below": {"at": "not-a-date", "level": "danger"}}, now,
    ) is False
    # 带时区的记账值按 UTC 归一：03:55+08:00 就是前一天 19:55Z，距 20:00Z（=04:00+08:00）只有 5 分钟。
    aware = {"soil_moisture:below": {"at": "2026-12-04T03:55:00+08:00", "level": "danger"}}
    assert devices._push_blocked_by_cooldown(device, row, aware, datetime(2026, 12, 3, 20)) is True
    # 归一后仍然是可比较的时间戳：8 小时后已经出了窗口，不能再静默。
    assert devices._push_blocked_by_cooldown(device, row, aware, datetime(2026, 12, 4, 4)) is False
    # 未来时间戳按原值比较，elapsed 为负同样算窗口内，静默期相应延长：少推，但不抛异常。
    future = {"soil_moisture:below": {"at": "2026-12-04T05:00:00", "level": "danger"}}
    assert devices._push_blocked_by_cooldown(device, row, future, now) is True


def test_downgrade_does_not_pierce_the_cooldown():
    """只有升级才穿透：已按 danger 记过账，同窗口内的 warn 仍然要静默。"""
    device = Device(code="FG-ALERT-01")
    row = DeviceAlert(metric="air_temp", direction="above", level="warn")
    pushed_at = {"air_temp:above": {"at": datetime(2026, 12, 4, 4).isoformat(), "level": "danger"}}
    assert devices._push_blocked_by_cooldown(device, row, pushed_at, datetime(2026, 12, 4, 4, 5)) is True


def test_non_dict_bookkeeping_does_not_break_the_reading_upload(monitor, monkeypatch):
    """记账字段被写成非 dict（历史脏数据）时只能当作没有记录，不能把上报接口打成 500。"""
    from app.services import connection_manager as manager_module

    client, _, _ = monitor
    report(monitor, 0, 45)
    own_pot(monitor)
    assert client.put("/api/admin/devices/FG-ALERT-01", json={"thresholds": {"durationSeconds": 0}}).status_code == 200
    with next(client.app.dependency_overrides[devices.get_db]()) as db:
        device = db.query(Device).filter_by(code="FG-ALERT-01").one()
        device.alert_pushed_at = ["broken"]
        db.commit()
    calls = []

    async def fake_push(user_id, data):
        calls.append(data)
        return True

    monkeypatch.setattr(manager_module.connection_manager, "push_notification", fake_push)
    monitor[1].current = monitor[2] + timedelta(seconds=10)
    response = client.post("/api/devices/FG-ALERT-01/readings", json={
        "soil_moisture": 15, "soil_moisture_simulated": False, "air_temp": 24, "air_humidity": 45,
        "soil_temp": 20, "light_lux": 1000,
    })
    assert response.status_code == 201
    assert len(calls) == 1
    assert alerts(monitor)[0]["metric"] == "soil_moisture"


def test_expo_fallback_survives_a_broken_push_channel(monitor, monkeypatch):
    """WebSocket 推送抛异常时必须继续走 Expo，否则后台/锁屏彻底收不到。"""
    from app.services import connection_manager as manager_module

    client, _, _ = monitor
    report(monitor, 0, 45)
    client = own_pot(monitor)
    assert client.put("/api/admin/devices/FG-ALERT-01", json={"thresholds": {"durationSeconds": 0}}).status_code == 200
    with next(client.app.dependency_overrides[devices.get_db]()) as db:
        db.add(User(id=1, username="ember", email="ember@example.com", password_hash="x",
                    expo_push_token="ExpoPushToken[owner]"))
        db.commit()
    sent = []

    async def broken(user_id, data):
        raise RuntimeError("push channel down")

    async def fake_expo(token, payload):
        sent.append((token, payload["data"]))
        return True

    monkeypatch.setattr(manager_module.connection_manager, "push_notification", broken)
    monkeypatch.setattr(devices, "_send_expo_alert", fake_expo)
    report(monitor, 10, 15)
    assert len(sent) == 1
    assert sent[0][0] == "ExpoPushToken[owner]"
    with next(client.app.dependency_overrides[devices.get_db]()) as db:
        device = db.query(Device).filter_by(code="FG-ALERT-01").one()
        entry = device.alert_pushed_at["soil_moisture:below"]
        assert entry["level"] == "danger"
        assert datetime.fromisoformat(entry["at"]) == monitor[2] + timedelta(seconds=10)


def test_device_alert_reaches_push_socket_while_chat_is_open(monitor, monkeypatch):
    from app.api.endpoints import websocket
    from app.services.connection_manager import ConnectionManager

    client, _, _ = monitor
    manager = ConnectionManager()
    monkeypatch.setattr(websocket, "connection_manager", manager)
    monkeypatch.setattr(devices, "connection_manager", manager)
    monkeypatch.setattr(websocket, "verify_token", lambda _: {"user_id": 1, "username": "owner"})
    client.app.include_router(websocket.router)
    report(monitor, 0, 45)
    own_pot(monitor)

    with client.websocket_connect("/ws/push?token=test") as push:
        assert push.receive_json()["type"] == "connected"
        with client.websocket_connect("/ws/ai/chat?token=test") as chat:
            chat.send_json({"type": "heartbeat", "action": "ping"})
            assert chat.receive_json()["action"] == "pong"
            assert client.post("/api/device-alerts", json=MANUAL_ALERT).status_code == 201
            assert push.receive_json()["data"]["title"] == MANUAL_ALERT["title"]


def test_old_push_socket_cleanup_preserves_replacement():
    import asyncio
    from unittest.mock import AsyncMock

    from app.services.connection_manager import ConnectionManager

    async def run():
        manager = ConnectionManager()
        old = AsyncMock()
        replacement = AsyncMock()
        await manager.connect_ws(1, old)
        await manager.connect_ws(1, replacement)
        await manager.disconnect_ws(1, old)
        assert await manager.push_notification(1, {"data": {"title": "告警"}})
        replacement.send_json.assert_awaited_once()

    asyncio.run(run())


