"""add declined to invitation status

Revision ID: d57c886b04a3
Revises: 1a6f3f140142
Create Date: 2026-12-23 13:39:09.709676

"""

from typing import Sequence, Union

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "d57c886b04a3"
down_revision: Union[str, Sequence[str], None] = "1a6f3f140142"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add DECLINED value to PostgreSQL invitation_status enum."""
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        with op.get_context().autocommit_block():
            op.execute("ALTER TYPE invitation_status ADD VALUE IF NOT EXISTS 'DECLINED'")


def downgrade() -> None:
    """No-op: PostgreSQL cannot drop a single enum value without recreating the type.

    Full downgrade to base drops the invitation_status type in the initial migration.
    """
    pass
