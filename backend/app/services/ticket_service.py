import uuid
from datetime import UTC, datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import create_qr_token, hash_qr_token
from app.models.enums import (
    CapacityType,
    EventStatus,
    NotificationType,
    RegistrationStatus,
    RegistrationType,
    TicketStatus,
)
from app.models.events import Event
from app.models.identity import User
from app.models.ticketing import Ticket
from app.repositories.event_repository import EventRepository
from app.repositories.ticket_repository import TicketRepository
from app.schemas.ticket import (
    TicketCancelResponse,
    TicketCategorySummary,
    TicketEventSummary,
    TicketWithQRResponse,
)
from app.services.authorization_service import AuthorizationService
from app.services.notification_service import NotificationService


class TicketNotFoundError(Exception):
    """Raised when a requested event, category, or ticket does not exist."""


class TicketConflictError(Exception):
    """Raised when reservation or cancellation violates business rules or capacity."""


class TicketIntegrityError(Exception):
    """Raised when persisted reservation counters are inconsistent during cancellation."""


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _to_ticket_with_qr(ticket: Ticket, event: Event) -> TicketWithQRResponse:
    qr_token = create_qr_token(ticket.id, ticket.event_id)
    category_summary = (
        TicketCategorySummary.model_validate(ticket.category)
        if ticket.category is not None
        else None
    )
    event_summary = TicketEventSummary.model_validate(event)
    return TicketWithQRResponse(
        id=ticket.id,
        event_id=ticket.event_id,
        category_id=ticket.category_id,
        participant_id=ticket.participant_id,
        holder_email=ticket.holder_email,
        status=ticket.status,
        reserved_at=ticket.reserved_at,
        checked_in_at=ticket.checked_in_at,
        cancelled_at=ticket.cancelled_at,
        category=category_summary,
        event=event_summary,
        qr_token=qr_token,
    )


class TicketService:
    """Business logic for atomic individual ticket reservations and cancellations."""

    def __init__(
        self,
        ticket_repository: TicketRepository | None = None,
        event_repository: EventRepository | None = None,
        authorization_service: AuthorizationService | None = None,
        notification_service: NotificationService | None = None,
    ) -> None:
        self.ticket_repository = ticket_repository or TicketRepository()
        self.event_repository = event_repository or EventRepository()
        self.authorization_service = authorization_service or AuthorizationService()
        self.notification_service = notification_service or NotificationService()

    def reserve_ticket(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        category_id: uuid.UUID,
        participant: User,
    ) -> TicketWithQRResponse:
        """Atomically reserve one free ticket for an INDIVIDUAL published event."""
        now = datetime.now(UTC)
        try:
            event = self.ticket_repository.get_event_for_update(db, event_id)
            if event is None:
                raise TicketNotFoundError("Event not found.")

            category = self.ticket_repository.get_category_for_update(
                db,
                event_id=event.id,
                category_id=category_id,
            )
            if category is None:
                raise TicketNotFoundError("Ticket category not found for this event.")

            if event.registration_type != RegistrationType.INDIVIDUAL:
                raise TicketConflictError(
                    "Team events require a team application instead of individual reservation."
                )
            if event.status != EventStatus.PUBLISHED:
                raise TicketConflictError("Event is not published.")
            if event.registration_status != RegistrationStatus.OPEN:
                raise TicketConflictError("Registration for this event is closed.")
            if event.registration_deadline is not None and now > _ensure_utc(
                event.registration_deadline
            ):
                raise TicketConflictError("The registration deadline has passed.")
            if now >= _ensure_utc(event.ends_at):
                raise TicketConflictError("This event has already ended.")
            if not category.is_active:
                raise TicketConflictError("Selected ticket category is inactive.")

            existing = self.ticket_repository.find_active_ticket_for_participant(
                db,
                event_id=event.id,
                participant_id=participant.id,
            )
            if existing is not None:
                raise TicketConflictError("You already have an active ticket for this event.")

            if (
                event.capacity_type == CapacityType.LIMITED
                and event.capacity is not None
                and event.reserved_seats + 1 > event.capacity
            ):
                raise TicketConflictError("Event capacity has been reached.")

            if category.quota is not None and category.reserved_count + 1 > category.quota:
                raise TicketConflictError("Selected ticket category quota has been reached.")

            ticket_id = uuid.uuid4()
            qr_token = create_qr_token(ticket_id, event.id)
            qr_token_hash = hash_qr_token(qr_token)

            event.reserved_seats += 1
            category.reserved_count += 1

            ticket = self.ticket_repository.create_ticket(
                db,
                ticket_id=ticket_id,
                event_id=event.id,
                category_id=category.id,
                participant_id=participant.id,
                holder_email=participant.email,
                qr_token_hash=qr_token_hash,
            )
            self.notification_service.enqueue_notification_outbox(
                db,
                event_id=event.id,
                aggregate_type="Ticket",
                aggregate_id=ticket.id,
                notification_type=NotificationType.RESERVATION_CONFIRMED,
                recipient_user_ids=[participant.id],
                title=f"Reservation confirmed: {event.title}",
                message=f"Your ticket for {event.title} ({category.name}) is confirmed.",
            )
            db.commit()
        except (TicketNotFoundError, TicketConflictError):
            db.rollback()
            raise
        except IntegrityError as exc:
            db.rollback()
            raise TicketConflictError(
                "Unable to complete reservation due to an active ticket or capacity conflict."
            ) from exc

        loaded = self.ticket_repository.get_by_id(db, ticket.id)
        if loaded is None:
            raise RuntimeError("Newly created ticket could not be reloaded.")
        return _to_ticket_with_qr(loaded, event)

    def list_my_tickets(
        self,
        db: Session,
        *,
        participant: User,
    ) -> list[TicketWithQRResponse]:
        """List all tickets belonging to the authenticated participant, newest first."""
        rows = self.ticket_repository.list_participant_tickets(db, participant.id)
        return [_to_ticket_with_qr(ticket, event) for ticket, event in rows]

    def get_ticket(
        self,
        db: Session,
        *,
        ticket_id: uuid.UUID,
        current_user: User,
    ) -> TicketWithQRResponse:
        """Retrieve a single ticket owned by the authenticated participant."""
        ticket = self.ticket_repository.get_by_id(db, ticket_id)
        if ticket is None:
            raise TicketNotFoundError("Ticket not found.")

        self.authorization_service.ensure_resource_owner(
            user=current_user,
            owner_user_id=ticket.participant_id,
        )

        event = self.event_repository.get_by_id(db, ticket.event_id)
        if event is None:
            raise TicketNotFoundError("Associated event not found.")
        return _to_ticket_with_qr(ticket, event)

    def cancel_ticket(
        self,
        db: Session,
        *,
        ticket_id: uuid.UUID,
        current_user: User,
    ) -> TicketCancelResponse:
        """Cancel a VALID ticket before event start and release event/category capacity."""
        ticket_preview = self.ticket_repository.get_by_id(db, ticket_id)
        if ticket_preview is None:
            raise TicketNotFoundError("Ticket not found.")

        self.authorization_service.ensure_resource_owner(
            user=current_user,
            owner_user_id=ticket_preview.participant_id,
        )

        now = datetime.now(UTC)
        try:
            # Lock consistently: Event -> TicketCategory -> Ticket
            event = self.ticket_repository.get_event_for_update(db, ticket_preview.event_id)
            if event is None:
                raise TicketNotFoundError("Event not found.")

            category = self.ticket_repository.get_category_for_update(
                db,
                event_id=event.id,
                category_id=ticket_preview.category_id,
            )
            if category is None:
                raise TicketNotFoundError("Ticket category not found.")

            ticket = self.ticket_repository.get_by_id_for_update(db, ticket_id)
            if ticket is None:
                raise TicketNotFoundError("Ticket not found.")

            self.authorization_service.ensure_resource_owner(
                user=current_user,
                owner_user_id=ticket.participant_id,
            )

            if ticket.status != TicketStatus.VALID:
                raise TicketConflictError(
                    f"Only VALID tickets can be cancelled (current status: {ticket.status.value})."
                )
            if now >= _ensure_utc(event.starts_at):
                raise TicketConflictError(
                    "Tickets cannot be cancelled after the event has started."
                )

            if event.reserved_seats <= 0 or category.reserved_count <= 0:
                raise TicketIntegrityError(
                    "Reservation counters are inconsistent and cannot be decremented."
                )

            ticket.status = TicketStatus.CANCELLED
            ticket.cancelled_at = now
            event.reserved_seats -= 1
            category.reserved_count -= 1

            db.commit()
        except (TicketNotFoundError, TicketConflictError, TicketIntegrityError):
            db.rollback()
            raise
        except IntegrityError as exc:
            db.rollback()
            raise TicketConflictError("Unable to cancel ticket due to a data conflict.") from exc

        db.refresh(ticket)
        return TicketCancelResponse.model_validate(ticket)
