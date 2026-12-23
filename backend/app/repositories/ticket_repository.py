import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.enums import TicketStatus
from app.models.events import Event
from app.models.ticketing import Ticket, TicketCategory


class TicketRepository:
    """Data-access layer for Ticket reservations, locking, and participant queries."""

    def get_event_for_update(self, db: Session, event_id: uuid.UUID) -> Event | None:
        """Lock and fetch an Event row for reservation or cancellation."""
        stmt = select(Event).where(Event.id == event_id).with_for_update()
        return db.scalar(stmt)

    def get_category_for_update(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        category_id: uuid.UUID,
    ) -> TicketCategory | None:
        """Lock and fetch a TicketCategory row scoped to event_id."""
        stmt = (
            select(TicketCategory)
            .where(
                TicketCategory.id == category_id,
                TicketCategory.event_id == event_id,
            )
            .with_for_update()
        )
        return db.scalar(stmt)

    def find_active_ticket_for_participant(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        participant_id: uuid.UUID,
    ) -> Ticket | None:
        """Return an active (VALID or USED) ticket for the participant and event, if any."""
        stmt = select(Ticket).where(
            Ticket.event_id == event_id,
            Ticket.participant_id == participant_id,
            Ticket.status.in_([TicketStatus.VALID, TicketStatus.USED]),
        )
        return db.scalar(stmt)

    def create_ticket(
        self,
        db: Session,
        *,
        ticket_id: uuid.UUID,
        event_id: uuid.UUID,
        category_id: uuid.UUID,
        participant_id: uuid.UUID,
        holder_email: str,
        qr_token_hash: str,
        team_member_id: uuid.UUID | None = None,
    ) -> Ticket:
        """Persist a new VALID Ticket and flush within the active transaction."""
        ticket = Ticket(
            id=ticket_id,
            event_id=event_id,
            category_id=category_id,
            participant_id=participant_id,
            team_member_id=team_member_id,
            holder_email=holder_email.strip().lower(),
            qr_token_hash=qr_token_hash,
            status=TicketStatus.VALID,
        )
        db.add(ticket)
        db.flush()
        db.refresh(ticket)
        return ticket

    def get_by_id(self, db: Session, ticket_id: uuid.UUID) -> Ticket | None:
        """Fetch a Ticket by ID, eager-loading its category."""
        stmt = select(Ticket).options(joinedload(Ticket.category)).where(Ticket.id == ticket_id)
        return db.scalar(stmt)

    def get_by_id_for_update(self, db: Session, ticket_id: uuid.UUID) -> Ticket | None:
        """Lock and fetch a Ticket row for cancellation or state transition."""
        stmt = select(Ticket).where(Ticket.id == ticket_id).with_for_update()
        return db.scalar(stmt)

    def list_participant_tickets(
        self,
        db: Session,
        participant_id: uuid.UUID,
    ) -> list[tuple[Ticket, Event]]:
        """List all tickets owned by a participant with their Event and TicketCategory."""
        stmt = (
            select(Ticket, Event)
            .join(Event, Event.id == Ticket.event_id)
            .options(joinedload(Ticket.category))
            .where(Ticket.participant_id == participant_id)
            .order_by(Ticket.reserved_at.desc())
        )
        return list(db.execute(stmt).all())
