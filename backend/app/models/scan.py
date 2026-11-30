"""
AISecGuard — Scan ORM Model
Week 3: Represents a single security scan of an artifact.
"""

import json
import uuid
from datetime import datetime, timezone
from sqlalchemy import Boolean, String, DateTime, ForeignKey, Enum as SAEnum, Integer, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import ScanStatus, RiskLevel


class Scan(Base):
    """
    Represents a security scan of an artifact.

    A scan collects zero or more Findings.
    The overall risk_level is a preliminary classification computed from
    the findings — the full Risk Assessment Engine is planned for Week 5.
    """

    __tablename__ = "scans"

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    artifact_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("artifacts.id", ondelete="CASCADE"), nullable=False
    )
    scan_type: Mapped[str] = mapped_column(
        String(100), nullable=False, default="FULL"
    )
    status: Mapped[str] = mapped_column(
        SAEnum(ScanStatus, name="scan_status_enum"),
        nullable=False,
        default=ScanStatus.PENDING.value,
    )
    risk_level: Mapped[str] = mapped_column(
        SAEnum(RiskLevel, name="risk_level_enum"),
        nullable=False,
        default=RiskLevel.UNKNOWN.value,
    )
    risk_score: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0
    )
    started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    user_id: Mapped[str | None] = mapped_column(
        String(36), nullable=True, index=True
    )
    current_phase: Mapped[str | None] = mapped_column(
        String(60), nullable=True
    )
    progress_message: Mapped[str | None] = mapped_column(
        Text, nullable=True
    )
    error_message: Mapped[str | None] = mapped_column(
        Text, nullable=True
    )
    cancel_requested: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="0"
    )
    phase_history_json: Mapped[str | None] = mapped_column(
        Text, nullable=True
    )

    # Relationships
    artifact: Mapped["Artifact"] = relationship("Artifact", back_populates="scans")
    @property
    def job_id(self) -> str:
        return self.id

    @property
    def phase_history(self) -> list[dict]:
        if not self.phase_history_json:
            return []
        try:
            parsed = json.loads(self.phase_history_json)
            return parsed if isinstance(parsed, list) else []
        except Exception:
            return []

    findings: Mapped[list["Finding"]] = relationship(
        "Finding", back_populates="scan", cascade="all, delete-orphan"
    )

    def __repr__(self) -> str:
        return (
            f"<Scan id={self.id!r} artifact_id={self.artifact_id!r} "
            f"status={self.status!r} risk={self.risk_level!r}>"
        )
