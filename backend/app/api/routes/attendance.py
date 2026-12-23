import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.enums import ScanResult
from app.models.identity import User
from app.schemas.attendance import (
    AttendanceListResponse,
    AttendanceSummaryResponse,
    CheckInRequest,
    CheckInResponse,
)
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


@router.get(
    "/events/{event_id}/attendance",
    response_model=AttendanceListResponse,
    status_code=status.HTTP_200_OK,
    summary="List paginated attendance scan logs for an event",
)
def list_event_attendance(
    event_id: uuid.UUID,
    scan_result: ScanResult | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AttendanceListResponse:
    """List paginated attendance logs for an event (requires VIEW_ATTENDANCE)."""
    try:
        return attendance_service.list_event_attendance(
            db,
            event_id=event_id,
            current_user=current_user,
            scan_result=scan_result,
            limit=limit,
            offset=offset,
        )
    except AttendanceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


@router.get(
    "/events/{event_id}/attendance/statistics",
    response_model=AttendanceSummaryResponse,
    status_code=status.HTTP_200_OK,
    summary="Get event attendance counts and attendance rate",
)
def get_event_attendance_statistics(
    event_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AttendanceSummaryResponse:
    """Return aggregated ticket and check-in statistics for an event."""
    try:
        return attendance_service.get_event_attendance_statistics(
            db,
            event_id=event_id,
            current_user=current_user,
        )
    except AttendanceNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
