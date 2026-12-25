from __future__ import annotations

import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import (
    CapacityType,
    EventPersonRole,
    EventScope,
    EventStatus,
    PermissionCode,
    RegistrationStatus,
    RegistrationType,
)


class Event(Base):
    """University event (conference, workshop, or hackathon) hosted by a club."""

    __tablename__ = "events"
    __table_args__ = (
        CheckConstraint("ends_at > starts_at", name="ends_after_starts"),
        CheckConstraint("reserved_seats >= 0", name="reserved_seats_non_negative"),
        CheckConstraint(
            "(capacity_type = 'UNLIMITED' AND capacity IS NULL) OR "
            "(capacity_type = 'LIMITED' AND capacity IS NOT NULL AND capacity > 0 "
            "AND reserved_seats <= capacity)",
            name="capacity_consistency",
        ),
        CheckConstraint(
            "(registration_type = 'INDIVIDUAL') OR "
            "(minimum_team_size IS NOT NULL AND maximum_team_size IS NOT NULL "
            "AND minimum_team_size >= 1 AND maximum_team_size >= minimum_team_size)",
            name="team_size_bounds",
        ),
        CheckConstraint(
            "(scope = 'CLUB' AND club_id IS NOT NULL) OR "
            "(scope = 'SCHOOL' AND club_id IS NULL)",
            name="event_scope_club_consistency",
        ),
        Index("ix_events_club_id_status", "club_id", "status"),
        Index("ix_events_scope_status", "scope", "status"),
        Index("ix_events_starts_at", "starts_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    scope: Mapped[EventScope] = mapped_column(
        Enum(EventScope, name="event_scope"),
        default=EventScope.CLUB,
        server_default="CLUB",
        nullable=False,
    )
    club_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("clubs.id", ondelete="RESTRICT"),
        nullable=True,
    )
    created_by_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    venue_name: Mapped[str] = mapped_column(String(200), nullable=False)
    is_outdoor: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    latitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6), nullable=True)
    longitude: Mapped[Decimal | None] = mapped_column(Numeric(9, 6), nullable=True)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    status: Mapped[EventStatus] = mapped_column(
        Enum(EventStatus, name="event_status"),
        default=EventStatus.DRAFT,
        nullable=False,
    )
    registration_type: Mapped[RegistrationType] = mapped_column(
        Enum(RegistrationType, name="registration_type"),
        nullable=False,
    )
    capacity_type: Mapped[CapacityType] = mapped_column(
        Enum(CapacityType, name="capacity_type"),
        nullable=False,
    )
    capacity: Mapped[int | None] = mapped_column(Integer, nullable=True)
    reserved_seats: Mapped[int] = mapped_column(
        Integer,
        default=0,
        server_default="0",
        nullable=False,
    )
    minimum_team_size: Mapped[int | None] = mapped_column(Integer, nullable=True)
    maximum_team_size: Mapped[int | None] = mapped_column(Integer, nullable=True)
    registration_deadline: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    registration_status: Mapped[RegistrationStatus] = mapped_column(
        Enum(RegistrationStatus, name="registration_status"),
        default=RegistrationStatus.CLOSED,
        nullable=False,
    )
    weather_cache_json: Mapped[dict[str, Any] | None] = mapped_column(
        JSON().with_variant(JSONB(), "postgresql"),
        nullable=True,
    )
    weather_cached_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        nullable=False,
    )

    persons: Mapped[list[EventPerson]] = relationship(
        back_populates="event",
        cascade="all, delete-orphan",
    )
    organizers: Mapped[list[EventOrganizer]] = relationship(
        back_populates="event",
        cascade="all, delete-orphan",
    )


class EventPerson(Base):
    """Featured speaker, mentor, or jury member associated with an event."""

    __tablename__ = "event_persons"
    __table_args__ = (Index("ix_event_persons_event_id", "event_id"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    event_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("events.id", ondelete="CASCADE"),
        nullable=False,
    )
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    role: Mapped[EventPersonRole] = mapped_column(
        Enum(EventPersonRole, name="event_person_role"),
        nullable=False,
    )
    title_or_org: Mapped[str | None] = mapped_column(String(200), nullable=True)
    bio: Mapped[str | None] = mapped_column(Text, nullable=True)
    avatar_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    display_order: Mapped[int] = mapped_column(
        Integer,
        default=0,
        server_default="0",
        nullable=False,
    )

    event: Mapped[Event] = relationship(back_populates="persons")


class EventOrganizer(Base):
    """Per-event organizer assignment for operational tasks."""

    __tablename__ = "event_organizers"
    __table_args__ = (
        UniqueConstraint("event_id", "user_id", name="uq_event_organizers_event_user"),
        Index("ix_event_organizers_user_id", "user_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    event_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("events.id", ondelete="CASCADE"),
        nullable=False,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    assigned_by_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    assigned_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        nullable=False,
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")

    event: Mapped[Event] = relationship(back_populates="organizers")
    granted_permissions: Mapped[list[OrganizerPermission]] = relationship(
        back_populates="event_organizer",
        cascade="all, delete-orphan",
    )


class Permission(Base):
    """Catalog of granular per-event organizer permissions."""

    __tablename__ = "permissions"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    code: Mapped[PermissionCode] = mapped_column(
        Enum(PermissionCode, name="permission_code"),
        unique=True,
        nullable=False,
    )
    description: Mapped[str] = mapped_column(String(255), nullable=False)


class OrganizerPermission(Base):
    """Join entity granting a specific permission to an EventOrganizer."""

    __tablename__ = "organizer_permissions"
    __table_args__ = (
        UniqueConstraint(
            "event_organizer_id",
            "permission_id",
            name="uq_organizer_permissions_org_perm",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    event_organizer_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("event_organizers.id", ondelete="CASCADE"),
        nullable=False,
    )
    permission_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("permissions.id", ondelete="RESTRICT"),
        nullable=False,
    )
    granted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        nullable=False,
    )

    event_organizer: Mapped[EventOrganizer] = relationship(back_populates="granted_permissions")
    permission: Mapped[Permission] = relationship()
