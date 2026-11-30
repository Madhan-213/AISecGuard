"""
AISecGuard — Investigation Workspace ORM Models (Phase 1)
Stores persistent finding investigation states, remediation & verification tracking,
chronological analyst notes, and immutable investigation timeline events.
"""

import uuid
from datetime import datetime, timezone
from sqlalchemy import String, DateTime, ForeignKey, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import (
    InvestigationStatus,
    RemediationStatus,
    VerificationStatus,
)


class FindingInvestigation(Base):
    """
    Represents the analyst investigation & remediation state for a single Finding.
    Kept separate from Finding.severity and Scan.status.
    """

    __tablename__ = "finding_investigations"

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    finding_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("findings.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    status: Mapped[str] = mapped_column(
        String(40),
        nullable=False,
        default=InvestigationStatus.OPEN.value,
        index=True,
    )
    remediation_status: Mapped[str] = mapped_column(
        String(40),
        nullable=False,
        default=RemediationStatus.NOT_STARTED.value,
    )
    remediation_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    verification_status: Mapped[str] = mapped_column(
        String(40),
        nullable=False,
        default=VerificationStatus.UNVERIFIED.value,
    )
    verification_scan_id: Mapped[str | None] = mapped_column(
        String(36), nullable=True, index=True
    )

    opened_by_user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    opened_by_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    updated_by_user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    updated_by_email: Mapped[str | None] = mapped_column(String(255), nullable=True)

    opened_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    remediation_updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )

    # Relationships
    finding: Mapped["Finding"] = relationship("Finding", back_populates="investigation")
    notes: Mapped[list["InvestigationNote"]] = relationship(
        "InvestigationNote",
        back_populates="investigation",
        cascade="all, delete-orphan",
        order_by="InvestigationNote.created_at.asc()",
    )
    events: Mapped[list["InvestigationEvent"]] = relationship(
        "InvestigationEvent",
        back_populates="investigation",
        cascade="all, delete-orphan",
        order_by="InvestigationEvent.created_at.asc()",
    )

    def __repr__(self) -> str:
        return (
            f"<FindingInvestigation id={self.id!r} finding_id={self.finding_id!r} "
            f"status={self.status!r} remediation={self.remediation_status!r}>"
        )


class InvestigationNote(Base):
    """
    Chronological analyst investigation note attached to a finding and authenticated user.
    Append-only: adding a new note never overwrites existing notes.
    """

    __tablename__ = "investigation_notes"

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    finding_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("findings.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    investigation_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("finding_investigations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    author_user_id: Mapped[str | None] = mapped_column(String(36), nullable=True, index=True)
    author_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    author_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        index=True,
    )

    investigation: Mapped["FindingInvestigation"] = relationship(
        "FindingInvestigation", back_populates="notes"
    )


class InvestigationEvent(Base):
    """
    Chronological audit event within an investigation's lifecycle.
    Stores real timestamps and actor attribution for status changes, notes,
    remediation updates, and verification checks.
    """

    __tablename__ = "investigation_events"

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    finding_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("findings.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    investigation_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("finding_investigations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    event_type: Mapped[str] = mapped_column(String(60), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    details: Mapped[str | None] = mapped_column(Text, nullable=True)
    actor_user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    actor_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    actor_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
        index=True,
    )

    investigation: Mapped["FindingInvestigation"] = relationship(
        "FindingInvestigation", back_populates="events"
    )
