import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.dependencies import (
    get_current_user,
    get_optional_current_user,
    require_club_manager,
    require_university_admin,
)
from app.db.session import get_db
from app.models.enums import ClubStatus
from app.models.identity import User
from app.schemas.club import (
    ClubCreateRequest,
    ClubManagerAssignRequest,
    ClubMembershipResponse,
    ClubResponse,
    ClubStatusUpdateRequest,
    ClubUpdateRequest,
)
from app.services.authorization_service import AuthorizationError
from app.services.club_service import (
    ClubConflictError,
    ClubNotFoundError,
    ClubService,
    UserNotFoundError,
)

router = APIRouter(prefix="/clubs", tags=["Clubs"])
club_service = ClubService()


@router.post(
    "",
    response_model=ClubResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new club (University Admin)",
)
def create_club(
    payload: ClubCreateRequest,
    admin_user: User = Depends(require_university_admin),
    db: Session = Depends(get_db),
) -> ClubResponse:
    """Create a new student club (restricted to University Administrators)."""
    try:
        club = club_service.create_club(db, payload=payload, admin_user=admin_user)
    except ClubConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return ClubResponse.model_validate(club)


@router.get(
    "",
    response_model=list[ClubResponse],
    status_code=status.HTTP_200_OK,
    summary="List clubs",
)
def list_clubs(
    status_filter: ClubStatus | None = Query(default=None, alias="status"),
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> list[ClubResponse]:
    """List active clubs publicly, or filter by any status as University Admin."""
    try:
        clubs = club_service.list_clubs(
            db,
            current_user=current_user,
            status_filter=status_filter,
        )
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    return [ClubResponse.model_validate(c) for c in clubs]


@router.get(
    "/me",
    response_model=list[ClubResponse],
    status_code=status.HTTP_200_OK,
    summary="List clubs managed by the current user",
)
def list_my_managed_clubs(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ClubResponse]:
    """Return clubs the authenticated user manages (or all clubs for University Admin)."""
    clubs = club_service.list_my_managed_clubs(db, current_user=current_user)
    return [ClubResponse.model_validate(c) for c in clubs]


@router.get(
    "/{club_id}",
    response_model=ClubResponse,
    status_code=status.HTTP_200_OK,
    summary="Get club details",
)
def get_club(
    club_id: uuid.UUID,
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> ClubResponse:
    """Retrieve details for an active club, or any club as Admin/owning Manager."""
    try:
        club = club_service.get_club(db, club_id=club_id, current_user=current_user)
    except ClubNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    return ClubResponse.model_validate(club)


@router.patch(
    "/{club_id}",
    response_model=ClubResponse,
    status_code=status.HTTP_200_OK,
    summary="Update club profile",
)
def update_club(
    club_id: uuid.UUID,
    payload: ClubUpdateRequest,
    current_user: User = Depends(require_club_manager),
    db: Session = Depends(get_db),
) -> ClubResponse:
    """Update a club's profile (owning Club Manager or University Admin)."""
    try:
        club = club_service.update_club_profile(
            db,
            club_id=club_id,
            payload=payload,
            current_user=current_user,
        )
    except ClubNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ClubConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return ClubResponse.model_validate(club)


@router.patch(
    "/{club_id}/status",
    response_model=ClubResponse,
    status_code=status.HTTP_200_OK,
    summary="Update club administrative status (University Admin)",
)
def update_club_status(
    club_id: uuid.UUID,
    payload: ClubStatusUpdateRequest,
    admin_user: User = Depends(require_university_admin),
    db: Session = Depends(get_db),
) -> ClubResponse:
    """Activate, suspend, or set pending status on a club (University Admin only)."""
    try:
        club = club_service.update_club_status(
            db,
            club_id=club_id,
            payload=payload,
            admin_user=admin_user,
        )
    except ClubNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return ClubResponse.model_validate(club)


@router.get(
    "/{club_id}/managers",
    response_model=list[ClubMembershipResponse],
    status_code=status.HTTP_200_OK,
    summary="List active club managers",
)
def list_club_managers(
    club_id: uuid.UUID,
    current_user: User = Depends(require_club_manager),
    db: Session = Depends(get_db),
) -> list[ClubMembershipResponse]:
    """List active manager memberships for a club (owning Manager or University Admin)."""
    try:
        memberships = club_service.list_managers(
            db,
            club_id=club_id,
            current_user=current_user,
        )
    except ClubNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return [ClubMembershipResponse.model_validate(m) for m in memberships]


@router.post(
    "/{club_id}/managers",
    response_model=ClubMembershipResponse,
    status_code=status.HTTP_200_OK,
    summary="Assign or reactivate a club manager (University Admin)",
)
def assign_club_manager(
    club_id: uuid.UUID,
    payload: ClubManagerAssignRequest,
    admin_user: User = Depends(require_university_admin),
    db: Session = Depends(get_db),
) -> ClubMembershipResponse:
    """Assign a user as an active MANAGER of a club (University Admin only)."""
    try:
        membership = club_service.assign_manager(
            db,
            club_id=club_id,
            payload=payload,
            admin_user=admin_user,
        )
    except (ClubNotFoundError, UserNotFoundError) as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return ClubMembershipResponse.model_validate(membership)


@router.delete(
    "/{club_id}/managers/{user_id}",
    response_model=ClubMembershipResponse,
    status_code=status.HTTP_200_OK,
    summary="Deactivate a club manager (University Admin)",
)
def deactivate_club_manager(
    club_id: uuid.UUID,
    user_id: uuid.UUID,
    admin_user: User = Depends(require_university_admin),
    db: Session = Depends(get_db),
) -> ClubMembershipResponse:
    """Deactivate a user's manager membership in a club (University Admin only)."""
    try:
        membership = club_service.deactivate_manager(
            db,
            club_id=club_id,
            user_id=user_id,
            admin_user=admin_user,
        )
    except ClubNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return ClubMembershipResponse.model_validate(membership)
