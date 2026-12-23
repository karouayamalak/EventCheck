"""add notification outbox idempotency

Revision ID: 6e360ad6e72b
Revises: d57c886b04a3
Create Date: 2026-12-23 18:20:10.019233

"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "6e360ad6e72b"
down_revision: Union[str, Sequence[str], None] = "d57c886b04a3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add nullable outbox_event_id FK and (outbox_event_id, user_id) unique constraint."""
    with op.batch_alter_table("notifications") as batch_op:
        batch_op.add_column(sa.Column("outbox_event_id", sa.Uuid(), nullable=True))
        batch_op.create_foreign_key(
            "fk_notifications_outbox_event_id_outbox_events",
            "outbox_events",
            ["outbox_event_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.create_unique_constraint(
            "uq_notifications_outbox_user",
            ["outbox_event_id", "user_id"],
        )


def downgrade() -> None:
    """Remove outbox_event_id FK and unique constraint from notifications."""
    with op.batch_alter_table("notifications") as batch_op:
        batch_op.drop_constraint("uq_notifications_outbox_user", type_="unique")
        batch_op.drop_constraint(
            "fk_notifications_outbox_event_id_outbox_events",
            type_="foreignkey",
        )
        batch_op.drop_column("outbox_event_id")
