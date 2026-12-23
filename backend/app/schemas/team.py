import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.models.enums import ApplicationStatus, InvitationStatus, TeamMemberRole
from app.schemas.ticket import TicketWithQRResponse


class TeamCreateRequest(BaseModel):
    """Payload to create a new hackathon team for a TEAM-mode event."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=2, max_length=150)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        """Trim whitespace and ensure the team name is non-blank."""
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Team name must be at least 2 non-whitespace characters.")
        return cleaned


class TeamMemberAddRequest(BaseModel):
    """Payload to add a member to a hackathon team."""

    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(min_length=2, max_length=150)
    email: EmailStr

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str) -> str:
        """Trim whitespace and ensure the member's full name is non-blank."""
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must be at least 2 non-whitespace characters.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        """Normalize email address by trimming and lowercasing."""
        return str(value).strip().lower()


class TeamInvitationCreateRequest(BaseModel):
    """Optional payload to configure invitation expiration when sending an invite."""

    model_config = ConfigDict(extra="forbid")

    expires_in_hours: int = Field(default=72, ge=1, le=168)


class TeamInvitationRespondRequest(BaseModel):
    """Payload to accept or reject a team invitation using its raw single-use token."""

    model_config = ConfigDict(extra="forbid")

    token: str = Field(min_length=16, max_length=256)

    @field_validator("token")
    @classmethod
    def validate_token(cls, value: str) -> str:
        """Trim whitespace and reject blank tokens."""
        cleaned = value.strip()
        if len(cleaned) < 16:
            raise ValueError("Invitation token is invalid.")
        return cleaned


class TeamApplicationRejectRequest(BaseModel):
    """Payload when a club manager rejects a team application."""

    model_config = ConfigDict(extra="forbid")

    rejection_reason: str = Field(min_length=2, max_length=2000)

    @field_validator("rejection_reason")
    @classmethod
    def validate_rejection_reason(cls, value: str) -> str:
        """Trim whitespace and reject empty or whitespace-only rejection reasons."""
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Rejection reason must be at least 2 non-whitespace characters.")
        return cleaned


class TeamMemberResponse(BaseModel):
    """Public representation of a hackathon team member."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    team_id: uuid.UUID
    event_id: uuid.UUID
    user_id: uuid.UUID | None
    full_name: str
    email: str
    role: TeamMemberRole
    invitation_status: InvitationStatus
    created_at: datetime


class TeamInvitationResponse(BaseModel):
    """Invitation metadata response (never exposes token_hash)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    team_member_id: uuid.UUID
    invited_email: str
    expires_at: datetime
    used_at: datetime | None
    created_at: datetime


class TeamInvitationCreatedResponse(TeamInvitationResponse):
    """Response returned only when creating an invitation, including the raw token."""

    invitation_token: str


class TeamApplicationResponse(BaseModel):
    """Representation of a hackathon team application."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    event_id: uuid.UUID
    team_id: uuid.UUID
    status: ApplicationStatus
    submitted_at: datetime
    reviewed_at: datetime | None
    reviewed_by_id: uuid.UUID | None
    rejection_reason: str | None


class TeamResponse(BaseModel):
    """Detailed hackathon team response with members and application status."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    event_id: uuid.UUID
    name: str
    leader_user_id: uuid.UUID
    created_at: datetime
    members: list[TeamMemberResponse] = Field(default_factory=list)
    application: TeamApplicationResponse | None = None


class TeamApplicationReviewResponse(BaseModel):
    """Response returned after a club manager approves or rejects a team application."""

    application: TeamApplicationResponse
    team: TeamResponse
    issued_tickets_count: int = 0
    tickets: list[TicketWithQRResponse] = Field(default_factory=list)


class TeamApplicationListItemResponse(BaseModel):
    """Detailed team application item returned for club-manager / admin review."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    event_id: uuid.UUID
    team_id: uuid.UUID
    team_name: str
    status: ApplicationStatus
    submitted_at: datetime
    reviewed_at: datetime | None
    reviewed_by_id: uuid.UUID | None
    rejection_reason: str | None
    members: list[TeamMemberResponse] = Field(default_factory=list)
