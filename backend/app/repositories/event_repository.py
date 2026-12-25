import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.enums import (
    CapacityType,
    EventScope,
    EventStatus,
    RegistrationStatus,
    RegistrationType,
)
from app.models.events import Event
from app.models.ticketing import TicketCategory


class EventRepository:
    """Data-access layer for Event and TicketCategory persistence."""

    def get_by_id(self, db: Session, event_id: uuid.UUID) -> Event | None:
        """Fetch an event by primary key."""
        return db.scalar(select(Event).where(Event.id == event_id))

    def get_by_id_for_update(self, db: Session, event_id: uuid.UUID) -> Event | None:
        """Fetch an event row with a FOR UPDATE lock for capacity/category mutations."""
        stmt = select(Event).where(Event.id == event_id).with_for_update()
        return db.scalar(stmt)

    def list_events(
        self,
        db: Session,
        *,
        club_id: uuid.UUID | None = None,
        scope: EventScope | None = None,
        status_filter: EventStatus | None = None,
        registration_type: RegistrationType | None = None,
    ) -> list[Event]:
        """List events ordered by start time with optional filters."""
        stmt = select(Event)
        if club_id is not None:
            stmt = stmt.where(Event.club_id == club_id)
        if scope is not None:
            stmt = stmt.where(Event.scope == scope)
        if status_filter is not None:
            stmt = stmt.where(Event.status == status_filter)
        if registration_type is not None:
            stmt = stmt.where(Event.registration_type == registration_type)
        stmt = stmt.order_by(Event.starts_at.asc())
        return list(db.scalars(stmt).all())

    def create_event(
        self,
        db: Session,
        *,
        club_id: uuid.UUID | None,
        scope: EventScope = EventScope.CLUB,
        created_by_id: uuid.UUID,
        title: str,
        description: str,
        venue_name: str,
        is_outdoor: bool,
        latitude: Decimal | None,
        longitude: Decimal | None,
        starts_at: datetime,
        ends_at: datetime,
        registration_type: RegistrationType,
        capacity_type: CapacityType,
        capacity: int | None,
        minimum_team_size: int | None,
        maximum_team_size: int | None,
        registration_deadline: datetime | None,
    ) -> Event:
        """Persist a new DRAFT Event and flush it within the active transaction."""
        event = Event(
            scope=scope,
            club_id=club_id,
            created_by_id=created_by_id,
            title=title,
            description=description,
            venue_name=venue_name,
            is_outdoor=is_outdoor,
            latitude=latitude,
            longitude=longitude,
            starts_at=starts_at,
            ends_at=ends_at,
            status=EventStatus.DRAFT,
            registration_type=registration_type,
            capacity_type=capacity_type,
            capacity=capacity,
            reserved_seats=0,
            minimum_team_size=minimum_team_size,
            maximum_team_size=maximum_team_size,
            registration_deadline=registration_deadline,
            registration_status=RegistrationStatus.CLOSED,
        )
        db.add(event)
        db.flush()
        db.refresh(event)
        return event

    def list_categories(self, db: Session, event_id: uuid.UUID) -> list[TicketCategory]:
        """List all ticket categories belonging to an event."""
        stmt = (
            select(TicketCategory)
            .where(TicketCategory.event_id == event_id)
            .order_by(TicketCategory.name.asc())
        )
        return list(db.scalars(stmt).all())

    def list_categories_for_events(
        self,
        db: Session,
        event_ids: list[uuid.UUID],
    ) -> dict[uuid.UUID, list[TicketCategory]]:
        """Batch-load ticket categories for multiple events to avoid N+1 queries."""
        if not event_ids:
            return {}
        stmt = (
            select(TicketCategory)
            .where(TicketCategory.event_id.in_(event_ids))
            .order_by(TicketCategory.name.asc())
        )
        grouped: dict[uuid.UUID, list[TicketCategory]] = {eid: [] for eid in event_ids}
        for category in db.scalars(stmt).all():
            grouped[category.event_id].append(category)
        return grouped

    def get_category_by_id(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        category_id: uuid.UUID,
    ) -> TicketCategory | None:
        """Fetch a ticket category scoped strictly to the given event_id."""
        stmt = select(TicketCategory).where(
            TicketCategory.id == category_id,
            TicketCategory.event_id == event_id,
        )
        return db.scalar(stmt)

    def get_category_by_name_ci(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        name: str,
        exclude_category_id: uuid.UUID | None = None,
    ) -> TicketCategory | None:
        """Check for a case-insensitive duplicate category name within an event."""
        stmt = select(TicketCategory).where(
            TicketCategory.event_id == event_id,
            func.lower(TicketCategory.name) == name.strip().lower(),
        )
        if exclude_category_id is not None:
            stmt = stmt.where(TicketCategory.id != exclude_category_id)
        return db.scalar(stmt)

    def count_active_categories(self, db: Session, event_id: uuid.UUID) -> int:
        """Count active ticket categories for an event."""
        stmt = (
            select(func.count())
            .select_from(TicketCategory)
            .where(
                TicketCategory.event_id == event_id,
                TicketCategory.is_active.is_(True),
            )
        )
        return int(db.scalar(stmt) or 0)

    def sum_active_finite_quotas(
        self,
        db: Session,
        event_id: uuid.UUID,
        *,
        exclude_category_id: uuid.UUID | None = None,
    ) -> int:
        """Sum finite quotas across active ticket categories of an event."""
        stmt = select(func.coalesce(func.sum(TicketCategory.quota), 0)).where(
            TicketCategory.event_id == event_id,
            TicketCategory.is_active.is_(True),
            TicketCategory.quota.is_not(None),
        )
        if exclude_category_id is not None:
            stmt = stmt.where(TicketCategory.id != exclude_category_id)
        return int(db.scalar(stmt) or 0)

    def create_category(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        name: str,
        quota: int | None,
        is_active: bool = True,
    ) -> TicketCategory:
        """Persist a new TicketCategory and flush it within the active transaction."""
        category = TicketCategory(
            event_id=event_id,
            name=name,
            quota=quota,
            reserved_count=0,
            is_active=is_active,
        )
        db.add(category)
        db.flush()
        db.refresh(category)
        return category
