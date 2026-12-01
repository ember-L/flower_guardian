"""admin 固件接口测试：鉴权、manifest 容错、下载完整性与路径穿越。

fixture 用 SessionLocal 建唯一 admin / 普通用户，测试结束删除；
monkeypatch 把 admin_firmware.FIRMWARE_DIR 指向 tmp_path，绝不依赖真实固件。
"""
import hashlib
import json
import sys
import uuid
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.main import app
from app.core.database import SessionLocal
from app.core.security import create_access_token
from app.models.user import User
from app.api.endpoints import admin_firmware

client = TestClient(app)

# 任意但固定的“固件”字节：下载必须逐字节一致
FIRMWARE_BYTES = bytes(range(256)) * 16


@pytest.fixture()
def ctx():
    db = SessionLocal()
    suffix = uuid.uuid4().hex[:8]
    normal = User(
        username=f"fw_user_{suffix}",
        email=f"fw_user_{suffix}@test.local",
        password_hash="x",
    )
    admin = User(
        username=f"fw_admin_{suffix}",
        email=f"fw_admin_{suffix}@test.local",
        password_hash="x",
        role="admin",
    )
    db.add_all([normal, admin])
    db.commit()
    db.refresh(normal)
    db.refresh(admin)
    data = SimpleNamespace(
        db=db,
        normal=normal,
        admin=admin,
        token=create_access_token({"sub": normal.username}),
        admin_token=create_access_token({"sub": admin.username}),
    )
    yield data
    db.rollback()
    db.query(User).filter(User.id.in_([normal.id, admin.id])).delete(synchronize_session=False)
    db.commit()
    db.close()


@pytest.fixture()
def firmware_dir(tmp_path, monkeypatch):
    directory = tmp_path / "firmware_images"
    directory.mkdir()
    monkeypatch.setattr(admin_firmware, "FIRMWARE_DIR", directory)
    return directory


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def firmware_item(data: bytes, version: str = "0.6.0", **overrides) -> dict:
    item = {
        "version": version,
        "file": f"firmware-{version}.bin",
        "size": len(data),
        "sha256": _sha256(data),
        "built_at": "2026-11-30T12:00:00Z",
        "chip": "esp32s3",
        "flash_size": "16MB",
        "notes": "测试固件",
    }
    item.update(overrides)
    return item


def write_manifest(directory: Path, items) -> None:
    (directory / "manifest.json").write_text(
        json.dumps({"items": items}, ensure_ascii=False), encoding="utf-8"
    )


def install_firmware(directory: Path, data: bytes, version: str = "0.6.0", **overrides) -> dict:
    item = firmware_item(data, version, **overrides)
    (directory / item["file"]).write_bytes(data)
    write_manifest(directory, [item])
    return item


def test_list_requires_authentication(firmware_dir):
    response = client.get("/api/admin/firmware")
    assert response.status_code == 401


def test_list_rejects_normal_user_and_allows_admin(ctx, firmware_dir):
    denied = client.get("/api/admin/firmware", headers=auth(ctx.token))
    assert denied.status_code == 403
    assert denied.json()["detail"] == "Admin access required"

    allowed = client.get("/api/admin/firmware", headers=auth(ctx.admin_token))
    assert allowed.status_code == 200
    assert allowed.json() == {"items": []}


def test_missing_manifest_returns_empty_items(ctx, firmware_dir):
    response = client.get("/api/admin/firmware", headers=auth(ctx.admin_token))
    assert response.status_code == 200
    assert response.json() == {"items": []}


def test_corrupt_manifest_returns_empty_items_without_500(ctx, firmware_dir):
    (firmware_dir / "manifest.json").write_text("not json", encoding="utf-8")
    response = client.get("/api/admin/firmware", headers=auth(ctx.admin_token))
    assert response.status_code == 200
    assert response.json() == {"items": []}


def test_invalid_manifest_items_are_skipped(ctx, firmware_dir):
    good = firmware_item(FIRMWARE_BYTES)
    (firmware_dir / good["file"]).write_bytes(FIRMWARE_BYTES)
    bad_sha = firmware_item(FIRMWARE_BYTES, version="0.5.0", sha256="ABC")
    bad_file = firmware_item(FIRMWARE_BYTES, version="0.4.0", file="../../evil.bin")
    bad_size = firmware_item(FIRMWARE_BYTES, version="0.3.0", size=-1)
    write_manifest(firmware_dir, [good, bad_sha, bad_file, bad_size])

    response = client.get("/api/admin/firmware", headers=auth(ctx.admin_token))
    assert response.status_code == 200
    items = response.json()["items"]
    assert [item["version"] for item in items] == ["0.6.0"]
    assert items[0]["file"] == "firmware-0.6.0.bin"
    assert items[0]["size"] == len(FIRMWARE_BYTES)
    assert items[0]["sha256"] == _sha256(FIRMWARE_BYTES)


def test_download_returns_exact_bytes_and_headers(ctx, firmware_dir):
    item = install_firmware(firmware_dir, FIRMWARE_BYTES)

    response = client.get("/api/admin/firmware/0.6.0/download", headers=auth(ctx.admin_token))
    assert response.status_code == 200
    assert response.content == FIRMWARE_BYTES
    assert response.headers["X-Firmware-Sha256"] == item["sha256"]
    assert "no-store" in response.headers["Cache-Control"]
    assert response.headers["content-type"].startswith("application/octet-stream")
    assert item["file"] in response.headers["content-disposition"]


def test_download_unknown_version_returns_404(ctx, firmware_dir):
    install_firmware(firmware_dir, FIRMWARE_BYTES)
    response = client.get("/api/admin/firmware/9.9.9/download", headers=auth(ctx.admin_token))
    assert response.status_code == 404
    assert response.json()["detail"] == "固件版本不存在"


def test_download_rejects_invalid_version_chars(ctx, firmware_dir):
    install_firmware(firmware_dir, FIRMWARE_BYTES)
    response = client.get("/api/admin/firmware/bad%20version!/download", headers=auth(ctx.admin_token))
    assert response.status_code == 404
    assert response.json()["detail"] == "固件版本不存在"


def test_download_rejects_path_traversal(ctx, firmware_dir):
    install_firmware(firmware_dir, FIRMWARE_BYTES)
    for bad in ("..%2F..%2Fetc%2Fpasswd", "%2e%2e%2fmanifest.json", "..%2Ffirmware-0.6.0.bin"):
        response = client.get(f"/api/admin/firmware/{bad}/download", headers=auth(ctx.admin_token))
        assert response.status_code == 404, (bad, response.status_code, response.text)


def test_download_tampered_bin_returns_503(ctx, firmware_dir):
    item = install_firmware(firmware_dir, FIRMWARE_BYTES)
    tampered = bytearray(FIRMWARE_BYTES)
    tampered[0] ^= 0xFF
    (firmware_dir / item["file"]).write_bytes(bytes(tampered))

    response = client.get("/api/admin/firmware/0.6.0/download", headers=auth(ctx.admin_token))
    assert response.status_code == 503
    assert response.json()["detail"] == "固件文件不可用，请重新打包"


def test_download_missing_bin_returns_503(ctx, firmware_dir):
    item = firmware_item(FIRMWARE_BYTES)
    write_manifest(firmware_dir, [item])

    response = client.get("/api/admin/firmware/0.6.0/download", headers=auth(ctx.admin_token))
    assert response.status_code == 503


def test_download_size_mismatch_returns_503(ctx, firmware_dir):
    item = install_firmware(firmware_dir, FIRMWARE_BYTES)
    write_manifest(firmware_dir, [dict(item, size=len(FIRMWARE_BYTES) + 1)])

    response = client.get("/api/admin/firmware/0.6.0/download", headers=auth(ctx.admin_token))
    assert response.status_code == 503


def test_download_requires_admin(ctx, firmware_dir):
    install_firmware(firmware_dir, FIRMWARE_BYTES)
    assert client.get("/api/admin/firmware/0.6.0/download").status_code == 401
    assert client.get(
        "/api/admin/firmware/0.6.0/download", headers=auth(ctx.token)
    ).status_code == 403
