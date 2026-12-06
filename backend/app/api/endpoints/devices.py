"""
设备数据接口（护花使者 IoT 模块）
=================================
接口一览：
  POST /api/devices/{code}/readings   设备上报一条数据（首次上报自动注册设备）
  GET  /api/devices                   设备列表（含最新读数、是否需要浇水）
  GET  /api/devices/{code}/latest     某设备最新一条数据
  GET  /api/devices/{code}/history    历史数据（?limit=50）
  POST /api/devices/{code}/bind       把设备绑定到用户/花盆

⚠️ 安全设计说明（答辩会被问到）：
  上报接口**不做登录鉴权**，因为 ESP32 是资源受限设备，无法走 OAuth/JWT 流程。
  业界通行做法是用设备级凭据（本项目后续可加 device_token 或 MQTT 双向证书）。
  目前仅在内网使用，正式部署前必须补上设备认证，否则任何人都能伪造数据。
"""
import json as _json
import logging

import httpx
import re
from math import isfinite
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import HTMLResponse
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy import desc, func, update
from typing import List, Optional
from datetime import datetime, timedelta, timezone

from app.core.database import get_db
from app.core.device_qr import (
    build_qr_payload, is_valid_device_code, normalize_device_code, verify_device_signature,
)
from app.core.security import get_current_user, get_current_user_optional
from app.models.device import Device, SensorReading, DeviceAlert, DRY_THRESHOLD
from app.models.plant import Plant, UserPlant
from app.models.user import User
from app.services.connection_manager import connection_manager, notify_device_reading
from app.services.plant_dryness import (
    dryness_report, evaluate_dryness, evaluate_environment, reset_plant_alerts,
    reset_environment, sensor_thresholds as _thresholds,
)
from app.schemas.plant import UserPlantResponse
from app.schemas.device import (
    ReadingCreate, ReadingResponse, DeviceResponse,
    LatestResponse, DeviceBindRequest,
    DeviceClaimRequest, DeviceClaimResponse, DeviceQrResponse,
    PotSetupRequest, DevicePotResponse,
    ThresholdPayload, CalibrationPayload,
    AdminDeviceCreate, AdminDeviceUpdate, AdminDeviceResponse, AdminDeviceListResponse,
    DeviceOverviewResponse, DeviceAlertResponse, DeviceAlertListResponse, ManualDeviceAlertCreate,
)

logger = logging.getLogger(__name__)
EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"

router = APIRouter(prefix="/api/devices", tags=["devices"])
# 管理后台"设备管理"模块：设备 CRUD / 阈值 / 标定
admin_router = APIRouter(prefix="/api/admin/devices", tags=["admin-devices"])
# 设备告警：查询、发送与确认
alert_router = APIRouter(prefix="/api/device-alerts", tags=["device-alerts"])

# 在线判定：last_seen 距今 ≤ 60 秒视为在线
ONLINE_WINDOW_SECONDS = 60
# 光照上下限按中国标准时间的白天判定
ALERT_TIMEZONE = ZoneInfo("Asia/Shanghai")
DAYLIGHT_START_HOUR = 6
DAYLIGHT_END_HOUR = 20

# 固件手工拼 JSON 可能产生非法裸字面量（如 0.5.0 固件把 null 打成 nul，
# 或传感器异常时输出 nan/inf）。仅在标准解析失败后按"裸 token 位置"
# （前面是 : , [ 、后面是 , } ]）把它们修正为 null，不会误伤引号内的字符串。
_BARE_NULL_TOKEN = re.compile(
    r'((?<=[:,\[])\s*)-?(?:nul|nan|inf|none|NaN|Infinity)(?=\s*[,}\]])',
    re.IGNORECASE,
)


def get_current_admin_user(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> User:
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return current_user


def _is_online(device: Device) -> bool:
    """last_seen 距今不超过 ONLINE_WINDOW_SECONDS 秒视为在线；从未上报视为离线。"""
    if device.last_seen is None:
        return False
    return (datetime.utcnow() - device.last_seen).total_seconds() <= ONLINE_WINDOW_SECONDS


def _has_plant(device: Device) -> bool:
    """有植物名或有样式才算有植物；预建档空花盆两者都为空。"""
    return bool((device.plant_name or "").strip()) or bool(device.plant_style)


# 首页插画只认这六个样式；历史库里其他值在读取边界归一为 None，
# 否则 DeviceResponse/DeviceQrResponse 的 Literal 校验会抛 500。
_PLANT_STYLE_VALUES = frozenset({"fig", "pothos", "snake", "succulent", "flower", "fern"})


def _normalize_style(value: Optional[str]) -> Optional[str]:
    """把数据库里的 plant_style 收敛到六个合法值，其余一律视为空。"""
    if value in _PLANT_STYLE_VALUES:
        return value
    return None


def _device_response(db: Session, device: Device) -> DeviceResponse:
    """单台设备的响应：与列表口径一致（最新读数、是否缺水）+ 在线/空盆/样式。"""
    latest = (db.query(SensorReading)
              .filter(SensorReading.device_code == device.code)
              .order_by(desc(SensorReading.created_at))
              .first())
    return DeviceResponse(
        code=device.code,
        name=device.name or "",
        plant_name=device.plant_name or "",
        location=device.location or "",
        firmware=device.firmware or "",
        ip_address=device.ip_address or "",
        last_seen=device.last_seen,
        latest=ReadingResponse.model_validate(latest) if latest else None,
        need_water=bool(latest and latest.soil_moisture is not None
                        and latest.soil_moisture < DRY_THRESHOLD),
        dry_threshold=DRY_THRESHOLD,
        plant_style=_normalize_style(device.plant_style),
        online=_is_online(device),
        has_plant=_has_plant(device),
        thresholds=_thresholds(device),
    )


@router.post("/{code}/readings", response_model=ReadingResponse, status_code=201)
async def post_reading(code: str, request: Request, db: Session = Depends(get_db)):
    """
    设备上报数据（ESP32 每 10 秒一次，首次上报自动建档）。

    固件手工拼 JSON：传感器读数失败时会把 NaN/Infinity 直接写进报文
    （如 "soil_moisture":nan），属于非法 JSON，标准解析会 422。
    这里改用宽容解析：NaN/Infinity 一律转 null，坏行不丢整条数据。
    """
    # 编号统一规范化：小写/带空格的路径参数也落到同一行大写 Device 上，
    # 避免同一台设备出现大小写两条档案、读数各记一边。
    code = normalize_device_code(code)
    if not is_valid_device_code(code):
        raise HTTPException(status_code=400, detail="设备编号格式不正确")

    raw = await request.body()
    text = raw.decode("utf-8", "replace") if isinstance(raw, bytes) else raw
    data = None
    try:
        data = _json.loads(text, parse_constant=lambda _c: None)
    except Exception:
        # 第一次解析失败：修正非法裸字面量（nul/nan/inf/none）后重试
        try:
            data = _json.loads(
                _BARE_NULL_TOKEN.sub(r"\1null", text),
                parse_constant=lambda _c: None,
            )
        except Exception:
            pass
    if data is None:
        logging.getLogger(__name__).warning(
            "设备 %s 上报报文解析失败（前 300 字节）：%r", code, raw[:300]
        )
        raise HTTPException(status_code=400, detail="无效的 JSON 报文")
    if not isinstance(data, dict):
        raise HTTPException(status_code=400, detail="JSON 报文必须是对象")
    payload = ReadingCreate(**data)

    device_query = db.query(Device).filter(Device.code == code).with_for_update()
    device = device_query.first()
    now = datetime.utcnow()
    if device is None:
        device = Device(code=code, name=f"设备 {code}", created_at=now)
        db.add(device)
        try:
            db.flush()
        except IntegrityError:
            db.rollback()
            device = device_query.one()
            now = datetime.utcnow()
    previous_seen = device.last_seen
    device.last_seen = now

    # 顺带更新设备的固件版本和 IP（设备每次上报都会带上）
    if payload.firmware:
        device.firmware = payload.firmware
    if payload.ip_address:
        device.ip_address = payload.ip_address

    readings = {metric: getattr(payload, metric) for metric in _SENSOR_RULES}
    reading = SensorReading(device_code=code, created_at=now, **{
        metric: value if value is not None and isfinite(value) else None
        for metric, value in readings.items()
    })
    db.add(reading)
    new_alerts = _evaluate(db, device, reading, previous_seen, payload)
    evaluate_dryness(db, device, None if payload.soil_moisture_simulated else reading.soil_moisture, now, previous_seen)

    evaluate_environment(db, device, reading, payload, previous_seen)

    owner_id = device.user_id
    db.commit()
    db.refresh(reading)
    await _push_new_alerts(db, device, new_alerts)
    if owner_id is not None:
        await notify_device_reading(owner_id, code)
    return reading


@router.get("", response_model=List[DeviceResponse])
def list_devices(
    mine: bool = False,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """设备列表：每台设备附带最新读数和"是否需要浇水"判断。

    鉴权口径：登录后只返回本人绑定的设备。未认领的硬件不进列表，
    否则后台批量出码后每台都会在用户首页变成空盆；认领统一走扫码
    （POST /api/devices/claim）。未登录时保持原有行为返回全部，
    给 /api/devices/mobile 调试监控页和配网联调使用。
    """
    if mine and current_user is None:
        raise HTTPException(status_code=401, detail="Not authenticated")
    query = db.query(Device)
    if current_user is not None:
        query = query.filter(Device.user_id == current_user.id)
    devices = query.order_by(Device.id.asc()).all()

    result = []
    for d in devices:
        latest = (db.query(SensorReading)
                  .filter(SensorReading.device_code == d.code)
                  .order_by(desc(SensorReading.created_at))
                  .first())
        result.append(DeviceResponse(
            code=d.code,
            name=d.name or "",
            plant_name=d.plant_name or "",
            location=d.location or "",
            firmware=d.firmware or "",
            ip_address=d.ip_address or "",
            last_seen=d.last_seen,
            latest=ReadingResponse.model_validate(latest) if latest else None,
            # 没有任何读数的设备以前这里会 AttributeError，改成先判断 latest
            need_water=bool(latest and latest.soil_moisture is not None
                            and latest.soil_moisture < DRY_THRESHOLD),
            dry_threshold=DRY_THRESHOLD,
            plant_style=_normalize_style(d.plant_style),
            online=_is_online(d),
            has_plant=_has_plant(d),
            thresholds=_thresholds(d),
        ))
    return result


@router.post("/claim", response_model=DeviceClaimResponse)
def claim_device(
    payload: DeviceClaimRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """扫码/手输认领花盆：未建档则预建档并绑定，已绑定本人则幂等，他人则 403。"""
    code = normalize_device_code(payload.code)
    if not is_valid_device_code(code):
        raise HTTPException(status_code=400, detail="设备编号格式不正确")
    if payload.sig:
        if not verify_device_signature(code, payload.sig):
            raise HTTPException(status_code=400, detail="二维码校验失败，请手动输入设备编号")

    device = db.query(Device).filter(Device.code == code).first()

    if device is None:
        device = Device(
            code=code,
            name=f"花盆 {code}",
            plant_name="",
            plant_style=None,
            user_id=current_user.id,
            created_at=datetime.utcnow(),
        )
        db.add(device)
        try:
            db.flush()
        except IntegrityError:
            # 并发认领：另一个请求先建档，回滚后按已有设备处理
            db.rollback()
            device = db.query(Device).filter(Device.code == code).first()
            if device is None:
                raise HTTPException(status_code=400, detail="设备认领失败，请重试")
        else:
            # 新认领的花盆尚未上报过，显式置空避免默认值造成“刚认领就在线”
            device.last_seen = None
            db.commit()
            return DeviceClaimResponse(device=_device_response(db, device), claimed=True)

    if device.user_id is None:
        # 条件 UPDATE 原子绑定：只有 user_id 仍为 NULL 时才写入。
        # 若两个请求并发读到 None，只有一个能把该行从 NULL 改成自己（rowcount=1），
        # 另一个 rowcount=0，必须重查最新状态再按既有所有权规则处理，不能覆盖赢家。
        result = db.execute(
            update(Device)
            .where(Device.code == code, Device.user_id.is_(None))
            .values(user_id=current_user.id)
        )
        bound = result.rowcount
        db.commit()
        if bound:
            # commit 已 expire 实例；显式 refresh 确保响应来自重新加载后的行
            db.refresh(device)
            claimed = True
        else:
            device = db.query(Device).filter(Device.code == code).first()
            if device is None:
                raise HTTPException(status_code=404, detail="设备不存在")
            if device.user_id == current_user.id:
                claimed = False
            else:
                raise HTTPException(status_code=403, detail="该花盆已绑定到其他账号")
    elif device.user_id == current_user.id:
        claimed = False
    else:
        raise HTTPException(status_code=403, detail="该花盆已绑定到其他账号")

    return DeviceClaimResponse(device=_device_response(db, device), claimed=claimed)


def _retry_pot_save(
    db: Session,
    code: str,
    payload: PotSetupRequest,
    current_user: User,
) -> DevicePotResponse:
    """唯一键冲突回滚后的单次重试：重查设备与植物，仍冲突则 409。"""
    device = db.query(Device).filter(Device.code == code).with_for_update().first()
    plant_name = (payload.plant_name or "").strip()
    if device is None:
        raise HTTPException(status_code=409, detail="该花盆已被其他植物占用")
    existing = db.query(UserPlant).filter(UserPlant.device_code == code).first()
    if existing is None or existing.user_id != current_user.id:
        raise HTTPException(status_code=409, detail="该花盆已被其他植物占用")

    if payload.name is not None:
        device.name = payload.name
    if payload.location is not None:
        device.location = payload.location
    base_plant = (
        db.query(Plant)
        .filter(func.lower(Plant.name) == plant_name.lower())
        .first()
    )
    if device.plant_name != plant_name or device.plant_style != payload.plant_style:
        reset_plant_alerts(db, device, datetime.utcnow())
    device.plant_name = plant_name
    device.plant_style = payload.plant_style
    existing.plant_name = plant_name
    existing.plant_type = None
    existing.plant_id = base_plant.id if base_plant else None
    existing.nickname = device.name
    existing.location = device.location
    existing.acquired_from = "device"
    if payload.image_url is not None:
        existing.image_url = payload.image_url

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="该花盆已被其他植物占用")
    db.refresh(existing)
    return DevicePotResponse(
        device=_device_response(db, device),
        plant=UserPlantResponse.model_validate(existing),
    )


@router.post("/{code}/pot", response_model=DevicePotResponse)
def save_pot(
    code: str,
    payload: PotSetupRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """保存花盆与植物信息：植物名为空表示清空成空盆。"""
    device = db.query(Device).filter(Device.code == normalize_device_code(code)).with_for_update().first()
    if device is None:
        raise HTTPException(status_code=404, detail="设备不存在")
    if device.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="该花盆已绑定到其他账号")

    plant_name = (payload.plant_name or "").strip()
    plant_style = payload.plant_style

    plant = None
    if plant_name:
        # device_code 唯一索引保证至多一行；若这行属于别人，说明数据不一致，
        # 必须在改动 Device 之前拒绝，绝不能覆盖他人的植物。
        plant = (
            db.query(UserPlant)
            .filter(UserPlant.device_code == device.code)
            .first()
        )
        if plant is not None and plant.user_id != current_user.id:
            raise HTTPException(status_code=409, detail="该花盆已被其他植物占用")

    if payload.name is not None:
        device.name = payload.name
    if payload.location is not None:
        device.location = payload.location

    if device.plant_name != plant_name or device.plant_style != plant_style:
        reset_plant_alerts(db, device, datetime.utcnow())

    if not plant_name:
        # 空盆：清空设备上的植物字段，并删除本设备关联的植物记录
        device.plant_name = ""
        device.plant_style = None
        linked = (
            db.query(UserPlant)
            .filter(UserPlant.device_code == device.code,
                    UserPlant.user_id == current_user.id)
            .all()
        )
        for row in linked:
            db.delete(row)
        db.commit()
        return DevicePotResponse(device=_device_response(db, device), plant=None)

    device.plant_name = plant_name
    device.plant_style = plant_style

    base_plant = (
        db.query(Plant)
        .filter(func.lower(Plant.name) == plant_name.lower())
        .first()
    )
    plant_id = base_plant.id if base_plant else None

    if plant is None:
        plant = UserPlant(
            user_id=current_user.id,
            plant_id=plant_id,
            device_code=device.code,
            plant_name=plant_name,
            plant_type=None,
            nickname=device.name,
            image_url=payload.image_url,
            location=device.location,
            acquired_from="device",
        )
        db.add(plant)
    else:
        # 保留 id 与历史关联，只刷新本次可编辑字段
        plant.plant_name = plant_name
        plant.plant_type = None
        plant.plant_id = plant_id
        plant.nickname = device.name
        plant.location = device.location
        plant.acquired_from = "device"
        if payload.image_url is not None:
            # 二次保存未带图时不能清掉已有识别图
            plant.image_url = payload.image_url

    try:
        db.commit()
    except IntegrityError:
        # device_code 唯一索引冲突：可能是并发保存，回滚后重查一次再更新
        db.rollback()
        return _retry_pot_save(db, normalize_device_code(code), payload, current_user)

    db.refresh(plant)
    return DevicePotResponse(
        device=_device_response(db, device),
        plant=UserPlantResponse.model_validate(plant),
    )


@router.get("/{code}/latest", response_model=LatestResponse)
def get_latest(code: str, db: Session = Depends(get_db)):
    """某设备的最新一条数据（App 端首页展示用这个）"""
    r = (db.query(SensorReading)
         .filter(SensorReading.device_code == code)
         .order_by(desc(SensorReading.created_at))
         .first())
    if not r:
        raise HTTPException(status_code=404, detail="该设备还没有上报过数据")

    return LatestResponse(
        device_code=r.device_code,
        soil_moisture=r.soil_moisture,
        soil_temp=r.soil_temp,
        air_temp=r.air_temp,
        air_humidity=r.air_humidity,
        light_lux=r.light_lux,
        created_at=r.created_at,
        need_water=(r.soil_moisture is not None and r.soil_moisture < DRY_THRESHOLD),
        dry_threshold=DRY_THRESHOLD,
    )


@router.get("/{code}/history", response_model=List[ReadingResponse])
def get_history(code: str, limit: int = Query(50, ge=1, le=500),
                db: Session = Depends(get_db)):
    """历史数据，用于画趋势曲线（App 端图表用）"""
    return (db.query(SensorReading)
            .filter(SensorReading.device_code == code)
            .order_by(desc(SensorReading.created_at))
            .limit(limit)
            .all())


@router.post("/{code}/bind")
def bind_device(
    code: str,
    payload: DeviceBindRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """把设备绑定到某个用户和某盆花（App 端"添加设备"时调用）。

    归属只认登录态：payload.user_id 以前可以随便填，等于能把别人的设备
    抢过来或把设备塞给别人。现在强制写成 current_user.id，
    并且已被其他账号绑定的设备不允许再抢。
    """
    code = normalize_device_code(code)
    if not is_valid_device_code(code):
        raise HTTPException(status_code=400, detail="设备编号格式不正确")

    device = db.query(Device).filter(Device.code == code).with_for_update().first()
    if device is None:
        raise HTTPException(status_code=404, detail="设备不存在，请先让设备上电上报一次")
    if (device.user_id is not None
            and device.user_id != current_user.id
            and current_user.role != "admin"):
        raise HTTPException(status_code=403, detail="该设备已绑定到其他账号")
    if payload.user_id is not None and payload.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="只能把设备绑定到当前登录账号")
    if device.user_id != current_user.id or (
        payload.plant_name is not None and payload.plant_name != device.plant_name
    ):
        reset_plant_alerts(db, device, datetime.utcnow())
    device.user_id = current_user.id
    if payload.plant_name is not None:
        device.plant_name = payload.plant_name
    if payload.location is not None:
        device.location = payload.location
    if payload.name is not None:
        device.name = payload.name
    db.commit()
    return {"message": "绑定成功", "code": device.code, "plant_name": device.plant_name}


@router.delete("/{code}/bind")
def unbind_device(
    code: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """解绑花盆：植物与历史读数都保留，只断开设备关联。"""
    device = db.query(Device).filter(Device.code == normalize_device_code(code)).with_for_update().first()
    if device is None:
        raise HTTPException(status_code=404, detail="设备不存在")
    if device.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="该花盆已绑定到其他账号")

    # 只清理当前账号自己的关联；历史脏数据里别人的关联不能顺手抹掉
    linked = (
        db.query(UserPlant)
        .filter(UserPlant.device_code == device.code,
                UserPlant.user_id == current_user.id)
        .all()
    )
    for plant in linked:
        # 只解除关联，不删除植物；之后它作为手动植物继续存在
        plant.device_code = None

    reset_plant_alerts(db, device, datetime.utcnow())
    device.user_id = None
    device.plant_name = ""
    device.plant_style = None
    # 位置是这盆花的隐私信息（如"主卧"），解绑后必须一并清掉；
    # 名称只是设备自己的标签，按设计保留。
    device.location = ""
    # 名称保留；SensorReading 不删除，重新认领后仍有历史曲线
    db.commit()
    return {"ok": True}


@router.get("/mobile", response_class=HTMLResponse, include_in_schema=False)
def mobile_monitor():
    """
    移动端实时监控页（手机浏览器直接打开即可，无需安装 App）
    用途：开发调试阶段快速验证"设备 → 后台 → 手机"链路是否通畅；
          也方便现场答辩时临时用手机演示。
    访问：http://<电脑IP>:8000/api/devices/mobile
    """
    return HTMLResponse(content="""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<title>护花使者 · 实时监测</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;
     background:#f5f7f5;color:#222;padding:16px;line-height:1.6}
h1{font-size:19px;margin-bottom:4px}
.sub{font-size:12px;color:#888;margin-bottom:16px}
.card{background:#fff;border-radius:14px;padding:18px;margin-bottom:14px;
      box-shadow:0 1px 4px rgba(0,0,0,.07)}
.row{display:flex;justify-content:space-between;align-items:center;
     padding:9px 0;border-bottom:1px solid #f0f0f0}
.row:last-child{border-bottom:none}
.k{color:#666;font-size:14px}
.v{font-size:19px;font-weight:600}
.alert{background:#fff3f0;border-left:4px solid #e5484d;border-radius:8px;
       padding:12px 14px;margin-top:12px;color:#c1272d;font-size:14px}
.ok{background:#eefaf1;border-left:4px solid #30a46c;border-radius:8px;
    padding:12px 14px;margin-top:12px;color:#18794e;font-size:14px}
.empty{text-align:center;color:#999;padding:30px 0;font-size:14px}
.tip{font-size:12px;color:#999;text-align:center;margin-top:18px}
</style>
</head>
<body>
<h1>护花使者 · 实时监测</h1>
<div class="sub" id="time">加载中...</div>
<div id="list"><div class="empty">正在读取设备数据...</div></div>
<div class="tip">页面每 5 秒自动刷新</div>
<script>
async function load(){
  try{
    const r = await fetch('/api/devices');
    const data = await r.json();
    const now = new Date().toLocaleTimeString('zh-CN');
    document.getElementById('time').textContent = '更新于 ' + now;
    if(!data.length){
      document.getElementById('list').innerHTML =
        '<div class="empty">还没有设备上报数据<br>请确认 ESP32 已上电并联网</div>';
      return;
    }
    document.getElementById('list').innerHTML = data.map(d=>{
      const l = d.latest;
      const rows = [];
      if(l){
        if(l.soil_moisture!=null) rows.push(row('土壤湿度', l.soil_moisture.toFixed(1)+' %'));
        if(l.soil_temp!=null)     rows.push(row('土壤温度', l.soil_temp.toFixed(1)+' ℃'));
        if(l.air_temp!=null)      rows.push(row('空气温度', l.air_temp.toFixed(1)+' ℃'));
        if(l.air_humidity!=null)  rows.push(row('空气湿度', l.air_humidity.toFixed(1)+' %'));
        if(l.light_lux!=null)     rows.push(row('光照强度', l.light_lux.toFixed(0)+' lux'));
      } else {
        rows.push('<div class="empty">暂无读数</div>');
      }
      const warn = d.need_water
        ? '<div class="alert">土壤湿度 ' + (l?l.soil_moisture.toFixed(1):'-') +
          '% 低于阈值 ' + d.dry_threshold + '%，该浇水了！</div>'
        : '<div class="ok">水分充足，无需浇水</div>';
      return '<div class="card">' +
        '<div class="row"><span class="k">'+esc(d.name)+'</span>'+
        '<span class="k" style="font-size:12px">'+esc(d.code)+'</span></div>' +
        (d.plant_name ? '<div class="row"><span class="k">植物</span><span>'+esc(d.plant_name)+'</span></div>' : '') +
        rows.join('') +
        '<div class="row"><span class="k">最后上报</span><span style="font-size:12px">'+
        (l?new Date(l.created_at).toLocaleString('zh-CN'):'-')+'</span></div>' +
        warn + '</div>';
    }).join('');
  }catch(e){
    document.getElementById('list').innerHTML =
      '<div class="empty">读取失败：'+esc(String(e))+'</div>';
  }
}
function row(k,v){
  return '<div class="row"><span class="k">'+k+'</span><span class="v">'+v+'</span></div>';
}
function esc(s){
  return String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
}
load();
setInterval(load,5000);
</script>
</body>
</html>""")


@router.get("/dryness-report")
def get_dryness_report(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return dryness_report(db, current_user.id, datetime.utcnow())


@router.get("/{code}", response_model=DeviceResponse)
def get_device(
    code: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """单台花盆详情：本人可看，他人 403，不存在 404。"""
    device = db.query(Device).filter(Device.code == normalize_device_code(code)).first()
    if device is None:
        raise HTTPException(status_code=404, detail="设备不存在")
    if device.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="无权查看该花盆")
    return _device_response(db, device)


@router.get("/{code}/qr", response_model=DeviceQrResponse)
def get_device_qr(
    code: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """出示花盆二维码：payload 必须与 build_qr_payload 完全一致。"""
    device = db.query(Device).filter(Device.code == normalize_device_code(code)).first()
    if device is None:
        raise HTTPException(status_code=404, detail="设备不存在")
    if device.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="无权查看该花盆")
    try:
        payload = build_qr_payload(device.code)
    except ValueError:
        # 历史库里的非法编号不能 500，明确提示无法生成
        raise HTTPException(status_code=400, detail="设备编号格式不正确，无法生成二维码")
    return DeviceQrResponse(
        code=device.code,
        payload=payload,
        # 与 _has_plant 同口径：纯空白名视为空盆；非法历史样式归一为 None
        plant_name=(device.plant_name or "").strip() or None,
        plant_style=_normalize_style(device.plant_style),
    )


# ══════════════════════════════════════════════════════════════════════════
# 管理后台"设备管理"模块（移植自阈值告警/标定方案）
# ── 连续越界达到设备设定时长时产生告警。
# ══════════════════════════════════════════════════════════════════════════

# ── 序列化 ────────────────────────────────────────────────────────────────

def _calibration(device: Device) -> CalibrationPayload:
    return CalibrationPayload(
        airRaw=device.air_raw if device.air_raw is not None else 3200,
        waterRaw=device.water_raw if device.water_raw is not None else 1300,
        source=device.calibration_source,
    )


def _reading(device: Device, row: SensorReading) -> ReadingResponse:
    return ReadingResponse(
        id=row.id,
        device_code=device.code,
        soil_moisture=row.soil_moisture,
        soil_temp=row.soil_temp,
        air_temp=row.air_temp,
        air_humidity=row.air_humidity,
        light_lux=row.light_lux,
        created_at=row.created_at,
    )


def _is_online_at(device: Device, now: datetime) -> bool:
    return bool(device.last_seen) and (now - device.last_seen).total_seconds() <= ONLINE_WINDOW_SECONDS


def _admin_device(device: Device, latest: SensorReading = None) -> AdminDeviceResponse:
    return AdminDeviceResponse(
        id=device.id,
        code=device.code,
        name=device.name or "",
        plant_name=device.plant_name or None,
        location=device.location or None,
        firmware=device.firmware or None,
        ip_address=device.ip_address or None,
        report_interval=device.report_interval or 10,
        enabled=bool(device.enabled),
        online=_is_online_at(device, datetime.utcnow()),
        last_seen=device.last_seen,
        created_at=device.created_at,
        updated_at=device.updated_at,
        thresholds=_thresholds(device),
        calibration=_calibration(device),
        latest_reading=_reading(device, latest) if latest else None,
    )


def _alert(device: Optional[Device], row: DeviceAlert) -> DeviceAlertResponse:
    return DeviceAlertResponse(
        id=row.id,
        device_id=row.device_id,
        device_code=device.code if device else "",
        device_name=device.name if device else None,
        metric=row.metric,
        label=row.label,
        value=row.value,
        threshold=row.threshold,
        direction=row.direction,
        level=row.level or "warn",
        hint=row.hint,
        acknowledged=bool(row.acknowledged),
        acknowledged_at=row.acknowledged_at,
        started_at=row.started_at,
        resolved_at=row.resolved_at,
        created_at=row.created_at,
    )


# ── 判定 ──────────────────────────────────────────────────────────────────

# 指标对应阈值字段、单位和处理建议。土壤过干保留原有高优先级。
_SENSOR_RULES = {
    "soil_moisture": ("土壤湿度", "moistureMin", "moistureMax", "%", "建议检查浇水", "注意积水烂根"),
    "soil_temp": ("土壤温度", "tempMin", "tempMax", "℃", "", ""),
    "air_temp": ("空气温度", "airTempMin", "airTempMax", "℃", "建议移入室内", "建议遮阴通风"),
    "air_humidity": ("空气湿度", "airHumidityMin", "airHumidityMax", "%", "可喷雾加湿", "建议通风防霉"),
    "light_lux": ("光照", "luxMin", "luxMax", " lx", "建议增加光照", "注意晒伤"),
}


def _alert_margin(lower: float, upper: float) -> float:
    """恢复判定用的回差：区间宽度的 5%，且不小于 1 个物理单位。"""
    return max(1.0, (upper - lower) * 0.05)


def _breach_direction(value: float, lower: float, upper: float, held: Optional[str], margin: float) -> Optional[str]:
    """把读数翻译成越界方向。已有告警时按回差判断是否仍算越界。"""
    if held == "below":
        if value < lower + margin:
            return "below"
        return "above" if value > upper else None
    if held == "above":
        if value > upper - margin:
            return "above"
        return "below" if value < lower else None
    if value < lower:
        return "below"
    if value > upper:
        return "above"
    return None


def _active_automatic_alerts(db: Session, device_id: int):
    return db.query(DeviceAlert).filter(
        DeviceAlert.device_id == device_id, DeviceAlert.resolved_at.is_(None), DeviceAlert.metric != "manual",
    )


def _evaluate(db: Session, device: Device, reading: SensorReading, previous_seen: Optional[datetime], payload: ReadingCreate) -> List[DeviceAlert]:
    """写入越界告警，并返回本次新建的告警行（调用方提交后负责实时推送）。"""
    created: List[DeviceAlert] = []
    now = reading.created_at
    active = {row.metric: row for row in _active_automatic_alerts(db, device.id)}
    offline = active.pop("online", None)
    if offline is not None:
        offline.resolved_at = now
    if not device.enabled or not device.alarm_enabled:
        return created

    # 间隔超过三倍上报周期时，无法确认这段时间持续越界。
    max_gap = timedelta(seconds=3 * (device.report_interval or 10))
    pending = device.alert_pending if previous_seen and now - previous_seen <= max_gap else {}
    next_pending = {}
    thresholds = _thresholds(device)
    hour = now.replace(tzinfo=timezone.utc).astimezone(ALERT_TIMEZONE).hour
    daylight = DAYLIGHT_START_HOUR <= hour < DAYLIGHT_END_HOUR
    for metric, (label, min_key, max_key, unit, low_hint, high_hint) in _SENSOR_RULES.items():
        value = getattr(reading, metric)
        row = active.get(metric)
        excluded = (metric == "soil_moisture" and payload.soil_moisture_simulated) or (
            metric == "soil_temp" and payload.soil_temp_simulated
        )
        if excluded or (value is None and metric != "light_lux"):
            if row is not None:
                row.resolved_at = now
            continue

        lower, upper = getattr(thresholds, min_key), getattr(thresholds, max_key)
        if value is None:
            direction, limit, hint = "missing", None, "光照传感器未接入或读取失败"
        elif metric == "light_lux" and not daylight:
            direction = None
        else:
            held = row.direction if row is not None else None
            direction = _breach_direction(value, lower, upper, held, _alert_margin(lower, upper))
            if direction == "below":
                limit = lower
                hint = f"低于下限 {lower:g}{unit}" + (f"，{low_hint}" if low_hint else "")
            elif direction == "above":
                limit = upper
                hint = f"高于上限 {upper:g}{unit}" + (f"，{high_hint}" if high_hint else "")
            else:
                limit, hint = None, None

        if row is not None:
            if row.direction == direction:
                row.value = value
                continue
            row.resolved_at = now
        if direction is None:
            continue

        previous = pending.get(metric)
        started = datetime.fromisoformat(previous[1]) if previous and previous[0] == direction else now
        if (now - started).total_seconds() < thresholds.durationSeconds:
            next_pending[metric] = [direction, started.isoformat()]
            continue
        row = DeviceAlert(
            device_id=device.id, metric=metric, label=label, value=value, threshold=limit,
            direction=direction, level="danger" if metric == "soil_moisture" and direction == "below" else "warn",
            hint=hint, started_at=started, created_at=now,
        )
        db.add(row)
        created.append(row)
    if next_pending != device.alert_pending:
        device.alert_pending = next_pending
    return created


def _alert_push_payload(device: Device, row: DeviceAlert) -> dict:
    """把一条越界告警翻译成 App 端的通知文案（标题短、正文给出处理建议）。"""
    title = {
        "below": f"{row.label}偏低",
        "above": f"{row.label}偏高",
        "missing": f"{row.label}无读数",
    }.get(row.direction or "", f"{row.label}异常")
    body = row.hint or "请检查花盆状态"
    if device.plant_name:
        body = f"{device.plant_name} · {body}"
    return {
        "action": "alert",
        "data": {
            "type": "device_alert",
            "reminder_type": "device_alert",
            "id": row.id,
            "title": title,
            "body": body,
            "level": row.level,
            "device_code": device.code,
        },
    }


def _expo_alert_body(token: str, data: dict) -> dict:
    """Expo Push 请求体；categoryId 让锁屏的远程通知也带「今日不再提醒」按钮。"""
    return {
        "to": token, "title": data["title"], "body": data["body"],
        "channelId": "default", "sound": "default",
        "categoryId": "alert_actions",
        "data": {"type": data["type"], "alert_id": data["id"]},
    }


async def _send_expo_alert(token: str, payload: dict) -> bool:
    """App 不在线时的兜底通道：走 Expo Push，锁屏/后台也能收到系统通知。"""
    data = payload["data"]
    try:
        async with httpx.AsyncClient(timeout=3) as client:
            response = await client.post(EXPO_PUSH_URL, json=_expo_alert_body(token, data))
            response.raise_for_status()
            result = response.json()
    except (httpx.HTTPError, ValueError):
        logger.warning("Expo 推送设备告警失败 token=%s", token[-12:])
        return False
    ticket = result.get("data") if isinstance(result, dict) else None
    if isinstance(ticket, dict) and ticket.get("status") == "ok":
        return True
    logger.warning("Expo 未接受设备告警：%s", ticket)
    return False


# 同一「指标 + 方向」在窗口内只推送一次，避免传感器在阈值附近抖动时刷屏。
ALERT_PUSH_COOLDOWN_SECONDS = 1800


def _push_key(row: DeviceAlert) -> str:
    return f"{row.metric}:{row.direction}"


def _alert_mute_active(owner: Optional[User], now: datetime) -> bool:
    """用户点过「今日不再提醒」且还没到期：只入库、不推送。"""
    until = owner.alert_muted_until if owner else None
    return until is not None and now < until


def _push_blocked_by_cooldown(device: Device, row: DeviceAlert, pushed_at: dict, now: datetime) -> bool:
    """判断这条告警是否落在静默窗口内；级别升级（warn→danger）穿透窗口。"""
    entry = pushed_at.get(_push_key(row))
    if not isinstance(entry, dict):
        return False
    try:
        last_at = datetime.fromisoformat(entry["at"])
    except (KeyError, TypeError, ValueError):
        return False
    if last_at.tzinfo is not None:
        last_at = last_at.astimezone(timezone.utc).replace(tzinfo=None)
    if row.level == "danger" and entry.get("level") != "danger":
        return False
    # 未来时间戳按原值比较，elapsed 为负同样落在窗口内，静默期会相应延长：
    # 方向是少推，但绝不抛异常、也不影响设备上报。
    elapsed = (now - last_at).total_seconds()
    if elapsed < ALERT_PUSH_COOLDOWN_SECONDS:
        logger.debug("设备 %s 的 %s 仍在静默窗口内（%.0fs）", device.code, _push_key(row), elapsed)
        return True
    return False


async def _push_new_alerts(db: Session, device: Device, rows: List[DeviceAlert]) -> None:
    """刚入库的越界告警推给花盆主人；同一指标+方向在静默窗口内不重复推送。"""
    if not rows or device.user_id is None:
        return
    owner = db.get(User, device.user_id)
    token = owner.expo_push_token if owner else None
    now = datetime.utcnow()
    if _alert_mute_active(owner, now):
        logger.info("设备 %s 的告警已静音（截止 %s），本次只入库", device.code, owner.alert_muted_until)
        return
    raw_pushed_at = device.alert_pushed_at
    pushed_at = dict(raw_pushed_at) if isinstance(raw_pushed_at, dict) else {}
    changed = False
    for row in rows:
        db.refresh(row)
        if _push_blocked_by_cooldown(device, row, pushed_at, now):
            logger.info("设备告警 %s 在静默窗口内，跳过推送", row.id)
            continue
        payload = _alert_push_payload(device, row)
        try:
            delivered = await connection_manager.push_notification(device.user_id, payload)
        except Exception:  # 推送失败不能影响设备上报
            logger.exception("推送设备告警失败 device=%s alert=%s", device.code, row.id)
            delivered = False
        if not delivered and token:
            try:
                delivered = await _send_expo_alert(token, payload)
            except Exception:  # 实时通道挂了必须继续走 Expo，不能被同一个 except 吞掉
                logger.exception("Expo 推送设备告警失败 device=%s alert=%s", device.code, row.id)
                delivered = False
        if delivered:
            pushed_at[_push_key(row)] = {"at": now.isoformat(), "level": row.level}
            changed = True
        else:
            logger.info("设备告警 %s 暂未送达（已入库）", row.id)
    if changed:
        device.alert_pushed_at = pushed_at
        db.commit()


def _sync_offline_alerts(db: Session, devices: List[Device]) -> None:
    """管理端同步设备状态时补齐离线事件，恢复由设备上报处理。"""
    now = datetime.utcnow()
    cutoff = now - timedelta(seconds=ONLINE_WINDOW_SECONDS)
    candidates = [d.id for d in devices if d.enabled and d.last_seen is not None and d.last_seen < cutoff]
    if not candidates:
        return
    stale = (
        db.query(Device).filter(Device.id.in_(candidates), Device.enabled.is_(True), Device.last_seen < cutoff)
        .order_by(Device.id).populate_existing().with_for_update().all()
    )
    active = {device_id for device_id, in db.query(DeviceAlert.device_id).filter(
        DeviceAlert.device_id.in_([d.id for d in stale]), DeviceAlert.metric == "online",
        DeviceAlert.resolved_at.is_(None),
    )}
    for device in stale:
        if device.id not in active:
            db.add(DeviceAlert(
                device_id=device.id, metric="online", label="设备连接", threshold=ONLINE_WINDOW_SECONDS,
                direction="offline", level="danger", started_at=device.last_seen, created_at=now,
                hint=f"超过 {ONLINE_WINDOW_SECONDS} 秒未收到上报，检查供电与 WiFi",
            ))
    db.commit()


def _apply_thresholds(device: Device, t: ThresholdPayload) -> None:
    if t.moistureMin >= t.moistureMax:
        raise HTTPException(status_code=400, detail="湿度下限必须小于上限")
    if t.tempMin >= t.tempMax:
        raise HTTPException(status_code=400, detail="土温下限必须小于上限")
    if t.airTempMin >= t.airTempMax:
        raise HTTPException(status_code=400, detail="空气温度下限必须小于上限")
    if t.airHumidityMin >= t.airHumidityMax:
        raise HTTPException(status_code=400, detail="空气湿度下限必须小于上限")
    if t.luxMin >= t.luxMax:
        raise HTTPException(status_code=400, detail="光照下限必须小于上限")
    device.moisture_min = t.moistureMin
    device.moisture_max = t.moistureMax
    device.temp_min = t.tempMin
    device.temp_max = t.tempMax
    device.air_temp_min = t.airTempMin
    device.air_temp_max = t.airTempMax
    device.air_humidity_min = t.airHumidityMin
    device.air_humidity_max = t.airHumidityMax
    device.lux_min = t.luxMin
    device.lux_max = t.luxMax
    device.alarm_enabled = t.alarm
    device.alert_duration_seconds = t.durationSeconds


def _apply_calibration(device: Device, c: CalibrationPayload) -> None:
    if c.airRaw <= c.waterRaw:
        raise HTTPException(status_code=400, detail="airRaw 应大于 waterRaw（干燥时 ADC 读数更高）")
    device.air_raw = c.airRaw
    device.water_raw = c.waterRaw
    device.calibration_source = c.source or "后台记录"


# ── 设备管理端点 ──────────────────────────────────────────────────────────

@admin_router.get("", response_model=AdminDeviceListResponse)
def admin_list_devices(
    search: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin_user),
):
    """设备列表：搜索 + 分页，每台设备带最新读数与在线状态。"""
    query = db.query(Device)
    if search:
        like = f"%{search}%"
        query = query.filter(
            (Device.code.like(like)) | (Device.name.like(like))
            | (Device.location.like(like)) | (Device.plant_name.like(like))
        )
    total = query.count()
    devices = (
        query.order_by(Device.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    _sync_offline_alerts(db, devices)

    latest_map: dict = {}
    codes = [d.code for d in devices]
    if codes:
        subq = (
            db.query(
                SensorReading.device_code.label("code"),
                func.max(SensorReading.created_at).label("last_at"),
            )
            .filter(SensorReading.device_code.in_(codes))
            .group_by(SensorReading.device_code)
            .subquery()
        )
        rows = (
            db.query(SensorReading)
            .join(subq, (SensorReading.device_code == subq.c.code)
                  & (SensorReading.created_at == subq.c.last_at))
            .all()
        )
        latest_map = {r.device_code: r for r in rows}

    items = [_admin_device(d, latest_map.get(d.code)) for d in devices]
    return {"total": total, "page": page, "page_size": page_size, "items": items}


@admin_router.get("/overview", response_model=DeviceOverviewResponse)
def devices_overview(
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin_user),
):
    """统计：设备总数 / 在线 / 离线 / 未确认告警数。"""
    devices = db.query(Device).all()
    _sync_offline_alerts(db, devices)

    now = datetime.utcnow()
    online = [d for d in devices if _is_online_at(d, now)]
    unacknowledged = db.query(DeviceAlert).filter(
        DeviceAlert.acknowledged.is_(False), DeviceAlert.resolved_at.is_(None)
    ).count()

    return DeviceOverviewResponse(
        total=len(devices),
        online=len(online),
        offline=len(devices) - len(online),
        unacknowledged_alerts=unacknowledged,
    )


@admin_router.post("", response_model=AdminDeviceResponse, status_code=201)
def admin_create_device(
    payload: AdminDeviceCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin_user),
):
    # 与扫码/认领同一套规范化：后台用小写编号建档也不会产生重复档案
    code = normalize_device_code(payload.code)
    if not is_valid_device_code(code):
        raise HTTPException(status_code=400, detail="设备编号格式不正确")
    if db.query(Device).filter(Device.code == code).first():
        raise HTTPException(status_code=400, detail="设备编号已存在")

    device = Device(
        code=code,
        name=payload.name or f"设备 {code}",
        location=payload.location or "",
    )
    if payload.thresholds:
        _apply_thresholds(device, payload.thresholds)
    if payload.calibration:
        _apply_calibration(device, payload.calibration)
    db.add(device)
    db.commit()
    db.refresh(device)
    return _admin_device(device)


@admin_router.get("/{code}", response_model=AdminDeviceResponse)
def admin_get_device(
    code: str,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin_user),
):
    device = db.query(Device).filter(Device.code == code).first()
    if not device:
        raise HTTPException(status_code=404, detail="设备不存在")
    _sync_offline_alerts(db, [device])
    latest = (
        db.query(SensorReading)
        .filter(SensorReading.device_code == code)
        .order_by(desc(SensorReading.created_at))
        .first()
    )
    return _admin_device(device, latest)


@admin_router.put("/{code}", response_model=AdminDeviceResponse)
def admin_update_device(
    code: str,
    payload: AdminDeviceUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin_user),
):
    """更新名称 / 位置 / 启用状态 / 阈值 / 标定。"""
    device = db.query(Device).filter(Device.code == code).with_for_update().first()
    if not device:
        raise HTTPException(status_code=404, detail="设备不存在")

    if payload.name is not None:
        device.name = payload.name.strip() or device.name
    if payload.location is not None:
        device.location = payload.location.strip()
    enabled_before = device.enabled
    thresholds_before = _thresholds(device)
    if payload.enabled is not None:
        device.enabled = payload.enabled
    if payload.thresholds:
        thresholds = thresholds_before.model_copy(update=payload.thresholds.model_dump(exclude_unset=True))
        _apply_thresholds(device, thresholds)
    if payload.calibration:
        _apply_calibration(device, payload.calibration)

    thresholds_after = _thresholds(device)
    if enabled_before != device.enabled or thresholds_before.alarm != device.alarm_enabled or payload.calibration:
        reset_plant_alerts(db, device, datetime.utcnow())
    elif thresholds_before.model_dump(exclude={"durationSeconds"}) != thresholds_after.model_dump(exclude={"durationSeconds"}):
        reset_environment(db, device, datetime.utcnow())

    if enabled_before != device.enabled or thresholds_before != thresholds_after:
        device.alert_pending = {}
        now = datetime.utcnow()
        for row in _active_automatic_alerts(db, device.id):
            if row.metric != "online" or not device.enabled:
                row.resolved_at = now

    db.commit()
    db.refresh(device)
    latest = (
        db.query(SensorReading)
        .filter(SensorReading.device_code == code)
        .order_by(desc(SensorReading.created_at))
        .first()
    )
    return _admin_device(device, latest)


@admin_router.get("/{code}/readings", response_model=List[ReadingResponse])
def admin_list_readings(
    code: str,
    hours: int = Query(24, ge=1, le=720),
    limit: int = Query(20, ge=1, le=500),
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin_user),
):
    """历史读数（按时间倒序，查 sensor_readings 表）。"""
    device = db.query(Device).filter(Device.code == code).first()
    if not device:
        raise HTTPException(status_code=404, detail="设备不存在")
    since = datetime.utcnow() - timedelta(hours=hours)
    rows = (
        db.query(SensorReading)
        .filter(SensorReading.device_code == code, SensorReading.created_at >= since)
        .order_by(desc(SensorReading.created_at))
        .limit(limit)
        .all()
    )
    return [_reading(device, r) for r in rows]


@admin_router.delete("/{code}", status_code=204)
def admin_delete_device(
    code: str,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin_user),
):
    """删除设备（级联清理读数与告警）。"""
    device = db.query(Device).filter(Device.code == code).with_for_update().first()
    if not device:
        raise HTTPException(status_code=404, detail="设备不存在")
    reset_plant_alerts(db, device, datetime.utcnow())
    db.query(SensorReading).filter(SensorReading.device_code == code).delete(synchronize_session=False)
    db.query(DeviceAlert).filter(DeviceAlert.device_id == device.id).delete(synchronize_session=False)
    db.delete(device)
    db.commit()
    return None


# ── 设备告警端点 ──────────────────────────────────────────────────────────

@alert_router.get("", response_model=DeviceAlertListResponse)
def list_alerts(
    acknowledged: Optional[bool] = None,
    metric: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin_user),
):
    """告警列表：可按确认状态与指标筛选，join 设备名。"""
    devices = db.query(Device).all()
    _sync_offline_alerts(db, devices)

    query = db.query(DeviceAlert)
    if acknowledged is not None:
        query = query.filter(DeviceAlert.acknowledged.is_(acknowledged))
    if metric:
        query = query.filter(DeviceAlert.metric == metric)
    total = query.count()
    rows = (
        query.order_by(DeviceAlert.created_at.desc(), DeviceAlert.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    by_id = {d.id: d for d in devices}
    items = [_alert(by_id[row.device_id], row) for row in rows if row.device_id in by_id]
    return {"total": total, "page": page, "page_size": page_size, "items": items}


@alert_router.post("", response_model=DeviceAlertResponse, status_code=201)
async def send_manual_alert(
    payload: ManualDeviceAlertCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin_user),
):
    """发布手动设备警告，写入告警列表并实时推送给花盆主人。"""
    code = normalize_device_code(payload.device_code)
    device = db.query(Device).filter(Device.code == code).with_for_update().first()
    if not device:
        raise HTTPException(status_code=404, detail="设备不存在")
    row = DeviceAlert(
        device_id=device.id, metric="manual", label=payload.title, hint=payload.message,
        level=payload.level, created_at=datetime.utcnow(),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    if device.user_id is not None:
        # 手动告警只写库不会弹窗，这里沿用水提醒的 WebSocket 通道实时推送；
        # 客户端收到后落成本地通知，前台也能立刻看到横幅。
        await connection_manager.push_notification(device.user_id, {
            "action": "alert",
            "data": {
                "type": "device_alert",
                "reminder_type": "device_alert",
                "id": row.id,
                "title": payload.title,
                "body": payload.message,
                "level": payload.level,
                "device_code": device.code,
            },
        })
    return _alert(device, row)


@alert_router.post("/{alert_id}/acknowledge", response_model=DeviceAlertResponse)
def acknowledge_alert(
    alert_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin_user),
):
    """确认告警，保留首次确认时间。"""
    row = db.query(DeviceAlert).filter(DeviceAlert.id == alert_id).with_for_update().first()
    if not row:
        raise HTTPException(status_code=404, detail="告警不存在")
    if not row.acknowledged:
        row.acknowledged = True
        row.acknowledged_at = datetime.utcnow()
        db.commit()
    db.refresh(row)
    device = db.query(Device).filter(Device.id == row.device_id).first()
    return _alert(device, row)
