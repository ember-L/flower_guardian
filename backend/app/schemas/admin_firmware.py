"""管理后台固件接口的响应模型（设计 §8.4）。"""
from pydantic import BaseModel, Field


class AdminFirmwareItem(BaseModel):
    version: str
    file: str
    size: int = Field(..., ge=0)
    sha256: str = Field(..., pattern=r"^[0-9a-f]{64}$")
    built_at: str
    chip: str = "esp32s3"
    flash_size: str = "16MB"
    notes: str = ""


class AdminFirmwareList(BaseModel):
    items: list[AdminFirmwareItem]
