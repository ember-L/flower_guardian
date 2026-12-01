"""API 公共依赖。

目前只放后台管理员鉴权：非 admin 一律 403。
新增模块从这里导入；存量 modules 本期不重构。
"""
from fastapi import Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User


def get_current_admin_user(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    """要求当前登录用户 role == "admin"，否则 403。"""
    if current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Admin access required")
    return current_user
