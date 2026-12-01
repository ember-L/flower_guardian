"""二维码签名与解析测试。"""

import hashlib
import hmac
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import settings
from app.core.device_qr import (
    build_qr_payload,
    is_valid_device_code,
    normalize_device_code,
    parse_qr_payload,
    sign_device_code,
    verify_device_signature,
)


def expected_sig(code: str) -> str:
    msg = f"FG1:{code}".encode()
    return hmac.new(settings.SECRET_KEY.encode(), msg, hashlib.sha256).hexdigest()[:8]


def test_normalize_and_validate_code():
    assert normalize_device_code("  fg-esp32-001 ") == "FG-ESP32-001"
    assert is_valid_device_code("FG-ESP32-001") is True
    assert is_valid_device_code("FG") is False
    assert is_valid_device_code("FG ESP32") is False


def test_payload_is_deterministic_and_verifiable():
    payload = build_qr_payload("fg-esp32-001")
    assert payload == f"FG1:FG-ESP32-001:{expected_sig('FG-ESP32-001')}"
    assert verify_device_signature("FG-ESP32-001", payload.rsplit(":", 1)[1]) is True
    assert verify_device_signature("FG-ESP32-001", "deadbeef") is False


def test_parse_payload_and_manual_code():
    payload = build_qr_payload("FG-ESP32-001")
    assert parse_qr_payload(payload) == ("FG-ESP32-001", payload.rsplit(":", 1)[1])
    assert parse_qr_payload(" fg-esp32-001 ") == ("FG-ESP32-001", None)
    assert parse_qr_payload("FG1:FG-ESP32-001:nothex!") is None
    assert parse_qr_payload("") is None


def test_invalid_code_cannot_be_signed():
    with pytest.raises(ValueError):
        build_qr_payload("bad code")
