import uuid
from datetime import UTC, datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.enums import (
    CapacityType,
    ClubStatus,
    EventScope,
    EventStatus,
    NotificationType,
    RegistrationStatus,
    RegistrationType,
)
from app.models.events import Event
from app.models.identity import User
from app.models.ticketing import TicketCategory
from app.repositories.club_repository import ClubRepository
from app.repositories.event_repository import EventRepository
from app.schemas.event import (
    EventCreateRequest,
    EventPublishRequest,
    EventResponse,
    EventUpdateRequest,
    TicketCategoryCreateRequest,
    TicketCategoryResponse,
    TicketCategoryUpdateRequest,
)
from app.services.authorization_service import AuthorizationError, AuthorizationService
from app.services.notification_service import NotificationService

HACKATHON_STANDARD_CATEGORY_NAME = "Standard"


class EventNotFoundError(Exception):
    """Raised when a requested event or category does not exist."""


class EventConflictError(Exception):
    """Raised when an event or category operation violates business rules or uniqueness."""


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _build_event_response(event: Event, categories: list[TicketCategory]) -> EventResponse:
    base = EventResponse.model_validate(event)
    return base.model_copy(
        update={"categories": [TicketCategoryResponse.model_validate(c) for c in categories]}
    )


class EventService:
    """Business logic for event lifecycle management and ticket category quotas."""

    def __init__(
        self,
        event_repository: EventRepository | None = None,
        club_repository: ClubRepository | None = None,
        authorization_service: AuthorizationService | None = None,
        notification_service: NotificationService | None = None,
    ) -> None:
        self.event_repository = event_repository or EventRepository()
        self.club_repository = club_repository or ClubRepository()
        self.authorization_service = authorization_service or AuthorizationService()
        self.notification_service = notification_service or NotificationService()

    def create_event(
        self,
        db: Session,
        *,
        club_id: uuid.UUID,
        payload: EventCreateRequest,
        current_user: User,
    ) -> EventResponse:
        """Create a DRAFT event under an ACTIVE club; TEAM events get a Standard category."""
        club = self.club_repository.get_by_id(db, club_id)
        if club is None:
            raise EventNotFoundError("Club not found.")

        self.authorization_service.ensure_club_manager(db, user=current_user, club_id=club.id)

        if club.status != ClubStatus.ACTIVE:
            raise EventConflictError("Events can only be created under an ACTIVE club.")

        try:
            event = self.event_repository.create_event(
                db,
                club_id=club.id,
                scope=EventScope.CLUB,
                created_by_id=current_user.id,
                title=payload.title,
                description=payload.description,
                venue_name=payload.venue_name,
                is_outdoor=payload.is_outdoor,
                latitude=payload.latitude,
                longitude=payload.longitude,
                starts_at=payload.starts_at,
                ends_at=payload.ends_at,
                registration_type=payload.registration_type,
                capacity_type=payload.capacity_type,
                capacity=payload.capacity,
                minimum_team_size=payload.minimum_team_size,
                maximum_team_size=payload.maximum_team_size,
                registration_deadline=payload.registration_deadline,
            )
            categories: list[TicketCategory] = []
            if event.registration_type == RegistrationType.TEAM:
                standard_cat = self.event_repository.create_category(
                    db,
                    event_id=event.id,
                    name=HACKATHON_STANDARD_CATEGORY_NAME,
                    quota=event.capacity if event.capacity_type == CapacityType.LIMITED else None,
                    is_active=True,
                )
                categories.append(standard_cat)
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise EventConflictError("Event could not be created due to a data conflict.") from exc

        db.refresh(event)
        for cat in categories:
            db.refresh(cat)
        return _build_event_response(event, categories)

    def create_school_event(
        self,
        db: Session,
        *,
        payload: EventCreateRequest,
        current_user: User,
    ) -> EventResponse:
        """Create a DRAFT official school-wide event (University Admin only, club_id=None)."""
        self.authorization_service.ensure_university_admin(current_user)

        try:
            event = self.event_repository.create_event(
                db,
                club_id=None,
                scope=EventScope.SCHOOL,
                created_by_id=current_user.id,
                title=payload.title,
                description=payload.description,
                venue_name=payload.venue_name,
                is_outdoor=payload.is_outdoor,
                latitude=payload.latitude,
                longitude=payload.longitude,
                starts_at=payload.starts_at,
                ends_at=payload.ends_at,
                registration_type=payload.registration_type,
                capacity_type=payload.capacity_type,
                capacity=payload.capacity,
                minimum_team_size=payload.minimum_team_size,
                maximum_team_size=payload.maximum_team_size,
                registration_deadline=payload.registration_deadline,
            )
            categories: list[TicketCategory] = []
            if event.registration_type == RegistrationType.TEAM:
                standard_cat = self.event_repository.create_category(
                    db,
                    event_id=event.id,
                    name=HACKATHON_STANDARD_CATEGORY_NAME,
                    quota=event.capacity if event.capacity_type == CapacityType.LIMITED else None,
                    is_active=True,
                )
                categories.append(standard_cat)
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise EventConflictError(
                "School event could not be created due to a conflict."
            ) from exc

        db.refresh(event)
        for cat in categories:
            db.refresh(cat)
        return _build_event_response(event, categories)

    def list_events(
        self,
        db: Session,
        *,
        current_user: User | None,
        club_id: uuid.UUID | None = None,
        scope: EventScope | None = None,
        status_filter: EventStatus | None = None,
        registration_type: RegistrationType | None = None,
    ) -> list[EventResponse]:
        """List PUBLISHED events publicly, or scoped non-published events for managers/admins."""
        is_admin = current_user is not None and self.authorization_service.is_university_admin(
            current_user
        )
        if is_admin:
            effective_status = status_filter
        elif status_filter is not None and status_filter != EventStatus.PUBLISHED:
            if scope == EventScope.SCHOOL or club_id is None or current_user is None:
                raise AuthorizationError(
                    "Only administrators or owning club managers can list non-published events."
                )
            self.authorization_service.ensure_club_manager(
                db,
                user=current_user,
                club_id=club_id,
            )
            effective_status = status_filter
        else:
            effective_status = EventStatus.PUBLISHED

        events = self.event_repository.list_events(
            db,
            club_id=club_id,
            scope=scope,
            status_filter=effective_status,
            registration_type=registration_type,
        )
        cats_by_event = self.event_repository.list_categories_for_events(
            db,
            [e.id for e in events],
        )
        return [_build_event_response(e, cats_by_event.get(e.id, [])) for e in events]

    def get_event(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        current_user: User | None,
    ) -> EventResponse:
        """Retrieve event details; non-published events require admin or owning club manager."""
        event = self.event_repository.get_by_id(db, event_id)
        if event is None:
            raise EventNotFoundError("Event not found.")

        if event.status != EventStatus.PUBLISHED:
            if current_user is None:
                raise AuthorizationError("You do not have access to this event.")
            self.authorization_service.ensure_event_manager(
                db,
                user=current_user,
                club_id=event.club_id,
            )

        categories = self.event_repository.list_categories(db, event.id)
        return _build_event_response(event, categories)

    def update_event(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        payload: EventUpdateRequest,
        current_user: User,
    ) -> EventResponse:
        """Update an event inside a row-locked transaction with strict invariant checks."""
        event = self.event_repository.get_by_id_for_update(db, event_id)
        if event is None:
            raise EventNotFoundError("Event not found.")

        self.authorization_service.ensure_event_manager(
            db,
            user=current_user,
            club_id=event.club_id,
        )

        # Text & location updates
        if payload.title is not None:
            event.title = payload.title
        if payload.description is not None:
            event.description = payload.description
        if payload.venue_name is not None:
            event.venue_name = payload.venue_name
        if payload.is_outdoor is not None:
            event.is_outdoor = payload.is_outdoor
        if "latitude" in payload.model_fields_set:
            event.latitude = payload.latitude
        if "longitude" in payload.model_fields_set:
            event.longitude = payload.longitude

        # Date & deadline validation against merged values
        new_starts_at = _ensure_utc(
            payload.starts_at if payload.starts_at is not None else event.starts_at
        )
        new_ends_at = _ensure_utc(payload.ends_at if payload.ends_at is not None else event.ends_at)
        raw_deadline = (
            payload.registration_deadline
            if "registration_deadline" in payload.model_fields_set
            else event.registration_deadline
        )
        new_deadline = _ensure_utc(raw_deadline) if raw_deadline is not None else None
        if new_ends_at <= new_starts_at:
            raise EventConflictError("ends_at must be later than starts_at.")
        if new_deadline is not None and new_deadline > new_starts_at:
            raise EventConflictError(
                "registration_deadline must be earlier than or equal to starts_at."
            )
        event.starts_at = new_starts_at
        event.ends_at = new_ends_at
        event.registration_deadline = new_deadline

        # Team size validation
        min_team = (
            payload.minimum_team_size
            if "minimum_team_size" in payload.model_fields_set
            else event.minimum_team_size
        )
        max_team = (
            payload.maximum_team_size
            if "maximum_team_size" in payload.model_fields_set
            else event.maximum_team_size
        )
        if event.registration_type == RegistrationType.TEAM:
            if min_team is None or max_team is None or max_team < min_team:
                raise EventConflictError("Invalid team size bounds for a TEAM event.")
        elif min_team is not None or max_team is not None:
            raise EventConflictError("Team size fields are only allowed for TEAM events.")
        event.minimum_team_size = min_team
        event.maximum_team_size = max_team

        # Capacity validation (locked against concurrent category quota updates)
        new_cap_type = (
            payload.capacity_type if payload.capacity_type is not None else event.capacity_type
        )
        if new_cap_type == CapacityType.UNLIMITED:
            if "capacity" in payload.model_fields_set and payload.capacity is not None:
                raise EventConflictError(
                    "capacity must be omitted when capacity_type is UNLIMITED."
                )
            new_capacity: int | None = None
        else:
            new_capacity = (
                payload.capacity if "capacity" in payload.model_fields_set else event.capacity
            )
            if new_capacity is None or new_capacity <= 0:
                raise EventConflictError("A positive capacity is required for LIMITED events.")
            if new_capacity < event.reserved_seats:
                raise EventConflictError("Event capacity cannot be reduced below reserved seats.")
            finite_sum = self.event_repository.sum_active_finite_quotas(db, event.id)
            if finite_sum > new_capacity:
                raise EventConflictError(
                    "Event capacity cannot be lower than the sum of active finite category quotas."
                )
        event.capacity_type = new_cap_type
        event.capacity = new_capacity

        # Registration status rules
        if payload.registration_status is not None:
            if payload.registration_status == RegistrationStatus.OPEN:
                if event.status in (EventStatus.CANCELLED, EventStatus.COMPLETED):
                    raise EventConflictError("Cannot reopen registration for a closed event.")
                if event.status != EventStatus.PUBLISHED:
                    raise EventConflictError(
                        "Cannot open registration before publishing the event."
                    )
                if self.event_repository.count_active_categories(db, event.id) < 1:
                    raise EventConflictError(
                        "At least one active ticket category is required to open registration."
                    )
            event.registration_status = payload.registration_status

        if event.status == EventStatus.PUBLISHED:
            notif_repo = self.notification_service.notification_repository
            recipient_ids = notif_repo.list_active_ticket_participant_ids(db, event.id)
            self.notification_service.enqueue_notification_outbox(
                db,
                event_id=event.id,
                aggregate_type="Event",
                aggregate_id=event.id,
                notification_type=NotificationType.EVENT_UPDATED,
                recipient_user_ids=recipient_ids,
                title=f"Event updated: {event.title}",
                message=f"Details for {event.title} have been updated.",
            )

        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise EventConflictError(
                "Event update violates database integrity constraints."
            ) from exc

        db.refresh(event)
        categories = self.event_repository.list_categories(db, event.id)
        return _build_event_response(event, categories)

    def publish_event(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        payload: EventPublishRequest,
        current_user: User,
    ) -> EventResponse:
        """Publish a DRAFT event if at least one active ticket category exists."""
        event = self.event_repository.get_by_id_for_update(db, event_id)
        if event is None:
            raise EventNotFoundError("Event not found.")

        self.authorization_service.ensure_event_manager(
            db,
            user=current_user,
            club_id=event.club_id,
        )

        if event.status != EventStatus.DRAFT:
            raise EventConflictError("Only DRAFT events can be published.")

        if self.event_repository.count_active_categories(db, event.id) < 1:
            raise EventConflictError(
                "Events must have at least one active ticket category before publication."
            )

        event.status = EventStatus.PUBLISHED
        if payload.open_registration:
            event.registration_status = RegistrationStatus.OPEN

        db.commit()
        db.refresh(event)
        categories = self.event_repository.list_categories(db, event.id)
        return _build_event_response(event, categories)

    def unpublish_event(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        current_user: User,
    ) -> EventResponse:
        """Safely unpublish a PUBLISHED event back to DRAFT and close new registrations.

        Existing reservations, issued QR tickets, and attendance records are preserved.
        """
        event = self.event_repository.get_by_id_for_update(db, event_id)
        if event is None:
            raise EventNotFoundError("Event not found.")

        self.authorization_service.ensure_event_manager(
            db,
            user=current_user,
            club_id=event.club_id,
        )

        if event.status != EventStatus.PUBLISHED:
            raise EventConflictError("Only PUBLISHED events can be unpublished.")

        event.status = EventStatus.DRAFT
        event.registration_status = RegistrationStatus.CLOSED

        db.commit()
        db.refresh(event)
        categories = self.event_repository.list_categories(db, event.id)
        return _build_event_response(event, categories)

    def cancel_event(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        current_user: User,
    ) -> EventResponse:
        """Cancel a DRAFT or PUBLISHED event and close its registration."""
        event = self.event_repository.get_by_id_for_update(db, event_id)
        if event is None:
            raise EventNotFoundError("Event not found.")

        self.authorization_service.ensure_event_manager(
            db,
            user=current_user,
            club_id=event.club_id,
        )

        if event.status in (EventStatus.CANCELLED, EventStatus.COMPLETED):
            raise EventConflictError("Event is already cancelled or completed.")

        event.status = EventStatus.CANCELLED
        event.registration_status = RegistrationStatus.CLOSED

        recipient_ids = (
            self.notification_service.notification_repository.list_active_ticket_participant_ids(
                db, event.id
            )
        )
        self.notification_service.enqueue_notification_outbox(
            db,
            event_id=event.id,
            aggregate_type="Event",
            aggregate_id=event.id,
            notification_type=NotificationType.EVENT_CANCELLED,
            recipient_user_ids=recipient_ids,
            title=f"Event cancelled: {event.title}",
            message=f"{event.title} has been cancelled.",
        )

        db.commit()
        db.refresh(event)
        categories = self.event_repository.list_categories(db, event.id)
        return _build_event_response(event, categories)

    def list_categories(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        current_user: User | None,
    ) -> list[TicketCategory]:
        """List categories for an event using the same visibility rules as get_event."""
        event = self.event_repository.get_by_id(db, event_id)
        if event is None:
            raise EventNotFoundError("Event not found.")

        if event.status != EventStatus.PUBLISHED:
            if current_user is None:
                raise AuthorizationError("You do not have access to this event.")
            self.authorization_service.ensure_event_manager(
                db,
                user=current_user,
                club_id=event.club_id,
            )

        return self.event_repository.list_categories(db, event.id)

    def create_category(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        payload: TicketCategoryCreateRequest,
        current_user: User,
    ) -> TicketCategory:
        """Create a ticket category under a row-locked Event transaction."""
        event = self.event_repository.get_by_id_for_update(db, event_id)
        if event is None:
            raise EventNotFoundError("Event not found.")

        self.authorization_service.ensure_event_manager(
            db,
            user=current_user,
            club_id=event.club_id,
        )

        if self.event_repository.get_category_by_name_ci(
            db,
            event_id=event.id,
            name=payload.name,
        ):
            raise EventConflictError("A ticket category with this name already exists.")

        if (
            event.capacity_type == CapacityType.LIMITED
            and event.capacity is not None
            and payload.is_active
            and payload.quota is not None
        ):
            existing_sum = self.event_repository.sum_active_finite_quotas(db, event.id)
            if existing_sum + payload.quota > event.capacity:
                raise EventConflictError(
                    "Total active finite category quotas cannot exceed event capacity."
                )

        try:
            category = self.event_repository.create_category(
                db,
                event_id=event.id,
                name=payload.name,
                quota=payload.quota,
                is_active=payload.is_active,
            )
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise EventConflictError("A ticket category with this name already exists.") from exc

        db.refresh(category)
        return category

    def update_category(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        category_id: uuid.UUID,
        payload: TicketCategoryUpdateRequest,
        current_user: User,
    ) -> TicketCategory:
        """Update a ticket category under a row-locked parent Event transaction."""
        event = self.event_repository.get_by_id_for_update(db, event_id)
        if event is None:
            raise EventNotFoundError("Event not found.")

        self.authorization_service.ensure_event_manager(
            db,
            user=current_user,
            club_id=event.club_id,
        )

        category = self.event_repository.get_category_by_id(
            db,
            event_id=event.id,
            category_id=category_id,
        )
        if category is None:
            raise EventNotFoundError("Ticket category not found.")

        is_team_standard = (
            event.registration_type == RegistrationType.TEAM
            and category.name.strip().lower() == HACKATHON_STANDARD_CATEGORY_NAME.lower()
        )

        # Name updates
        if payload.name is not None:
            if (
                is_team_standard
                and payload.name.strip().lower() != HACKATHON_STANDARD_CATEGORY_NAME.lower()
            ):
                raise EventConflictError(
                    "The dedicated Standard category for TEAM events cannot be renamed."
                )
            dup = self.event_repository.get_category_by_name_ci(
                db,
                event_id=event.id,
                name=payload.name,
                exclude_category_id=category.id,
            )
            if dup is not None:
                raise EventConflictError("A ticket category with this name already exists.")
            category.name = payload.name

        # Active state updates
        new_is_active = payload.is_active if payload.is_active is not None else category.is_active
        if is_team_standard and not new_is_active:
            raise EventConflictError(
                "The dedicated Standard category for TEAM events cannot be deactivated."
            )
        if (
            category.is_active
            and not new_is_active
            and event.registration_status == RegistrationStatus.OPEN
            and self.event_repository.count_active_categories(db, event.id) <= 1
        ):
            raise EventConflictError(
                "Cannot deactivate the last active category while registration is OPEN."
            )

        # Quota updates
        new_quota = payload.quota if "quota" in payload.model_fields_set else category.quota
        if new_quota is not None and new_quota < category.reserved_count:
            raise EventConflictError(
                "Category quota cannot be reduced below its reserved ticket count."
            )
        if (
            event.capacity_type == CapacityType.LIMITED
            and event.capacity is not None
            and new_is_active
            and new_quota is not None
        ):
            other_sum = self.event_repository.sum_active_finite_quotas(
                db,
                event.id,
                exclude_category_id=category.id,
            )
            if other_sum + new_quota > event.capacity:
                raise EventConflictError(
                    "Total active finite category quotas cannot exceed event capacity."
                )

        category.is_active = new_is_active
        category.quota = new_quota

        if event.status == EventStatus.PUBLISHED:
            notif_repo = self.notification_service.notification_repository
            recipient_ids = notif_repo.list_active_ticket_participant_ids(db, event.id)
            self.notification_service.enqueue_notification_outbox(
                db,
                event_id=event.id,
                aggregate_type="Event",
                aggregate_id=event.id,
                notification_type=NotificationType.EVENT_UPDATED,
                recipient_user_ids=recipient_ids,
                title=f"Event updated: {event.title}",
                message=f"Details for {event.title} have been updated.",
            )

        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise EventConflictError("Category update violates database constraints.") from exc

        db.refresh(category)
        return category
