import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.identity import User
from app.schemas.organizer import (
    EventOrganizerAssignRequest,
    EventOrganizerPermissionsUpdateRequest,
    EventOrganizerResponse,
    MyOrganizerAssignmentResponse,
)
from app.services.authorization_service import AuthorizationError
from app.services.organizer_service import (
    OrganizerConflictError,
    OrganizerNotFoundError,
    OrganizerService,
)

router = APIRouter(tags=["Event Organizers"])
organizer_service = OrganizerService()


@router.get(
    "/organizers/me",
    response_model=list[MyOrganizerAssignmentResponse],
    status_code=status.HTTP_200_OK,
    summary="List current user's active event organizer assignments",
)
def list_my_organizer_assignments(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[MyOrganizerAssignmentResponse]:
    """Return active event organizer assignments and exact permissions for the current user."""
    return organizer_service.list_my_assignments(db, current_user=current_user)


@router.get(
    "/events/{event_id}/organizers",
    response_model=list[EventOrganizerResponse],
    status_code=status.HTTP_200_OK,
    summary="List event organizer assignments and permissions",
)
def list_event_organizers(
    event_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[EventOrganizerResponse]:
    """List organizer assignments for an event (owning club manager or admin)."""
    try:
        return organizer_service.list_organizers(
            db,
            event_id=event_id,
            current_user=current_user,
        )
    except OrganizerNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


@router.post(
    "/events/{event_id}/organizers",
    response_model=EventOrganizerResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Assign an organizer with permissions to an event",
)
def assign_event_organizer(
    event_id: uuid.UUID,
    payload: EventOrganizerAssignRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EventOrganizerResponse:
    """Assign a user as an event organizer (owning club manager or admin)."""
    try:
        return organizer_service.assign_organizer(
            db,
            event_id=event_id,
            payload=payload,
            current_user=current_user,
        )
    except OrganizerNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except OrganizerConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.put(
    "/events/{event_id}/organizers/{organizer_id}/permissions",
    response_model=EventOrganizerResponse,
    status_code=status.HTTP_200_OK,
    summary="Replace an organizer's permissions for an event",
)
def update_event_organizer_permissions(
    event_id: uuid.UUID,
    organizer_id: uuid.UUID,
    payload: EventOrganizerPermissionsUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EventOrganizerResponse:
    """Update granted permissions for an active organizer (owning club manager or admin)."""
    try:
        return organizer_service.update_organizer_permissions(
            db,
            event_id=event_id,
            organizer_id=organizer_id,
            payload=payload,
            current_user=current_user,
        )
    except OrganizerNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except OrganizerConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.delete(
    "/events/{event_id}/organizers/{organizer_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Revoke an event organizer assignment",
)
def revoke_event_organizer(
    event_id: uuid.UUID,
    organizer_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Revoke an event organizer assignment (owning club manager or admin)."""
    try:
        organizer_service.revoke_organizer(
            db,
            event_id=event_id,
            organizer_id=organizer_id,
            current_user=current_user,
        )
    except OrganizerNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except OrganizerConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
