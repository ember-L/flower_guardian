"""Evaluate and report sustained plant sensor alerts."""
from datetime import datetime, timedelta, timezone
import re
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.models.device import Device, PlantDrynessAlert, SensorReading
from app.schemas.device import ReadingCreate, ThresholdPayload

# Initial settings for different plant types, expressed in percent and 24-hour days.
RULES = {
    "fern": ("蕨类", 40, 1, r"蕨|文竹|竹芋"),
    "flower": ("开花植物", 35, 2, r"月季|玫瑰|茉莉|栀子|兰花|蝴蝶兰|君子兰|文心兰|菊|绣球|三角梅|花"),
    "pothos": ("藤蔓植物", 30, 3, r"绿萝|常春藤|吊兰|藤|蔓|垂吊"),
    "fig": ("大叶观叶", 30, 4, r"龟背竹|琴叶榕|橡皮树|榕|大叶"),
    "snake": ("虎皮兰类", 20, 5, r"虎皮兰|虎尾兰|龙血树|剑叶"),
    "succulent": ("多肉植物", 15, 7, r"多肉|玉露|石莲|仙人掌|芦荟|熊童子|桃蛋|长寿花"),
}


# 指标、单位、后台上下限字段、低值持续秒数、高值持续秒数。
ENVIRONMENT_RULES = {
    "soil_moisture": ("土壤过湿", "%", None, "moistureMax", 0, 86400),
    "soil_temp": ("土壤温度", "℃", "tempMin", "tempMax", 7200, 7200),
    "air_temp": ("空气温度", "℃", "airTempMin", "airTempMax", 1800, 1800),
    "air_humidity": ("空气湿度", "%", "airHumidityMin", "airHumidityMax", 7200, 7200),
    "light_lux": ("光照", " lx", "luxMin", "luxMax", 14400, 1800),
}
SHANGHAI = ZoneInfo("Asia/Shanghai")


def sensor_thresholds(device: Device) -> ThresholdPayload:
    return ThresholdPayload(
        moistureMin=device.moisture_min if device.moisture_min is not None else 35,
        moistureMax=device.moisture_max if device.moisture_max is not None else 70,
        tempMin=device.temp_min if device.temp_min is not None else 12,
        tempMax=device.temp_max if device.temp_max is not None else 30,
        airTempMin=device.air_temp_min if device.air_temp_min is not None else 5,
        airTempMax=device.air_temp_max if device.air_temp_max is not None else 35,
        airHumidityMin=device.air_humidity_min if device.air_humidity_min is not None else 20,
        airHumidityMax=device.air_humidity_max if device.air_humidity_max is not None else 90,
        luxMin=device.lux_min if device.lux_min is not None else 500,
        luxMax=device.lux_max if device.lux_max is not None else 30000,
        alarm=bool(device.alarm_enabled),
        durationSeconds=device.alert_duration_seconds,
    )


def rule_for(device: Device) -> tuple[str, int, int]:
    if device.plant_style in RULES:
        label, threshold, days, _ = RULES[device.plant_style]
        return label, threshold, days
    for kind in ("succulent", "fern", "snake", "pothos", "fig", "flower"):
        label, threshold, days, keywords = RULES[kind]
        if re.search(keywords, device.plant_name or ""):
            return label, threshold, days
    return "通用植物", 30, 3


def sample_gap(device: Device) -> timedelta:
    return timedelta(seconds=max(300, 3 * (device.report_interval or 10)))


def reset_dryness(db: Session, device: Device, now: datetime) -> None:
    _resolve_event(db, device.dryness_state or {}, now)
    device.dryness_state = {}


def evaluate_dryness(
    db: Session, device: Device, moisture: float | None, now: datetime, previous_seen: datetime | None,
) -> None:
    if not (device.user_id and (device.plant_name or "").strip() and device.enabled and device.alarm_enabled):
        if device.dryness_state:
            reset_dryness(db, device, now)
        return

    _, threshold, days = rule_for(device)
    state = device.dryness_state or {}
    key = [device.user_id, device.plant_name, device.plant_style, threshold, days]
    if state.get("key") != key or previous_seen is None or now - previous_seen > sample_gap(device):
        reset_dryness(db, device, now)
        state = {"key": key}

    valid = moisture is not None and 0 <= moisture <= 100
    if not valid or moisture >= threshold:
        if state.get("since"):
            reset_dryness(db, device, now)
        next_state = {"key": key, "status": "normal" if valid else "unavailable"}
        if device.dryness_state != next_state:
            device.dryness_state = next_state
        return

    started_at = datetime.fromisoformat(state["since"]) if state.get("since") else now
    if state.get("event_id"):
        return
    if now - started_at >= timedelta(days=days):
        event = PlantDrynessAlert(
            device_id=device.id, user_id=device.user_id, plant_name=device.plant_name.strip(),
            threshold=threshold, duration_days=days, started_at=started_at, triggered_at=now,
        )
        db.add(event)
        db.flush()
        device.dryness_state = {"key": key, "since": started_at.isoformat(), "status": "alert", "event_id": event.id}
    elif not state.get("since"):
        device.dryness_state = {"key": key, "since": now.isoformat(), "status": "observing"}


def _resolve_event(db: Session, state: dict, now: datetime) -> None:
    if state.get("event_id"):
        event = db.get(PlantDrynessAlert, state["event_id"])
        if event and event.resolved_at is None:
            event.resolved_at = now


def reset_environment(db: Session, device: Device, now: datetime) -> None:
    for state in (device.environment_state or {}).values():
        _resolve_event(db, state, now)
    device.environment_state = {}


def reset_plant_alerts(db: Session, device: Device, now: datetime) -> None:
    reset_dryness(db, device, now)
    reset_environment(db, device, now)


def evaluate_environment(
    db: Session, device: Device, reading: SensorReading, payload: ReadingCreate, previous_seen: datetime | None,
) -> None:
    if not (device.user_id and (device.plant_name or "").strip() and device.enabled and device.alarm_enabled):
        if device.environment_state:
            reset_environment(db, device, reading.created_at)
        return

    now = reading.created_at
    local = now.replace(tzinfo=timezone.utc).astimezone(SHANGHAI)
    daylight = 6 <= local.hour < 20
    states = device.environment_state or {}
    thresholds = sensor_thresholds(device)
    next_states = {}
    for metric, (_, _, min_key, max_key, low_seconds, high_seconds) in ENVIRONMENT_RULES.items():
        value = getattr(reading, metric)
        simulated = (metric == "soil_moisture" and payload.soil_moisture_simulated) or (
            metric == "soil_temp" and payload.soil_temp_simulated
        )
        low = getattr(thresholds, min_key) if min_key else None
        high = getattr(thresholds, max_key)
        valid = value is not None and not simulated and (
            0 <= value <= 100 if metric in ("soil_moisture", "air_humidity") else
            value >= 0 if metric == "light_lux" else -40 <= value <= 125
        )
        state = states.get(metric, {})
        if valid and value > high:
            direction, limit, seconds = "above", high, high_seconds
        elif valid and low is not None and value < low and (metric != "light_lux" or daylight):
            direction, limit, seconds = "below", low, low_seconds
        else:
            _resolve_event(db, state, now)
            next_states[metric] = {"status": "normal" if valid else "unavailable"}
            continue

        key = [device.user_id, direction, limit, seconds]
        if metric == "light_lux" and direction == "below":
            key.append(local.date().isoformat())
        if state.get("key") != key or previous_seen is None or now - previous_seen > sample_gap(device):
            _resolve_event(db, state, now)
            state = {"key": key, "since": now.isoformat(), "status": "observing"}
        started_at = datetime.fromisoformat(state["since"])
        if not state.get("event_id") and (now - started_at).total_seconds() >= seconds:
            event = PlantDrynessAlert(
                device_id=device.id, user_id=device.user_id, plant_name=device.plant_name.strip(),
                threshold=limit, duration_days=0, metric=metric, direction=direction, duration_seconds=seconds,
                started_at=started_at, triggered_at=now,
            )
            db.add(event)
            db.flush()
            state = {**state, "status": "alert", "event_id": event.id}
        next_states[metric] = state
    if next_states != states:
        device.environment_state = next_states


def dryness_report(db: Session, user_id: int, now: datetime) -> dict:
    pots = []
    for device in db.query(Device).filter_by(user_id=user_id).order_by(Device.id):
        if not (device.plant_name or "").strip():
            continue
        label, threshold, days = rule_for(device)
        state = device.dryness_state or {}
        blocked_status = None
        if not device.enabled or not device.alarm_enabled:
            blocked_status = "disabled"
        elif not device.last_seen or now - device.last_seen > sample_gap(device):
            blocked_status = "unavailable"
        status = blocked_status or state.get("status", "unavailable")
        elapsed = 0
        if status in ("observing", "alert"):
            elapsed = max(0, int((device.last_seen - datetime.fromisoformat(state["since"])).total_seconds()))
        thresholds = sensor_thresholds(device)
        environment = []
        for metric, (metric_label, unit, min_key, max_key, low_seconds, high_seconds) in ENVIRONMENT_RULES.items():
            sensor_state = (device.environment_state or {}).get(metric, {})
            sensor_status = blocked_status or sensor_state.get("status", "unavailable")
            since = sensor_state.get("since") if sensor_status in ("observing", "alert") else None
            environment.append({
                "metric": metric, "label": metric_label, "unit": unit,
                "minimum": getattr(thresholds, min_key) if min_key else None, "maximum": getattr(thresholds, max_key),
                "low_seconds": low_seconds, "high_seconds": high_seconds, "status": sensor_status,
                "direction": sensor_state["key"][1] if since else None,
                "elapsed_seconds": max(0, int((device.last_seen - datetime.fromisoformat(since)).total_seconds())) if since else 0,
            })
        pots.append({
            "device_code": device.code, "plant_name": device.plant_name, "rule_name": label,
            "threshold": threshold, "duration_days": days, "status": status, "elapsed_seconds": elapsed, "environment": environment,
        })

    def utc(value: datetime | None) -> datetime | None:
        return value.replace(tzinfo=timezone.utc) if value else None

    # shortcut: 兼容旧版 App，缺水与环境历史分别取最近 30 条；需要翻页时再增加合并接口。
    history = db.query(PlantDrynessAlert).filter_by(user_id=user_id).order_by(
        PlantDrynessAlert.triggered_at.desc(), PlantDrynessAlert.id.desc(),
    )
    def snapshot(event: PlantDrynessAlert) -> dict:
        return {
            "id": event.id, "plant_name": event.plant_name, "threshold": event.threshold,
            "started_at": utc(event.started_at), "triggered_at": utc(event.triggered_at), "resolved_at": utc(event.resolved_at),
        }

    return {
        "pots": pots,
        "events": [{**snapshot(event), "duration_days": event.duration_days}
                   for event in history.filter(PlantDrynessAlert.metric.is_(None)).limit(30)],
        "environment_events": [{
            **snapshot(event), "metric": event.metric, "direction": event.direction, "duration_seconds": event.duration_seconds,
            "label": ENVIRONMENT_RULES[event.metric][0], "unit": ENVIRONMENT_RULES[event.metric][1],
        } for event in history.filter(PlantDrynessAlert.metric.in_(ENVIRONMENT_RULES)).limit(30)],
    }
