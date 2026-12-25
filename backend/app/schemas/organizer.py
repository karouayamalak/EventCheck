import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import EventScope, EventStatus, PermissionCode


class EventOrganizerAssignRequest(BaseModel):
    """Payload to assign a user as an event organizer with explicit permissions."""

    model_config = ConfigDict(extra="forbid")

    user_id: uuid.UUID
    permissions: list[PermissionCode] = Field(min_length=1)

    @field_validator("permissions")
    @classmethod
    def deduplicate_permissions(cls, value: list[PermissionCode]) -> list[PermissionCode]:
        """Deduplicate permission codes while preserving order."""
        seen: set[PermissionCode] = set()
        unique: list[PermissionCode] = []
        for code in value:
            if code not in seen:
                seen.add(code)
                unique.append(code)
        return unique


class EventOrganizerPermissionsUpdateRequest(BaseModel):
    """Payload to replace an organizer's granted permissions for an event."""

    model_config = ConfigDict(extra="forbid")

    permissions: list[PermissionCode] = Field(min_length=1)

    @field_validator("permissions")
    @classmethod
    def deduplicate_permissions(cls, value: list[PermissionCode]) -> list[PermissionCode]:
        """Deduplicate permission codes while preserving order."""
        seen: set[PermissionCode] = set()
        unique: list[PermissionCode] = []
        for code in value:
            if code not in seen:
                seen.add(code)
                unique.append(code)
        return unique


class EventOrganizerUserSummary(BaseModel):
    """Public identity summary of an assigned event organizer."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    full_name: str


class EventOrganizerResponse(BaseModel):
    """Event organizer assignment and granted permission codes."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    event_id: uuid.UUID
    user_id: uuid.UUID
    assigned_by_id: uuid.UUID
    assigned_at: datetime
    is_active: bool
    permissions: list[PermissionCode] = Field(default_factory=list)
    user: EventOrganizerUserSummary | None = None


class OrganizerEventSummary(BaseModel):
    """Minimal event metadata returned for an organizer's assigned events."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    scope: EventScope = EventScope.CLUB
    club_id: uuid.UUID | None
    title: str
    starts_at: datetime
    ends_at: datetime
    status: EventStatus


class MyOrganizerAssignmentResponse(BaseModel):
    """Active organizer assignment and exact granted permissions for the current user."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    event_id: uuid.UUID
    user_id: uuid.UUID
    assigned_by_id: uuid.UUID
    assigned_at: datetime
    is_active: bool
    permissions: list[PermissionCode] = Field(default_factory=list)
    event: OrganizerEventSummary
