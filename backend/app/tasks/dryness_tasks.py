"""Send pending plant alerts from the regular backend scheduler."""
import logging
from datetime import datetime, timedelta

import httpx
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models.device import Device, PlantDrynessAlert
from app.models.user import User
from app.services.plant_dryness import ENVIRONMENT_RULES, sample_gap

logger = logging.getLogger(__name__)
EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"


def send_pending_dryness_alerts(db: Session, client: httpx.Client, now: datetime) -> int:
    retry_before = now - timedelta(minutes=5)
    pending = (
        db.query(PlantDrynessAlert)
        .join(Device, Device.id == PlantDrynessAlert.device_id)
        .join(User, User.id == PlantDrynessAlert.user_id)
        .filter(
            PlantDrynessAlert.resolved_at.is_(None), PlantDrynessAlert.push_sent_at.is_(None),
            PlantDrynessAlert.triggered_at >= now - timedelta(days=1),
            or_(PlantDrynessAlert.push_attempted_at.is_(None), PlantDrynessAlert.push_attempted_at <= retry_before),
            Device.user_id == PlantDrynessAlert.user_id, Device.enabled.is_(True), Device.alarm_enabled.is_(True),
            User.expo_push_token.is_not(None),
            or_(User.alert_muted_until.is_(None), User.alert_muted_until <= now),
        )
    )
    sent = 0
    for _ in range(20):
        event = pending.order_by(PlantDrynessAlert.id).with_for_update(of=PlantDrynessAlert, skip_locked=True).first()
        if event is None:
            break
        event.push_attempted_at = now
        device = db.get(Device, event.device_id)
        user = db.get(User, event.user_id)
        token = user.expo_push_token if user else None
        state = {}
        if device:
            state = ((device.environment_state or {}).get(event.metric) if event.metric else device.dryness_state) or {}
        still_active = (
            device and device.user_id == event.user_id and device.last_seen
            and now - device.last_seen <= sample_gap(device) and state.get("event_id") == event.id
        )
        if still_active and token:
            if event.metric:
                label, unit, *_ = ENVIRONMENT_RULES[event.metric]
                direction = "低于" if event.direction == "below" else "高于"
                title = f"{label}预警"
                body = f"{event.plant_name}的{label}已连续 {event.duration_seconds // 60} 分钟{direction} {event.threshold:g}{unit}。"
                kind = "plant_environment"
            else:
                title = "植物持续缺水预警"
                body = f"{event.plant_name}的土壤湿度已连续 {event.duration_days} 天低于 {event.threshold:g}%，请检查盆土。"
                kind = "plant_dryness"
            try:
                response = client.post(EXPO_PUSH_URL, json={
                    "to": token,
                    "title": title,
                    "body": body,
                    "channelId": "default",
                    "sound": "default",
                    "categoryId": "alert_actions",
                    "data": {"type": kind, "alert_id": event.id},
                })
                response.raise_for_status()
                result = response.json()
                ticket = result.get("data") if isinstance(result, dict) else None
                if not isinstance(ticket, dict):
                    raise ValueError("invalid Expo ticket")
                details = ticket.get("details")
                if ticket.get("status") == "ok":
                    event.push_sent_at = now
                    sent += 1
                elif isinstance(details, dict) and details.get("error") == "DeviceNotRegistered":
                    db.query(User).filter_by(id=event.user_id, expo_push_token=token).update(
                        {User.expo_push_token: None}, synchronize_session=False,
                    )
                else:
                    logger.warning("Expo did not accept plant alert %s", event.id)
            except (httpx.HTTPError, ValueError):
                logger.warning("Expo request failed for plant alert %s", event.id)
        db.commit()
    return sent


def deliver_dryness_alerts() -> None:
    with SessionLocal() as db, httpx.Client(timeout=5) as client:
        send_pending_dryness_alerts(db, client, datetime.utcnow())
