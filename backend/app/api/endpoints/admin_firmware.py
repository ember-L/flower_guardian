"""管理后台固件接口：版本列表与鉴权下载。

设计要点（docs/superpowers/specs/...-design.md §8.2/§8.5）：
- 每次请求重新读取 backend/firmware_images/manifest.json，新增固件无需重启。
- manifest 缺失/损坏/条目非法一律降级，列表返回空、下载 404/503，绝不 500。
- 下载前重新校验文件大小与 SHA-256，防篡改；用 resolve() 防路径穿越。
- 只接受 manifest 中存在的版本，版本号先做正则校验。
"""
import hashlib
import json
import logging
import re
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse

from app.api.deps import get_current_admin_user
from app.models.user import User
from app.schemas.admin_firmware import AdminFirmwareItem, AdminFirmwareList

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/admin/firmware", tags=["admin-firmware"])

# backend/app/api/endpoints/admin_firmware.py -> parents[3] 即 backend/，再拼 firmware_images。
# 注意：不要在模块级缓存 manifest 路径，测试 monkeypatch FIRMWARE_DIR 后才生效。
FIRMWARE_DIR = Path(__file__).resolve().parents[3] / "firmware_images"

_VERSION_RE = re.compile(r"^[0-9A-Za-z._-]{1,32}$")
_SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
_CHUNK_SIZE = 1024 * 1024


def _load_manifest() -> list[AdminFirmwareItem]:
    """读取并逐项校验 manifest；任何异常都降级为空列表，不抛未捕获异常。"""
    # 每次调用重新派生路径，monkeypatch FIRMWARE_DIR 才能生效
    manifest_path = FIRMWARE_DIR / "manifest.json"
    if not manifest_path.is_file():
        logger.warning("固件 manifest 不存在：%s", manifest_path)
        return []

    try:
        raw = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        logger.warning("固件 manifest 读取/解析失败：%s (%s)", manifest_path, exc)
        return []

    entries = raw.get("items") if isinstance(raw, dict) else None
    if not isinstance(entries, list):
        logger.warning("固件 manifest 形状非法（缺少 items 列表）：%s", manifest_path)
        return []

    items: list[AdminFirmwareItem] = []
    seen: set[str] = set()
    for entry in entries:
        if not isinstance(entry, dict):
            logger.warning("跳过非对象 manifest 条目：%r", entry)
            continue
        try:
            # size >= 0、sha256 64 位小写 hex 在这里校验（pydantic ValidationError 是 ValueError）
            item = AdminFirmwareItem(**entry)
        except (TypeError, ValueError) as exc:
            logger.warning("跳过非法 manifest 条目：version=%r (%s)", entry.get("version"), exc)
            continue
        if not _VERSION_RE.fullmatch(item.version):
            logger.warning("跳过版本号非法的固件条目：%r", item.version)
            continue
        if item.file != f"firmware-{item.version}.bin":
            logger.warning("跳过文件名不匹配的固件条目：version=%r file=%r", item.version, item.file)
            continue
        if not _SHA256_RE.fullmatch(item.sha256):
            logger.warning("跳过 sha256 非法的固件条目：version=%r", item.version)
            continue
        if item.version in seen:
            logger.warning("跳过重复版本的固件条目：%r", item.version)
            continue
        seen.add(item.version)
        items.append(item)
    return items


@router.get("", response_model=AdminFirmwareList)
def list_firmware(admin: User = Depends(get_current_admin_user)) -> AdminFirmwareList:
    """列出 manifest 中的固件版本；目录为空或 manifest 损坏时返回 {"items": []}。"""
    return AdminFirmwareList(items=_load_manifest())


def _unavailable(admin_id, version: str, reason: str) -> HTTPException:
    logger.info(
        "firmware.download admin_id=%s version=%s result=%s", admin_id, version, reason
    )
    return HTTPException(status_code=503, detail="固件文件不可用，请重新打包")


@router.get("/{version}/download")
def download_firmware(
    version: str,
    admin: User = Depends(get_current_admin_user),
) -> FileResponse:
    """鉴权下载合并镜像；manifest 条目、大小或 SHA-256 不符时 503。"""
    # 先校验版本号格式：非法（含 "../"、空格等）一律 404，绝不落到文件系统
    if not _VERSION_RE.fullmatch(version):
        logger.info(
            "firmware.download admin_id=%s version=%r result=invalid_version", admin.id, version
        )
        raise HTTPException(status_code=404, detail="固件版本不存在")

    item = next((candidate for candidate in _load_manifest() if candidate.version == version), None)
    if item is None:
        logger.info("firmware.download admin_id=%s version=%s result=not_found", admin.id, version)
        raise HTTPException(status_code=404, detail="固件版本不存在")

    # 文件名必须严格落在 firmware_images 下；resolve() 同时化解 .. 与符号链接
    firmware_root = FIRMWARE_DIR.resolve()
    candidate = (FIRMWARE_DIR / item.file).resolve()
    if firmware_root not in candidate.parents:
        logger.info(
            "firmware.download admin_id=%s version=%s result=path_rejected", admin.id, version
        )
        raise HTTPException(status_code=404, detail="固件版本不存在")

    try:
        stat = candidate.stat()
    except OSError as exc:
        logger.warning("固件文件不可访问：%s (%s)", candidate, exc)
        raise _unavailable(admin.id, version, "missing")
    if not candidate.is_file():
        raise _unavailable(admin.id, version, "missing")
    if stat.st_size != item.size:
        logger.warning(
            "固件大小不符：version=%s expected=%s actual=%s", version, item.size, stat.st_size
        )
        raise _unavailable(admin.id, version, "size_mismatch")

    digest = hashlib.sha256()
    try:
        with candidate.open("rb") as fh:
            for chunk in iter(lambda: fh.read(_CHUNK_SIZE), b""):
                digest.update(chunk)
    except OSError as exc:
        logger.warning("固件文件读取失败：%s (%s)", candidate, exc)
        raise _unavailable(admin.id, version, "unreadable")
    if digest.hexdigest() != item.sha256:
        logger.warning(
            "固件 sha256 不符：version=%s expected=%s actual=%s",
            version, item.sha256, digest.hexdigest(),
        )
        raise _unavailable(admin.id, version, "sha256_mismatch")

    logger.info("firmware.download admin_id=%s version=%s result=ok", admin.id, version)
    return FileResponse(
        candidate,
        media_type="application/octet-stream",
        filename=item.file,
        headers={
            "Cache-Control": "no-store",
            "X-Firmware-Sha256": item.sha256,
        },
    )
