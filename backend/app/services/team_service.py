import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import (
    create_qr_token,
    generate_invitation_token,
    hash_invitation_token,
    hash_qr_token,
)
from app.models.enums import (
    ApplicationStatus,
    CapacityType,
    EventStatus,
    InvitationStatus,
    NotificationType,
    RegistrationStatus,
    RegistrationType,
    TeamMemberRole,
)
from app.models.events import Event
from app.models.identity import User
from app.models.teams import Team, TeamMember
from app.repositories.team_repository import TeamRepository
from app.repositories.ticket_repository import TicketRepository
from app.schemas.team import (
    TeamApplicationListItemResponse,
    TeamApplicationRejectRequest,
    TeamApplicationResponse,
    TeamApplicationReviewResponse,
    TeamCreateRequest,
    TeamInvitationCreatedResponse,
    TeamInvitationCreateRequest,
    TeamMemberAddRequest,
    TeamMemberResponse,
    TeamResponse,
)
from app.schemas.ticket import (
    TicketCategorySummary,
    TicketEventSummary,
    TicketWithQRResponse,
)
from app.services.authorization_service import AuthorizationError, AuthorizationService
from app.services.notification_service import NotificationService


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

    def __init__(
        self,
        team_repository: TeamRepository | None = None,
        ticket_repository: TicketRepository | None = None,
        authorization_service: AuthorizationService | None = None,
        notification_service: NotificationService | None = None,
    ) -> None:
        self.team_repository = team_repository or TeamRepository()
        self.ticket_repository = ticket_repository or TicketRepository()
        self.authorization_service = authorization_service or AuthorizationService()
        self.notification_service = notification_service or NotificationService()

    def _validate_team_ready_for_application(
        self,
        db: Session,
        *,
        event: Event,
        team: Team,
        members: list[TeamMember],
    ) -> None:
        if event.minimum_team_size is not None and len(members) < event.minimum_team_size:
            raise TeamConflictError(
                f"Team must have at least {event.minimum_team_size} members before submission."
            )
        if event.maximum_team_size is not None and len(members) > event.maximum_team_size:
            raise TeamConflictError(f"Team cannot exceed {event.maximum_team_size} members.")

        leaders = [m for m in members if m.role == TeamMemberRole.LEADER]
        if len(leaders) != 1:
            raise TeamConflictError("Team must have exactly one leader.")
        leader = leaders[0]
        if leader.user_id is None or leader.invitation_status != InvitationStatus.ACCEPTED:
            raise TeamConflictError("Team leader must be linked to an account and accepted.")

        for member in members:
            if member.role != TeamMemberRole.LEADER and (
                member.invitation_status != InvitationStatus.ACCEPTED or member.user_id is None
            ):
                raise TeamConflictError(
                    "Every non-leader member must accept their invitation and link an account."
                )

            if (
                self.team_repository.find_conflicting_event_member(
                    db,
                    event_id=event.id,
                    email=member.email,
                    user_id=member.user_id,
                    exclude_team_id=team.id,
                )
                is not None
            ):
                raise TeamConflictError(
                    "A team member belongs to another active or pending team for this event."
                )

            if (
                self.team_repository.find_active_ticket_for_event_identity(
                    db,
                    event_id=event.id,
                    email=member.email,
                    user_id=member.user_id,
                )
                is not None
            ):
                raise TeamConflictError(
                    "A team member already holds an active ticket for this event."
                )

    def _validate_team_event_open(self, event: Event, now: datetime) -> None:
        if event.registration_type != RegistrationType.TEAM:
            raise TeamConflictError("Teams can only be created for events with TEAM registration.")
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

    def list_my_teams(self, db: Session, *, current_user: User) -> list[TeamResponse]:
        """List all teams where the authenticated user is leader or a linked member."""
        teams = self.team_repository.list_teams_for_user(db, current_user.id)
        return [TeamResponse.model_validate(t) for t in teams]

    def get_team(
        self,
        db: Session,
        *,
        team_id: uuid.UUID,
        current_user: User,
    ) -> TeamResponse:
        """Retrieve a team if the user is a linked member, leader, club manager, or admin."""
        team = self.team_repository.get_team_by_id(db, team_id)
        if team is None:
            raise TeamNotFoundError("Team not found.")

        is_participant = team.leader_user_id == current_user.id or any(
            m.user_id == current_user.id for m in team.members
        )
        if not is_participant:
            event = self.team_repository.get_event_by_id(db, team.event_id)
            if event is None:
                raise TeamNotFoundError("Event not found.")
            self.authorization_service.ensure_event_manager(
                db,
                user=current_user,
                club_id=event.club_id,
            )

        return TeamResponse.model_validate(team)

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

            self._validate_team_event_open(event, now)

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

    def add_member(
        self,
        db: Session,
        *,
        team_id: uuid.UUID,
        payload: TeamMemberAddRequest,
        current_user: User,
    ) -> TeamMemberResponse:
        """Add a non-leader member to a team before application submission."""
        now = datetime.now(UTC)
        team_meta = self.team_repository.get_team_by_id(db, team_id)
        if team_meta is None:
            raise TeamNotFoundError("Team not found.")

        try:
            event = self.team_repository.get_event_for_update(db, team_meta.event_id)
            if event is None:
                raise TeamNotFoundError("Event not found.")

            team = self.team_repository.get_team_by_id_for_update(db, team_id)
            if team is None:
                raise TeamNotFoundError("Team not found.")

            if team.leader_user_id != current_user.id:
                raise AuthorizationError("Only the team leader can add team members.")

            if self.team_repository.get_application_by_team_id(db, team.id) is not None:
                raise TeamConflictError(
                    "Team membership cannot be modified after application submission."
                )

            self._validate_team_event_open(event, now)

            members = self.team_repository.list_members_by_team_for_update(db, team.id)
            if event.maximum_team_size is not None and len(members) + 1 > event.maximum_team_size:
                raise TeamConflictError("Team has reached the maximum allowed size.")

            normalized_email = payload.email.strip().lower()
            if (
                self.team_repository.get_member_by_team_and_email(
                    db,
                    team_id=team.id,
                    email=normalized_email,
                )
                is not None
            ):
                raise TeamConflictError("A member with this email already belongs to the team.")

            if (
                self.team_repository.find_conflicting_event_member(
                    db,
                    event_id=event.id,
                    email=normalized_email,
                    exclude_team_id=team.id,
                )
                is not None
            ):
                raise TeamConflictError(
                    "This person already belongs to another active or pending team for this event."
                )

            if (
                self.team_repository.find_active_ticket_for_event_identity(
                    db,
                    event_id=event.id,
                    email=normalized_email,
                )
                is not None
            ):
                raise TeamConflictError(
                    "This person already holds an active ticket for this event."
                )

            member = self.team_repository.add_member(
                db,
                team_id=team.id,
                event_id=event.id,
                full_name=payload.full_name,
                email=normalized_email,
                role=TeamMemberRole.MEMBER,
                user_id=None,
                invitation_status=InvitationStatus.NOT_SENT,
            )
            db.commit()
        except (TeamNotFoundError, TeamConflictError, AuthorizationError):
            db.rollback()
            raise
        except IntegrityError as exc:
            db.rollback()
            raise TeamConflictError(
                "Unable to add team member due to a database uniqueness or integrity conflict."
            ) from exc

        return TeamMemberResponse.model_validate(member)

    def remove_member(
        self,
        db: Session,
        *,
        team_id: uuid.UUID,
        member_id: uuid.UUID,
        current_user: User,
    ) -> None:
        """Remove a non-leader member (and cascade invitations) before submission."""
        team_meta = self.team_repository.get_team_by_id(db, team_id)
        if team_meta is None:
            raise TeamNotFoundError("Team not found.")

        try:
            event = self.team_repository.get_event_for_update(db, team_meta.event_id)
            if event is None:
                raise TeamNotFoundError("Event not found.")

            team = self.team_repository.get_team_by_id_for_update(db, team_id)
            if team is None:
                raise TeamNotFoundError("Team not found.")

            member = self.team_repository.get_member_by_id_for_update(db, member_id)
            if member is None or member.team_id != team.id:
                raise TeamNotFoundError("Team member not found.")

            if team.leader_user_id != current_user.id:
                raise AuthorizationError("Only the team leader can remove team members.")

            if self.team_repository.get_application_by_team_id(db, team.id) is not None:
                raise TeamConflictError(
                    "Team membership cannot be modified after application submission."
                )

            if member.role == TeamMemberRole.LEADER:
                raise TeamConflictError("The team leader cannot be removed.")

            self.team_repository.delete_member(db, member)
            db.commit()
        except (TeamNotFoundError, TeamConflictError, AuthorizationError):
            db.rollback()
            raise

    def create_invitation(
        self,
        db: Session,
        *,
        team_id: uuid.UUID,
        member_id: uuid.UUID,
        payload: TeamInvitationCreateRequest,
        current_user: User,
    ) -> TeamInvitationCreatedResponse:
        """Create a single-use invitation token for a non-leader member."""
        now = datetime.now(UTC)
        team_meta = self.team_repository.get_team_by_id(db, team_id)
        if team_meta is None:
            raise TeamNotFoundError("Team not found.")

        try:
            event = self.team_repository.get_event_for_update(db, team_meta.event_id)
            if event is None:
                raise TeamNotFoundError("Event not found.")

            team = self.team_repository.get_team_by_id_for_update(db, team_id)
            if team is None:
                raise TeamNotFoundError("Team not found.")

            member = self.team_repository.get_member_by_id_for_update(db, member_id)
            if member is None or member.team_id != team.id:
                raise TeamNotFoundError("Team member not found.")

            if team.leader_user_id != current_user.id:
                raise AuthorizationError("Only the team leader can send invitations.")

            if self.team_repository.get_application_by_team_id(db, team.id) is not None:
                raise TeamConflictError("Invitations cannot be sent after application submission.")

            self._validate_team_event_open(event, now)

            if member.role == TeamMemberRole.LEADER:
                raise TeamConflictError("The team leader does not require an invitation.")

            if member.invitation_status == InvitationStatus.ACCEPTED:
                raise TeamConflictError("This team member has already accepted an invitation.")

            if (
                self.team_repository.find_conflicting_event_member(
                    db,
                    event_id=event.id,
                    email=member.email,
                    user_id=member.user_id,
                    exclude_team_id=team.id,
                )
                is not None
            ):
                raise TeamConflictError(
                    "This member already belongs to another active or pending team for this event."
                )

            if (
                self.team_repository.find_active_ticket_for_event_identity(
                    db,
                    event_id=event.id,
                    email=member.email,
                    user_id=member.user_id,
                )
                is not None
            ):
                raise TeamConflictError(
                    "This member already holds an active ticket for this event."
                )

            self.team_repository.invalidate_unused_invitations_for_member(
                db,
                team_member_id=member.id,
                used_at=now,
            )

            raw_token = generate_invitation_token()
            token_hash = hash_invitation_token(raw_token)
            expires_at = now + timedelta(hours=payload.expires_in_hours)

            invitation = self.team_repository.create_invitation(
                db,
                team_member_id=member.id,
                token_hash=token_hash,
                invited_email=member.email,
                expires_at=expires_at,
            )
            member.invitation_status = InvitationStatus.PENDING
            db.commit()
        except (TeamNotFoundError, TeamConflictError, AuthorizationError):
            db.rollback()
            raise

        return TeamInvitationCreatedResponse(
            id=invitation.id,
            team_member_id=invitation.team_member_id,
            invited_email=invitation.invited_email,
            expires_at=invitation.expires_at,
            used_at=invitation.used_at,
            created_at=invitation.created_at,
            invitation_token=raw_token,
        )

    def accept_invitation(
        self,
        db: Session,
        *,
        token: str,
        current_user: User,
    ) -> TeamMemberResponse:
        """Accept a single-use team invitation and link the authenticated account."""
        return self._respond_to_invitation(
            db,
            token=token,
            current_user=current_user,
            accept=True,
        )

    def decline_invitation(
        self,
        db: Session,
        *,
        token: str,
        current_user: User,
    ) -> TeamMemberResponse:
        """Decline a single-use team invitation without linking the user."""
        return self._respond_to_invitation(
            db,
            token=token,
            current_user=current_user,
            accept=False,
        )

    def _respond_to_invitation(
        self,
        db: Session,
        *,
        token: str,
        current_user: User,
        accept: bool,
    ) -> TeamMemberResponse:
        now = datetime.now(UTC)
        token_hash = hash_invitation_token(token)
        inv_meta = self.team_repository.get_invitation_by_token_hash(db, token_hash)
        if inv_meta is None:
            raise TeamNotFoundError("Invitation not found.")

        member_meta = self.team_repository.get_member_by_id(db, inv_meta.team_member_id)
        if member_meta is None:
            raise TeamNotFoundError("Team member not found.")

        try:
            event = self.team_repository.get_event_for_update(db, member_meta.event_id)
            if event is None:
                raise TeamNotFoundError("Event not found.")

            team = self.team_repository.get_team_by_id_for_update(db, member_meta.team_id)
            if team is None:
                raise TeamNotFoundError("Team not found.")

            member = self.team_repository.get_member_by_id_for_update(db, member_meta.id)
            if member is None:
                raise TeamNotFoundError("Team member not found.")

            invitation = self.team_repository.get_invitation_by_token_hash_for_update(
                db, token_hash
            )
            if invitation is None:
                raise TeamNotFoundError("Invitation not found.")

            if current_user.email.strip().lower() != invitation.invited_email.strip().lower():
                raise AuthorizationError(
                    "You must sign in with the invited email address to respond."
                )

            if invitation.used_at is not None:
                raise TeamConflictError("This invitation has already been used.")

            if _ensure_utc(invitation.expires_at) <= now:
                if member.invitation_status == InvitationStatus.PENDING:
                    member.invitation_status = InvitationStatus.EXPIRED
                    db.commit()
                raise TeamConflictError("This invitation has expired.")

            if self.team_repository.get_application_by_team_id(db, team.id) is not None:
                raise TeamConflictError(
                    "Invitations cannot be responded to after application submission."
                )

            if accept:
                if member.invitation_status == InvitationStatus.ACCEPTED:
                    raise TeamConflictError("This invitation has already been accepted.")

                if (
                    self.team_repository.find_conflicting_event_member(
                        db,
                        event_id=event.id,
                        email=current_user.email,
                        user_id=current_user.id,
                        exclude_team_id=team.id,
                    )
                    is not None
                ):
                    raise TeamConflictError(
                        "You already belong to another active or pending team for this event."
                    )

                if (
                    self.team_repository.find_active_ticket_for_event_identity(
                        db,
                        event_id=event.id,
                        email=current_user.email,
                        user_id=current_user.id,
                    )
                    is not None
                ):
                    raise TeamConflictError("You already hold an active ticket for this event.")

                member.user_id = current_user.id
                member.invitation_status = InvitationStatus.ACCEPTED
                invitation.used_at = now
            else:
                member.invitation_status = InvitationStatus.DECLINED
                invitation.used_at = now

            db.commit()
            db.refresh(member)
        except TeamConflictError:
            # If we committed EXPIRED above, rollback is a harmless no-op; otherwise rolls back.
            db.rollback()
            raise
        except (TeamNotFoundError, AuthorizationError):
            db.rollback()
            raise

        return TeamMemberResponse.model_validate(member)

    def submit_application(
        self,
        db: Session,
        *,
        team_id: uuid.UUID,
        current_user: User,
    ) -> TeamApplicationResponse:
        """Submit a complete team application for club-manager review (PENDING)."""
        now = datetime.now(UTC)
        team_meta = self.team_repository.get_team_by_id(db, team_id)
        if team_meta is None:
            raise TeamNotFoundError("Team not found.")

        try:
            event = self.team_repository.get_event_for_update(db, team_meta.event_id)
            if event is None:
                raise TeamNotFoundError("Event not found.")

            team = self.team_repository.get_team_by_id_for_update(db, team_id)
            if team is None:
                raise TeamNotFoundError("Team not found.")

            members = self.team_repository.list_members_by_team_for_update(db, team.id)

            if team.leader_user_id != current_user.id:
                raise AuthorizationError("Only the team leader can submit the team application.")

            if self.team_repository.get_application_by_team_id(db, team.id) is not None:
                raise TeamConflictError("An application has already been submitted for this team.")

            self._validate_team_event_open(event, now)
            self._validate_team_ready_for_application(db, event=event, team=team, members=members)

            application = self.team_repository.create_application(
                db,
                event_id=event.id,
                team_id=team.id,
            )
            if event.club_id is not None:
                manager_ids = (
                    self.notification_service.notification_repository.list_active_club_manager_user_ids(
                        db, event.club_id
                    )
                )
            else:
                manager_ids = (
                    self.notification_service.notification_repository.list_active_university_admin_user_ids(
                        db
                    )
                )
            self.notification_service.enqueue_notification_outbox(
                db,
                event_id=event.id,
                aggregate_type="TeamApplication",
                aggregate_id=application.id,
                notification_type=NotificationType.TEAM_APPLIED,
                recipient_user_ids=manager_ids,
                title=f"New team application: {team.name}",
                message=f"Team '{team.name}' submitted an application for {event.title}.",
            )
            db.commit()
        except (TeamNotFoundError, TeamConflictError, AuthorizationError):
            db.rollback()
            raise
        except IntegrityError as exc:
            db.rollback()
            raise TeamConflictError(
                "Unable to submit team application due to a duplicate or integrity conflict."
            ) from exc

        return TeamApplicationResponse.model_validate(application)

    def list_event_applications(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        status_filter: ApplicationStatus | None = None,
        current_user: User,
    ) -> list[TeamApplicationListItemResponse]:
        """List team applications for an event (owning club manager or admin only)."""
        event = self.team_repository.get_event_by_id(db, event_id)
        if event is None:
            raise TeamNotFoundError("Event not found.")

        self.authorization_service.ensure_event_manager(
            db,
            user=current_user,
            club_id=event.club_id,
        )

        applications = self.team_repository.list_applications_by_event(
            db,
            event.id,
            status_filter=status_filter,
        )
        return [
            TeamApplicationListItemResponse(
                id=app.id,
                event_id=app.event_id,
                team_id=app.team_id,
                team_name=app.team.name,
                status=app.status,
                submitted_at=app.submitted_at,
                reviewed_at=app.reviewed_at,
                reviewed_by_id=app.reviewed_by_id,
                rejection_reason=app.rejection_reason,
                members=[TeamMemberResponse.model_validate(m) for m in app.team.members],
            )
            for app in applications
        ]

    def reject_application(
        self,
        db: Session,
        *,
        application_id: uuid.UUID,
        payload: TeamApplicationRejectRequest,
        current_user: User,
    ) -> TeamApplicationReviewResponse:
        """Reject a PENDING team application with reason and review metadata."""
        now = datetime.now(UTC)
        app_meta = self.team_repository.get_application_by_id(db, application_id)
        if app_meta is None:
            raise TeamNotFoundError("Application not found.")

        try:
            event = self.team_repository.get_event_for_update(db, app_meta.event_id)
            if event is None:
                raise TeamNotFoundError("Event not found.")

            application = self.team_repository.get_application_by_id_for_update(db, application_id)
            if application is None:
                raise TeamNotFoundError("Application not found.")

            team = self.team_repository.get_team_by_id_for_update(db, application.team_id)
            if team is None:
                raise TeamNotFoundError("Team not found.")

            self.authorization_service.ensure_event_manager(
                db,
                user=current_user,
                club_id=event.club_id,
            )

            if event.status != EventStatus.PUBLISHED:
                raise TeamConflictError("Applications can only be reviewed for published events.")
            if now >= _ensure_utc(event.ends_at):
                raise TeamConflictError("Cannot review applications after the event has ended.")

            if application.status != ApplicationStatus.PENDING:
                raise TeamConflictError("Only pending applications can be rejected.")

            application.status = ApplicationStatus.REJECTED
            application.reviewed_at = now
            application.reviewed_by_id = current_user.id
            application.rejection_reason = payload.rejection_reason

            members = self.team_repository.list_members_by_team_for_update(db, team.id)
            recipient_ids = [m.user_id for m in members if m.user_id is not None] or [
                team.leader_user_id
            ]
            self.notification_service.enqueue_notification_outbox(
                db,
                event_id=event.id,
                aggregate_type="TeamApplication",
                aggregate_id=application.id,
                notification_type=NotificationType.TEAM_REJECTED,
                recipient_user_ids=recipient_ids,
                title=f"Team application rejected: {team.name}",
                message=(
                    f"Application for '{team.name}' in {event.title} was rejected: "
                    f"{payload.rejection_reason}"
                ),
            )
            db.commit()
        except (TeamNotFoundError, TeamConflictError, AuthorizationError):
            db.rollback()
            raise

        db.refresh(application)
        loaded_team = self.team_repository.get_team_by_id(db, team.id)
        if loaded_team is None:
            raise RuntimeError("Reviewed team could not be reloaded.")

        return TeamApplicationReviewResponse(
            application=TeamApplicationResponse.model_validate(application),
            team=TeamResponse.model_validate(loaded_team),
            issued_tickets_count=0,
            tickets=[],
        )

    def accept_application(
        self,
        db: Session,
        *,
        application_id: uuid.UUID,
        current_user: User,
    ) -> TeamApplicationReviewResponse:
        """Atomically accept a PENDING application and issue one Standard ticket per member."""
        now = datetime.now(UTC)
        app_meta = self.team_repository.get_application_by_id(db, application_id)
        if app_meta is None:
            raise TeamNotFoundError("Application not found.")

        issued_responses: list[TicketWithQRResponse] = []
        try:
            event = self.team_repository.get_event_for_update(db, app_meta.event_id)
            if event is None:
                raise TeamNotFoundError("Event not found.")

            standard_category = self.team_repository.get_standard_category_for_update(db, event.id)

            application = self.team_repository.get_application_by_id_for_update(db, application_id)
            if application is None:
                raise TeamNotFoundError("Application not found.")

            team = self.team_repository.get_team_by_id_for_update(db, application.team_id)
            if team is None:
                raise TeamNotFoundError("Team not found.")

            members = self.team_repository.list_members_by_team_for_update(db, team.id)

            self.authorization_service.ensure_event_manager(
                db,
                user=current_user,
                club_id=event.club_id,
            )

            if event.registration_type != RegistrationType.TEAM:
                raise TeamConflictError("Only TEAM events can accept hackathon team applications.")
            if event.status != EventStatus.PUBLISHED:
                raise TeamConflictError("Applications can only be reviewed for published events.")
            if now >= _ensure_utc(event.ends_at):
                raise TeamConflictError("Cannot review applications after the event has ended.")

            if team.event_id != event.id or application.event_id != event.id:
                raise TeamConflictError("Application and team do not belong to the same event.")

            if application.status != ApplicationStatus.PENDING:
                raise TeamConflictError("Only pending applications can be accepted.")

            if standard_category is None or not standard_category.is_active:
                raise TeamConflictError(
                    "Active Standard ticket category not found for this team event."
                )

            self._validate_team_ready_for_application(db, event=event, team=team, members=members)

            seats_needed = len(members)
            if (
                event.capacity_type == CapacityType.LIMITED
                and event.capacity is not None
                and event.reserved_seats + seats_needed > event.capacity
            ):
                raise TeamConflictError("Insufficient event capacity to accept this team.")

            if (
                standard_category.quota is not None
                and standard_category.reserved_count + seats_needed > standard_category.quota
            ):
                raise TeamConflictError(
                    "Insufficient Standard ticket category quota to accept this team."
                )

            event.reserved_seats += seats_needed
            standard_category.reserved_count += seats_needed

            application.status = ApplicationStatus.ACCEPTED
            application.reviewed_at = now
            application.reviewed_by_id = current_user.id
            application.rejection_reason = None

            category_summary = TicketCategorySummary.model_validate(standard_category)
            event_summary = TicketEventSummary.model_validate(event)

            for member in members:
                assert member.user_id is not None
                ticket_id = uuid.uuid4()
                qr_token = create_qr_token(ticket_id, event.id)
                qr_token_hash = hash_qr_token(qr_token)
                ticket = self.ticket_repository.create_ticket(
                    db,
                    ticket_id=ticket_id,
                    event_id=event.id,
                    category_id=standard_category.id,
                    participant_id=member.user_id,
                    team_member_id=member.id,
                    holder_email=member.email,
                    qr_token_hash=qr_token_hash,
                )
                issued_responses.append(
                    TicketWithQRResponse(
                        id=ticket.id,
                        event_id=ticket.event_id,
                        category_id=ticket.category_id,
                        participant_id=ticket.participant_id,
                        holder_email=ticket.holder_email,
                        status=ticket.status,
                        reserved_at=ticket.reserved_at,
                        checked_in_at=ticket.checked_in_at,
                        cancelled_at=ticket.cancelled_at,
                        category=category_summary,
                        event=event_summary,
                        qr_token=qr_token,
                    )
                )

            recipient_ids = [m.user_id for m in members if m.user_id is not None]
            self.notification_service.enqueue_notification_outbox(
                db,
                event_id=event.id,
                aggregate_type="TeamApplication",
                aggregate_id=application.id,
                notification_type=NotificationType.TEAM_ACCEPTED,
                recipient_user_ids=recipient_ids,
                title=f"Team application accepted: {team.name}",
                message=(
                    f"Team '{team.name}' was accepted for {event.title}. "
                    "Your Standard ticket is now available."
                ),
            )

            db.commit()
        except (TeamNotFoundError, TeamConflictError, AuthorizationError):
            db.rollback()
            raise
        except IntegrityError as exc:
            db.rollback()
            raise TeamConflictError(
                "Unable to accept team application due to a capacity or active ticket conflict."
            ) from exc

        db.refresh(application)
        loaded_team = self.team_repository.get_team_by_id(db, team.id)
        if loaded_team is None:
            raise RuntimeError("Accepted team could not be reloaded.")

        return TeamApplicationReviewResponse(
            application=TeamApplicationResponse.model_validate(application),
            team=TeamResponse.model_validate(loaded_team),
            issued_tickets_count=len(issued_responses),
            tickets=issued_responses,
        )
