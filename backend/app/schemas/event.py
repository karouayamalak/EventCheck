import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import (
    CapacityType,
    EventScope,
    EventStatus,
    RegistrationStatus,
    RegistrationType,
)


def _strip_required(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Field cannot be blank.")
    return cleaned


def _strip_optional(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Field cannot be blank.")
    return cleaned


class TicketCategoryCreateRequest(BaseModel):
    """Payload to create a ticket category for an event."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=100)
    quota: int | None = Field(default=None, gt=0)
    is_active: bool = True

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        """Trim whitespace and ensure category name is non-empty."""
        return _strip_required(value)


class TicketCategoryUpdateRequest(BaseModel):
    """Payload to update an existing ticket category."""

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=100)
    quota: int | None = Field(default=None, gt=0)
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        """Trim whitespace on optional category name update."""
        return _strip_optional(value)


class TicketCategoryResponse(BaseModel):
    """Representation of an event ticket category."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    event_id: uuid.UUID
    name: str
    quota: int | None
    reserved_count: int
    is_active: bool


class EventCreateRequest(BaseModel):
    """Payload to create a DRAFT event under an ACTIVE club."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=2, max_length=200)
    description: str = Field(min_length=5, max_length=10000)
    venue_name: str = Field(min_length=2, max_length=200)
    is_outdoor: bool = False
    latitude: Decimal | None = Field(default=None, ge=-90, le=90)
    longitude: Decimal | None = Field(default=None, ge=-180, le=180)
    starts_at: datetime
    ends_at: datetime
    registration_type: RegistrationType
    capacity_type: CapacityType
    capacity: int | None = Field(default=None, gt=0)
    minimum_team_size: int | None = Field(default=None, ge=1)
    maximum_team_size: int | None = Field(default=None, ge=1)
    registration_deadline: datetime | None = None

    @field_validator("title", "description", "venue_name")
    @classmethod
    def validate_text_fields(cls, value: str) -> str:
        """Trim whitespace on required event text fields."""
        return _strip_required(value)

    @model_validator(mode="after")
    def validate_event_rules(self) -> "EventCreateRequest":
        """Validate date ordering, capacity consistency, and team size bounds."""
        if self.ends_at <= self.starts_at:
            raise ValueError("ends_at must be later than starts_at.")

        if self.registration_deadline is not None and self.registration_deadline > self.starts_at:
            raise ValueError("registration_deadline must be earlier than or equal to starts_at.")

        if self.capacity_type == CapacityType.UNLIMITED and self.capacity is not None:
            raise ValueError("capacity must be omitted when capacity_type is UNLIMITED.")
        if self.capacity_type == CapacityType.LIMITED and self.capacity is None:
            raise ValueError("capacity is required when capacity_type is LIMITED.")

        if self.registration_type == RegistrationType.TEAM:
            if self.minimum_team_size is None or self.maximum_team_size is None:
                raise ValueError("minimum_team_size and maximum_team_size are required for TEAM.")
            if self.maximum_team_size < self.minimum_team_size:
                raise ValueError("maximum_team_size must be >= minimum_team_size.")
        elif self.minimum_team_size is not None or self.maximum_team_size is not None:
            raise ValueError("Team size fields are only allowed for TEAM events.")

        return self


class EventUpdateRequest(BaseModel):
    """Payload to update an existing event (registration_type is immutable)."""

    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, min_length=5, max_length=10000)
    venue_name: str | None = Field(default=None, min_length=2, max_length=200)
    is_outdoor: bool | None = None
    latitude: Decimal | None = Field(default=None, ge=-90, le=90)
    longitude: Decimal | None = Field(default=None, ge=-180, le=180)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    capacity_type: CapacityType | None = None
    capacity: int | None = Field(default=None, gt=0)
    minimum_team_size: int | None = Field(default=None, ge=1)
    maximum_team_size: int | None = Field(default=None, ge=1)
    registration_deadline: datetime | None = None
    registration_status: RegistrationStatus | None = None

    @field_validator("title", "description", "venue_name")
    @classmethod
    def validate_optional_text_fields(cls, value: str | None) -> str | None:
        """Trim whitespace on optional event text updates."""
        return _strip_optional(value)


class EventPublishRequest(BaseModel):
    """Optional payload when publishing a DRAFT event."""

    model_config = ConfigDict(extra="forbid")

    open_registration: bool = True


class EventResponse(BaseModel):
    """Representation of an event returned by API endpoints."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    scope: EventScope = EventScope.CLUB
    club_id: uuid.UUID | None
    created_by_id: uuid.UUID
    title: str
    description: str
    venue_name: str
    is_outdoor: bool
    latitude: Decimal | None
    longitude: Decimal | None
    starts_at: datetime
    ends_at: datetime
    status: EventStatus
    registration_type: RegistrationType
    capacity_type: CapacityType
    capacity: int | None
    reserved_seats: int
    minimum_team_size: int | None
    maximum_team_size: int | None
    registration_deadline: datetime | None
    registration_status: RegistrationStatus
    created_at: datetime
    categories: list[TicketCategoryResponse] = Field(default_factory=list)
