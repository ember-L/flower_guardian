import sys
from datetime import datetime
from pathlib import Path

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.api.endpoints import users
from app.models.user import User


@pytest.fixture
def api():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    User.__table__.create(engine)
    with Session(engine) as session:
        session.add(User(id=1, username="ember", email="ember@example.com", password_hash="x"))
        session.commit()
    app = FastAPI()
    app.include_router(users.router)

    def db():
        with Session(engine) as session:
            yield session

    def current_user(session: Session = Depends(users.get_db)) -> User:
        return session.query(User).filter_by(id=1).one()

    app.dependency_overrides[users.get_db] = db
    app.dependency_overrides[users.get_current_user] = current_user
    with TestClient(app) as client:
        yield client, engine
    engine.dispose()


def test_alert_mute_endpoint_sets_and_clears_the_deadline(api):
    client, engine = api
    until = "2026-12-06T15:59:59.999000"
    response = client.post("/api/users/alert-mute", json={"muted_until": until})
    assert response.status_code == 200
    assert response.json()["alert_muted_until"] == until
    with Session(engine) as session:
        assert session.get(User, 1).alert_muted_until == datetime(2026, 12, 6, 15, 59, 59, 999000)

    assert client.post("/api/users/alert-mute", json={"muted_until": None}).json()["alert_muted_until"] is None
    with Session(engine) as session:
        assert session.get(User, 1).alert_muted_until is None


def test_alert_mute_rejects_a_malformed_deadline(api):
    client, _ = api
    assert client.post("/api/users/alert-mute", json={"muted_until": "tomorrow"}).status_code == 422


def test_alert_mute_requires_login(api):
    client, _ = api
    client.app.dependency_overrides.pop(users.get_current_user)
    assert client.post("/api/users/alert-mute", json={"muted_until": None}).status_code == 401


def test_alert_mute_normalizes_a_utc_deadline_to_naive_utc(api):
    client, engine = api
    assert client.post("/api/users/alert-mute", json={"muted_until": "2026-12-06T15:59:59.999Z"}).status_code == 200
    with Session(engine) as session:
        assert session.get(User, 1).alert_muted_until == datetime(2026, 12, 6, 15, 59, 59, 999000)


def test_alert_mute_normalizes_a_posix_offset_deadline_to_naive_utc(api):
    client, engine = api
    assert client.post("/api/users/alert-mute", json={"muted_until": "2026-12-06T23:59:59.999+08:00"}).status_code == 200
    with Session(engine) as session:
        assert session.get(User, 1).alert_muted_until == datetime(2026, 12, 6, 15, 59, 59, 999000)

