"""add club platform website, leadership, event locations, and media tables

Revision ID: 9f4c2b8a1d10
Revises: 6e360ad6e72b
Create Date: 2026-12-25 16:10:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "9f4c2b8a1d10"
down_revision: str | None = "6e360ad6e72b"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_JSON_TYPE = sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


def upgrade() -> None:
    """Create additive M15-B club platform tables without altering existing records."""
    op.create_table(
        "club_website_configs",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("club_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("template_key", sa.String(length=32), server_default="minimal", nullable=False),
        sa.Column("cover_image_url", sa.String(length=500), nullable=True),
        sa.Column("contact_email", sa.String(length=255), nullable=True),
        sa.Column("social_links_json", _JSON_TYPE, nullable=False),
        sa.Column("theme_json", _JSON_TYPE, nullable=False),
        sa.Column("draft_sections_json", _JSON_TYPE, nullable=False),
        sa.Column("published_sections_json", _JSON_TYPE, nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["club_id"], ["clubs.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("club_id"),
    )

    op.create_table(
        "club_leadership_members",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("club_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("user_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("full_name", sa.String(length=150), nullable=False),
        sa.Column("role_title", sa.String(length=100), nullable=False),
        sa.Column("role_tier", sa.String(length=32), server_default="BOARD", nullable=False),
        sa.Column("bio", sa.Text(), nullable=True),
        sa.Column("photo_url", sa.String(length=500), nullable=True),
        sa.Column("contact_email", sa.String(length=255), nullable=True),
        sa.Column("display_order", sa.Integer(), server_default="0", nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["club_id"], ["clubs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_club_leadership_club_order",
        "club_leadership_members",
        ["club_id", "display_order"],
        unique=False,
    )

    op.create_table(
        "event_locations",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("event_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("address", sa.Text(), nullable=True),
        sa.Column("map_url", sa.String(length=500), nullable=True),
        sa.Column("latitude", sa.Numeric(precision=9, scale=6), nullable=True),
        sa.Column("longitude", sa.Numeric(precision=9, scale=6), nullable=True),
        sa.Column("display_order", sa.Integer(), server_default="0", nullable=False),
        sa.ForeignKeyConstraint(["event_id"], ["events.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_event_locations_event_order",
        "event_locations",
        ["event_id", "display_order"],
        unique=False,
    )

    op.create_table(
        "event_media",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("event_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("media_type", sa.String(length=32), server_default="IMAGE", nullable=False),
        sa.Column("url", sa.String(length=500), nullable=False),
        sa.Column("caption", sa.String(length=300), nullable=True),
        sa.Column("display_order", sa.Integer(), server_default="0", nullable=False),
        sa.ForeignKeyConstraint(["event_id"], ["events.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_event_media_event_order",
        "event_media",
        ["event_id", "display_order"],
        unique=False,
    )


def downgrade() -> None:
    """Drop M15-B club platform tables."""
    op.drop_index("ix_event_media_event_order", table_name="event_media")
    op.drop_table("event_media")
    op.drop_index("ix_event_locations_event_order", table_name="event_locations")
    op.drop_table("event_locations")
    op.drop_index("ix_club_leadership_club_order", table_name="club_leadership_members")
    op.drop_table("club_leadership_members")
    op.drop_table("club_website_configs")
