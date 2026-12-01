#!/usr/bin/env python3
"""合并 ESP32-S3 固件镜像（bootloader + 分区表 + boot_app0 + application）并生成 manifest。

用法（在仓库根目录）：
    python3 firmware/tools/package_firmware.py --version 0.6.0 --install

设计约束：
- 不提交 bin；dist/ 与 backend/firmware_images/ 只保留说明文件和 .gitignore。
- 直接调用 esptool merge_bin（PlatformIO 6.2.0 的 pio run -t merge 不可用）。
- 缺失构建产物、boot_app0 或 esptool 时明确报错，不伪造文件。
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

VERSION_RE = re.compile(r"^[0-9A-Za-z._-]{1,32}$")
VERSION_DEFINE_RE = re.compile(r'#define\s+FIRMWARE_VERSION\s+"([^"]+)"')

FIRMWARE_ROOT = Path(__file__).resolve().parents[1]
MAIN_CPP = FIRMWARE_ROOT / "src" / "main.cpp"
DEFAULT_BUILD_DIR = FIRMWARE_ROOT / ".pio" / "build" / "flower_guardian"
DEFAULT_DIST_DIR = FIRMWARE_ROOT / "dist"
DEFAULT_BACKEND_DIR = FIRMWARE_ROOT.parent / "backend" / "firmware_images"
DEFAULT_CORE_DIR = Path.home() / ".platformio"

ESPTOOL_RELATIVE = Path("packages") / "tool-esptool" / "esptool"
BOOT_APP0_RELATIVE = (
    Path("packages")
    / "framework-arduinoespressif32"
    / "tools"
    / "partitions"
    / "boot_app0.bin"
)

CHIP = "esp32s3"
FLASH_MODE = "qio"
FLASH_FREQ = "80m"
FLASH_SIZE = "16MB"
NOTES = "通用固件；设备编号烧录后写入 NVS"
BUILD_ARTIFACTS = ("bootloader.bin", "partitions.bin", "firmware.bin")
CHUNK_SIZE = 1024 * 1024


def parse_version(main_cpp: Path) -> str:
    """从 main.cpp 解析 FIRMWARE_VERSION；缺失或非法时抛 ValueError。"""
    try:
        text = Path(main_cpp).read_text(encoding="utf-8")
    except FileNotFoundError as exc:
        raise ValueError(f"找不到固件版本文件: {main_cpp}") from exc
    match = VERSION_DEFINE_RE.search(text)
    if match is None:
        raise ValueError(f"未在 {main_cpp} 中找到 FIRMWARE_VERSION 定义")
    version = match.group(1)
    if VERSION_RE.fullmatch(version) is None:
        raise ValueError(f"非法固件版本号: {version!r}（需匹配 {VERSION_RE.pattern}）")
    return version


def _core_dir() -> Path:
    env = os.environ.get("PLATFORMIO_CORE_DIR")
    if env:
        return Path(env).expanduser()
    return DEFAULT_CORE_DIR


def _is_python_script(path: Path) -> bool:
    """判断 tool-esptool 候选文件是否为 Python 脚本（旧版布局）。"""
    try:
        head = Path(path).read_bytes()[:256]
    except OSError:
        return False
    return head.startswith(b"#!") and b"python" in head.split(b"\n", 1)[0].lower()


def resolve_esptool(explicit: str | None, core_dir: Path | None) -> list[str]:
    """返回调用 esptool 的命令前缀。

    顺序：显式 --esptool > core_dir 下的 tool-esptool/esptool（用当前解释器执行）
    > PATH 中的 esptool > [sys.executable, "-m", "esptool"]（让子进程报清晰错误）。
    """
    if explicit:
        return [str(explicit)]
    core = Path(core_dir).expanduser() if core_dir is not None else _core_dir()
    candidate = core / ESPTOOL_RELATIVE
    if candidate.is_file():
        # 新版 tool-esptool（v5）发布的是原生可执行文件，旧版是 Python 脚本；
        # 只有脚本或不可执行文件才需要当前解释器前缀。
        if _is_python_script(candidate) or not os.access(candidate, os.X_OK):
            return [sys.executable, str(candidate)]
        return [str(candidate)]
    found = shutil.which("esptool")
    if found:
        return [found]
    return [sys.executable, "-m", "esptool"]


def build_merge_command(
    esptool: list[str],
    build_dir: Path,
    boot_app0: Path,
    output: Path,
) -> list[str]:
    """构造 esptool merge_bin 命令，偏移固定为 0x0/0x8000/0xe000/0x10000。"""
    build_dir = Path(build_dir)
    return list(esptool) + [
        "--chip",
        CHIP,
        "merge_bin",
        "--flash_mode",
        FLASH_MODE,
        "--flash_freq",
        FLASH_FREQ,
        "--flash_size",
        FLASH_SIZE,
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


def sha256_file(path: Path) -> str:
    """流式计算文件 SHA-256（小写十六进制）。"""
    digest = hashlib.sha256()
    with Path(path).open("rb") as handle:
        for chunk in iter(lambda: handle.read(CHUNK_SIZE), b""):
            digest.update(chunk)
    return digest.hexdigest()


def resolve_boot_app0(explicit: Path | None, core_dir: Path | None = None) -> Path:
    """显式路径优先；否则在 PlatformIO core 目录下查找；找不到就报错。"""
    if explicit is not None:
        path = Path(explicit).expanduser()
        if not path.is_file():
            raise FileNotFoundError(f"指定的 boot_app0.bin 不存在: {path}")
        return path
    core = Path(core_dir).expanduser() if core_dir is not None else _core_dir()
    candidate = core / BOOT_APP0_RELATIVE
    if candidate.is_file():
        return candidate
    raise FileNotFoundError(
        f"找不到 boot_app0.bin: {candidate}；请用 --boot-app0 显式指定或检查 PlatformIO 安装"
    )


def _utc_now_iso() -> str:
    return (
        datetime.now(timezone.utc)
        .replace(microsecond=0)
        .isoformat()
        .replace("+00:00", "Z")
    )


def _make_item(version: str, firmware_path: Path, built_at: str) -> dict:
    firmware_path = Path(firmware_path)
    return {
        "version": version,
        "file": f"firmware-{version}.bin",
        "size": firmware_path.stat().st_size,
        "sha256": sha256_file(firmware_path),
        "built_at": built_at,
        "chip": CHIP,
        "flash_size": FLASH_SIZE,
        "notes": NOTES,
    }


def _sort_items(items) -> list[dict]:
    return sorted(items, key=lambda item: str(item.get("built_at", "")), reverse=True)


def _load_manifest_items(path: Path, *, required: bool) -> list[dict]:
    path = Path(path)
    if not path.is_file():
        if required:
            raise FileNotFoundError(f"找不到固件清单: {path}")
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise ValueError(f"固件清单不是合法 JSON: {path}: {exc}") from exc
    items = data.get("items") if isinstance(data, dict) else None
    if not isinstance(items, list):
        raise ValueError(f"固件清单缺少 items 列表: {path}")
    return [item for item in items if isinstance(item, dict)]


def _write_json_atomic(path: Path, data: dict) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    try:
        tmp.write_text(
            json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        os.replace(tmp, path)
    finally:
        if tmp.exists():
            tmp.unlink(missing_ok=True)


def _copy_atomic(source: Path, destination: Path) -> None:
    destination = Path(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    tmp = destination.with_name(destination.name + ".tmp")
    try:
        shutil.copyfile(source, tmp)
        os.replace(tmp, destination)
    finally:
        if tmp.exists():
            tmp.unlink(missing_ok=True)


def install_artifacts(dist_dir: Path, backend_dir: Path) -> dict:
    """把 dist 中的 bin 与 manifest 安装到 backend；同版本替换、不同版本保留。"""
    dist_dir = Path(dist_dir)
    backend_dir = Path(backend_dir)
    items = _load_manifest_items(dist_dir / "manifest.json", required=True)

    backend_dir.mkdir(parents=True, exist_ok=True)
    merged: dict[str, dict] = {}
    for existing in _load_manifest_items(backend_dir / "manifest.json", required=False):
        version = existing.get("version")
        if isinstance(version, str) and VERSION_RE.fullmatch(version):
            merged[version] = existing

    for entry in items:
        version = entry.get("version")
        if not isinstance(version, str) or VERSION_RE.fullmatch(version) is None:
            raise ValueError(f"清单中存在非法版本号: {version!r}")
        expected_file = f"firmware-{version}.bin"
        declared = entry.get("file")
        if declared is not None and declared != expected_file:
            raise ValueError(f"版本 {version} 的 file 必须为 {expected_file}，实际为 {declared!r}")
        source = dist_dir / expected_file
        if not source.is_file():
            raise FileNotFoundError(f"清单引用的固件文件不存在: {source}")
        destination = backend_dir / expected_file
        _copy_atomic(source, destination)
        built_at = entry.get("built_at")
        if not isinstance(built_at, str) or not built_at:
            built_at = _utc_now_iso()
        merged[version] = _make_item(version, destination, built_at)

    ordered = _sort_items(merged.values())
    _write_json_atomic(backend_dir / "manifest.json", {"items": ordered})
    return {"items": ordered}


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="合并 ESP32-S3 固件镜像并生成 manifest.json"
    )
    parser.add_argument("--version", help="期望版本，必须与 src/main.cpp 中的一致")
    parser.add_argument("--skip-build", action="store_true", help="跳过 pio run")
    parser.add_argument("--boot-app0", type=Path, help="boot_app0.bin 路径")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_DIST_DIR, help="输出目录")
    parser.add_argument("--install", action="store_true", help="安装到 backend/firmware_images")
    parser.add_argument(
        "--backend-dir", type=Path, default=DEFAULT_BACKEND_DIR, help="后端固件目录"
    )
    parser.add_argument("--esptool", help="esptool 可执行文件路径")
    return parser


def _run(args: argparse.Namespace) -> int:
    expected_version = parse_version(MAIN_CPP)
    if args.version is not None and args.version != expected_version:
        raise ValueError(
            f"--version {args.version} 与 {MAIN_CPP} 中的 FIRMWARE_VERSION "
            f"{expected_version} 不一致"
        )
    version = expected_version

    if not args.skip_build:
        print(f"$ pio run   (cwd={FIRMWARE_ROOT})", flush=True)
        proc = subprocess.run(["pio", "run"], cwd=str(FIRMWARE_ROOT))
        if proc.returncode != 0:
            raise RuntimeError(f"pio run 失败（退出码 {proc.returncode}）")

    build_dir = DEFAULT_BUILD_DIR
    missing = [name for name in BUILD_ARTIFACTS if not (build_dir / name).is_file()]
    if missing:
        raise FileNotFoundError(f"缺少构建产物 {build_dir}: {', '.join(missing)}")

    core_dir = _core_dir()
    boot_app0 = resolve_boot_app0(args.boot_app0, core_dir)
    esptool = resolve_esptool(args.esptool, core_dir)

    out_dir = Path(args.out_dir).expanduser()
    out_dir.mkdir(parents=True, exist_ok=True)
    output = out_dir / f"firmware-{version}.bin"

    command = build_merge_command(esptool, build_dir, boot_app0, output)
    print("$ " + " ".join(command), flush=True)
    proc = subprocess.run(command)
    if proc.returncode != 0:
        raise RuntimeError(f"esptool merge_bin 失败（退出码 {proc.returncode}）")
    if not output.is_file():
        raise RuntimeError(f"esptool 未生成合并镜像: {output}")

    item = _make_item(version, output, _utc_now_iso())
    dist_manifest_path = out_dir / "manifest.json"
    merged_dist: dict[str, dict] = {}
    for existing in _load_manifest_items(dist_manifest_path, required=False):
        existing_version = existing.get("version")
        if isinstance(existing_version, str) and VERSION_RE.fullmatch(existing_version):
            merged_dist[existing_version] = existing
    merged_dist[version] = item
    dist_items = _sort_items(merged_dist.values())
    _write_json_atomic(dist_manifest_path, {"items": dist_items})

    print(f"已生成合并镜像: {output}")
    print(f"版本: {version}")
    print(f"大小: {item['size']} bytes")
    print(f"SHA-256: {item['sha256']}")
    print(f"manifest: {dist_manifest_path}（共 {len(dist_items)} 个版本）")

    if args.install:
        backend_dir = Path(args.backend_dir).expanduser()
        installed = install_artifacts(out_dir, backend_dir)
        print(f"已安装到: {backend_dir}（共 {len(installed['items'])} 个版本）")
        for entry in installed["items"]:
            print(
                f"  - {entry['version']}: {entry['file']} "
                f"{entry['size']} bytes sha256={entry['sha256']}"
            )
    return 0


def main(argv: list[str] | None = None) -> int:
    args = build_arg_parser().parse_args(argv)
    try:
        return _run(args)
    except (ValueError, FileNotFoundError, RuntimeError) as exc:
        print(f"错误: {exc}", file=sys.stderr)
        return 1
    except subprocess.SubprocessError as exc:
        print(f"错误: 子进程执行失败: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
