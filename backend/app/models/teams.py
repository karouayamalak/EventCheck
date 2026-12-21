from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship, validates

from app.db.base import Base
from app.models.enums import ApplicationStatus, InvitationStatus, TeamMemberRole


class Team(Base):
    """Hackathon team registered for a TEAM-mode event."""

    __tablename__ = "teams"
    __table_args__ = (
        UniqueConstraint("id", "event_id", name="uq_teams_id_event"),
        Index("ix_teams_event_id", "event_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    event_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("events.id", ondelete="RESTRICT"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    leader_user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        nullable=False,
    )

    members: Mapped[list[TeamMember]] = relationship(
        back_populates="team",
        cascade="all, delete-orphan",
        foreign_keys="[TeamMember.team_id, TeamMember.event_id]",
    )
    application: Mapped[TeamApplication | None] = relationship(
        back_populates="team",
        uselist=False,
        foreign_keys="[TeamApplication.team_id, TeamApplication.event_id]",
    )


class TeamMember(Base):
    """Member belonging to a hackathon team."""

    __tablename__ = "team_members"
    __table_args__ = (
        UniqueConstraint("id", "event_id", name="uq_team_members_id_event"),
        ForeignKeyConstraint(
            ["team_id", "event_id"],
            ["teams.id", "teams.event_id"],
            name="fk_team_members_team_same_event",
            ondelete="CASCADE",
        ),
        Index(
            "uq_team_members_team_email_lower",
            "team_id",
            text("lower(email)"),
            unique=True,
        ),
        Index("ix_team_members_user_id", "user_id"),
        Index("ix_team_members_event_id", "event_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    team_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), nullable=False)
    event_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), nullable=False)
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[TeamMemberRole] = mapped_column(
        Enum(TeamMemberRole, name="team_member_role"),
        nullable=False,
    )
    invitation_status: Mapped[InvitationStatus] = mapped_column(
        Enum(InvitationStatus, name="invitation_status"),
        default=InvitationStatus.NOT_SENT,
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        nullable=False,
    )

    team: Mapped[Team] = relationship(
        back_populates="members",
        foreign_keys=[team_id, event_id],
    )
    invitations: Mapped[list[TeamInvitation]] = relationship(
        back_populates="team_member",
        cascade="all, delete-orphan",
    )

    @validates("email")
    def _normalize_email(self, _key: str, value: str) -> str:
        return value.strip().lower()


class TeamApplication(Base):
    """Club-reviewed application for a hackathon team (one per team)."""

    __tablename__ = "team_applications"
    __table_args__ = (
        UniqueConstraint("id", "event_id", name="uq_team_applications_id_event"),
        ForeignKeyConstraint(
            ["team_id", "event_id"],
            ["teams.id", "teams.event_id"],
            name="fk_team_applications_team_same_event",
            ondelete="RESTRICT",
        ),
        CheckConstraint(
            "(status = 'PENDING' AND reviewed_at IS NULL) OR "
            "(status IN ('ACCEPTED', 'REJECTED') AND reviewed_at IS NOT NULL "
            "AND reviewed_by_id IS NOT NULL)",
            name="review_metadata_consistency",
        ),
        Index("ix_team_applications_event_id_status", "event_id", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    event_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), nullable=False)
    team_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), unique=True, nullable=False)
    status: Mapped[ApplicationStatus] = mapped_column(
        Enum(ApplicationStatus, name="application_status"),
        default=ApplicationStatus.PENDING,
        nullable=False,
    )
    submitted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        nullable=False,
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reviewed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=True,
    )
    rejection_reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    team: Mapped[Team] = relationship(
        back_populates="application",
        foreign_keys=[team_id, event_id],
    )


class TeamInvitation(Base):
    """Expiring single-use invitation token for linking a team member's account."""

    __tablename__ = "team_invitations"
    __table_args__ = (Index("ix_team_invitations_team_member_id", "team_member_id"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    team_member_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("team_members.id", ondelete="CASCADE"),
        nullable=False,
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    invited_email: Mapped[str] = mapped_column(String(255), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        nullable=False,
    )

    team_member: Mapped[TeamMember] = relationship(back_populates="invitations")

    @validates("invited_email")
    def _normalize_invited_email(self, _key: str, value: str) -> str:
        return value.strip().lower()
