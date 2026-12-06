import sys
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.api.endpoints import admin_system_config
from app.core.security import create_access_token
from app.models.system_config import SystemConfig
from app.models.user import User

ADMIN_PATH = "/api/admin/system-config/app-downloads"
PUBLIC_PATH = "/api/app-downloads"
APK_URL = "https://github.com/example/plant/releases/download/v1/app.apk"
IOS_URL = "https://testflight.apple.com/join/example"


def auth(username):
    return {"Authorization": f"Bearer {create_access_token({'sub': username})}"}


@pytest.fixture
def client():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    User.__table__.create(engine)
    SystemConfig.__table__.create(engine)
    with Session(engine) as db:
        for role in ("user", "admin"):
            db.add(User(username=role, email=f"{role}@example.com", password_hash="unused", role=role))
        db.add(SystemConfig(key="smtp.password", value="private"))
        db.commit()

    def db_session():
        with Session(engine) as db:
            yield db

    app = FastAPI()
    app.include_router(admin_system_config.router)
    app.include_router(admin_system_config.public_router)
    app.dependency_overrides[admin_system_config.get_db] = db_session
    with TestClient(app) as test_client:
        yield test_client
    engine.dispose()


def test_admin_publishes_and_clears_platform_links(client):
    assert client.get(PUBLIC_PATH).json() == {"android_url": "", "ios_url": ""}
    links = {"android_url": APK_URL, "ios_url": IOS_URL}
    payload = {"values": {**links, "android_url": f"  {APK_URL}  "}}
    assert client.put(ADMIN_PATH, json=payload).status_code == 401
    assert client.put(ADMIN_PATH, json=payload, headers=auth("user")).status_code == 403
    assert client.put(ADMIN_PATH, json=payload, headers=auth("admin")).status_code == 200

    response = client.get(PUBLIC_PATH)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == links

    assert client.put(ADMIN_PATH, json={"values": {"android_url": ""}}, headers=auth("admin")).status_code == 200
    assert client.get(PUBLIC_PATH).json() == {"android_url": "", "ios_url": IOS_URL}


@pytest.mark.parametrize("value", [
    "javascript:alert(1)",
    "//example.com/app.apk",
    "https:///app.apk",
    "https://alice:secret@example.com/app.apk",
    "https://example.com\\app.apk",
    "https://example.com/app name.apk",
])
def test_invalid_link_preserves_published_config(client, value):
    headers = auth("admin")
    assert client.put(ADMIN_PATH, json={"values": {"android_url": APK_URL}}, headers=headers).status_code == 200
    result = client.put(ADMIN_PATH, json={"values": {"android_url": "", "ios_url": value}}, headers=headers)
    assert result.status_code == 422
    assert client.get(PUBLIC_PATH).json() == {"android_url": APK_URL, "ios_url": ""}
