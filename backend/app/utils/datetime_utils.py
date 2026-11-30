"""
AISecGuard — UTC datetime normalization helpers.

SQLite drops tzinfo when reading DateTime(timezone=True) columns back.
Normalizing naive DB datetimes to UTC before ISO-8601 serialization guarantees
API clients parse timestamps as UTC and convert them accurately to local time.
"""

from datetime import datetime, timezone
from typing import Annotated

from pydantic import PlainSerializer


def ensure_utc(dt: datetime | None) -> datetime | None:
    """Attach UTC tzinfo to naive datetimes, or convert aware ones to UTC."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def utc_isoformat(dt: datetime | None) -> str | None:
    """Return an ISO-8601 UTC string ending with 'Z', or None."""
    utc_dt = ensure_utc(dt)
    if utc_dt is None:
        return None
    return utc_dt.isoformat().replace("+00:00", "Z")


def _serialize_utc_datetime(dt: datetime | None) -> str | None:
    return utc_isoformat(dt)


UtcDatetime = Annotated[
    datetime,
    PlainSerializer(_serialize_utc_datetime, return_type=str | None),
]
