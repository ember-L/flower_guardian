"""package_firmware.py 的单元测试（不调用真实 esptool）。"""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

import pytest

TOOLS_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(TOOLS_DIR))

from package_firmware import (  # noqa: E402
    build_merge_command,
    install_artifacts,
    parse_version,
    sha256_file,
)


def _dist_item(version: str, path: Path, built_at: str) -> dict:
    return {
        "version": version,
        "file": f"firmware-{version}.bin",
        "size": path.stat().st_size,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "built_at": built_at,
        "chip": "esp32s3",
        "flash_size": "16MB",
        "notes": "test",
    }


def test_parse_version_from_main_cpp_and_rejects_invalid(tmp_path: Path) -> None:
    main_cpp = tmp_path / "main.cpp"
    main_cpp.write_text(
        '// header\n#define FIRMWARE_VERSION "0.6.0"   // 注释\n',
        encoding="utf-8",
    )
    assert parse_version(main_cpp) == "0.6.0"

    missing = tmp_path / "missing.cpp"
    with pytest.raises(ValueError):
        parse_version(missing)

    no_define = tmp_path / "nodefine.cpp"
    no_define.write_text("const char *version = \"0.6.0\";\n", encoding="utf-8")
    with pytest.raises(ValueError):
        parse_version(no_define)

    bad_version = tmp_path / "bad.cpp"
    bad_version.write_text('#define FIRMWARE_VERSION "0.6.0/beta"\n', encoding="utf-8")
    with pytest.raises(ValueError):
        parse_version(bad_version)


def test_build_merge_command_offsets_and_options(tmp_path: Path) -> None:
    build_dir = tmp_path / ".pio" / "build" / "flower_guardian"
    build_dir.mkdir(parents=True)
    for name, size in (
        ("bootloader.bin", 19968),
        ("partitions.bin", 3072),
        ("firmware.bin", 1119696),
    ):
        (build_dir / name).write_bytes(b"\x00" * size)
    boot_app0 = tmp_path / "boot_app0.bin"
    boot_app0.write_bytes(b"\x00" * 8192)
    output = tmp_path / "dist" / "firmware-0.6.0.bin"

    cmd = build_merge_command(
        [sys.executable, "-m", "esptool"], build_dir, boot_app0, output
    )

    assert cmd == [
        sys.executable,
        "-m",
        "esptool",
        "--chip",
        "esp32s3",
        "merge_bin",
        "--flash_mode",
        "qio",
        "--flash_freq",
        "80m",
        "--flash_size",
        "16MB",
        "-o",
        str(output),
        "0x0",
        str(build_dir / "bootloader.bin"),
        "0x8000",
        str(build_dir / "partitions.bin"),
        "0xe000",
        str(boot_app0),
        "0x10000",
        str(build_dir / "firmware.bin"),
    ]
    # python -m esptool 只出现一次，不被重复插入
    assert cmd.count("-m") == 1
    assert cmd.count("esptool") == 1

    # 显式可执行文件路径直接作为命令开头
    explicit = build_merge_command(
        ["/opt/esptool"], build_dir, boot_app0, output
    )
    assert explicit[0] == "/opt/esptool"
    assert explicit[1:3] == ["--chip", "esp32s3"]
    assert explicit.count("/opt/esptool") == 1


def test_install_artifacts_copies_bin_and_manifest_without_duplicates(
    tmp_path: Path,
) -> None:
    dist_dir = tmp_path / "dist"
    backend_dir = tmp_path / "backend" / "firmware_images"
    dist_dir.mkdir()

    current = dist_dir / "firmware-0.6.0.bin"
    current.write_bytes(b"merged-image-0.6.0" * 100)
    older = dist_dir / "firmware-0.5.0.bin"
    older.write_bytes(b"merged-image-0.5.0" * 60)
    (dist_dir / "manifest.json").write_text(
        json.dumps(
            {
                "items": [
                    _dist_item("0.6.0", current, "2026-11-30T12:00:00Z"),
                    _dist_item("0.5.0", older, "2026-11-20T08:00:00Z"),
                ]
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    install_artifacts(dist_dir, backend_dir)

    installed = backend_dir / "firmware-0.6.0.bin"
    assert installed.read_bytes() == current.read_bytes()
    assert (backend_dir / "firmware-0.5.0.bin").read_bytes() == older.read_bytes()

    manifest = json.loads((backend_dir / "manifest.json").read_text(encoding="utf-8"))
    items = manifest["items"]
    assert [item["version"] for item in items] == ["0.6.0", "0.5.0"]

    entry = next(item for item in items if item["version"] == "0.6.0")
    assert entry["file"] == "firmware-0.6.0.bin"
    assert entry["size"] == installed.stat().st_size
    assert entry["sha256"] == hashlib.sha256(installed.read_bytes()).hexdigest()
    assert entry["chip"] == "esp32s3"
    assert entry["flash_size"] == "16MB"

    # 重复安装同一版本：替换而不产生重复条目
    install_artifacts(dist_dir, backend_dir)
    manifest = json.loads((backend_dir / "manifest.json").read_text(encoding="utf-8"))
    items = manifest["items"]
    assert len(items) == 2
    assert [item["version"] for item in items] == ["0.6.0", "0.5.0"]
    assert not list(backend_dir.glob("*.tmp"))

    assert sha256_file(installed) == entry["sha256"]


def test_install_artifacts_missing_bin_raises_file_not_found(tmp_path: Path) -> None:
    dist_dir = tmp_path / "dist"
    backend_dir = tmp_path / "firmware_images"
    dist_dir.mkdir()
    (dist_dir / "manifest.json").write_text(
        json.dumps(
            {
                "items": [
                    {
                        "version": "0.6.0",
                        "file": "firmware-0.6.0.bin",
                        "size": 123,
                        "sha256": "0" * 64,
                        "built_at": "2026-11-30T12:00:00Z",
                        "chip": "esp32s3",
                        "flash_size": "16MB",
                        "notes": "test",
                    }
                ]
            }
        ),
        encoding="utf-8",
    )

    with pytest.raises(FileNotFoundError):
        install_artifacts(dist_dir, backend_dir)
