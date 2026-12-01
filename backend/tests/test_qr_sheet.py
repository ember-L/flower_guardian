"""A4 二维码贴纸页测试。"""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.device_qr import build_qr_payload
from scripts.generate_qr_sheet import main, render_sheet


def test_render_sheet_embeds_qr_and_code():
    html = render_sheet([{"code": "FG-ESP32-001", "name": "客厅绿萝"}])

    assert html.startswith("<!doctype html>")
    assert 'charset="utf-8"' in html
    assert "@page" in html
    assert "A4" in html
    assert "margin: 10mm" in html
    assert "data:image/png;base64," in html
    assert "FG-ESP32-001" in html
    assert "客厅绿萝" in html
    assert "cut-line" in html
    assert "扫码添加花盆" in html


def test_render_sheet_escapes_text():
    html = render_sheet(
        [{"code": "FG-ESP32-001", "name": "<b>客厅</b>"}],
        title="<i>贴纸</i>",
    )

    assert "&lt;b&gt;客厅&lt;/b&gt;" in html
    assert "<b>客厅</b>" not in html
    assert "&lt;i&gt;贴纸&lt;/i&gt;" in html
    assert "<i>贴纸</i>" not in html


def test_render_sheet_uses_backend_payload(monkeypatch):
    calls = []
    import scripts.generate_qr_sheet as module

    def spy(code):
        calls.append(code)
        return build_qr_payload(code)

    monkeypatch.setattr(module, "build_qr_payload", spy)
    render_sheet([{"code": "fg-esp32-001", "name": "客厅绿萝"}])

    assert calls == ["FG-ESP32-001"]


def test_generate_writes_file_and_prints(tmp_path, capsys):
    out = tmp_path / "nested" / "sheet.html"

    assert main(["--codes", " fg-esp32-001 ", "FG-ESP32-002", "--out", str(out)]) == 0

    printed = capsys.readouterr().out
    assert f"已生成 2 个二维码：{out}" in printed

    content = out.read_text(encoding="utf-8")
    assert content.count("data:image/png;base64,") == 2
    assert "FG-ESP32-001" in content
    assert "FG-ESP32-002" in content


def test_main_requires_codes_or_all(tmp_path):
    with pytest.raises(SystemExit) as excinfo:
        main(["--out", str(tmp_path / "sheet.html")])

    assert excinfo.value.code == 2


def test_main_rejects_invalid_code(tmp_path, capsys):
    out = tmp_path / "sheet.html"

    with pytest.raises(SystemExit) as excinfo:
        main(["--codes", "FG-ESP32-001", "bad code", "--out", str(out)])

    assert excinfo.value.code == 2
    captured = capsys.readouterr()
    assert "设备编号" in captured.err
    assert "Traceback" not in captured.err
    assert not out.exists()


def test_all_skips_unsigned_legacy_code_with_warning(tmp_path, capsys, monkeypatch):
    import scripts.generate_qr_sheet as module

    monkeypatch.setattr(
        module,
        "_cards_from_database",
        lambda: ([{"code": "FG-ESP32-001", "name": "客厅绿萝"}], ["legacy code"]),
    )
    out = tmp_path / "sheet.html"

    assert main(["--all", "--out", str(out)]) == 0

    captured = capsys.readouterr()
    assert "警告" in captured.err
    assert "legacy code" in captured.err
    assert f"已生成 1 个二维码：{out}" in captured.out
    assert "FG-ESP32-001" in out.read_text(encoding="utf-8")
