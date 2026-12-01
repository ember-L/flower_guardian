"""管理后台二维码接口测试：鉴权、单张 PNG、批量贴纸去重/escape/上限。

fixture 仿 test_device_claim.py：用 SessionLocal 建唯一 admin / 普通用户和两个
Device（一个正常花盆名含 < >，一个名称含 <script>），teardown 按编号清理
DeviceAlert / SensorReading / Device / User。
"""
import sys
import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.main import app
from app.core.config import settings
from app.core.database import SessionLocal
from app.core.device_qr import build_qr_payload
from app.core.security import create_access_token
from app.models.device import Device, DeviceAlert, SensorReading
from app.models.user import User

client = TestClient(app)

SHEET_CODES_LIMIT = 50
INVALID_DETAIL = "设备编号格式不正确"


@pytest.fixture()
def ctx():
    db = SessionLocal()
    suffix = uuid.uuid4().hex[:8].upper()
    code = f"FG-QR-{suffix}"
    script_code = f"FG-XS-{suffix}"
    admin = User(
        username=f"qr_admin_{suffix}",
        email=f"qr_admin_{suffix}@test.local",
        password_hash="x",
        role="admin",
    )
    normal = User(
        username=f"qr_user_{suffix}",
        email=f"qr_user_{suffix}@test.local",
        password_hash="x",
    )
    db.add_all([admin, normal])
    db.commit()
    db.refresh(admin)
    db.refresh(normal)

    db.add_all([
        Device(code=code, name="客厅花盆", plant_name="客厅<绿萝>", plant_style="pothos"),
        Device(
            code=script_code,
            name="异常名称花盆",
            plant_name='<script>alert("x")</script>',
            plant_style="fig",
        ),
    ])
    db.commit()

    data = SimpleNamespace(
        db=db,
        code=code,
        script_code=script_code,
        admin=admin,
        normal=normal,
        token=create_access_token({"sub": normal.username}),
        admin_token=create_access_token({"sub": admin.username}),
    )
    yield data

    db.rollback()
    codes = [code, script_code]
    device_ids = [row.id for row in db.query(Device).filter(Device.code.in_(codes)).all()]
    if device_ids:
        db.query(DeviceAlert).filter(DeviceAlert.device_id.in_(device_ids)).delete(
            synchronize_session=False
        )
    db.query(SensorReading).filter(SensorReading.device_code.in_(codes)).delete(
        synchronize_session=False
    )
    db.query(Device).filter(Device.code.in_(codes)).delete(synchronize_session=False)
    db.query(User).filter(User.id.in_([normal.id, admin.id])).delete(synchronize_session=False)
    db.commit()
    db.close()


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def get_qr(code, headers=None):
    return client.get(f"/api/admin/devices/{code}/qr", headers=headers)


def post_sheet(codes, headers=None):
    return client.post("/api/admin/qr-sheet", json={"codes": codes}, headers=headers)


# ── 鉴权 ──────────────────────────────────────────────────────────────────

def test_endpoints_require_authentication(ctx):
    assert get_qr(ctx.code).status_code == 401
    assert post_sheet([ctx.code]).status_code == 401


def test_endpoints_reject_normal_user(ctx):
    single = get_qr(ctx.code, auth(ctx.token))
    assert single.status_code == 403
    assert single.json()["detail"] == "Admin access required"

    sheet = post_sheet([ctx.code], auth(ctx.token))
    assert sheet.status_code == 403
    assert sheet.json()["detail"] == "Admin access required"


# ── 单张二维码 ────────────────────────────────────────────────────────────

def test_single_qr_returns_payload_png_and_plant_info(ctx):
    response = get_qr(ctx.code.lower(), auth(ctx.admin_token))
    assert response.status_code == 200, response.text
    body = response.json()

    assert body["code"] == ctx.code
    assert body["payload"] == build_qr_payload(ctx.code)
    assert body["png_data_uri"].startswith("data:image/png;base64,")
    assert len(body["png_data_uri"]) > len("data:image/png;base64,")
    assert body["plant_name"] == "客厅<绿萝>"
    assert body["plant_style"] == "pothos"
    assert settings.SECRET_KEY not in response.text


def test_single_qr_unknown_but_valid_code_returns_nulls(ctx):
    unknown = "FG-NOT-EXIST-999"
    response = get_qr(unknown, auth(ctx.admin_token))
    assert response.status_code == 200, response.text
    body = response.json()

    assert body["code"] == unknown
    assert body["payload"] == build_qr_payload(unknown)
    assert body["png_data_uri"].startswith("data:image/png;base64,")
    assert body["plant_name"] is None
    assert body["plant_style"] is None


@pytest.mark.parametrize("bad_code", ["bad code!", "AB", "中文编号"])
def test_single_qr_invalid_code_returns_400(ctx, bad_code):
    response = get_qr(bad_code, auth(ctx.admin_token))
    assert response.status_code == 400, response.text
    assert INVALID_DETAIL in response.json()["detail"]
    assert settings.SECRET_KEY not in response.text


# ── 批量贴纸 ──────────────────────────────────────────────────────────────

def test_sheet_dedupes_in_first_seen_order(ctx):
    response = post_sheet([ctx.code, ctx.code.lower(), ctx.code], auth(ctx.admin_token))
    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("text/html")
    disposition = response.headers["content-disposition"]
    assert "inline" in disposition
    assert 'filename="pot-qr-sheet.html"' in disposition

    text = response.text
    assert text.count('class="sticker cut-line"') == 1
    assert ctx.code in text
    assert "护花使者花盆二维码" in text
    assert settings.SECRET_KEY not in text


def test_sheet_preserves_input_order_for_distinct_codes(ctx):
    response = post_sheet([ctx.script_code.lower(), ctx.code], auth(ctx.admin_token))
    assert response.status_code == 200, response.text
    text = response.text
    assert text.count('class="sticker cut-line"') == 2
    assert text.index(f'class="device-code">{ctx.script_code}') < text.index(
        f'class="device-code">{ctx.code}'
    )


def test_sheet_escapes_script_in_plant_name(ctx):
    response = post_sheet([ctx.script_code], auth(ctx.admin_token))
    assert response.status_code == 200, response.text
    text = response.text
    assert "&lt;script&gt;" in text
    assert "<script>" not in text


def test_sheet_invalid_code_reports_position(ctx):
    response = post_sheet([ctx.code, "bad code!"], auth(ctx.admin_token))
    assert response.status_code == 400, response.text
    detail = response.json()["detail"]
    assert INVALID_DETAIL in detail
    assert "第 2 个" in detail


@pytest.mark.parametrize("codes", [[], ["FG-QR-001"] * (SHEET_CODES_LIMIT + 1)])
def test_sheet_rejects_empty_and_too_many_codes(ctx, codes):
    response = post_sheet(codes, auth(ctx.admin_token))
    assert response.status_code == 422, response.text


# ── 审计日志 ──────────────────────────────────────────────────────────────

def test_audit_log_records_admin_action_without_token(ctx, caplog):
    with caplog.at_level("INFO", logger="app.api.endpoints.admin_qr"):
        assert get_qr(ctx.code, auth(ctx.admin_token)).status_code == 200
        assert post_sheet([ctx.code], auth(ctx.admin_token)).status_code == 200

    messages = "\n".join(record.getMessage() for record in caplog.records)
    assert "qr.single" in messages
    assert "qr.sheet" in messages
    assert f"admin_id={ctx.admin.id}" in messages
    assert ctx.admin_token not in messages
