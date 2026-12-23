import hmac
import uuid
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.core.security import InvalidQRTokenError, hash_qr_token, verify_qr_token
from app.models.enums import EventStatus, PermissionCode, ScanResult, TicketStatus
from app.models.identity import User
from app.repositories.attendance_repository import AttendanceRepository
from app.schemas.attendance import (
    AttendanceListResponse,
    AttendanceLogResponse,
    AttendanceSummaryResponse,
    CheckInResponse,
)
from app.services.authorization_service import AuthorizationError, AuthorizationService


class AttendanceNotFoundError(Exception):
    """Raised when the target event for check-in or attendance reporting does not exist."""


class AttendanceConflictError(Exception):
    """Raised when event lifecycle rules prevent check-in."""


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


class AttendanceService:
    """Business logic for atomic QR ticket verification, check-in, and attendance logging."""

    def __init__(
        self,
        attendance_repository: AttendanceRepository | None = None,
        authorization_service: AuthorizationService | None = None,
    ) -> None:
        self.attendance_repository = attendance_repository or AttendanceRepository()
        self.authorization_service = authorization_service or AuthorizationService()

    def _record_and_commit_outcome(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        ticket_id: uuid.UUID | None,
        scanned_by_id: uuid.UUID,
        raw_qr_hash: str,
        scan_result: ScanResult,
        accepted: bool,
        holder_email: str | None = None,
        checked_in_at: datetime | None = None,
        rejection_reason: str | None = None,
    ) -> CheckInResponse:
        log = self.attendance_repository.create_attendance_log(
            db,
            event_id=event_id,
            ticket_id=ticket_id,
            scanned_by_id=scanned_by_id,
            raw_qr_hash=raw_qr_hash,
            scan_result=scan_result,
            rejection_reason=rejection_reason,
        )
        db.commit()
        return CheckInResponse(
            scan_result=scan_result,
            accepted=accepted,
            event_id=event_id,
            ticket_id=ticket_id,
            holder_email=holder_email,
            checked_in_at=checked_in_at,
            rejection_reason=rejection_reason,
            scanned_at=log.scanned_at,
        )

    def check_in_ticket(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        qr_token: str,
        scanner: User,
    ) -> CheckInResponse:
        """Verify a signed QR token, transition VALID -> USED once, and log every attempt."""
        now = datetime.now(UTC)
        raw_qr_hash = hash_qr_token(qr_token)

        event = self.attendance_repository.get_event_by_id(db, event_id)
        if event is None:
            raise AttendanceNotFoundError("Event not found.")

        try:
            self.authorization_service.ensure_event_organizer_permission(
                db,
                user=scanner,
                event_id=event.id,
                permission_code=PermissionCode.SCAN_TICKETS,
            )
        except AuthorizationError:
            self.attendance_repository.create_attendance_log(
                db,
                event_id=event.id,
                ticket_id=None,
                scanned_by_id=scanner.id,
                raw_qr_hash=raw_qr_hash,
                scan_result=ScanResult.UNAUTHORIZED,
                rejection_reason="Scanner lacks SCAN_TICKETS permission for this event.",
            )
            db.commit()
            raise

        if event.status != EventStatus.PUBLISHED:
            raise AttendanceConflictError("Check-in is only allowed for published events.")

        try:
            try:
                token_ticket_id, token_event_id = verify_qr_token(qr_token)
            except InvalidQRTokenError:
                return self._record_and_commit_outcome(
                    db,
                    event_id=event.id,
                    ticket_id=None,
                    scanned_by_id=scanner.id,
                    raw_qr_hash=raw_qr_hash,
                    scan_result=ScanResult.INVALID_QR,
                    accepted=False,
                    rejection_reason="Invalid or malformed QR token.",
                )

            ticket = self.attendance_repository.get_ticket_by_id_for_update(db, token_ticket_id)
            if ticket is None:
                return self._record_and_commit_outcome(
                    db,
                    event_id=event.id,
                    ticket_id=None,
                    scanned_by_id=scanner.id,
                    raw_qr_hash=raw_qr_hash,
                    scan_result=ScanResult.INVALID_QR,
                    accepted=False,
                    rejection_reason="Ticket not found.",
                )

            if not hmac.compare_digest(ticket.qr_token_hash, raw_qr_hash):
                return self._record_and_commit_outcome(
                    db,
                    event_id=event.id,
                    ticket_id=ticket.id,
                    scanned_by_id=scanner.id,
                    raw_qr_hash=raw_qr_hash,
                    scan_result=ScanResult.INVALID_QR,
                    accepted=False,
                    rejection_reason="QR token hash does not match stored ticket.",
                )

            if token_event_id != event.id or ticket.event_id != event.id:
                return self._record_and_commit_outcome(
                    db,
                    event_id=event.id,
                    ticket_id=ticket.id,
                    scanned_by_id=scanner.id,
                    raw_qr_hash=raw_qr_hash,
                    scan_result=ScanResult.WRONG_EVENT,
                    accepted=False,
                    rejection_reason="Ticket belongs to a different event.",
                )

            if ticket.status == TicketStatus.USED:
                return self._record_and_commit_outcome(
                    db,
                    event_id=event.id,
                    ticket_id=ticket.id,
                    scanned_by_id=scanner.id,
                    raw_qr_hash=raw_qr_hash,
                    scan_result=ScanResult.ALREADY_USED,
                    accepted=False,
                    holder_email=ticket.holder_email,
                    checked_in_at=_ensure_utc(ticket.checked_in_at),
                    rejection_reason="Ticket has already been checked in.",
                )

            if ticket.status == TicketStatus.CANCELLED:
                return self._record_and_commit_outcome(
                    db,
                    event_id=event.id,
                    ticket_id=ticket.id,
                    scanned_by_id=scanner.id,
                    raw_qr_hash=raw_qr_hash,
                    scan_result=ScanResult.TICKET_CANCELLED,
                    accepted=False,
                    holder_email=ticket.holder_email,
                    rejection_reason="Ticket has been cancelled.",
                )

            if ticket.status == TicketStatus.EXPIRED:
                return self._record_and_commit_outcome(
                    db,
                    event_id=event.id,
                    ticket_id=ticket.id,
                    scanned_by_id=scanner.id,
                    raw_qr_hash=raw_qr_hash,
                    scan_result=ScanResult.TICKET_EXPIRED,
                    accepted=False,
                    holder_email=ticket.holder_email,
                    rejection_reason="Ticket has expired.",
                )

            ticket.status = TicketStatus.USED
            ticket.checked_in_at = now
            return self._record_and_commit_outcome(
                db,
                event_id=event.id,
                ticket_id=ticket.id,
                scanned_by_id=scanner.id,
                raw_qr_hash=raw_qr_hash,
                scan_result=ScanResult.ACCEPTED,
                accepted=True,
                holder_email=ticket.holder_email,
                checked_in_at=_ensure_utc(ticket.checked_in_at),
            )
        except Exception:
            db.rollback()
            raise

    def list_event_attendance(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        current_user: User,
        scan_result: ScanResult | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> AttendanceListResponse:
        """List paginated attendance logs for an event (requires VIEW_ATTENDANCE)."""
        event = self.attendance_repository.get_event_by_id(db, event_id)
        if event is None:
            raise AttendanceNotFoundError("Event not found.")

        self.authorization_service.ensure_event_organizer_permission(
            db,
            user=current_user,
            event_id=event.id,
            permission_code=PermissionCode.VIEW_ATTENDANCE,
        )

        rows, total = self.attendance_repository.list_attendance_logs_by_event(
            db,
            event.id,
            scan_result=scan_result,
            limit=limit,
            offset=offset,
        )
        items = [
            AttendanceLogResponse(
                id=log.id,
                event_id=log.event_id,
                ticket_id=log.ticket_id,
                holder_email=holder_email,
                checked_in_at=_ensure_utc(checked_in_at),
                scanned_by_id=log.scanned_by_id,
                scan_result=log.scan_result,
                rejection_reason=log.rejection_reason,
                scanned_at=_ensure_utc(log.scanned_at) or log.scanned_at,
            )
            for log, holder_email, checked_in_at in rows
        ]
        return AttendanceListResponse(
            event_id=event.id,
            total=total,
            limit=limit,
            offset=offset,
            items=items,
        )

    def get_event_attendance_statistics(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        current_user: User,
    ) -> AttendanceSummaryResponse:
        """Compute database-aggregated ticket and scan statistics for an event."""
        event = self.attendance_repository.get_event_by_id(db, event_id)
        if event is None:
            raise AttendanceNotFoundError("Event not found.")

        self.authorization_service.ensure_event_organizer_permission(
            db,
            user=current_user,
            event_id=event.id,
            permission_code=PermissionCode.VIEW_ATTENDANCE,
        )

        status_counts = self.attendance_repository.count_ticket_statuses_for_event(db, event.id)
        scan_counts = self.attendance_repository.count_scan_results_for_event(db, event.id)

        valid_tickets = status_counts.get(TicketStatus.VALID, 0)
        used_tickets = status_counts.get(TicketStatus.USED, 0)
        cancelled_tickets = status_counts.get(TicketStatus.CANCELLED, 0)
        expired_tickets = status_counts.get(TicketStatus.EXPIRED, 0)

        total_tickets = valid_tickets + used_tickets + cancelled_tickets + expired_tickets
        total_active_tickets = valid_tickets + used_tickets
        checked_in_count = used_tickets
        attendance_rate = (
            round(checked_in_count / total_active_tickets, 4) if total_active_tickets > 0 else 0.0
        )

        return AttendanceSummaryResponse(
            event_id=event.id,
            total_tickets=total_tickets,
            total_active_tickets=total_active_tickets,
            valid_tickets=valid_tickets,
            used_tickets=used_tickets,
            cancelled_tickets=cancelled_tickets,
            expired_tickets=expired_tickets,
            checked_in_count=checked_in_count,
            attendance_rate=attendance_rate,
            scan_counts=scan_counts,
        )
