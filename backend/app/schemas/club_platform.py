import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any, Literal
from urllib.parse import urlparse

from pydantic import BaseModel, ConfigDict, Field, field_validator

ALLOWED_TEMPLATE_KEYS = ("minimal", "default", "ldc", "orico", "nexus", "rasa")
ALLOWED_SECTION_TYPES = ("ABOUT", "HIGHLIGHTS", "ACTIVITIES", "ACHIEVEMENTS", "MEDIA", "CUSTOM")
ALLOWED_ROLE_TIERS = ("PRESIDENT", "MANAGER", "BOARD")
ALLOWED_MEDIA_TYPES = ("COVER", "IMAGE", "PROMO")


def _validate_http_url(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("URL must use http:// or https:// and include a valid host.")
    return cleaned


class WebsiteSectionSchema(BaseModel):
    """Structured, non-HTML website section definition."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=64)
    type: Literal["ABOUT", "HIGHLIGHTS", "ACTIVITIES", "ACHIEVEMENTS", "MEDIA", "CUSTOM"] = "CUSTOM"
    title: str = Field(min_length=1, max_length=150)
    body: str | None = Field(default=None, max_length=5000)
    image_url: str | None = Field(default=None, max_length=500)
    visible: bool = True
    display_order: int = Field(default=0, ge=0, le=1000)

    @field_validator("image_url")
    @classmethod
    def check_image_url(cls, value: str | None) -> str | None:
        return _validate_http_url(value)


class ClubWebsiteDraftRequest(BaseModel):
    """Payload to save a club's draft website configuration."""

    model_config = ConfigDict(extra="forbid")

    template_key: Literal["minimal", "default", "ldc", "orico", "nexus", "rasa"] = "minimal"
    cover_image_url: str | None = Field(default=None, max_length=500)
    contact_email: str | None = Field(default=None, max_length=255)
    social_links: dict[str, str] = Field(default_factory=dict)
    theme: dict[str, str] = Field(default_factory=dict)
    sections: list[WebsiteSectionSchema] = Field(default_factory=list, max_length=30)

    @field_validator("cover_image_url")
    @classmethod
    def check_cover_url(cls, value: str | None) -> str | None:
        return _validate_http_url(value)

    @field_validator("social_links")
    @classmethod
    def check_social_urls(cls, value: dict[str, str]) -> dict[str, str]:
        cleaned: dict[str, str] = {}
        for k, v in value.items():
            key = str(k).strip().lower()
            if not key or len(key) > 40:
                raise ValueError("Invalid social link key.")
            safe_url = _validate_http_url(v)
            if safe_url is not None:
                cleaned[key] = safe_url
        return cleaned


class ClubWebsiteResponse(BaseModel):
    """Public or manager representation of a club's website configuration."""

    club_id: uuid.UUID
    template_key: str
    cover_image_url: str | None
    contact_email: str | None
    social_links: dict[str, Any]
    theme: dict[str, Any]
    published_sections: list[dict[str, Any]]
    draft_sections: list[dict[str, Any]] | None = None
    published_at: datetime | None
    updated_at: datetime | None


class ClubLeadershipCreateRequest(BaseModel):
    """Payload to add a leadership/board member to a club."""

    model_config = ConfigDict(extra="forbid")

    user_id: uuid.UUID | None = None
    full_name: str = Field(min_length=2, max_length=150)
    role_title: str = Field(min_length=2, max_length=100)
    role_tier: Literal["PRESIDENT", "MANAGER", "BOARD"] = "BOARD"
    bio: str | None = Field(default=None, max_length=2000)
    photo_url: str | None = Field(default=None, max_length=500)
    contact_email: str | None = Field(default=None, max_length=255)
    display_order: int = Field(default=0, ge=0, le=1000)
    is_active: bool = True

    @field_validator("photo_url")
    @classmethod
    def check_photo_url(cls, value: str | None) -> str | None:
        return _validate_http_url(value)


class ClubLeadershipUpdateRequest(BaseModel):
    """Payload to update a club leadership/board member."""

    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    role_title: str | None = Field(default=None, min_length=2, max_length=100)
    role_tier: Literal["PRESIDENT", "MANAGER", "BOARD"] | None = None
    bio: str | None = Field(default=None, max_length=2000)
    photo_url: str | None = Field(default=None, max_length=500)
    contact_email: str | None = Field(default=None, max_length=255)
    display_order: int | None = Field(default=None, ge=0, le=1000)
    is_active: bool | None = None

    @field_validator("photo_url")
    @classmethod
    def check_photo_url(cls, value: str | None) -> str | None:
        return _validate_http_url(value)


class ClubLeadershipResponse(BaseModel):
    """Serialized club leadership/board member."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    club_id: uuid.UUID
    user_id: uuid.UUID | None
    full_name: str
    role_title: str
    role_tier: str
    bio: str | None
    photo_url: str | None
    contact_email: str | None
    display_order: int
    is_active: bool
    created_at: datetime


class EventLocationItemSchema(BaseModel):
    """Single ordered location for an event."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    address: str | None = Field(default=None, max_length=1000)
    map_url: str | None = Field(default=None, max_length=500)
    latitude: Decimal | None = Field(default=None, ge=-90, le=90)
    longitude: Decimal | None = Field(default=None, ge=-180, le=180)
    display_order: int = Field(default=0, ge=0, le=1000)

    @field_validator("map_url")
    @classmethod
    def check_map_url(cls, value: str | None) -> str | None:
        return _validate_http_url(value)


class EventLocationsReplaceRequest(BaseModel):
    """Replace an event's ordered list of locations."""

    model_config = ConfigDict(extra="forbid")

    locations: list[EventLocationItemSchema] = Field(default_factory=list, max_length=20)


class EventLocationResponse(BaseModel):
    """Serialized event location."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    event_id: uuid.UUID
    name: str
    address: str | None
    map_url: str | None
    latitude: Decimal | None
    longitude: Decimal | None
    display_order: int


class EventMediaItemSchema(BaseModel):
    """Single URL-based media reference for an event."""

    model_config = ConfigDict(extra="forbid")

    media_type: Literal["COVER", "IMAGE", "PROMO"] = "IMAGE"
    url: str = Field(min_length=1, max_length=500)
    caption: str | None = Field(default=None, max_length=300)
    display_order: int = Field(default=0, ge=0, le=1000)

    @field_validator("url")
    @classmethod
    def check_media_url(cls, value: str) -> str:
        checked = _validate_http_url(value)
        if checked is None:
            raise ValueError("Media URL is required.")
        return checked


class EventMediaReplaceRequest(BaseModel):
    """Replace an event's ordered list of media references."""

    model_config = ConfigDict(extra="forbid")

    media: list[EventMediaItemSchema] = Field(default_factory=list, max_length=30)


class EventMediaResponse(BaseModel):
    """Serialized event media reference."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    event_id: uuid.UUID
    media_type: str
    url: str
    caption: str | None
    display_order: int
