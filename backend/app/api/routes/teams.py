import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.enums import ApplicationStatus
from app.models.identity import User
from app.schemas.team import (
    TeamApplicationListItemResponse,
    TeamApplicationRejectRequest,
    TeamApplicationResponse,
    TeamApplicationReviewResponse,
    TeamCreateRequest,
    TeamInvitationCreatedResponse,
    TeamInvitationCreateRequest,
    TeamInvitationRespondRequest,
    TeamMemberAddRequest,
    TeamMemberResponse,
    TeamResponse,
)
from app.services.authorization_service import AuthorizationError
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


@router.get(
    "/teams/me",
    response_model=list[TeamResponse],
    status_code=status.HTTP_200_OK,
    summary="List teams the current user leads or belongs to",
)
def list_my_teams(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TeamResponse]:
    """Return all teams where the authenticated user is leader or a linked member."""
    return team_service.list_my_teams(db, current_user=current_user)


@router.get(
    "/teams/{team_id}",
    response_model=TeamResponse,
    status_code=status.HTTP_200_OK,
    summary="Get team details",
)
def get_team(
    team_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TeamResponse:
    """Retrieve a team for a member, leader, owning club manager, or admin."""
    try:
        return team_service.get_team(db, team_id=team_id, current_user=current_user)
    except TeamNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


@router.post(
    "/teams/{team_id}/members",
    response_model=TeamMemberResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a member to a hackathon team",
)
def add_team_member(
    team_id: uuid.UUID,
    payload: TeamMemberAddRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TeamMemberResponse:
    """Add a non-leader member to the team (team leader only)."""
    try:
        return team_service.add_member(
            db,
            team_id=team_id,
            payload=payload,
            current_user=current_user,
        )
    except TeamNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except TeamConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.delete(
    "/teams/{team_id}/members/{member_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove a member from a hackathon team",
)
def remove_team_member(
    team_id: uuid.UUID,
    member_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Remove a non-leader member and cascade any invitations (team leader only)."""
    try:
        team_service.remove_member(
            db,
            team_id=team_id,
            member_id=member_id,
            current_user=current_user,
        )
    except TeamNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except TeamConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post(
    "/teams/{team_id}/members/{member_id}/invitations",
    response_model=TeamInvitationCreatedResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Send an invitation token to a team member",
)
def create_team_invitation(
    team_id: uuid.UUID,
    member_id: uuid.UUID,
    payload: TeamInvitationCreateRequest = TeamInvitationCreateRequest(),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TeamInvitationCreatedResponse:
    """Generate a single-use invitation token for a non-leader member (leader only)."""
    try:
        return team_service.create_invitation(
            db,
            team_id=team_id,
            member_id=member_id,
            payload=payload,
            current_user=current_user,
        )
    except TeamNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except TeamConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post(
    "/team-invitations/accept",
    response_model=TeamMemberResponse,
    status_code=status.HTTP_200_OK,
    summary="Accept a hackathon team invitation",
)
def accept_team_invitation(
    payload: TeamInvitationRespondRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TeamMemberResponse:
    """Accept a single-use invitation using the authenticated matching email."""
    try:
        return team_service.accept_invitation(
            db,
            token=payload.token,
            current_user=current_user,
        )
    except TeamNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except TeamConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post(
    "/team-invitations/decline",
    response_model=TeamMemberResponse,
    status_code=status.HTTP_200_OK,
    summary="Decline a hackathon team invitation",
)
def decline_team_invitation(
    payload: TeamInvitationRespondRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TeamMemberResponse:
    """Decline a single-use invitation using the authenticated matching email."""
    try:
        return team_service.decline_invitation(
            db,
            token=payload.token,
            current_user=current_user,
        )
    except TeamNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except TeamConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post(
    "/teams/{team_id}/submit",
    response_model=TeamApplicationResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Submit a hackathon team application for manager review",
)
def submit_team_application(
    team_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TeamApplicationResponse:
    """Submit a complete team application (leader only)."""
    try:
        return team_service.submit_application(
            db,
            team_id=team_id,
            current_user=current_user,
        )
    except TeamNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except TeamConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.get(
    "/events/{event_id}/applications",
    response_model=list[TeamApplicationListItemResponse],
    status_code=status.HTTP_200_OK,
    summary="List hackathon team applications for an event",
)
def list_event_applications(
    event_id: uuid.UUID,
    status_filter: ApplicationStatus | None = Query(default=None, alias="status"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TeamApplicationListItemResponse]:
    """List applications for an event (owning club manager or university admin only)."""
    try:
        return team_service.list_event_applications(
            db,
            event_id=event_id,
            status_filter=status_filter,
            current_user=current_user,
        )
    except TeamNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


@router.post(
    "/applications/{application_id}/accept",
    response_model=TeamApplicationReviewResponse,
    status_code=status.HTTP_200_OK,
    summary="Accept a pending hackathon team application and issue Standard tickets",
)
def accept_team_application(
    application_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TeamApplicationReviewResponse:
    """Atomically accept a PENDING application and issue one Standard ticket per member."""
    try:
        return team_service.accept_application(
            db,
            application_id=application_id,
            current_user=current_user,
        )
    except TeamNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except TeamConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post(
    "/applications/{application_id}/reject",
    response_model=TeamApplicationReviewResponse,
    status_code=status.HTTP_200_OK,
    summary="Reject a pending hackathon team application",
)
def reject_team_application(
    application_id: uuid.UUID,
    payload: TeamApplicationRejectRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TeamApplicationReviewResponse:
    """Reject a PENDING team application (owning club manager or university admin only)."""
    try:
        return team_service.reject_application(
            db,
            application_id=application_id,
            payload=payload,
            current_user=current_user,
        )
    except TeamNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except TeamConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
