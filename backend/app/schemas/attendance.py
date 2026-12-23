import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.enums import ScanResult


class CheckInRequest(BaseModel):
    """Payload submitted by a scanner to validate and check in a QR ticket."""

    model_config = ConfigDict(extra="forbid")

    qr_token: str = Field(min_length=10, max_length=512)

    @field_validator("qr_token")
    @classmethod
    def trim_qr_token(cls, value: str) -> str:
        """Trim surrounding whitespace and reject blank QR tokens."""
        cleaned = value.strip()
        if len(cleaned) < 10:
            raise ValueError("QR token is invalid.")
        return cleaned


class CheckInResponse(BaseModel):
    """Result of a QR ticket check-in attempt."""

    scan_result: ScanResult
    accepted: bool
    event_id: uuid.UUID
    ticket_id: uuid.UUID | None = None
    holder_email: str | None = None
    checked_in_at: datetime | None = None
    rejection_reason: str | None = None
    scanned_at: datetime


class AttendanceLogResponse(BaseModel):
    """Immutable audit log entry for an event QR scan (excludes raw_qr_hash)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    event_id: uuid.UUID
    ticket_id: uuid.UUID | None
    holder_email: str | None = None
    checked_in_at: datetime | None = None
    scanned_by_id: uuid.UUID
    scan_result: ScanResult
    rejection_reason: str | None
    scanned_at: datetime


class AttendanceListResponse(BaseModel):
    """Paginated attendance log listing for an event."""

    event_id: uuid.UUID
    total: int
    limit: int
    offset: int
    items: list[AttendanceLogResponse] = Field(default_factory=list)


class AttendanceSummaryResponse(BaseModel):
    """Aggregated attendance statistics for an event."""

    event_id: uuid.UUID
    total_tickets: int
    total_active_tickets: int
    valid_tickets: int
    used_tickets: int
    cancelled_tickets: int
    expired_tickets: int
    checked_in_count: int
    attendance_rate: float
    scan_counts: dict[ScanResult, int] = Field(default_factory=dict)
