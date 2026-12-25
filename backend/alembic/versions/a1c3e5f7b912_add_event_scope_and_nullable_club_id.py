"""add event scope and nullable club_id for school-wide events

Revision ID: a1c3e5f7b912
Revises: 9f4c2b8a1d10
Create Date: 2026-12-25 18:55:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a1c3e5f7b912"
down_revision: str | None = "9f4c2b8a1d10"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

event_scope_enum = sa.Enum("SCHOOL", "CLUB", name="event_scope")


def upgrade() -> None:
    """Add EventScope enum/column, make club_id nullable for SCHOOL events, enforce CHECK."""
    bind = op.get_bind()
    is_postgres = bind.dialect.name == "postgresql"

    if is_postgres:
        event_scope_enum.create(bind, checkfirst=True)

    with op.batch_alter_table("events") as batch_op:
        batch_op.add_column(
            sa.Column(
                "scope",
                event_scope_enum,
                nullable=False,
                server_default="CLUB",
            )
        )
        batch_op.alter_column(
            "club_id",
            existing_type=sa.Uuid(as_uuid=True),
            nullable=True,
        )
        batch_op.create_check_constraint(
            "ck_events_event_scope_club_consistency",
            "(scope = 'CLUB' AND club_id IS NOT NULL) OR (scope = 'SCHOOL' AND club_id IS NULL)",
        )
        batch_op.create_index("ix_events_scope_status", ["scope", "status"], unique=False)


def downgrade() -> None:
    """Revert EventScope and restore NOT NULL club_id (fails if SCHOOL events exist)."""
    bind = op.get_bind()
    school_count = bind.execute(
        sa.text("SELECT COUNT(*) FROM events WHERE scope = 'SCHOOL' OR club_id IS NULL")
    ).scalar_one()
    if school_count > 0:
        raise RuntimeError(
            f"Cannot downgrade: {school_count} SCHOOL event(s) exist with NULL club_id."
        )

    with op.batch_alter_table("events") as batch_op:
        batch_op.drop_index("ix_events_scope_status")
        batch_op.drop_constraint("ck_events_event_scope_club_consistency", type_="check")
        batch_op.alter_column(
            "club_id",
            existing_type=sa.Uuid(as_uuid=True),
            nullable=False,
        )
        batch_op.drop_column("scope")

    if bind.dialect.name == "postgresql":
        event_scope_enum.drop(bind, checkfirst=True)
