import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.identity import User
from app.schemas.attendance import CheckInRequest, CheckInResponse
from app.services.attendance_service import (
    AttendanceConflictError,
    AttendanceNotFoundError,
    AttendanceService,
)
from app.services.authorization_service import AuthorizationError

router = APIRouter(tags=["Attendance & QR Check-In"])
attendance_service = AttendanceService()


@router.post(
    "/events/{event_id}/check-in",
    response_model=CheckInResponse,
    status_code=status.HTTP_200_OK,
    summary="Verify a signed QR ticket and record event check-in",
)
def check_in_ticket(
    event_id: uuid.UUID,
    payload: CheckInRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CheckInResponse:
    """Validate a QR token and atomically transition a VALID ticket to USED."""
    try:
        return attendance_service.check_in_ticket(
            db,
            event_id=event_id,
            qr_token=payload.qr_token,
            scanner=current_user,
        )
    except AttendanceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except AttendanceConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
