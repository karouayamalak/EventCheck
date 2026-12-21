from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    String,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship, validates

from app.db.base import Base
from app.models.enums import ScanResult, TicketStatus


class TicketCategory(Base):
    """Ticket category with optional quota within an event."""

    __tablename__ = "ticket_categories"
    __table_args__ = (
        UniqueConstraint("event_id", "name", name="uq_ticket_categories_event_name"),
        UniqueConstraint("id", "event_id", name="uq_ticket_categories_id_event"),
        CheckConstraint("quota IS NULL OR quota > 0", name="quota_null_or_positive"),
        CheckConstraint("reserved_count >= 0", name="reserved_count_non_negative"),
        CheckConstraint(
            "quota IS NULL OR reserved_count <= quota",
            name="reserved_count_within_quota",
        ),
        Index("ix_ticket_categories_event_id", "event_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    event_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("events.id", ondelete="CASCADE"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    quota: Mapped[int | None] = mapped_column(Integer, nullable=True)
    reserved_count: Mapped[int] = mapped_column(
        Integer,
        default=0,
        server_default="0",
        nullable=False,
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")

    tickets: Mapped[list[Ticket]] = relationship(
        back_populates="category",
        overlaps="tickets",
    )


class Ticket(Base):
    """Issued free event ticket with hashed HMAC-signed QR token."""

    __tablename__ = "tickets"
    __table_args__ = (
        UniqueConstraint("id", "event_id", name="uq_tickets_id_event"),
        ForeignKeyConstraint(
            ["category_id", "event_id"],
            ["ticket_categories.id", "ticket_categories.event_id"],
            name="fk_tickets_category_same_event",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["team_member_id", "event_id"],
            ["team_members.id", "team_members.event_id"],
            name="fk_tickets_team_member_same_event",
            ondelete="RESTRICT",
        ),
        CheckConstraint(
            "(status != 'USED') OR (checked_in_at IS NOT NULL)",
            name="used_requires_checked_in_at",
        ),
        CheckConstraint(
            "(status != 'CANCELLED') OR (cancelled_at IS NOT NULL)",
            name="cancelled_requires_cancelled_at",
        ),
        Index(
            "uq_tickets_active_participant",
            "event_id",
            "participant_id",
            unique=True,
            postgresql_where=text("participant_id IS NOT NULL AND status IN ('VALID', 'USED')"),
            sqlite_where=text("participant_id IS NOT NULL AND status IN ('VALID', 'USED')"),
        ),
        Index(
            "uq_tickets_active_holder_email",
            "event_id",
            text("lower(holder_email)"),
            unique=True,
            postgresql_where=text("status IN ('VALID', 'USED')"),
            sqlite_where=text("status IN ('VALID', 'USED')"),
        ),
        Index("ix_tickets_event_id_status", "event_id", "status"),
        Index("ix_tickets_participant_id", "participant_id"),
        Index("ix_tickets_category_id", "category_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    event_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("events.id", ondelete="RESTRICT"),
        nullable=False,
    )
    category_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), nullable=False)
    participant_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    team_member_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        unique=True,
        nullable=True,
    )
    holder_email: Mapped[str] = mapped_column(String(255), nullable=False)
    qr_token_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    qr_issued_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        nullable=False,
    )
    status: Mapped[TicketStatus] = mapped_column(
        Enum(TicketStatus, name="ticket_status"),
        default=TicketStatus.VALID,
        nullable=False,
    )
    reserved_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        nullable=False,
    )
    checked_in_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    category: Mapped[TicketCategory] = relationship(
        back_populates="tickets",
        foreign_keys=[category_id, event_id],
        overlaps="tickets",
    )
    attendance_logs: Mapped[list[AttendanceLog]] = relationship(back_populates="ticket")

    @validates("holder_email")
    def _normalize_holder_email(self, _key: str, value: str) -> str:
        return value.strip().lower()


class AttendanceLog(Base):
    """Immutable audit record of every QR scan attempt at an event."""

    __tablename__ = "attendance_logs"
    __table_args__ = (Index("ix_attendance_logs_event_id_scanned_at", "event_id", "scanned_at"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    event_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("events.id", ondelete="RESTRICT"),
        nullable=False,
    )
    ticket_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("tickets.id", ondelete="RESTRICT"),
        nullable=True,
    )
    scanned_by_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    raw_qr_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    scan_result: Mapped[ScanResult] = mapped_column(
        Enum(ScanResult, name="scan_result"),
        nullable=False,
    )
    rejection_reason: Mapped[str | None] = mapped_column(String(255), nullable=True)
    scanned_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        nullable=False,
    )

    ticket: Mapped[Ticket | None] = relationship(back_populates="attendance_logs")
