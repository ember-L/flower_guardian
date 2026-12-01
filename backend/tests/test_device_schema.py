import sys
from pathlib import Path

import pytest
from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.models.device import Device
from app.models.plant import UserPlant
from app.schemas.device import DeviceResponse, PotSetupRequest


def test_new_columns_exist():
    assert "plant_style" in Device.__table__.columns
    assert "device_code" in UserPlant.__table__.columns


def test_device_response_has_new_defaults():
    response = DeviceResponse(
        code="FG-ESP32-001",
        name="花盆 FG-ESP32-001",
        plant_name="",
        location="",
        firmware="",
        ip_address="",
    )
    assert response.plant_style is None
    assert response.online is False
    assert response.has_plant is False


def test_pot_setup_rejects_unknown_style():
    with pytest.raises(ValidationError):
        PotSetupRequest(plant_style="bonsai")
