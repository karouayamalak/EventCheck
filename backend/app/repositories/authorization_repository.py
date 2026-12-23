import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.enums import ClubRole, PermissionCode
from app.models.events import Event, EventOrganizer, OrganizerPermission, Permission
from app.models.identity import ClubMembership


class AuthorizationRepository:
    """Data-access queries for club-scoped and event-scoped authorization checks."""

    def get_event_club_id(self, db: Session, event_id: uuid.UUID) -> uuid.UUID | None:
        """Return the owning club_id for event_id, or None if the event does not exist."""
        stmt = select(Event.club_id).where(Event.id == event_id)
        return db.scalar(stmt)

    def has_active_club_manager_membership(
        self,
        db: Session,
        *,
        user_id: uuid.UUID,
        club_id: uuid.UUID,
    ) -> bool:
        """Return True if the user holds an active MANAGER membership in the given club."""
        stmt = (
            select(ClubMembership.id)
            .where(
                ClubMembership.user_id == user_id,
                ClubMembership.club_id == club_id,
                ClubMembership.role == ClubRole.MANAGER,
                ClubMembership.is_active.is_(True),
            )
            .limit(1)
        )
        return db.scalar(stmt) is not None

    def has_any_active_club_manager_membership(
        self,
        db: Session,
        *,
        user_id: uuid.UUID,
    ) -> bool:
        """Return True if the user holds an active MANAGER membership in at least one club."""
        stmt = (
            select(ClubMembership.id)
            .where(
                ClubMembership.user_id == user_id,
                ClubMembership.role == ClubRole.MANAGER,
                ClubMembership.is_active.is_(True),
            )
            .limit(1)
        )
        return db.scalar(stmt) is not None

    def has_event_organizer_permission(
        self,
        db: Session,
        *,
        user_id: uuid.UUID,
        event_id: uuid.UUID,
        permission_code: PermissionCode,
    ) -> bool:
        """Return True if the user is an active organizer on the event with the permission."""
        stmt = (
            select(EventOrganizer.id)
            .join(
                OrganizerPermission,
                OrganizerPermission.event_organizer_id == EventOrganizer.id,
            )
            .join(Permission, Permission.id == OrganizerPermission.permission_id)
            .where(
                EventOrganizer.user_id == user_id,
                EventOrganizer.event_id == event_id,
                EventOrganizer.is_active.is_(True),
                Permission.code == permission_code,
            )
            .limit(1)
        )
        return db.scalar(stmt) is not None
