import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.identity import User
from app.schemas.team import TeamCreateRequest, TeamResponse
from app.services.team_service import TeamConflictError, TeamNotFoundError, TeamService

router = APIRouter(tags=["Hackathon Teams"])
team_service = TeamService()


@router.post(
    "/events/{event_id}/teams",
    response_model=TeamResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a hackathon team for a TEAM event",
)
def create_team(
    event_id: uuid.UUID,
    payload: TeamCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TeamResponse:
    """Create a team for a published open TEAM event with the creator as LEADER."""
    try:
        return team_service.create_team(
            db,
            event_id=event_id,
            payload=payload,
            current_user=current_user,
        )
    except TeamNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except TeamConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
