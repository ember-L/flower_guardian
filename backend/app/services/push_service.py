"""Expo Push 兜底通道。

WebSocket 只在 App 存活时可用（进程内连接、无离线队列），因此所有「用户可能
不在线」的通知都必须有一条系统级推送通道。本模块把这部分逻辑收敛到一处，
设备告警（devices.py）与养护提醒（tasks/reminder_tasks.py）共用。

约定：函数不抛异常。通知失败只是少一条推送，绝不能影响设备上报或调度任务。
"""
import logging
from typing import Optional

import httpx

logger = logging.getLogger(__name__)

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"

# Expo 的错误码：token 已失效（App 卸载/换机），调用方应把它从用户身上清掉。
DEVICE_NOT_REGISTERED = "DeviceNotRegistered"
REQUEST_FAILED = "RequestFailed"
UNKNOWN_ERROR = "UnknownError"


def mask_token(token: Optional[str]) -> str:
    """日志里只保留令牌尾部，避免完整推送地址进日志。"""
    return f"…{token[-8:]}" if token else "None"


def expo_message(
    token: str,
    *,
    title: str,
    body: str,
    data: dict,
    category_id: Optional[str] = None,
) -> dict:
    """构造单条 Expo 推送请求体。channelId 必须给，否则 Android 8+ 不展示。"""
    message = {
        "to": token,
        "title": title,
        "body": body,
        "channelId": "default",
        "sound": "default",
        "data": data,
    }
    if category_id:
        message["categoryId"] = category_id
    return message


async def send_expo_push(message: dict, *, timeout: float = 3.0) -> Optional[str]:
    """发送一条 Expo 推送。

    返回 None 表示 Expo 已受理；否则返回错误码字符串（如 DeviceNotRegistered、
    RequestFailed）。网络/解析异常一律折算成错误码，不向外抛。
    """
    token = message.get("to")
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.post(EXPO_PUSH_URL, json=message)
            response.raise_for_status()
            result = response.json()
    except (httpx.HTTPError, ValueError):
        logger.warning("Expo 推送请求失败 token=%s", mask_token(token))
        return REQUEST_FAILED

    ticket = result.get("data") if isinstance(result, dict) else None
    if isinstance(ticket, dict) and ticket.get("status") == "ok":
        return None

    details = ticket.get("details") if isinstance(ticket, dict) else None
    error = details.get("error") if isinstance(details, dict) else None
    logger.warning("Expo 未接受推送 token=%s：%s", mask_token(token), ticket)
    return error if isinstance(error, str) else UNKNOWN_ERROR
