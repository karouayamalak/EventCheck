import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.identity import User
from app.schemas.ticket import (
    TicketCancelResponse,
    TicketReserveRequest,
    TicketWithQRResponse,
)
from app.services.authorization_service import AuthorizationError
from app.services.ticket_service import (
    TicketConflictError,
    TicketIntegrityError,
    TicketNotFoundError,
    TicketService,
)

router = APIRouter(tags=["Tickets & Reservations"])
ticket_service = TicketService()


@router.post(
    "/events/{event_id}/tickets",
    response_model=TicketWithQRResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Reserve a free ticket for an individual event",
)
def reserve_ticket(
    event_id: uuid.UUID,
    payload: TicketReserveRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TicketWithQRResponse:
    """Atomically reserve one free ticket for the authenticated participant."""
    try:
        return ticket_service.reserve_ticket(
            db,
            event_id=event_id,
            category_id=payload.category_id,
            participant=current_user,
        )
    except TicketNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except TicketConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except TicketIntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Reservation counter state is inconsistent.",
        ) from exc


@router.get(
    "/tickets/me",
    response_model=list[TicketWithQRResponse],
    status_code=status.HTTP_200_OK,
    summary="List current participant's tickets",
)
def list_my_tickets(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TicketWithQRResponse]:
    """Return all tickets belonging to the authenticated participant with signed QR tokens."""
    return ticket_service.list_my_tickets(db, participant=current_user)


@router.get(
    "/tickets/{ticket_id}",
    response_model=TicketWithQRResponse,
    status_code=status.HTTP_200_OK,
    summary="Get ticket details",
)
def get_ticket(
    ticket_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TicketWithQRResponse:
    """Retrieve a single ticket owned by the authenticated participant."""
    try:
        return ticket_service.get_ticket(
            db,
            ticket_id=ticket_id,
            current_user=current_user,
        )
    except TicketNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


@router.post(
    "/tickets/{ticket_id}/cancel",
    response_model=TicketCancelResponse,
    status_code=status.HTTP_200_OK,
    summary="Cancel a valid ticket reservation",
)
def cancel_ticket(
    ticket_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TicketCancelResponse:
    """Cancel a VALID ticket owned by the authenticated participant before event start."""
    try:
        return ticket_service.cancel_ticket(
            db,
            ticket_id=ticket_id,
            current_user=current_user,
        )
    except TicketNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except TicketConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except TicketIntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Reservation counter state is inconsistent.",
        ) from exc
