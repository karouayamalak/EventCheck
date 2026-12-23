import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import NotificationStatus, NotificationType


class NotificationResponse(BaseModel):
    """User-facing in-app notification response."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    event_id: uuid.UUID | None
    type: NotificationType
    title: str
    message: str
    channel_status: NotificationStatus
    is_read: bool
    sent_at: datetime | None
    created_at: datetime


class NotificationListResponse(BaseModel):
    """Paginated notification list with unread counter for the authenticated user."""

    total: int
    unread_count: int
    limit: int
    offset: int
    items: list[NotificationResponse] = Field(default_factory=list)


class MarkAllReadResponse(BaseModel):
    """Result of marking all unread notifications as read for the current user."""

    updated_count: int


class OutboxProcessResult(BaseModel):
    """Summary returned by a transactional outbox processing batch."""

    processed_count: int = 0
    retried_count: int = 0
    failed_count: int = 0
    notifications_created: int = 0
