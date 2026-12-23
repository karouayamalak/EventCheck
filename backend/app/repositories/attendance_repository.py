import uuid
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.enums import ScanResult, TicketStatus
from app.models.events import Event
from app.models.ticketing import AttendanceLog, Ticket


class AttendanceRepository:
    """Data-access layer for ticket check-in locking, attendance logs, and event statistics."""

    def get_event_by_id(self, db: Session, event_id: uuid.UUID) -> Event | None:
        """Fetch an Event by primary key."""
        return db.scalar(select(Event).where(Event.id == event_id))

    def get_ticket_by_id_for_update(self, db: Session, ticket_id: uuid.UUID) -> Ticket | None:
        """Lock and fetch a Ticket by primary key using SELECT ... FOR UPDATE."""
        stmt = (
            select(Ticket)
            .where(Ticket.id == ticket_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return db.scalar(stmt)

    def get_ticket_by_qr_hash_for_update(
        self,
        db: Session,
        qr_token_hash: str,
    ) -> Ticket | None:
        """Lock and fetch a Ticket by its SHA-256 QR token hash using SELECT ... FOR UPDATE."""
        stmt = (
            select(Ticket)
            .where(Ticket.qr_token_hash == qr_token_hash)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return db.scalar(stmt)

    def create_attendance_log(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        ticket_id: uuid.UUID | None,
        scanned_by_id: uuid.UUID,
        raw_qr_hash: str | None,
        scan_result: ScanResult,
        rejection_reason: str | None = None,
    ) -> AttendanceLog:
        """Persist an immutable AttendanceLog record and flush within the active transaction."""
        log = AttendanceLog(
            event_id=event_id,
            ticket_id=ticket_id,
            scanned_by_id=scanned_by_id,
            raw_qr_hash=raw_qr_hash,
            scan_result=scan_result,
            rejection_reason=rejection_reason,
        )
        db.add(log)
        db.flush()
        db.refresh(log)
        return log

    def list_attendance_logs_by_event(
        self,
        db: Session,
        event_id: uuid.UUID,
        *,
        scan_result: ScanResult | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[tuple[AttendanceLog, str | None, datetime | None]], int]:
        """List paginated attendance logs with ticket holder email and check-in timestamp."""
        base_filter = [AttendanceLog.event_id == event_id]
        if scan_result is not None:
            base_filter.append(AttendanceLog.scan_result == scan_result)

        total = db.scalar(select(func.count(AttendanceLog.id)).where(*base_filter)) or 0

        stmt = (
            select(AttendanceLog, Ticket.holder_email, Ticket.checked_in_at)
            .outerjoin(Ticket, Ticket.id == AttendanceLog.ticket_id)
            .where(*base_filter)
            .order_by(AttendanceLog.scanned_at.desc(), AttendanceLog.id.desc())
            .limit(limit)
            .offset(offset)
        )
        rows = list(db.execute(stmt).all())
        return [(row[0], row[1], row[2]) for row in rows], total

    def count_ticket_statuses_for_event(
        self,
        db: Session,
        event_id: uuid.UUID,
    ) -> dict[TicketStatus, int]:
        """Return ticket counts grouped by TicketStatus for an event."""
        stmt = (
            select(Ticket.status, func.count(Ticket.id))
            .where(Ticket.event_id == event_id)
            .group_by(Ticket.status)
        )
        return {status: count for status, count in db.execute(stmt).all()}

    def count_scan_results_for_event(
        self,
        db: Session,
        event_id: uuid.UUID,
    ) -> dict[ScanResult, int]:
        """Return attendance log counts grouped by ScanResult for an event."""
        stmt = (
            select(AttendanceLog.scan_result, func.count(AttendanceLog.id))
            .where(AttendanceLog.event_id == event_id)
            .group_by(AttendanceLog.scan_result)
        )
        return {result: count for result, count in db.execute(stmt).all()}
