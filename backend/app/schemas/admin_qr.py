"""管理后台二维码接口的请求/响应模型（设计文档 §8.4）。"""
from pydantic import BaseModel, Field


class AdminDeviceQrResponse(BaseModel):
    """单台设备的二维码：payload 由后端签名生成，PNG 以 data URI 内嵌。"""

    code: str
    payload: str
    png_data_uri: str
    plant_name: str | None = None
    plant_style: str | None = None


class AdminQrSheetRequest(BaseModel):
    """批量生成 A4 贴纸页的请求；一次最多 50 个编号。"""

    codes: list[str] = Field(min_length=1, max_length=50)
