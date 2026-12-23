import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class RegisterRequest(BaseModel):
    """Public user registration payload. Role fields are intentionally forbidden."""

    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=150)
    student_id: str | None = Field(default=None, max_length=50)

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str) -> str:
        """Ensure full_name is not blank after trimming whitespace."""
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Full name must contain at least 2 non-whitespace characters.")
        return cleaned

    @field_validator("student_id")
    @classmethod
    def clean_student_id(cls, value: str | None) -> str | None:
        """Normalize empty student_id strings to None."""
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class PlatformRoleSummary(BaseModel):
    """Public summary of a user's platform role."""

    model_config = ConfigDict(from_attributes=True)

    code: str
    name: str


class UserResponse(BaseModel):
    """Safe user representation returned by API endpoints (excludes password_hash)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    full_name: str
    student_id: str | None
    is_active: bool
    platform_role: PlatformRoleSummary
    created_at: datetime


class LoginRequest(BaseModel):
    """JSON login payload using email and password (not OAuth2 form data)."""

    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class TokenResponse(BaseModel):
    """Bearer JWT access token response returned after successful authentication."""

    access_token: str
    token_type: str = "bearer"


class UserSearchResponse(BaseModel):
    """Minimal safe user summary returned for manager/organizer assignment lookup."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: EmailStr
    full_name: str
