import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.models.enums import EventScope, EventStatus, TicketStatus


class TicketReserveRequest(BaseModel):
    """Payload to reserve a free individual ticket for an event."""

    model_config = ConfigDict(extra="forbid")

    category_id: uuid.UUID


class TicketCategorySummary(BaseModel):
    """Public summary of the ticket's category."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str


class TicketEventSummary(BaseModel):
    """Summary of the event associated with a ticket."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    scope: EventScope = EventScope.CLUB
    title: str
    venue_name: str
    is_outdoor: bool = False
    starts_at: datetime
    ends_at: datetime
    status: EventStatus


class TicketResponse(BaseModel):
    """Ticket metadata response (excludes qr_token_hash)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    event_id: uuid.UUID
    category_id: uuid.UUID
    participant_id: uuid.UUID | None
    holder_email: str
    status: TicketStatus
    reserved_at: datetime
    checked_in_at: datetime | None
    cancelled_at: datetime | None
    category: TicketCategorySummary | None = None
    event: TicketEventSummary | None = None


class TicketWithQRResponse(TicketResponse):
    """Ticket response including the signed QR token for the authenticated owner."""

    qr_token: str


class TicketCancelResponse(BaseModel):
    """Response returned after cancelling a valid ticket reservation."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    event_id: uuid.UUID
    category_id: uuid.UUID
    status: TicketStatus
    cancelled_at: datetime
