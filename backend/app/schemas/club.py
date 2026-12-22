import re
import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import ClubRole, ClubStatus

_SLUG_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def _validate_slug(value: str) -> str:
    cleaned = value.strip().lower()
    if not _SLUG_PATTERN.match(cleaned):
        raise ValueError("Slug must contain lowercase letters, digits, and single hyphens only.")
    return cleaned


class ClubCreateRequest(BaseModel):
    """Payload to create a new university club (University Admin only)."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=2, max_length=150)
    slug: str = Field(min_length=2, max_length=150)
    description: str = Field(min_length=5, max_length=5000)
    logo_url: str | None = Field(default=None, max_length=500)
    status: ClubStatus = ClubStatus.ACTIVE

    @field_validator("name", "description")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        """Trim whitespace and ensure required text fields are non-empty."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("slug")
    @classmethod
    def validate_slug(cls, value: str) -> str:
        """Normalize and validate URL-safe club slug."""
        return _validate_slug(value)

    @field_validator("logo_url")
    @classmethod
    def clean_logo_url(cls, value: str | None) -> str | None:
        """Normalize empty logo_url strings to None."""
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ClubUpdateRequest(BaseModel):
    """Payload to update a club's profile information (Club Manager or Admin)."""

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=2, max_length=150)
    description: str | None = Field(default=None, min_length=5, max_length=5000)
    logo_url: str | None = Field(default=None, max_length=500)

    @field_validator("name", "description")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        """Trim whitespace on optional text updates."""
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank.")
        return cleaned

    @field_validator("logo_url")
    @classmethod
    def clean_logo_url(cls, value: str | None) -> str | None:
        """Normalize empty logo_url strings to None."""
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class ClubStatusUpdateRequest(BaseModel):
    """Payload to update a club's administrative status (University Admin only)."""

    model_config = ConfigDict(extra="forbid")

    status: ClubStatus


class ClubManagerAssignRequest(BaseModel):
    """Payload to assign a user as manager of a club (University Admin only)."""

    model_config = ConfigDict(extra="forbid")

    user_id: uuid.UUID


class ClubResponse(BaseModel):
    """Public representation of a university club."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    slug: str
    description: str
    logo_url: str | None
    status: ClubStatus
    created_by_id: uuid.UUID
    created_at: datetime


class ClubMembershipResponse(BaseModel):
    """Representation of a user's club membership."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    club_id: uuid.UUID
    user_id: uuid.UUID
    assigned_by_id: uuid.UUID | None
    role: ClubRole
    is_active: bool
    joined_at: datetime
