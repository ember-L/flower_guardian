from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
main = (ROOT / "src" / "main.cpp").read_text(encoding="utf-8")
wifi = (ROOT / "src" / "wifi_provision.cpp").read_text(encoding="utf-8")
header = (ROOT / "include" / "device_identity.h").read_text(encoding="utf-8")
cpp = (ROOT / "src" / "device_identity.cpp").read_text(encoding="utf-8")


def test_header_contract():
    assert "void deviceCodeInit();" in header
    assert "const String &deviceCode();" in header
    assert "bool deviceCodeSet(const String &raw, String &error);" in header
    assert "bool deviceCodeIsProvisioned();" in header


def test_nvs_identity_contract():
    assert '"fg_device"' in cpp
    assert '"code"' in cpp
    assert "NVS_WRITE_FAILED" in cpp
    assert "DEVICE_CODE" in cpp  # 只允许在身份模块里兜底


def test_all_call_sites_use_identity_module():
    assert "deviceCodeInit();" in main
    assert main.count("deviceCode()") >= 2
    assert wifi.count("deviceCode()") >= 3
    assert "DEVICE_CODE" not in main
    assert "DEVICE_CODE" not in wifi
    assert '#include "device_identity.h"' in wifi


def test_serial_protocol_and_buffer():
    assert "OK SETCODE" in main
    assert "ERR SETCODE INVALID_CODE" in main
    assert "ERR SETCODE MISSING_CODE" in main
    assert "ERR SETCODE NVS_WRITE_FAILED" in main
    assert "line.length() > 128" in main
    assert "OK GETCODE" in main


def test_report_and_provisioning_use_same_firmware_version():
    version = re.search(r'#define FIRMWARE_VERSION "([^"]+)"', main)
    assert version is not None
    assert f'kFirmwareVersion = "{version[1]}";' in wifi
