"""
AISecGuard — Security Policy Lookup Service
Reads active runtime enforcement policies and fallback settings.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.security_policy import SecurityPolicy
from app.models.system_setting import SystemSetting


def get_policy(db: Session, key: str) -> SecurityPolicy | None:
    """Return a SecurityPolicy row by key if present."""
    try:
        return db.execute(
            select(SecurityPolicy).where(SecurityPolicy.key == key)
        ).scalars().first()
    except Exception:
        return None


def is_policy_active(db: Session, key: str, default: bool = False) -> bool:
    """Return True if policy exists, is_enabled is True, and value parses truthy."""
    policy = get_policy(db, key)
    if policy is None:
        return default
    if not policy.is_enabled:
        return False
    return str(policy.value).strip().lower() in ("true", "1", "yes", "on")


def get_effective_max_upload_mb(db: Session) -> int:
    """Resolve effective upload limit (MB) from active SecurityPolicy -> SystemSetting -> Settings."""
    if int(settings.MAX_UPLOAD_SIZE_MB) <= 0:
        return 0

    policy = get_policy(db, "max_upload_size_mb")
    if policy is not None and policy.is_enabled:
        try:
            val = int(float(str(policy.value).strip()))
            if val > 0:
                return val
        except Exception:
            pass

    try:
        setting_row = db.execute(
            select(SystemSetting).where(SystemSetting.key == "max_upload_size_mb")
        ).scalars().first()
        if setting_row is not None:
            val = int(float(str(setting_row.value).strip()))
            if val > 0:
                return val
    except Exception:
        pass

    return int(settings.MAX_UPLOAD_SIZE_MB)
