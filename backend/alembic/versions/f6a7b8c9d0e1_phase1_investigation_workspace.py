"""phase1_investigation_workspace

Revision ID: f6a7b8c9d0e1
Revises: e5f6a7b8c9d0
Create Date: 2026-11-26 10:55:00.000000

Phase 1:
- Add finding_investigations, investigation_notes, and investigation_events tables
  to support persistent analyst finding investigations, notes, remediation, and timelines.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "f6a7b8c9d0e1"
down_revision: Union[str, Sequence[str], None] = "e5f6a7b8c9d0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    existing_tables = set(sa.inspect(op.get_bind()).get_table_names())

    if "finding_investigations" not in existing_tables:
        op.create_table(
            "finding_investigations",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column(
                "finding_id",
                sa.String(length=36),
                sa.ForeignKey("findings.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("status", sa.String(length=40), nullable=False, server_default="OPEN"),
            sa.Column("remediation_status", sa.String(length=40), nullable=False, server_default="NOT_STARTED"),
            sa.Column("remediation_summary", sa.Text(), nullable=True),
            sa.Column("verification_status", sa.String(length=40), nullable=False, server_default="UNVERIFIED"),
            sa.Column("verification_scan_id", sa.String(length=36), nullable=True),
            sa.Column("opened_by_user_id", sa.String(length=36), nullable=True),
            sa.Column("opened_by_email", sa.String(length=255), nullable=True),
            sa.Column("updated_by_user_id", sa.String(length=36), nullable=True),
            sa.Column("updated_by_email", sa.String(length=255), nullable=True),
            sa.Column("opened_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("remediation_updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_finding_investigations_finding_id", "finding_investigations", ["finding_id"], unique=True)
        op.create_index("ix_finding_investigations_status", "finding_investigations", ["status"])
        op.create_index("ix_finding_investigations_verification_scan_id", "finding_investigations", ["verification_scan_id"])

    if "investigation_notes" not in existing_tables:
        op.create_table(
            "investigation_notes",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column(
                "finding_id",
                sa.String(length=36),
                sa.ForeignKey("findings.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "investigation_id",
                sa.String(length=36),
                sa.ForeignKey("finding_investigations.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("author_user_id", sa.String(length=36), nullable=True),
            sa.Column("author_name", sa.String(length=255), nullable=True),
            sa.Column("author_email", sa.String(length=255), nullable=True),
            sa.Column("content", sa.Text(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_investigation_notes_finding_id", "investigation_notes", ["finding_id"])
        op.create_index("ix_investigation_notes_investigation_id", "investigation_notes", ["investigation_id"])
        op.create_index("ix_investigation_notes_author_user_id", "investigation_notes", ["author_user_id"])
        op.create_index("ix_investigation_notes_created_at", "investigation_notes", ["created_at"])

    if "investigation_events" not in existing_tables:
        op.create_table(
            "investigation_events",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column(
                "finding_id",
                sa.String(length=36),
                sa.ForeignKey("findings.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "investigation_id",
                sa.String(length=36),
                sa.ForeignKey("finding_investigations.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("event_type", sa.String(length=60), nullable=False),
            sa.Column("title", sa.String(length=255), nullable=False),
            sa.Column("details", sa.Text(), nullable=True),
            sa.Column("actor_user_id", sa.String(length=36), nullable=True),
            sa.Column("actor_name", sa.String(length=255), nullable=True),
            sa.Column("actor_email", sa.String(length=255), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_investigation_events_finding_id", "investigation_events", ["finding_id"])
        op.create_index("ix_investigation_events_investigation_id", "investigation_events", ["investigation_id"])
        op.create_index("ix_investigation_events_event_type", "investigation_events", ["event_type"])
        op.create_index("ix_investigation_events_created_at", "investigation_events", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_investigation_events_created_at", table_name="investigation_events")
    op.drop_index("ix_investigation_events_event_type", table_name="investigation_events")
    op.drop_index("ix_investigation_events_investigation_id", table_name="investigation_events")
    op.drop_index("ix_investigation_events_finding_id", table_name="investigation_events")
    op.drop_table("investigation_events")

    op.drop_index("ix_investigation_notes_created_at", table_name="investigation_notes")
    op.drop_index("ix_investigation_notes_author_user_id", table_name="investigation_notes")
    op.drop_index("ix_investigation_notes_investigation_id", table_name="investigation_notes")
    op.drop_index("ix_investigation_notes_finding_id", table_name="investigation_notes")
    op.drop_table("investigation_notes")

    op.drop_index("ix_finding_investigations_verification_scan_id", table_name="finding_investigations")
    op.drop_index("ix_finding_investigations_status", table_name="finding_investigations")
    op.drop_index("ix_finding_investigations_finding_id", table_name="finding_investigations")
    op.drop_table("finding_investigations")
