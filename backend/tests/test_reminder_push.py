"""养护提醒的推送兜底：App 不在线时走 Expo 系统通知。"""
import sys
from datetime import datetime
from pathlib import Path

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.models.plant import Plant, UserPlant
from app.models.reminder import Reminder
from app.models.user import User
from app.services import connection_manager as manager_module
from app.services.push_service import DEVICE_NOT_REGISTERED
from app.tasks import reminder_tasks


class FrozenDateTime(datetime):
    current = datetime(2026, 12, 15, 9, 0)

    @classmethod
    def utcnow(cls):
        return cls.current


@pytest.fixture
def env(monkeypatch):
    reminder_tasks._expo_sent_on.clear()
    monkeypatch.setattr(reminder_tasks, "datetime", FrozenDateTime)

    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    for model in (User, Plant, UserPlant, Reminder):
        model.__table__.create(engine)
    with Session(engine) as db:
        db.add(User(id=1, username="ember", email="ember@example.com", password_hash="x",
                    expo_push_token="ExpoPushToken[owner]"))
        db.add(Plant(id=1, name="绿萝"))
        db.add(UserPlant(id=1, user_id=1, plant_id=1, plant_name="绿萝", nickname="小绿"))
        db.add(Reminder(id=1, user_id=1, user_plant_id=1, plant_id=1, type="water",
                        interval_days=7, enabled=True,
                        next_due=datetime(2026, 12, 15, 7, 0)))
        db.commit()

    sessions = []

    def session_factory():
        session = Session(engine)
        sessions.append(session)
        return session

    monkeypatch.setattr(reminder_tasks, "SessionLocal", session_factory)

    state = {"online": False, "sent": [], "error": None}

    async def push_notification(user_id, data):
        return state["online"]

    async def fake_send(message, *, timeout=3.0):
        state["sent"].append(message)
        return state["error"]

    monkeypatch.setattr(manager_module.connection_manager, "push_notification", push_notification)
    monkeypatch.setattr(reminder_tasks, "send_expo_push", fake_send)
    yield engine, state, monkeypatch
    for session in sessions:
        session.close()
    engine.dispose()
    reminder_tasks._expo_sent_on.clear()


def _user(engine) -> User:
    with Session(engine) as db:
        return db.get(User, 1)


def test_offline_app_falls_back_to_expo_system_notification(env):
    engine, state, _ = env
    import asyncio
    assert asyncio.run(reminder_tasks.send_daily_reminders()) == 1
    assert len(state["sent"]) == 1
    message = state["sent"][0]
    assert message["to"] == "ExpoPushToken[owner]"
    assert message["channelId"] == "default"
    assert message["title"] == "🌱 养护提醒"
    assert "小绿" in message["body"]
    assert message["data"]["type"] == "daily_reminder"
    assert message["data"]["reminder_id"] == 1


def test_online_app_uses_websocket_and_skips_expo(env):
    engine, state, _ = env
    state["online"] = True
    import asyncio
    assert asyncio.run(reminder_tasks.send_daily_reminders()) == 1
    assert state["sent"] == []


def test_overdue_check_does_not_spam_expo_on_the_same_day(env):
    engine, state, _ = env
    import asyncio
    asyncio.run(reminder_tasks.send_overdue_reminders())
    asyncio.run(reminder_tasks.send_overdue_reminders())
    assert len(state["sent"]) == 1


def test_invalid_token_is_cleared_after_device_not_registered(env):
    engine, state, _ = env
    state["error"] = DEVICE_NOT_REGISTERED
    import asyncio
    asyncio.run(reminder_tasks.send_daily_reminders())
    assert _user(engine).expo_push_token is None


def test_owner_without_token_does_not_call_expo(env):
    engine, state, _ = env
    with Session(engine) as db:
        db.get(User, 1).expo_push_token = None
        db.commit()
    import asyncio
    assert asyncio.run(reminder_tasks.send_daily_reminders()) == 0
    assert state["sent"] == []


def test_websocket_exception_still_falls_back_to_expo(env):
    engine, state, monkeypatch = env
    import asyncio

    async def broken_push(user_id, data):
        raise RuntimeError("socket died")

    monkeypatch.setattr(manager_module.connection_manager, "push_notification", broken_push)
    assert asyncio.run(reminder_tasks.send_daily_reminders()) == 1
    assert len(state["sent"]) == 1
