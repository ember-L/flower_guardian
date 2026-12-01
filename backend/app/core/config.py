import logging
import os
from typing import Optional

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    DATABASE_URL: str = "postgresql://user:password@localhost:5555/flower_guardian"
    SECRET_KEY: str = "secret-key-change-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # SMTP配置
    SMTP_HOST: str = "smtp.qq.com"
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = ""

    # DashScope AI配置
    DASHSCOPE_API_KEY: str = ""

    # 和风天气API配置
    HEFENG_KEY: str = ""

    class Config:
        env_file = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), ".env")
        extra = "ignore"


settings = Settings()

# 默认密钥只用于开发/测试：它写在公开仓库里，任何人都能据此伪造设备二维码签名。
# 这里只告警不抛异常，避免破坏本地开发与测试启动；正式部署必须设置 SECRET_KEY。
if settings.SECRET_KEY == "secret-key-change-in-production":
    logging.getLogger(__name__).warning(
        "SECRET_KEY 仍是默认值，二维码签名可被伪造；请在生产环境设置 SECRET_KEY"
    )
