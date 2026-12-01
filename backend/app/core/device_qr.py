"""设备二维码签名与解析。

二维码格式固定为 ``FG1:<DEVICE_CODE>:<SIG>``，其中
``SIG = HMAC-SHA256(SECRET_KEY, "FG1:<DEVICE_CODE>").hexdigest()[:8]``。
编号在读写前统一规范化为“去首尾空白 + 转大写”。
"""

import hashlib
import hmac
import re

from app.core.config import settings

QR_PREFIX = "FG1"
SIG_LENGTH = 8

DEVICE_CODE_PATTERN = re.compile(r"^[A-Z0-9][A-Z0-9_-]{2,63}$")
SIG_PATTERN = re.compile(rf"^[0-9a-fA-F]{{{SIG_LENGTH}}}$")


def normalize_device_code(raw: str | None) -> str:
    """去掉首尾空白并转大写；None 视为空串。"""
    if raw is None:
        return ""
    return raw.strip().upper()


def is_valid_device_code(code: str | None) -> bool:
    """编号是否合法；内部会先做规范化。"""
    return DEVICE_CODE_PATTERN.fullmatch(normalize_device_code(code)) is not None


def sign_device_code(code: str) -> str:
    """计算编号的 8 位十六进制签名。

    先规范化并校验编号，非法编号抛 ``ValueError``，避免为无效编号生成签名。
    """
    normalized = normalize_device_code(code)
    if not is_valid_device_code(normalized):
        raise ValueError("设备编号格式不正确")
    message = f"{QR_PREFIX}:{normalized}".encode()
    return hmac.new(
        settings.SECRET_KEY.encode(), message, hashlib.sha256
    ).hexdigest()[:SIG_LENGTH]


def build_qr_payload(code: str) -> str:
    """生成二维码内容 ``FG1:<DEVICE_CODE>:<SIG>``；非法编号抛 ``ValueError``。"""
    normalized = normalize_device_code(code)
    return f"{QR_PREFIX}:{normalized}:{sign_device_code(normalized)}"


def verify_device_signature(code: str, sig: str | None) -> bool:
    """校验签名是否匹配编号；编号或签名格式不符均返回 False。"""
    normalized = normalize_device_code(code)
    candidate = (sig or "").strip().lower()
    if not is_valid_device_code(normalized):
        return False
    if SIG_PATTERN.fullmatch(candidate) is None:
        return False
    return hmac.compare_digest(sign_device_code(normalized), candidate)


def parse_qr_payload(raw: str | None) -> tuple[str, str | None] | None:
    """解析扫描结果。

    - 三段式 ``FG1:<DEVICE_CODE>:<SIG>``：编号与 8 位十六进制签名格式合法时返回
      ``(code, sig)``（签名本身仍需调用方用 verify_device_signature 校验）。
    - 纯编号：规范化合法时返回 ``(code, None)``。
    - 其余情况（空串、前缀不符、段数不符、编号非法、签名格式非法）返回 ``None``。
    """
    if raw is None:
        return None
    text = raw.strip()
    if not text:
        return None
    if ":" in text:
        parts = text.split(":")
        if len(parts) != 3:
            return None
        prefix, code, sig = parts
        if prefix != QR_PREFIX:
            return None
        normalized = normalize_device_code(code)
        if not is_valid_device_code(normalized):
            return None
        if SIG_PATTERN.fullmatch(sig) is None:
            return None
        return normalized, sig.lower()
    normalized = normalize_device_code(text)
    if not is_valid_device_code(normalized):
        return None
    return normalized, None
