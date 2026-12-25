import uuid
from datetime import UTC, datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.events import EventOrganizer, Permission
from app.models.identity import User
from app.repositories.organizer_repository import OrganizerRepository
from app.schemas.organizer import (
    EventOrganizerAssignRequest,
    EventOrganizerPermissionsUpdateRequest,
    EventOrganizerResponse,
    EventOrganizerUserSummary,
    MyOrganizerAssignmentResponse,
    OrganizerEventSummary,
)
from app.services.authorization_service import AuthorizationError, AuthorizationService


class OrganizerNotFoundError(Exception):
    """Raised when a requested event, user, or organizer assignment does not exist."""


class OrganizerConflictError(Exception):
    """Raised when an organizer assignment or permission update violates business rules."""


def _to_organizer_response(organizer: EventOrganizer, user: User) -> EventOrganizerResponse:
    codes = sorted(
        [gp.permission.code for gp in organizer.granted_permissions if gp.permission is not None],
        key=lambda c: c.value,
    )
    return EventOrganizerResponse(
        id=organizer.id,
        event_id=organizer.event_id,
        user_id=organizer.user_id,
        assigned_by_id=organizer.assigned_by_id,
        assigned_at=organizer.assigned_at,
        is_active=organizer.is_active,
        permissions=codes,
        user=EventOrganizerUserSummary.model_validate(user),
    )


class OrganizerService:
    """Business logic for event-scoped organizer assignments and granular permissions."""

    def __init__(
        self,
        organizer_repository: OrganizerRepository | None = None,
        authorization_service: AuthorizationService | None = None,
    ) -> None:
        self.organizer_repository = organizer_repository or OrganizerRepository()
        self.authorization_service = authorization_service or AuthorizationService()

    def _resolve_permissions(
        self,
        db: Session,
        codes: list,
    ) -> list[Permission]:
        rows = self.organizer_repository.get_permissions_by_codes(db, codes)
        found = {p.code for p in rows}
        missing = [c.value for c in codes if c not in found]
        if missing:
            raise OrganizerConflictError(
                f"Unknown or unseeded permission codes: {', '.join(missing)}"
            )
        return rows

    def list_organizers(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        current_user: User,
    ) -> list[EventOrganizerResponse]:
        """List organizer assignments for an event (owning club manager or admin)."""
        event = self.organizer_repository.get_event_by_id(db, event_id)
        if event is None:
            raise OrganizerNotFoundError("Event not found.")

        self.authorization_service.ensure_event_manager(
            db,
            user=current_user,
            club_id=event.club_id,
        )

        rows = self.organizer_repository.list_organizers_by_event(db, event.id)
        return [_to_organizer_response(org, user) for org, user in rows]

    def list_my_assignments(
        self,
        db: Session,
        *,
        current_user: User,
    ) -> list[MyOrganizerAssignmentResponse]:
        """List active event organizer assignments and exact permissions for current_user."""
        rows = self.organizer_repository.list_assignments_by_user(db, current_user.id)
        assignments: list[MyOrganizerAssignmentResponse] = []
        for organizer, event in rows:
            codes = sorted(
                [
                    gp.permission.code
                    for gp in organizer.granted_permissions
                    if gp.permission is not None
                ],
                key=lambda c: c.value,
            )
            assignments.append(
                MyOrganizerAssignmentResponse(
                    id=organizer.id,
                    event_id=organizer.event_id,
                    user_id=organizer.user_id,
                    assigned_by_id=organizer.assigned_by_id,
                    assigned_at=organizer.assigned_at,
                    is_active=organizer.is_active,
                    permissions=codes,
                    event=OrganizerEventSummary.model_validate(event),
                )
            )
        return assignments

    def assign_organizer(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        payload: EventOrganizerAssignRequest,
        current_user: User,
    ) -> EventOrganizerResponse:
        """Assign (or reactivate) an organizer for an event with explicit permissions."""
        try:
            event = self.organizer_repository.get_event_for_update(db, event_id)
            if event is None:
                raise OrganizerNotFoundError("Event not found.")

            self.authorization_service.ensure_event_manager(
                db,
                user=current_user,
                club_id=event.club_id,
            )

            target_user = self.organizer_repository.get_user_by_id(db, payload.user_id)
            if target_user is None:
                raise OrganizerNotFoundError("Target user not found.")
            if not target_user.is_active:
                raise OrganizerConflictError("Cannot assign an inactive user as an organizer.")

            permission_rows = self._resolve_permissions(db, payload.permissions)

            existing = self.organizer_repository.get_organizer_by_event_and_user(
                db,
                event_id=event.id,
                user_id=target_user.id,
            )
            if existing is not None:
                if existing.is_active:
                    raise OrganizerConflictError(
                        "User is already assigned as an active organizer for this event."
                    )
                existing.is_active = True
                existing.assigned_by_id = current_user.id
                existing.assigned_at = datetime.now(UTC)
                organizer = existing
            else:
                organizer = self.organizer_repository.create_organizer(
                    db,
                    event_id=event.id,
                    user_id=target_user.id,
                    assigned_by_id=current_user.id,
                )

            self.organizer_repository.replace_organizer_permissions(
                db,
                organizer=organizer,
                permissions=permission_rows,
            )
            db.commit()
        except (OrganizerNotFoundError, OrganizerConflictError, AuthorizationError):
            db.rollback()
            raise
        except IntegrityError as exc:
            db.rollback()
            raise OrganizerConflictError(
                "Unable to assign organizer due to a duplicate assignment conflict."
            ) from exc

        loaded = self.organizer_repository.get_organizer_with_permissions(db, organizer.id)
        if loaded is None:
            raise RuntimeError("Assigned organizer could not be reloaded.")
        return _to_organizer_response(loaded, target_user)

    def update_organizer_permissions(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        organizer_id: uuid.UUID,
        payload: EventOrganizerPermissionsUpdateRequest,
        current_user: User,
    ) -> EventOrganizerResponse:
        """Replace an active event organizer's granted permissions."""
        try:
            event = self.organizer_repository.get_event_for_update(db, event_id)
            if event is None:
                raise OrganizerNotFoundError("Event not found.")

            self.authorization_service.ensure_event_manager(
                db,
                user=current_user,
                club_id=event.club_id,
            )

            organizer = self.organizer_repository.get_organizer_by_id_for_update(
                db,
                event_id=event.id,
                organizer_id=organizer_id,
            )
            if organizer is None:
                raise OrganizerNotFoundError("Organizer assignment not found.")
            if not organizer.is_active:
                raise OrganizerConflictError(
                    "Cannot update permissions for a revoked organizer assignment."
                )

            permission_rows = self._resolve_permissions(db, payload.permissions)
            self.organizer_repository.replace_organizer_permissions(
                db,
                organizer=organizer,
                permissions=permission_rows,
            )
            db.commit()
        except (OrganizerNotFoundError, OrganizerConflictError, AuthorizationError):
            db.rollback()
            raise

        loaded = self.organizer_repository.get_organizer_with_permissions(db, organizer.id)
        target_user = self.organizer_repository.get_user_by_id(db, organizer.user_id)
        if loaded is None or target_user is None:
            raise RuntimeError("Updated organizer could not be reloaded.")
        return _to_organizer_response(loaded, target_user)

    def revoke_organizer(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        organizer_id: uuid.UUID,
        current_user: User,
    ) -> None:
        """Revoke an event organizer assignment and clear its permissions."""
        try:
            event = self.organizer_repository.get_event_for_update(db, event_id)
            if event is None:
                raise OrganizerNotFoundError("Event not found.")

            self.authorization_service.ensure_event_manager(
                db,
                user=current_user,
                club_id=event.club_id,
            )

            organizer = self.organizer_repository.get_organizer_by_id_for_update(
                db,
                event_id=event.id,
                organizer_id=organizer_id,
            )
            if organizer is None:
                raise OrganizerNotFoundError("Organizer assignment not found.")
            if not organizer.is_active:
                raise OrganizerConflictError("Organizer assignment is already revoked.")

            organizer.is_active = False
            self.organizer_repository.replace_organizer_permissions(
                db,
                organizer=organizer,
                permissions=[],
            )
            db.commit()
        except (OrganizerNotFoundError, OrganizerConflictError, AuthorizationError):
            db.rollback()
            raise
