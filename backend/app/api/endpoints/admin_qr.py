"""管理后台二维码接口：单张 PNG 与批量 A4 贴纸 HTML。

设计要点（docs/superpowers/specs/...-design.md §8.3/§8.5）：
- 编号统一 normalize 后校验，非法一律 400「设备编号格式不正确」。
- payload 只能由 app.core.device_qr.build_qr_payload 生成，本模块不重写 HMAC。
- 设备不存在也允许生成；plant_name/plant_style 为 null，方便先打印贴纸。
- 批量按首次出现顺序去重；模板复用 scripts.generate_qr_sheet.render_sheet（自带 escape）。
- 只允许 admin；审计日志记录 admin_id、动作、编号/数量与结果，不记录 token。
"""
import base64
import io
import logging

import qrcode
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin_user
from app.core.database import get_db
from app.core.device_qr import (
    build_qr_payload,
    is_valid_device_code,
    normalize_device_code,
)
from app.models.device import Device
from app.models.user import User
from app.schemas.admin_qr import AdminDeviceQrResponse, AdminQrSheetRequest
from scripts.generate_qr_sheet import render_sheet

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/admin", tags=["admin-qr"])

SHEET_TITLE = "护花使者花盆二维码"
INVALID_CODE_DETAIL = "设备编号格式不正确"


def _png_data_uri(payload: str) -> str:
    """把二维码 payload 渲染成 PNG data URI。"""
    qr = qrcode.QRCode(box_size=10, border=2)
    qr.add_data(payload)
    qr.make(fit=True)
    image = qr.make_image(fill_color="black", back_color="white")
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
    return f"data:image/png;base64,{encoded}"


def _normalize_or_400(raw: str) -> str:
    """规范化编号并校验；非法时 400，绝不进入签名。"""
    code = normalize_device_code(raw)
    if not is_valid_device_code(code):
        raise HTTPException(status_code=400, detail=INVALID_CODE_DETAIL)
    return code


@router.get("/devices/{code}/qr", response_model=AdminDeviceQrResponse)
def get_device_qr(
    code: str,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin_user),
) -> AdminDeviceQrResponse:
    """单台设备二维码；设备不存在也返回 200，名称/样式为 null。"""
    normalized = _normalize_or_400(code)
    device = db.query(Device).filter(Device.code == normalized).first()
    payload = build_qr_payload(normalized)
    logger.info(
        "qr.single admin_id=%s code=%s found=%s result=ok",
        admin.id,
        normalized,
        device is not None,
    )
    return AdminDeviceQrResponse(
        code=normalized,
        payload=payload,
        png_data_uri=_png_data_uri(payload),
        plant_name=device.plant_name if device is not None else None,
        plant_style=device.plant_style if device is not None else None,
    )


@router.post("/qr-sheet", response_class=HTMLResponse)
def build_qr_sheet(
    payload: AdminQrSheetRequest,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin_user),
) -> HTMLResponse:
    """批量 A4 贴纸页：逐个校验、去重保序，HTML 复用 render_sheet（已 escape）。"""
    normalized_codes: list[str] = []
    seen: set[str] = set()
    for index, raw in enumerate(payload.codes, start=1):
        code = normalize_device_code(raw)
        if not is_valid_device_code(code):
            logger.info(
                "qr.sheet admin_id=%s index=%s result=invalid_code", admin.id, index
            )
            raise HTTPException(
                status_code=400, detail=f"第 {index} 个设备编号格式不正确"
            )
        if code in seen:
            continue
        seen.add(code)
        normalized_codes.append(code)

    names = dict(
        db.query(Device.code, Device.plant_name)
        .filter(Device.code.in_(normalized_codes))
        .all()
    )
    cards = [
        {"code": code, "name": names.get(code) or ""} for code in normalized_codes
    ]
    html = render_sheet(cards, title=SHEET_TITLE)
    logger.info(
        "qr.sheet admin_id=%s count=%s codes=%s result=ok",
        admin.id,
        len(normalized_codes),
        ",".join(normalized_codes),
    )
    return HTMLResponse(
        html,
        headers={"Content-Disposition": 'inline; filename="pot-qr-sheet.html"'},
    )
