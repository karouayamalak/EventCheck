import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.enums import PermissionCode
from app.models.events import Event, EventOrganizer, OrganizerPermission, Permission
from app.models.identity import User


class OrganizerRepository:
    """Data-access layer for EventOrganizer and OrganizerPermission persistence."""

    def get_event_by_id(self, db: Session, event_id: uuid.UUID) -> Event | None:
        """Fetch an Event by primary key."""
        return db.scalar(select(Event).where(Event.id == event_id))

    def get_event_for_update(self, db: Session, event_id: uuid.UUID) -> Event | None:
        """Lock and fetch an Event row using SELECT ... FOR UPDATE."""
        stmt = (
            select(Event)
            .where(Event.id == event_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return db.scalar(stmt)

    def get_user_by_id(self, db: Session, user_id: uuid.UUID) -> User | None:
        """Fetch a User by primary key."""
        return db.scalar(select(User).where(User.id == user_id))

    def get_permissions_by_codes(
        self,
        db: Session,
        codes: list[PermissionCode],
    ) -> list[Permission]:
        """Fetch seeded Permission rows matching the requested codes."""
        if not codes:
            return []
        stmt = select(Permission).where(Permission.code.in_(codes))
        return list(db.scalars(stmt).all())

    def get_organizer_by_event_and_user(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        user_id: uuid.UUID,
    ) -> EventOrganizer | None:
        """Fetch an EventOrganizer assignment for (event_id, user_id)."""
        stmt = (
            select(EventOrganizer)
            .options(
                selectinload(EventOrganizer.granted_permissions).joinedload(
                    OrganizerPermission.permission
                )
            )
            .where(
                EventOrganizer.event_id == event_id,
                EventOrganizer.user_id == user_id,
            )
        )
        return db.scalar(stmt)

    def get_organizer_by_id_for_update(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        organizer_id: uuid.UUID,
    ) -> EventOrganizer | None:
        """Lock and fetch an EventOrganizer row scoped to event_id."""
        stmt = (
            select(EventOrganizer)
            .where(
                EventOrganizer.id == organizer_id,
                EventOrganizer.event_id == event_id,
            )
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return db.scalar(stmt)

    def get_organizer_with_permissions(
        self,
        db: Session,
        organizer_id: uuid.UUID,
    ) -> EventOrganizer | None:
        """Fetch an EventOrganizer eager-loading its granted permissions."""
        stmt = (
            select(EventOrganizer)
            .options(
                selectinload(EventOrganizer.granted_permissions).joinedload(
                    OrganizerPermission.permission
                )
            )
            .where(EventOrganizer.id == organizer_id)
        )
        return db.scalar(stmt)

    def list_organizers_by_event(
        self,
        db: Session,
        event_id: uuid.UUID,
    ) -> list[tuple[EventOrganizer, User]]:
        """List all EventOrganizer assignments for an event with their User records."""
        stmt = (
            select(EventOrganizer, User)
            .join(User, User.id == EventOrganizer.user_id)
            .options(
                selectinload(EventOrganizer.granted_permissions).joinedload(
                    OrganizerPermission.permission
                )
            )
            .where(EventOrganizer.event_id == event_id)
            .order_by(EventOrganizer.assigned_at.asc())
        )
        return list(db.execute(stmt).unique().all())

    def list_assignments_by_user(
        self,
        db: Session,
        user_id: uuid.UUID,
    ) -> list[tuple[EventOrganizer, Event]]:
        """List active EventOrganizer assignments for a user with their Events."""
        stmt = (
            select(EventOrganizer, Event)
            .join(Event, Event.id == EventOrganizer.event_id)
            .options(
                selectinload(EventOrganizer.granted_permissions).joinedload(
                    OrganizerPermission.permission
                )
            )
            .where(
                EventOrganizer.user_id == user_id,
                EventOrganizer.is_active.is_(True),
            )
            .order_by(Event.starts_at.asc(), EventOrganizer.assigned_at.asc())
        )
        return list(db.execute(stmt).unique().all())

    def create_organizer(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        user_id: uuid.UUID,
        assigned_by_id: uuid.UUID,
    ) -> EventOrganizer:
        """Create an active EventOrganizer assignment and flush."""
        organizer = EventOrganizer(
            event_id=event_id,
            user_id=user_id,
            assigned_by_id=assigned_by_id,
            is_active=True,
        )
        db.add(organizer)
        db.flush()
        db.refresh(organizer)
        return organizer

    def replace_organizer_permissions(
        self,
        db: Session,
        *,
        organizer: EventOrganizer,
        permissions: list[Permission],
    ) -> None:
        """Replace all OrganizerPermission grants on an EventOrganizer and flush."""
        existing = list(
            db.scalars(
                select(OrganizerPermission).where(
                    OrganizerPermission.event_organizer_id == organizer.id
                )
            ).all()
        )
        for row in existing:
            db.delete(row)
        db.flush()

        for perm in permissions:
            db.add(
                OrganizerPermission(
                    event_organizer_id=organizer.id,
                    permission_id=perm.id,
                )
            )
        db.flush()
