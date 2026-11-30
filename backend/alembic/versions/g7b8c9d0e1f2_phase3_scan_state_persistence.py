"""phase3_scan_state_persistence

Revision ID: g7b8c9d0e1f2
Revises: f6a7b8c9d0e1
Create Date: 2026-11-26 11:35:00.000000

Phase 3:
- Persist scan pipeline stage state, progress messages, error diagnostics,
  cooperative cancellation flags, and timestamped stage history on scans.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "g7b8c9d0e1f2"
down_revision: Union[str, Sequence[str], None] = "f6a7b8c9d0e1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    cols = {col["name"] for col in sa.inspect(op.get_bind()).get_columns("scans")}
    if "current_phase" not in cols:
        op.add_column("scans", sa.Column("current_phase", sa.String(length=60), nullable=True))
    if "progress_message" not in cols:
        op.add_column("scans", sa.Column("progress_message", sa.Text(), nullable=True))
    if "error_message" not in cols:
        op.add_column("scans", sa.Column("error_message", sa.Text(), nullable=True))
    if "cancel_requested" not in cols:
        op.add_column("scans", sa.Column("cancel_requested", sa.Boolean(), nullable=False, server_default="0"))
    if "phase_history_json" not in cols:
        op.add_column("scans", sa.Column("phase_history_json", sa.Text(), nullable=True))


def downgrade() -> None:
    cols = {col["name"] for col in sa.inspect(op.get_bind()).get_columns("scans")}
    for name in ("phase_history_json", "cancel_requested", "error_message", "progress_message", "current_phase"):
        if name in cols:
            op.drop_column("scans", name)
