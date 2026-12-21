"""database_integrity_improvements

Revision ID: 1a6f3f140142
Revises: 56edd89cf666
Create Date: 2026-12-21 20:12:51.908876

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "1a6f3f140142"
down_revision: str | Sequence[str] | None = "56edd89cf666"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema with composite event integrity, unlimited categories, and email indexes."""
    # 0. Normalize existing emails before adding case-insensitive unique indexes
    op.execute("UPDATE users SET email = lower(trim(email))")
    op.execute("UPDATE tickets SET holder_email = lower(trim(holder_email))")
    op.execute("UPDATE team_members SET email = lower(trim(email))")
    op.execute("UPDATE team_invitations SET invited_email = lower(trim(invited_email))")

    # 1. Users: case-insensitive email index
    op.create_index("uq_users_email_lower", "users", [sa.text("lower(email)")], unique=True)

    # 2. Composite unique constraints on parent tables for same-event FKs
    with op.batch_alter_table("event_forms") as batch_op:
        batch_op.create_unique_constraint("uq_event_forms_id_event", ["id", "event_id"])

    with op.batch_alter_table("team_applications") as batch_op:
        batch_op.create_unique_constraint("uq_team_applications_id_event", ["id", "event_id"])

    # 3. TeamMembers: add event_id, backfill from teams, enforce NOT NULL + composite FK
    op.add_column("team_members", sa.Column("event_id", sa.Uuid(), nullable=True))
    op.execute(
        "UPDATE team_members SET event_id = "
        "(SELECT event_id FROM teams WHERE teams.id = team_members.team_id)"
    )
    with op.batch_alter_table("team_members") as batch_op:
        batch_op.alter_column("event_id", existing_type=sa.Uuid(), nullable=False)
        batch_op.drop_constraint("uq_team_members_team_email", type_="unique")
        batch_op.drop_constraint("fk_team_members_team_id_teams", type_="foreignkey")
        batch_op.create_unique_constraint("uq_team_members_id_event", ["id", "event_id"])
        batch_op.create_foreign_key(
            "fk_team_members_team_same_event",
            "teams",
            ["team_id", "event_id"],
            ["id", "event_id"],
            ondelete="CASCADE",
        )
    op.create_index("ix_team_members_event_id", "team_members", ["event_id"], unique=False)
    op.create_index(
        "uq_team_members_team_email_lower",
        "team_members",
        ["team_id", sa.text("lower(email)")],
        unique=True,
    )

    # 4. TicketCategories: allow NULL quota (unlimited) and update CHECK constraints
    with op.batch_alter_table("ticket_categories") as batch_op:
        batch_op.drop_constraint("quota_positive", type_="check")
        batch_op.drop_constraint("reserved_count_within_quota", type_="check")
        batch_op.alter_column("quota", existing_type=sa.INTEGER(), nullable=True)
        batch_op.create_check_constraint(
            "quota_null_or_positive",
            "quota IS NULL OR quota > 0",
        )
        batch_op.create_check_constraint(
            "reserved_count_within_quota",
            "quota IS NULL OR reserved_count <= quota",
        )

    # 5. Tickets: composite FK to team_members(id, event_id) + case-insensitive active email index
    op.drop_index("uq_tickets_active_holder_email", table_name="tickets")
    with op.batch_alter_table("tickets") as batch_op:
        batch_op.drop_constraint("fk_tickets_team_member_id_team_members", type_="foreignkey")
        batch_op.create_unique_constraint("uq_tickets_id_event", ["id", "event_id"])
        batch_op.create_foreign_key(
            "fk_tickets_team_member_same_event",
            "team_members",
            ["team_member_id", "event_id"],
            ["id", "event_id"],
            ondelete="RESTRICT",
        )
    op.create_index(
        "uq_tickets_active_holder_email",
        "tickets",
        ["event_id", sa.text("lower(holder_email)")],
        unique=True,
        postgresql_where=sa.text("status IN ('VALID', 'USED')"),
        sqlite_where=sa.text("status IN ('VALID', 'USED')"),
    )

    # 6. FormResponses: add event_id, backfill from event_forms, enforce NOT NULL + composite FKs
    op.add_column("form_responses", sa.Column("event_id", sa.Uuid(), nullable=True))
    op.execute(
        "UPDATE form_responses SET event_id = "
        "(SELECT event_id FROM event_forms WHERE event_forms.id = form_responses.form_id)"
    )
    with op.batch_alter_table("form_responses") as batch_op:
        batch_op.alter_column("event_id", existing_type=sa.Uuid(), nullable=False)
        batch_op.drop_constraint("fk_form_responses_form_id_event_forms", type_="foreignkey")
        batch_op.drop_constraint(
            "fk_form_responses_team_application_id_team_applications",
            type_="foreignkey",
        )
        batch_op.drop_constraint("fk_form_responses_ticket_id_tickets", type_="foreignkey")
        batch_op.create_foreign_key(
            "fk_form_responses_form_same_event",
            "event_forms",
            ["form_id", "event_id"],
            ["id", "event_id"],
            ondelete="RESTRICT",
        )
        batch_op.create_foreign_key(
            "fk_form_responses_ticket_same_event",
            "tickets",
            ["ticket_id", "event_id"],
            ["id", "event_id"],
            ondelete="CASCADE",
        )
        batch_op.create_foreign_key(
            "fk_form_responses_team_app_same_event",
            "team_applications",
            ["team_application_id", "event_id"],
            ["id", "event_id"],
            ondelete="CASCADE",
        )
    op.create_index("ix_form_responses_event_id", "form_responses", ["event_id"], unique=False)


def downgrade() -> None:
    """Revert integrity improvements."""
    op.drop_index("ix_form_responses_event_id", table_name="form_responses")
    with op.batch_alter_table("form_responses") as batch_op:
        batch_op.drop_constraint("fk_form_responses_team_app_same_event", type_="foreignkey")
        batch_op.drop_constraint("fk_form_responses_ticket_same_event", type_="foreignkey")
        batch_op.drop_constraint("fk_form_responses_form_same_event", type_="foreignkey")
        batch_op.create_foreign_key(
            "fk_form_responses_ticket_id_tickets",
            "tickets",
            ["ticket_id"],
            ["id"],
            ondelete="CASCADE",
        )
        batch_op.create_foreign_key(
            "fk_form_responses_team_application_id_team_applications",
            "team_applications",
            ["team_application_id"],
            ["id"],
            ondelete="CASCADE",
        )
        batch_op.create_foreign_key(
            "fk_form_responses_form_id_event_forms",
            "event_forms",
            ["form_id"],
            ["id"],
            ondelete="RESTRICT",
        )
        batch_op.drop_column("event_id")

    op.drop_index("uq_tickets_active_holder_email", table_name="tickets")
    with op.batch_alter_table("tickets") as batch_op:
        batch_op.drop_constraint("fk_tickets_team_member_same_event", type_="foreignkey")
        batch_op.drop_constraint("uq_tickets_id_event", type_="unique")
        batch_op.create_foreign_key(
            "fk_tickets_team_member_id_team_members",
            "team_members",
            ["team_member_id"],
            ["id"],
            ondelete="RESTRICT",
        )
    op.create_index(
        "uq_tickets_active_holder_email",
        "tickets",
        ["event_id", "holder_email"],
        unique=True,
        postgresql_where=sa.text("status IN ('VALID', 'USED')"),
        sqlite_where=sa.text("status IN ('VALID', 'USED')"),
    )

    with op.batch_alter_table("ticket_categories") as batch_op:
        batch_op.drop_constraint("reserved_count_within_quota", type_="check")
        batch_op.drop_constraint("quota_null_or_positive", type_="check")
        batch_op.alter_column("quota", existing_type=sa.INTEGER(), nullable=False)
        batch_op.create_check_constraint("quota_positive", "quota > 0")
        batch_op.create_check_constraint(
            "reserved_count_within_quota",
            "reserved_count <= quota",
        )

    op.drop_index("uq_team_members_team_email_lower", table_name="team_members")
    op.drop_index("ix_team_members_event_id", table_name="team_members")
    with op.batch_alter_table("team_members") as batch_op:
        batch_op.drop_constraint("fk_team_members_team_same_event", type_="foreignkey")
        batch_op.drop_constraint("uq_team_members_id_event", type_="unique")
        batch_op.create_foreign_key(
            "fk_team_members_team_id_teams",
            "teams",
            ["team_id"],
            ["id"],
            ondelete="CASCADE",
        )
        batch_op.create_unique_constraint("uq_team_members_team_email", ["team_id", "email"])
        batch_op.drop_column("event_id")

    with op.batch_alter_table("team_applications") as batch_op:
        batch_op.drop_constraint("uq_team_applications_id_event", type_="unique")

    with op.batch_alter_table("event_forms") as batch_op:
        batch_op.drop_constraint("uq_event_forms_id_event", type_="unique")

    op.drop_index("uq_users_email_lower", table_name="users")
