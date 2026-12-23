import uuid

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.enums import ClubRole, ClubStatus
from app.models.identity import Club, ClubMembership, User
from app.repositories.club_repository import ClubRepository
from app.repositories.user_repository import UserRepository
from app.schemas.club import (
    ClubCreateRequest,
    ClubManagerAssignRequest,
    ClubStatusUpdateRequest,
    ClubUpdateRequest,
)
from app.services.authorization_service import AuthorizationError, AuthorizationService


class ClubNotFoundError(Exception):
    """Raised when a requested club or membership does not exist."""


class ClubConflictError(Exception):
    """Raised when a club name or slug conflicts with an existing club."""


class UserNotFoundError(Exception):
    """Raised when a target user does not exist."""


class ClubService:
    """Business logic for university club management and manager assignments."""

    def __init__(
        self,
        club_repository: ClubRepository | None = None,
        user_repository: UserRepository | None = None,
        authorization_service: AuthorizationService | None = None,
    ) -> None:
        self.club_repository = club_repository or ClubRepository()
        self.user_repository = user_repository or UserRepository()
        self.authorization_service = authorization_service or AuthorizationService()

    def create_club(
        self,
        db: Session,
        *,
        payload: ClubCreateRequest,
        admin_user: User,
    ) -> Club:
        """Create a new club (University Admin only)."""
        self.authorization_service.ensure_university_admin(admin_user)

        if self.club_repository.get_by_name_or_slug(db, name=payload.name, slug=payload.slug):
            raise ClubConflictError("A club with this name or slug already exists.")

        try:
            club = self.club_repository.create_club(
                db,
                name=payload.name,
                slug=payload.slug,
                description=payload.description,
                logo_url=payload.logo_url,
                status=payload.status,
                created_by_id=admin_user.id,
            )
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise ClubConflictError("A club with this name or slug already exists.") from exc
        return club

    def list_clubs(
        self,
        db: Session,
        *,
        current_user: User | None,
        status_filter: ClubStatus | None = None,
    ) -> list[Club]:
        """List ACTIVE clubs for public users, or filterable clubs for University Admins."""
        is_admin = current_user is not None and self.authorization_service.is_university_admin(
            current_user
        )
        if not is_admin:
            if status_filter is not None and status_filter != ClubStatus.ACTIVE:
                raise AuthorizationError("Only administrators can list non-active clubs.")
            effective_status: ClubStatus | None = ClubStatus.ACTIVE
        else:
            effective_status = status_filter
        return self.club_repository.list_clubs(db, status_filter=effective_status)

    def list_my_managed_clubs(
        self,
        db: Session,
        *,
        current_user: User,
    ) -> list[Club]:
        """List clubs the authenticated user is authorized to manage."""
        if self.authorization_service.is_university_admin(current_user):
            return self.club_repository.list_clubs(db)
        return self.club_repository.list_managed_clubs_by_user(db, current_user.id)

    def get_club(
        self,
        db: Session,
        *,
        club_id: uuid.UUID,
        current_user: User | None,
    ) -> Club:
        """Retrieve a club; non-active clubs require admin or active manager of that club."""
        club = self.club_repository.get_by_id(db, club_id)
        if club is None:
            raise ClubNotFoundError("Club not found.")

        if club.status != ClubStatus.ACTIVE:
            if current_user is None:
                raise AuthorizationError("You do not have access to this club.")
            self.authorization_service.ensure_club_manager(
                db,
                user=current_user,
                club_id=club.id,
            )
        return club

    def update_club_profile(
        self,
        db: Session,
        *,
        club_id: uuid.UUID,
        payload: ClubUpdateRequest,
        current_user: User,
    ) -> Club:
        """Update a club's profile fields (owning Club Manager or University Admin)."""
        club = self.club_repository.get_by_id(db, club_id)
        if club is None:
            raise ClubNotFoundError("Club not found.")

        self.authorization_service.ensure_club_manager(db, user=current_user, club_id=club.id)

        if payload.name is not None:
            existing = self.club_repository.get_by_name_excluding_id(
                db,
                name=payload.name,
                exclude_club_id=club.id,
            )
            if existing is not None:
                raise ClubConflictError("Another club with this name already exists.")
            club.name = payload.name

        if payload.description is not None:
            club.description = payload.description
        if "logo_url" in payload.model_fields_set:
            club.logo_url = payload.logo_url

        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise ClubConflictError("Another club with this name already exists.") from exc
        db.refresh(club)
        return club

    def update_club_status(
        self,
        db: Session,
        *,
        club_id: uuid.UUID,
        payload: ClubStatusUpdateRequest,
        admin_user: User,
    ) -> Club:
        """Update a club's administrative status (University Admin only)."""
        self.authorization_service.ensure_university_admin(admin_user)
        club = self.club_repository.get_by_id(db, club_id)
        if club is None:
            raise ClubNotFoundError("Club not found.")

        club.status = payload.status
        db.commit()
        db.refresh(club)
        return club

    def assign_manager(
        self,
        db: Session,
        *,
        club_id: uuid.UUID,
        payload: ClubManagerAssignRequest,
        admin_user: User,
    ) -> ClubMembership:
        """Assign or reactivate a user as manager of a club (University Admin only)."""
        self.authorization_service.ensure_university_admin(admin_user)
        club = self.club_repository.get_by_id(db, club_id)
        if club is None:
            raise ClubNotFoundError("Club not found.")

        target_user = self.user_repository.get_by_id(db, payload.user_id)
        if target_user is None or not target_user.is_active:
            raise UserNotFoundError("Target user not found or inactive.")

        membership = self.club_repository.upsert_manager_membership(
            db,
            club_id=club.id,
            user_id=target_user.id,
            assigned_by_id=admin_user.id,
        )
        db.commit()
        return membership

    def deactivate_manager(
        self,
        db: Session,
        *,
        club_id: uuid.UUID,
        user_id: uuid.UUID,
        admin_user: User,
    ) -> ClubMembership:
        """Deactivate a club manager membership (University Admin only)."""
        self.authorization_service.ensure_university_admin(admin_user)
        club = self.club_repository.get_by_id(db, club_id)
        if club is None:
            raise ClubNotFoundError("Club not found.")

        membership = self.club_repository.get_membership(db, club_id=club.id, user_id=user_id)
        if membership is None or membership.role != ClubRole.MANAGER or not membership.is_active:
            raise ClubNotFoundError("Active manager membership not found.")

        membership.is_active = False
        db.commit()
        db.refresh(membership)
        return membership

    def list_managers(
        self,
        db: Session,
        *,
        club_id: uuid.UUID,
        current_user: User,
    ) -> list[ClubMembership]:
        """List active managers for a club (owning Club Manager or University Admin)."""
        club = self.club_repository.get_by_id(db, club_id)
        if club is None:
            raise ClubNotFoundError("Club not found.")

        self.authorization_service.ensure_club_manager(db, user=current_user, club_id=club.id)
        return self.club_repository.list_managers(db, club.id)
