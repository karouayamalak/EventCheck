import uuid
from datetime import UTC, datetime

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.enums import (
    EventStatus,
    InvitationStatus,
    RegistrationStatus,
    RegistrationType,
    TeamMemberRole,
)
from app.models.identity import User
from app.repositories.team_repository import TeamRepository
from app.schemas.team import TeamCreateRequest, TeamResponse


class TeamNotFoundError(Exception):
    """Raised when a requested event, team, member, invitation, or application does not exist."""


class TeamConflictError(Exception):
    """Raised when a team operation violates lifecycle, uniqueness, or capacity rules."""


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


class TeamService:
    """Business logic for hackathon team creation, membership, invitations, and applications."""

    def __init__(self, team_repository: TeamRepository | None = None) -> None:
        self.team_repository = team_repository or TeamRepository()

    def create_team(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        payload: TeamCreateRequest,
        current_user: User,
    ) -> TeamResponse:
        """Create a hackathon team and link the authenticated creator as LEADER."""
        now = datetime.now(UTC)
        try:
            event = self.team_repository.get_event_for_update(db, event_id)
            if event is None:
                raise TeamNotFoundError("Event not found.")

            if event.registration_type != RegistrationType.TEAM:
                raise TeamConflictError(
                    "Teams can only be created for events with TEAM registration."
                )
            if event.status != EventStatus.PUBLISHED:
                raise TeamConflictError("Event is not published.")
            if event.registration_status != RegistrationStatus.OPEN:
                raise TeamConflictError("Registration for this event is closed.")
            if event.registration_deadline is not None and now > _ensure_utc(
                event.registration_deadline
            ):
                raise TeamConflictError("The registration deadline has passed.")
            if now >= _ensure_utc(event.ends_at):
                raise TeamConflictError("This event has already ended.")

            existing_name = self.team_repository.get_team_by_event_and_name(
                db,
                event_id=event.id,
                name=payload.name,
            )
            if existing_name is not None:
                raise TeamConflictError("A team with this name already exists for this event.")

            conflicting_member = self.team_repository.find_conflicting_event_member(
                db,
                event_id=event.id,
                email=current_user.email,
                user_id=current_user.id,
            )
            if conflicting_member is not None:
                raise TeamConflictError(
                    "You are already a member of another active or pending team for this event."
                )

            active_ticket = self.team_repository.find_active_ticket_for_event_identity(
                db,
                event_id=event.id,
                email=current_user.email,
                user_id=current_user.id,
            )
            if active_ticket is not None:
                raise TeamConflictError("You already hold an active ticket for this event.")

            team = self.team_repository.create_team(
                db,
                event_id=event.id,
                name=payload.name,
                leader_user_id=current_user.id,
            )
            self.team_repository.add_member(
                db,
                team_id=team.id,
                event_id=event.id,
                full_name=current_user.full_name,
                email=current_user.email,
                role=TeamMemberRole.LEADER,
                user_id=current_user.id,
                invitation_status=InvitationStatus.ACCEPTED,
            )
            db.commit()
        except (TeamNotFoundError, TeamConflictError):
            db.rollback()
            raise
        except IntegrityError as exc:
            db.rollback()
            raise TeamConflictError(
                "Unable to create team due to a database uniqueness or integrity conflict."
            ) from exc

        loaded = self.team_repository.get_team_by_id(db, team.id)
        if loaded is None:
            raise RuntimeError("Newly created team could not be reloaded.")
        return TeamResponse.model_validate(loaded)
