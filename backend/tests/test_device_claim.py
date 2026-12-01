import sys
import uuid
from pathlib import Path
from datetime import datetime
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.main import app
from app.core.database import SessionLocal
from app.core.device_qr import build_qr_payload
from app.core.security import create_access_token
from app.models.device import Device, DeviceAlert, SensorReading
from app.models.plant import UserPlant
from app.models.user import User

client = TestClient(app)


@pytest.fixture()
def ctx():
    db = SessionLocal()
    suffix = uuid.uuid4().hex[:8].upper()
    code = f"FG-TEST-{suffix}"
    u1 = User(username=f"qr_u1_{suffix}", email=f"qr_u1_{suffix}@test.local", password_hash="x")
    u2 = User(username=f"qr_u2_{suffix}", email=f"qr_u2_{suffix}@test.local", password_hash="x")
    admin = User(
        username=f"qr_admin_{suffix}",
        email=f"qr_admin_{suffix}@test.local",
        password_hash="x",
        role="admin",
    )
    db.add_all([u1, u2, admin])
    db.commit()
    db.refresh(u1)
    db.refresh(u2)
    db.refresh(admin)
    data = SimpleNamespace(
        db=db, code=code, u1=u1, u2=u2, admin=admin,
        t1=create_access_token({"sub": u1.username}),
        t2=create_access_token({"sub": u2.username}),
        ta=create_access_token({"sub": admin.username}),
    )
    yield data
    db.rollback()
    db.query(UserPlant).filter(UserPlant.user_id.in_([u1.id, u2.id])).delete(synchronize_session=False)
    db.query(SensorReading).filter(SensorReading.device_code == code).delete()
    # 上报读数会生成光照缺失等告警，先删告警再删设备，否则外键阻止清理
    device = db.query(Device).filter(Device.code == code).first()
    if device is not None:
        db.query(DeviceAlert).filter(DeviceAlert.device_id == device.id).delete(synchronize_session=False)
    db.query(Device).filter(Device.code == code).delete()
    db.query(User).filter(User.id.in_([u1.id, u2.id, admin.id])).delete()
    db.commit()
    db.close()


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_claim_creates_unbound_pot(ctx):
    response = client.post("/api/devices/claim", json={"code": ctx.code.lower()}, headers=auth(ctx.t1))
    assert response.status_code == 200
    body = response.json()
    assert body["claimed"] is True
    assert body["device"]["code"] == ctx.code
    assert body["device"]["name"] == f"花盆 {ctx.code}"
    assert body["device"]["last_seen"] is None
    assert body["device"]["online"] is False
    assert body["device"]["has_plant"] is False


def test_claim_is_idempotent(ctx):
    first = client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t1))
    second = client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t1))
    assert first.status_code == 200 and second.status_code == 200
    assert second.json()["claimed"] is False
    assert ctx.db.query(Device).filter(Device.code == ctx.code).count() == 1


def test_claim_rejects_other_user_and_bad_signature(ctx):
    assert client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t1)).status_code == 200
    other = client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t2))
    assert other.status_code == 403
    assert "其他账号" in other.json()["detail"]

    bad = client.post("/api/devices/claim", json={"code": ctx.code, "sig": "deadbeef"}, headers=auth(ctx.t1))
    assert bad.status_code == 400


def test_claim_accepts_manual_code_and_get_hides_other_user(ctx):
    manual = client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t1))
    assert manual.status_code == 200

    own = client.get(f"/api/devices/{ctx.code}", headers=auth(ctx.t1))
    assert own.status_code == 200 and own.json()["code"] == ctx.code

    other = client.get(f"/api/devices/{ctx.code}", headers=auth(ctx.t2))
    assert other.status_code == 403

    missing = client.get("/api/devices/FG-NOT-EXIST", headers=auth(ctx.t1))
    assert missing.status_code == 404


def test_qr_payload_matches_builder(ctx):
    client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t1))
    response = client.get(f"/api/devices/{ctx.code}/qr", headers=auth(ctx.t1))
    assert response.status_code == 200
    assert response.json()["payload"] == build_qr_payload(ctx.code)


def test_claim_binds_existing_unbound_device(ctx):
    """已存在但未绑定的设备（硬件先上报建档）应被原子绑定，且不改动 id/last_seen。"""
    seeded_at = datetime(2020, 1, 1, 0, 0, 0)
    existing = Device(
        code=ctx.code,
        name="硬件",
        plant_name="",
        user_id=None,
        last_seen=seeded_at,
    )
    ctx.db.add(existing)
    ctx.db.commit()
    ctx.db.refresh(existing)
    device_id = existing.id

    response = client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t1))
    assert response.status_code == 200
    body = response.json()
    assert body["claimed"] is True
    assert body["device"]["code"] == ctx.code
    assert body["device"]["name"] == "硬件"
    assert body["device"]["last_seen"].startswith("2020-01-01T00:00:00")
    assert body["device"]["online"] is False

    ctx.db.expire_all()
    stored = ctx.db.query(Device).filter(Device.code == ctx.code).one()
    assert stored.id == device_id
    assert stored.user_id == ctx.u1.id
    assert stored.name == "硬件"
    assert stored.last_seen == seeded_at


def test_claim_rejects_invalid_code(ctx):
    response = client.post("/api/devices/claim", json={"code": "bad code!"}, headers=auth(ctx.t1))
    assert response.status_code == 400
    assert response.json()["detail"] == "设备编号格式不正确"
    assert ctx.db.query(Device).filter(Device.code == ctx.code).count() == 0


def test_pot_creates_then_updates_single_user_plant(ctx):
    client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t1))
    first = client.post(
        f"/api/devices/{ctx.code}/pot",
        json={"name": "窗台绿萝", "location": "阳台", "plant_name": "绿萝", "plant_style": "pothos"},
        headers=auth(ctx.t1),
    )
    assert first.status_code == 200
    assert first.json()["device"]["plant_name"] == "绿萝"
    assert first.json()["device"]["plant_style"] == "pothos"
    assert first.json()["plant"]["device_code"] == ctx.code
    assert first.json()["plant"]["acquired_from"] == "device"

    second = client.post(
        f"/api/devices/{ctx.code}/pot",
        json={"name": "窗台龟背竹", "location": "客厅", "plant_name": "龟背竹", "plant_style": "fig"},
        headers=auth(ctx.t1),
    )
    assert second.status_code == 200
    plants = ctx.db.query(UserPlant).filter(UserPlant.device_code == ctx.code).all()
    assert len(plants) == 1 and plants[0].plant_name == "龟背竹"


def test_empty_plant_name_deletes_only_linked_plant(ctx):
    client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t1))
    client.post(
        f"/api/devices/{ctx.code}/pot",
        json={"name": "窗台", "location": "阳台", "plant_name": "绿萝", "plant_style": "pothos"},
        headers=auth(ctx.t1),
    )
    empty = client.post(
        f"/api/devices/{ctx.code}/pot",
        json={"name": "窗台", "location": "阳台", "plant_name": "", "plant_style": None},
        headers=auth(ctx.t1),
    )
    assert empty.status_code == 200
    assert empty.json()["plant"] is None
    assert empty.json()["device"]["has_plant"] is False
    assert ctx.db.query(UserPlant).filter(UserPlant.device_code == ctx.code).count() == 0


def test_unbind_keeps_plant_and_readings(ctx):
    client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t1))
    client.post(
        f"/api/devices/{ctx.code}/pot",
        json={"name": "窗台", "location": "阳台", "plant_name": "绿萝", "plant_style": "pothos"},
        headers=auth(ctx.t1),
    )
    client.post(f"/api/devices/{ctx.code}/readings", json={"soil_moisture": 42, "soil_temp": 21})
    response = client.delete(f"/api/devices/{ctx.code}/bind", headers=auth(ctx.t1))
    assert response.status_code == 200
    plant = ctx.db.query(UserPlant).filter(UserPlant.plant_name == "绿萝", UserPlant.user_id == ctx.u1.id).first()
    assert plant is not None and plant.device_code is None
    device = ctx.db.query(Device).filter(Device.code == ctx.code).first()
    assert device.user_id is None
    # 解绑只保留设备名，植物名/样式/位置（隐私）都要清空
    assert device.plant_name == ""
    assert device.plant_style is None
    assert device.location == ""
    assert device.name == "窗台"
    assert ctx.db.query(SensorReading).filter(SensorReading.device_code == ctx.code).count() == 1


def test_list_includes_new_fields(ctx):
    client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t1))
    response = client.get("/api/devices", headers=auth(ctx.t1))
    item = next(d for d in response.json() if d["code"] == ctx.code)
    assert item["online"] is False
    assert item["has_plant"] is False
    assert item["plant_style"] is None


def test_list_excludes_unclaimed_devices(ctx):
    """未认领的硬件不出现在登录用户的列表里，否则后台批量出码后首页会被空盆刷屏。"""
    unclaimed = f"{ctx.code}-U"
    ctx.db.add(Device(code=unclaimed, name="未认领", plant_name=""))
    ctx.db.commit()
    try:
        listing = client.get("/api/devices", headers=auth(ctx.t1))
        assert listing.status_code == 200
        assert all(item["code"] != unclaimed for item in listing.json())

        # 未登录的调试口径保持不变：仍能看到全部设备
        anonymous = client.get("/api/devices")
        assert anonymous.status_code == 200
        assert any(item["code"] == unclaimed for item in anonymous.json())
    finally:
        # 测试库是真实 PostgreSQL，committed 的行不会被 ctx 回滚，必须自己清理
        device = ctx.db.query(Device).filter(Device.code == unclaimed).first()
        if device is not None:
            ctx.db.query(DeviceAlert).filter(DeviceAlert.device_id == device.id).delete(
                synchronize_session=False
            )
            ctx.db.query(Device).filter(Device.id == device.id).delete()
        ctx.db.commit()


def test_dirty_plant_style_is_normalized(ctx):
    """历史库里的非法样式不能触发 Pydantic 500，列表与详情都应归一为 null。"""
    ctx.db.add(Device(
        code=ctx.code,
        name="脏数据花盆",
        plant_name="",
        user_id=ctx.u1.id,
        plant_style="alien",
    ))
    ctx.db.commit()

    listing = client.get("/api/devices", headers=auth(ctx.t1))
    assert listing.status_code == 200
    item = next(d for d in listing.json() if d["code"] == ctx.code)
    assert item["plant_style"] is None

    detail = client.get(f"/api/devices/{ctx.code}", headers=auth(ctx.t1))
    assert detail.status_code == 200
    assert detail.json()["plant_style"] is None

def test_pot_rejects_other_users_linked_plant(ctx):
    """同 device_code 的植物属于别人（脏数据）时必须 409，且不改自己的设备。"""
    device = Device(code=ctx.code, name="盆", plant_name="", user_id=ctx.u1.id)
    other = UserPlant(
        user_id=ctx.u2.id,
        device_code=ctx.code,
        plant_name="别人的绿萝",
        acquired_from="manual",
    )
    ctx.db.add_all([device, other])
    ctx.db.commit()

    response = client.post(
        f"/api/devices/{ctx.code}/pot",
        json={"plant_name": "我的龟背竹", "plant_style": "fig"},
        headers=auth(ctx.t1),
    )
    assert response.status_code == 409
    assert "其他植物" in response.json()["detail"]

    ctx.db.expire_all()
    row = ctx.db.query(UserPlant).filter(UserPlant.device_code == ctx.code).one()
    assert row.user_id == ctx.u2.id
    assert row.plant_name == "别人的绿萝"
    saved = ctx.db.query(Device).filter(Device.code == ctx.code).one()
    assert saved.plant_name == ""
    assert saved.name == "盆"


def test_pot_accepts_max_api_lengths(ctx):
    """API 上限（name 64 / plant_name 100 / location 64）必须能真正落库。

    历史 PG 列宽是 devices.plant_name=64、user_plants.nickname/location=50，
    超长写入会 StringDataRightTruncation → 500，所以这里既验 200 回读，
    也验越界值在 Pydantic 层被 422 拦下（不能落库后半途报 500）。
    """
    client.post("/api/devices/claim", json={"code": ctx.code}, headers=auth(ctx.t1))
    name = "N" * 64
    plant_name = "P" * 100
    location = "L" * 64

    response = client.post(
        f"/api/devices/{ctx.code}/pot",
        json={"name": name, "location": location, "plant_name": plant_name, "plant_style": "pothos"},
        headers=auth(ctx.t1),
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["device"]["name"] == name
    assert body["device"]["plant_name"] == plant_name
    assert body["device"]["location"] == location
    assert body["plant"]["nickname"] == name
    assert body["plant"]["plant_name"] == plant_name
    assert body["plant"]["location"] == location

    ctx.db.expire_all()
    device = ctx.db.query(Device).filter(Device.code == ctx.code).one()
    plant = ctx.db.query(UserPlant).filter(UserPlant.device_code == ctx.code).one()
    assert (device.name, device.plant_name, device.location) == (name, plant_name, location)
    assert (plant.nickname, plant.plant_name, plant.location) == (name, plant_name, location)

    # 越界一位：必须是 422 校验失败，绝不能写库后抛 500
    long_name = client.post(
        f"/api/devices/{ctx.code}/pot",
        json={"name": "N" * 65, "plant_name": "绿萝"},
        headers=auth(ctx.t1),
    )
    assert long_name.status_code == 422, long_name.text
    long_plant = client.post(
        f"/api/devices/{ctx.code}/pot",
        json={"plant_name": "P" * 101},
        headers=auth(ctx.t1),
    )
    assert long_plant.status_code == 422, long_plant.text

    # 被 422 拒绝的请求不应产生半写
    ctx.db.expire_all()
    assert ctx.db.query(Device).filter(Device.code == ctx.code).one().plant_name == plant_name


def test_reading_with_lowercase_code_uses_uppercase_device(ctx):
    """小写编号上报读数：只能有一行大写 Device，读数也记在大写编号上。"""
    lower = ctx.code.lower()
    response = client.post(
        f"/api/devices/{lower}/readings",
        json={"soil_moisture": 40, "soil_temp": 21},
    )
    assert response.status_code == 201, response.text
    assert response.json()["device_code"] == ctx.code

    ctx.db.expire_all()
    assert ctx.db.query(Device).filter(Device.code == ctx.code).count() == 1
    assert ctx.db.query(Device).filter(Device.code == lower).count() == 0
    assert ctx.db.query(SensorReading).filter(SensorReading.device_code == ctx.code).count() == 1
    assert ctx.db.query(SensorReading).filter(SensorReading.device_code == lower).count() == 0


def test_bind_with_lowercase_code_binds_uppercase_device(ctx):
    """旧 /bind 用小写编号也必须命中大写那一行，不能 404 或建出重复档案。"""
    ctx.db.add(Device(code=ctx.code, name="硬件", plant_name="", user_id=None))
    ctx.db.commit()
    lower = ctx.code.lower()

    response = client.post(
        f"/api/devices/{lower}/bind",
        json={"plant_name": "绿萝", "location": "阳台"},
        headers=auth(ctx.t1),
    )
    assert response.status_code == 200, response.text
    assert response.json()["code"] == ctx.code

    ctx.db.expire_all()
    stored = ctx.db.query(Device).filter(Device.code == ctx.code).one()
    assert stored.user_id == ctx.u1.id
    assert stored.plant_name == "绿萝"
    assert ctx.db.query(Device).filter(Device.code == lower).count() == 0


def test_reading_and_bind_reject_invalid_code(ctx):
    """非法编号统一 400，而不是查询落空/建出脏档案。"""
    reading = client.post("/api/devices/AB!/readings", json={"soil_moisture": 40})
    assert reading.status_code == 400
    assert reading.json()["detail"] == "设备编号格式不正确"

    bind = client.post("/api/devices/AB!/bind", json={}, headers=auth(ctx.t1))
    assert bind.status_code == 400
    assert bind.json()["detail"] == "设备编号格式不正确"


def test_admin_create_normalizes_code(ctx):
    """管理员建档同样规范化编号：小写入库为大写，非法编号 400。"""
    lower = ctx.code.lower()
    response = client.post("/api/admin/devices", json={"code": lower}, headers=auth(ctx.ta))
    assert response.status_code == 201, response.text
    assert response.json()["code"] == ctx.code

    ctx.db.expire_all()
    assert ctx.db.query(Device).filter(Device.code == ctx.code).count() == 1
    assert ctx.db.query(Device).filter(Device.code == lower).count() == 0

    bad = client.post("/api/admin/devices", json={"code": "AB!"}, headers=auth(ctx.ta))
    assert bad.status_code == 400
    assert bad.json()["detail"] == "设备编号格式不正确"

