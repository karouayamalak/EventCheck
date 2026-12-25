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
from app.models.enums import EventScope, EventStatus, RegistrationType
from app.models.identity import User
from app.schemas.event import (
    EventCreateRequest,
    EventPublishRequest,
    EventResponse,
    EventUpdateRequest,
    TicketCategoryCreateRequest,
    TicketCategoryResponse,
    TicketCategoryUpdateRequest,
)
from app.schemas.weather import EventWeatherResponse
from app.services.authorization_service import AuthorizationError
from app.services.event_service import (
    EventConflictError,
    EventNotFoundError,
    EventService,
)
from app.services.weather_service import WeatherService

router = APIRouter(tags=["Events & Categories"])
event_service = EventService()
weather_service = WeatherService()


@router.post(
    "/clubs/{club_id}/events",
    response_model=EventResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new event under a club",
)
def create_event(
    club_id: uuid.UUID,
    payload: EventCreateRequest,
    current_user: User = Depends(require_club_manager),
    db: Session = Depends(get_db),
) -> EventResponse:
    """Create a DRAFT event under an ACTIVE club (owning Club Manager or Admin)."""
    try:
        return event_service.create_event(
            db,
            club_id=club_id,
            payload=payload,
            current_user=current_user,
        )
    except EventNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except EventConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post(
    "/school/events",
    response_model=EventResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new official school-wide event",
)
def create_school_event(
    payload: EventCreateRequest,
    current_user: User = Depends(require_university_admin),
    db: Session = Depends(get_db),
) -> EventResponse:
    """Create a DRAFT school-wide event without a club association (University Admin only)."""
    try:
        return event_service.create_school_event(
            db,
            payload=payload,
            current_user=current_user,
        )
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except EventConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.get(
    "/events",
    response_model=list[EventResponse],
    status_code=status.HTTP_200_OK,
    summary="List events",
)
def list_events(
    club_id: uuid.UUID | None = Query(default=None),
    scope: EventScope | None = Query(default=None),
    status_filter: EventStatus | None = Query(default=None, alias="status"),
    registration_type: RegistrationType | None = Query(default=None),
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> list[EventResponse]:
    """List published events publicly, or non-published events for owning managers/admins."""
    try:
        return event_service.list_events(
            db,
            current_user=current_user,
            club_id=club_id,
            scope=scope,
            status_filter=status_filter,
            registration_type=registration_type,
        )
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


@router.get(
    "/events/{event_id}/weather",
    response_model=EventWeatherResponse,
    status_code=status.HTTP_200_OK,
    summary="Get cached Open-Meteo weather forecast for an outdoor event",
)
def get_event_weather(
    event_id: uuid.UUID,
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> EventWeatherResponse:
    """Return live or cached Open-Meteo forecast for an eligible outdoor event."""
    try:
        return weather_service.get_event_weather(
            db,
            event_id=event_id,
            current_user=current_user,
        )
    except EventNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


@router.get(
    "/events/{event_id}",
    response_model=EventResponse,
    status_code=status.HTTP_200_OK,
    summary="Get event details",
)
def get_event(
    event_id: uuid.UUID,
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> EventResponse:
    """Retrieve a published event publicly, or any event as owning Manager or Admin."""
    try:
        return event_service.get_event(db, event_id=event_id, current_user=current_user)
    except EventNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


@router.patch(
    "/events/{event_id}",
    response_model=EventResponse,
    status_code=status.HTTP_200_OK,
    summary="Update event details",
)
def update_event(
    event_id: uuid.UUID,
    payload: EventUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EventResponse:
    """Update an event (owning Club Manager or University Admin)."""
    try:
        return event_service.update_event(
            db,
            event_id=event_id,
            payload=payload,
            current_user=current_user,
        )
    except EventNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except EventConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post(
    "/events/{event_id}/publish",
    response_model=EventResponse,
    status_code=status.HTTP_200_OK,
    summary="Publish a draft event",
)
def publish_event(
    event_id: uuid.UUID,
    payload: EventPublishRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EventResponse:
    """Transition a DRAFT event to PUBLISHED if it has at least one active category."""
    try:
        return event_service.publish_event(
            db,
            event_id=event_id,
            payload=payload or EventPublishRequest(),
            current_user=current_user,
        )
    except EventNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except EventConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post(
    "/events/{event_id}/unpublish",
    response_model=EventResponse,
    status_code=status.HTTP_200_OK,
    summary="Unpublish a published event back to draft",
)
def unpublish_event(
    event_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EventResponse:
    """Safely unpublish an event, closing new registrations while preserving issued tickets."""
    try:
        return event_service.unpublish_event(
            db,
            event_id=event_id,
            current_user=current_user,
        )
    except EventNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except EventConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post(
    "/events/{event_id}/cancel",
    response_model=EventResponse,
    status_code=status.HTTP_200_OK,
    summary="Cancel an event",
)
def cancel_event(
    event_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EventResponse:
    """Cancel a DRAFT or PUBLISHED event and close registration."""
    try:
        return event_service.cancel_event(
            db,
            event_id=event_id,
            current_user=current_user,
        )
    except EventNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except EventConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.get(
    "/events/{event_id}/categories",
    response_model=list[TicketCategoryResponse],
    status_code=status.HTTP_200_OK,
    summary="List ticket categories for an event",
)
def list_categories(
    event_id: uuid.UUID,
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> list[TicketCategoryResponse]:
    """List ticket categories for a published event, or any event for managers/admins."""
    try:
        categories = event_service.list_categories(
            db,
            event_id=event_id,
            current_user=current_user,
        )
    except EventNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    return [TicketCategoryResponse.model_validate(c) for c in categories]


@router.post(
    "/events/{event_id}/categories",
    response_model=TicketCategoryResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a ticket category for an event",
)
def create_category(
    event_id: uuid.UUID,
    payload: TicketCategoryCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TicketCategoryResponse:
    """Create a ticket category (owning Club Manager or University Admin)."""
    try:
        category = event_service.create_category(
            db,
            event_id=event_id,
            payload=payload,
            current_user=current_user,
        )
    except EventNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except EventConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return TicketCategoryResponse.model_validate(category)


@router.patch(
    "/events/{event_id}/categories/{category_id}",
    response_model=TicketCategoryResponse,
    status_code=status.HTTP_200_OK,
    summary="Update a ticket category",
)
def update_category(
    event_id: uuid.UUID,
    category_id: uuid.UUID,
    payload: TicketCategoryUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TicketCategoryResponse:
    """Update a ticket category (owning Club Manager or University Admin)."""
    try:
        category = event_service.update_category(
            db,
            event_id=event_id,
            category_id=category_id,
            payload=payload,
            current_user=current_user,
        )
    except EventNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except EventConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return TicketCategoryResponse.model_validate(category)
