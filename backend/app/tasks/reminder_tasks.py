import logging
from datetime import date, datetime, timedelta
from sqlalchemy.orm import Session
from app.core.database import SessionLocal
from app.models.reminder import Reminder
from app.services.reminder_service import get_season_factor, get_weather_factor
from app.services.push_service import DEVICE_NOT_REGISTERED, expo_message, send_expo_push
from app.services.weather_service import get_current_weather
from app.services.connection_manager import connection_manager

logger = logging.getLogger(__name__)

TYPE_NAMES = {"water": "浇水", "fertilize": "施肥", "prune": "修剪"}

# 逾期检查每 3 小时跑一次，系统通知却会亮屏震动：同一提醒每天最多补发一次。
# 调度器与 API 同进程，进程内记录即可；重启后最多多提醒一次，不会重复轰炸。
_expo_sent_on: dict[int, date] = {}


def _prune_expo_sent(today: date) -> None:
    for reminder_id, sent_on in list(_expo_sent_on.items()):
        if sent_on < today:
            del _expo_sent_on[reminder_id]


def _plant_name(reminder: Reminder) -> str:
    if reminder.user_plant and reminder.user_plant.nickname:
        return reminder.user_plant.nickname
    if reminder.plant and reminder.plant.name:
        return reminder.plant.name
    return "植物"


async def _deliver_reminder(
    db: Session,
    reminder: Reminder,
    *,
    title: str,
    body: str,
    kind: str,
    today: date,
) -> bool:
    """推一条提醒：WebSocket 优先，App 不在线时落到 Expo 系统通知。"""
    data = {
        "id": reminder.id,
        "type": kind,
        "title": title,
        "body": body,
        "reminder_type": reminder.type,
        "plant_name": _plant_name(reminder),
    }
    try:
        if await connection_manager.push_notification(reminder.user_id, {"action": "reminder", "data": data}):
            return True
    except Exception:  # 实时通道失败不能挡住系统通知
        logger.exception("WebSocket 推送提醒失败 reminder=%s", reminder.id)

    user = reminder.user
    token = user.expo_push_token if user else None
    if not token:
        return False
    if _expo_sent_on.get(reminder.id) == today:
        logger.debug("提醒 %s 今日已发过系统通知，跳过", reminder.id)
        return False

    error = await send_expo_push(expo_message(
        token,
        title=title,
        body=body,
        data={"type": kind, "reminder_id": reminder.id, "reminder_type": reminder.type},
    ))
    if error is None:
        _expo_sent_on[reminder.id] = today
        return True
    if error == DEVICE_NOT_REGISTERED:
        user.expo_push_token = None
        db.commit()
        logger.info("用户 %s 的 Expo token 已失效，已清除", user.id)
    return False


async def check_upcoming_reminders():
    """检查即将到期的提醒"""
    db = SessionLocal()
    try:
        now = datetime.utcnow()
        tomorrow = now + timedelta(days=1)

        # 查找明天需要提醒的记录
        reminders = db.query(Reminder).filter(
            Reminder.enabled == True,
            Reminder.next_due <= tomorrow,
            Reminder.next_due >= now
        ).all()

        for reminder in reminders:
            print(f"Reminder due: {reminder.id}, type: {reminder.type}")

        return len(reminders)
    finally:
        db.close()


async def refresh_weather_factors():
    """刷新所有活跃提醒的天气系数"""
    db = SessionLocal()
    try:
        reminders = db.query(Reminder).filter(
            Reminder.enabled == True,
            Reminder.location.isnot(None)
        ).all()

        season_factor = get_season_factor()

        for reminder in reminders:
            if reminder.location:
                try:
                    weather = await get_current_weather(reminder.location)
                    if weather:
                        reminder.weather_factor = get_weather_factor(
                            weather.get("temperature"),
                            weather.get("humidity"),
                            weather.get("precipitation")
                        )
                except Exception as e:
                    print(f"Failed to get weather for {reminder.location}: {e}")

        db.commit()
        return len(reminders)
    finally:
        db.close()


async def send_daily_reminders():
    """每日定时发送提醒：WebSocket 优先，App 不在线时走 Expo 系统通知。"""
    db = SessionLocal()
    try:
        now = datetime.utcnow()
        today = now.date()
        _prune_expo_sent(today)

        # 查找当天需要提醒的记录（已过期或即将到期）
        due_threshold = now + timedelta(hours=2)  # 未来2小时内也算
        reminders = db.query(Reminder).filter(
            Reminder.enabled == True,
            Reminder.next_due <= due_threshold
        ).all()

        success_count = 0
        for reminder in reminders:
            plant_name = _plant_name(reminder)
            reminder_type = TYPE_NAMES.get(reminder.type, "养护")
            delivered = await _deliver_reminder(
                db,
                reminder,
                title="🌱 养护提醒",
                body=f'您的"{plant_name}"需要{reminder_type}啦！',
                kind="daily_reminder",
                today=today,
            )
            if delivered:
                success_count += 1
                logger.info("[Push] 提醒用户 %s：%s 需要 %s", reminder.user_id, plant_name, reminder_type)

        logger.info("发送了 %s 条养护提醒", success_count)
        return success_count
    finally:
        db.close()


async def send_overdue_reminders():
    """发送逾期未处理的提醒：WebSocket 优先，App 不在线时走 Expo 系统通知。"""
    db = SessionLocal()
    try:
        now = datetime.utcnow()
        today = now.date()
        _prune_expo_sent(today)

        # 查找已逾期超过1小时的提醒
        overdue_threshold = now - timedelta(hours=1)
        reminders = db.query(Reminder).filter(
            Reminder.enabled == True,
            Reminder.next_due < overdue_threshold
        ).all()

        for reminder in reminders:
            plant_name = _plant_name(reminder)
            overdue_type = TYPE_NAMES.get(reminder.type, "养护")
            await _deliver_reminder(
                db,
                reminder,
                title="⚠️ 提醒逾期",
                body=f'您的"{plant_name}"需要{overdue_type}，不要忘记哦！',
                kind="reminder",
                today=today,
            )

        return len(reminders)
    finally:
        db.close()


async def test_ws_push(user_id: int):
    """通过 WebSocket 发送测试推送"""

    print(f"[Push] 发送测试推送给用户 {user_id}")

    result = await connection_manager.push_notification(
        user_id,
        {
            "action": "reminder",
            "data": {
                "id": 0,
                "type": "reminder",
                "title": "🧪 WebSocket 测试",
                "body": "这是一条 WebSocket 测试推送，收到此消息说明连接正常！",
                "reminder_type": "test",
                "plant_name": "测试植物",
            }
        }
    )

    if result:
        print(f"[Push] 测试推送成功 - 用户 {user_id} 的连接在线")
    else:
        print(f"[Push] 测试推送失败 - 用户 {user_id} 可能没有连接")

    return result


async def test_all_connections():
    """测试所有连接"""

    ws_count = len(connection_manager.ws_connections)

    print(f"[连接状态] WebSocket: {ws_count}")
    print(f"[连接状态] WebSocket 用户: {list(connection_manager.ws_connections.keys())}")

    return {
        "websocket_connections": ws_count,
        "websocket_users": list(connection_manager.ws_connections.keys())
    }
