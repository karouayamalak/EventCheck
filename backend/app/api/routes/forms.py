import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, get_optional_current_user
from app.db.session import get_db
from app.models.identity import User
from app.schemas.form import (
    EventFormCreateRequest,
    EventFormResponse,
    EventFormUpdateRequest,
    FormResponseDetail,
    FormResponseListResponse,
    FormSubmitRequest,
)
from app.services.authorization_service import AuthorizationError
from app.services.form_service import (
    FormConflictError,
    FormNotFoundError,
    FormService,
    FormValidationError,
)

router = APIRouter(tags=["Dynamic Forms"])
form_service = FormService()


@router.post(
    "/events/{event_id}/forms",
    response_model=EventFormResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new versioned registration form for an event",
)
def create_event_form(
    event_id: uuid.UUID,
    payload: EventFormCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EventFormResponse:
    """Create a dynamic registration form (owning club manager or admin)."""
    try:
        return form_service.create_form(
            db,
            event_id=event_id,
            payload=payload,
            current_user=current_user,
        )
    except FormNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except FormConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.get(
    "/events/{event_id}/forms",
    response_model=list[EventFormResponse],
    status_code=status.HTTP_200_OK,
    summary="List all form versions for an event",
)
def list_event_forms(
    event_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[EventFormResponse]:
    """List all form versions for an event (owning club manager or admin)."""
    try:
        return form_service.list_event_forms(
            db,
            event_id=event_id,
            current_user=current_user,
        )
    except FormNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


@router.put(
    "/events/{event_id}/forms/{form_id}",
    response_model=EventFormResponse,
    status_code=status.HTTP_200_OK,
    summary="Update a form or create a new version if responses already exist",
)
def update_event_form(
    event_id: uuid.UUID,
    form_id: uuid.UUID,
    payload: EventFormUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EventFormResponse:
    """Update form fields/title; versions automatically if submissions exist."""
    try:
        return form_service.update_form(
            db,
            event_id=event_id,
            form_id=form_id,
            payload=payload,
            current_user=current_user,
        )
    except FormNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except FormConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post(
    "/events/{event_id}/forms/{form_id}/activate",
    response_model=EventFormResponse,
    status_code=status.HTTP_200_OK,
    summary="Activate a specific event form version",
)
def activate_event_form(
    event_id: uuid.UUID,
    form_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EventFormResponse:
    """Activate a form version and deactivate any prior active version."""
    try:
        return form_service.set_form_active(
            db,
            event_id=event_id,
            form_id=form_id,
            active=True,
            current_user=current_user,
        )
    except FormNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


@router.post(
    "/events/{event_id}/forms/{form_id}/deactivate",
    response_model=EventFormResponse,
    status_code=status.HTTP_200_OK,
    summary="Deactivate a specific event form version",
)
def deactivate_event_form(
    event_id: uuid.UUID,
    form_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EventFormResponse:
    """Deactivate a form version."""
    try:
        return form_service.set_form_active(
            db,
            event_id=event_id,
            form_id=form_id,
            active=False,
            current_user=current_user,
        )
    except FormNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


@router.get(
    "/events/{event_id}/form",
    response_model=EventFormResponse,
    status_code=status.HTTP_200_OK,
    summary="Get the active registration form for an event",
)
def get_active_event_form(
    event_id: uuid.UUID,
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> EventFormResponse:
    """Retrieve the active registration form for an eligible event."""
    try:
        return form_service.get_active_form_for_event(
            db,
            event_id=event_id,
            current_user=current_user,
        )
    except FormNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post(
    "/events/{event_id}/form/responses",
    response_model=FormResponseDetail,
    status_code=status.HTTP_201_CREATED,
    summary="Submit answers to an event's active registration form",
)
def submit_event_form_response(
    event_id: uuid.UUID,
    payload: FormSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FormResponseDetail:
    """Submit a participant's form answers linked to a Ticket or TeamApplication."""
    try:
        return form_service.submit_form_response(
            db,
            event_id=event_id,
            payload=payload,
            current_user=current_user,
        )
    except FormNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except FormConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except FormValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc


@router.get(
    "/events/{event_id}/form/responses",
    response_model=FormResponseListResponse,
    status_code=status.HTTP_200_OK,
    summary="List paginated form responses for an event",
)
def list_event_form_responses(
    event_id: uuid.UUID,
    form_id: uuid.UUID | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FormResponseListResponse:
    """List submitted form responses (requires VIEW_FORM_RESPONSES)."""
    try:
        return form_service.list_event_responses(
            db,
            event_id=event_id,
            current_user=current_user,
            form_id=form_id,
            limit=limit,
            offset=offset,
        )
    except FormNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
