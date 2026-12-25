import uuid

from sqlalchemy.orm import Session

from app.db.seed import UNIVERSITY_ADMIN_ROLE_CODE
from app.models.enums import PermissionCode
from app.models.identity import User
from app.repositories.authorization_repository import AuthorizationRepository


class AuthorizationError(Exception):
    """Raised when an authenticated user lacks required role, ownership, or permission."""


class AuthorizationService:
    """Centralized role-based and resource-scoped authorization checks."""

    def __init__(
        self,
        authorization_repository: AuthorizationRepository | None = None,
    ) -> None:
        self.authorization_repository = authorization_repository or AuthorizationRepository()

    def is_university_admin(self, user: User) -> bool:
        """Return True if the user holds the global UNIVERSITY_ADMIN platform role."""
        return user.platform_role is not None and (
            user.platform_role.code == UNIVERSITY_ADMIN_ROLE_CODE
        )

    def ensure_university_admin(self, user: User) -> None:
        """Ensure the user is a global University Administrator."""
        if not self.is_university_admin(user):
            raise AuthorizationError("Administrator privileges are required.")

    def ensure_club_manager(
        self,
        db: Session,
        *,
        user: User,
        club_id: uuid.UUID,
    ) -> None:
        """Ensure the user is a University Administrator or an active manager of this club."""
        if self.is_university_admin(user):
            return
        if not self.authorization_repository.has_active_club_manager_membership(
            db,
            user_id=user.id,
            club_id=club_id,
        ):
            raise AuthorizationError("You do not have manager access to this club.")

    def ensure_event_manager(
        self,
        db: Session,
        *,
        user: User,
        club_id: uuid.UUID | None,
    ) -> None:
        """Ensure access to manage an event: admin-only for SCHOOL (club_id=None), else manager."""
        if self.is_university_admin(user):
            return
        if club_id is None:
            raise AuthorizationError(
                "Only University Administrators can manage official school events."
            )
        self.ensure_club_manager(db, user=user, club_id=club_id)

    def ensure_can_search_users(
        self,
        db: Session,
        *,
        user: User,
    ) -> None:
        """Allow University Administrators or active Club Managers to look up users."""
        if self.is_university_admin(user):
            return
        if not self.authorization_repository.has_any_active_club_manager_membership(
            db,
            user_id=user.id,
        ):
            raise AuthorizationError("You do not have permission to search users.")

    def ensure_event_organizer_permission(
        self,
        db: Session,
        *,
        user: User,
        event_id: uuid.UUID,
        permission_code: PermissionCode,
    ) -> None:
        """Allow University Admin, owning Club Manager, or active Organizer with permission."""
        if self.is_university_admin(user):
            return

        event_club_id = self.authorization_repository.get_event_club_id(db, event_id)
        if (
            event_club_id is not None
            and self.authorization_repository.has_active_club_manager_membership(
                db,
                user_id=user.id,
                club_id=event_club_id,
            )
        ):
            return

        if not self.authorization_repository.has_event_organizer_permission(
            db,
            user_id=user.id,
            event_id=event_id,
            permission_code=permission_code,
        ):
            raise AuthorizationError(
                f"Missing organizer permission '{permission_code.value}' for this event."
            )

    def ensure_resource_owner(
        self,
        *,
        user: User,
        owner_user_id: uuid.UUID | None,
        allow_admin: bool = False,
    ) -> None:
        """Ensure the authenticated user owns the target resource."""
        if allow_admin and self.is_university_admin(user):
            return
        if owner_user_id is None or user.id != owner_user_id:
            raise AuthorizationError("You do not have access to this resource.")
