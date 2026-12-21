from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import (
    JSON,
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
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base
from app.models.enums import FieldType


class EventForm(Base):
    """Versioned dynamic registration form for an event."""

    __tablename__ = "event_forms"
    __table_args__ = (
        UniqueConstraint("event_id", "version_number", name="uq_event_forms_event_version"),
        UniqueConstraint("id", "event_id", name="uq_event_forms_id_event"),
        Index(
            "uq_event_forms_single_active",
            "event_id",
            unique=True,
            postgresql_where=text("is_active IS TRUE"),
            sqlite_where=text("is_active = 1"),
        ),
        CheckConstraint("version_number >= 1", name="version_positive"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    event_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("events.id", ondelete="CASCADE"),
        nullable=False,
    )
    version_number: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        nullable=False,
    )

    fields: Mapped[list[FormField]] = relationship(
        back_populates="form",
        cascade="all, delete-orphan",
    )


class FormField(Base):
    """Field definition belonging to a specific EventForm version."""

    __tablename__ = "form_fields"
    __table_args__ = (
        UniqueConstraint("id", "form_id", name="uq_form_fields_id_form"),
        Index("ix_form_fields_form_id", "form_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    form_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("event_forms.id", ondelete="CASCADE"),
        nullable=False,
    )
    label: Mapped[str] = mapped_column(String(200), nullable=False)
    field_type: Mapped[FieldType] = mapped_column(
        Enum(FieldType, name="field_type"),
        nullable=False,
    )
    is_required: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    validation_rules_json: Mapped[dict[str, Any] | None] = mapped_column(
        JSON().with_variant(JSONB(), "postgresql"),
        nullable=True,
    )
    options_json: Mapped[list[Any] | dict[str, Any] | None] = mapped_column(
        JSON().with_variant(JSONB(), "postgresql"),
        nullable=True,
    )
    display_order: Mapped[int] = mapped_column(
        Integer,
        default=0,
        server_default="0",
        nullable=False,
    )

    form: Mapped[EventForm] = relationship(back_populates="fields")


class FormResponse(Base):
    """Submitted registration form linked to either a Ticket or a TeamApplication."""

    __tablename__ = "form_responses"
    __table_args__ = (
        UniqueConstraint("id", "form_id", name="uq_form_responses_id_form"),
        ForeignKeyConstraint(
            ["form_id", "event_id"],
            ["event_forms.id", "event_forms.event_id"],
            name="fk_form_responses_form_same_event",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["ticket_id", "event_id"],
            ["tickets.id", "tickets.event_id"],
            name="fk_form_responses_ticket_same_event",
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["team_application_id", "event_id"],
            ["team_applications.id", "team_applications.event_id"],
            name="fk_form_responses_team_app_same_event",
            ondelete="CASCADE",
        ),
        CheckConstraint(
            "(ticket_id IS NOT NULL AND team_application_id IS NULL) OR "
            "(ticket_id IS NULL AND team_application_id IS NOT NULL)",
            name="single_target_entity",
        ),
        Index("ix_form_responses_form_id", "form_id"),
        Index("ix_form_responses_event_id", "event_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    event_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), nullable=False)
    form_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), nullable=False)
    participant_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    ticket_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        unique=True,
        nullable=True,
    )
    team_application_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        unique=True,
        nullable=True,
    )
    submitted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        server_default=func.now(),
        nullable=False,
    )

    answers: Mapped[list[FormAnswer]] = relationship(
        back_populates="response",
        cascade="all, delete-orphan",
        overlaps="answers",
    )


class FormAnswer(Base):
    """Answer to a specific FormField within a FormResponse (same form enforced)."""

    __tablename__ = "form_answers"
    __table_args__ = (
        UniqueConstraint("response_id", "field_id", name="uq_form_answers_response_field"),
        ForeignKeyConstraint(
            ["response_id", "form_id"],
            ["form_responses.id", "form_responses.form_id"],
            name="fk_form_answers_response_same_form",
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["field_id", "form_id"],
            ["form_fields.id", "form_fields.form_id"],
            name="fk_form_answers_field_same_form",
            ondelete="RESTRICT",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    form_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), nullable=False)
    response_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), nullable=False)
    field_id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), nullable=False)
    answer_value_json: Mapped[Any] = mapped_column(
        JSON().with_variant(JSONB(), "postgresql"),
        nullable=False,
    )

    response: Mapped[FormResponse] = relationship(
        back_populates="answers",
        foreign_keys=[response_id, form_id],
        overlaps="answers",
    )
