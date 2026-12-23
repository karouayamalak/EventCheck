import uuid
from datetime import datetime

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models.enums import (
    ApplicationStatus,
    InvitationStatus,
    TeamMemberRole,
    TicketStatus,
)
from app.models.events import Event
from app.models.teams import Team, TeamApplication, TeamInvitation, TeamMember
from app.models.ticketing import Ticket, TicketCategory


class TeamRepository:
    """Data-access layer for hackathon teams, members, invitations, and applications."""

    # ------------------------------------------------------------------
    # Event & Category locking helpers
    # ------------------------------------------------------------------

    def get_event_by_id(self, db: Session, event_id: uuid.UUID) -> Event | None:
        """Fetch an Event by primary key."""
        return db.scalar(select(Event).where(Event.id == event_id))

    def get_event_for_update(self, db: Session, event_id: uuid.UUID) -> Event | None:
        """Lock and fetch an Event row using SELECT ... FOR UPDATE."""
        stmt = (
            select(Event)
            .where(Event.id == event_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return db.scalar(stmt)

    def get_standard_category_for_update(
        self,
        db: Session,
        event_id: uuid.UUID,
    ) -> TicketCategory | None:
        """Lock and fetch the dedicated Standard TicketCategory for a TEAM event."""
        stmt = (
            select(TicketCategory)
            .where(
                TicketCategory.event_id == event_id,
                func.lower(TicketCategory.name) == "standard",
            )
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return db.scalar(stmt)

    # ------------------------------------------------------------------
    # Team CRUD & queries
    # ------------------------------------------------------------------

    def create_team(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        name: str,
        leader_user_id: uuid.UUID,
    ) -> Team:
        """Persist a new Team and flush within the active transaction."""
        team = Team(
            event_id=event_id,
            name=name.strip(),
            leader_user_id=leader_user_id,
        )
        db.add(team)
        db.flush()
        db.refresh(team)
        return team

    def get_team_by_id(self, db: Session, team_id: uuid.UUID) -> Team | None:
        """Fetch a Team by ID, eager-loading its members and application."""
        stmt = (
            select(Team)
            .options(selectinload(Team.members), joinedload(Team.application))
            .where(Team.id == team_id)
        )
        return db.scalar(stmt)

    def get_team_by_id_for_update(self, db: Session, team_id: uuid.UUID) -> Team | None:
        """Lock and fetch a Team row using SELECT ... FOR UPDATE."""
        stmt = (
            select(Team)
            .where(Team.id == team_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return db.scalar(stmt)

    def get_team_by_event_and_name(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        name: str,
    ) -> Team | None:
        """Fetch a Team by event_id and case-insensitive team name."""
        stmt = select(Team).where(
            Team.event_id == event_id,
            func.lower(Team.name) == name.strip().lower(),
        )
        return db.scalar(stmt)

    def list_teams_by_event(self, db: Session, event_id: uuid.UUID) -> list[Team]:
        """List all teams for an event ordered by creation time."""
        stmt = (
            select(Team)
            .options(selectinload(Team.members), joinedload(Team.application))
            .where(Team.event_id == event_id)
            .order_by(Team.created_at.asc())
        )
        return list(db.scalars(stmt).unique().all())

    def list_teams_by_leader(self, db: Session, leader_user_id: uuid.UUID) -> list[Team]:
        """List all teams led by a given user ordered newest first."""
        stmt = (
            select(Team)
            .options(selectinload(Team.members), joinedload(Team.application))
            .where(Team.leader_user_id == leader_user_id)
            .order_by(Team.created_at.desc())
        )
        return list(db.scalars(stmt).unique().all())

    def list_teams_for_user(self, db: Session, user_id: uuid.UUID) -> list[Team]:
        """List all teams where the user is leader or a linked member, newest first."""
        stmt = (
            select(Team)
            .outerjoin(TeamMember, TeamMember.team_id == Team.id)
            .options(selectinload(Team.members), joinedload(Team.application))
            .where(or_(Team.leader_user_id == user_id, TeamMember.user_id == user_id))
            .order_by(Team.created_at.desc())
        )
        return list(db.scalars(stmt).unique().all())

    # ------------------------------------------------------------------
    # TeamMember CRUD & queries
    # ------------------------------------------------------------------

    def add_member(
        self,
        db: Session,
        *,
        team_id: uuid.UUID,
        event_id: uuid.UUID,
        full_name: str,
        email: str,
        role: TeamMemberRole,
        user_id: uuid.UUID | None = None,
        invitation_status: InvitationStatus = InvitationStatus.NOT_SENT,
    ) -> TeamMember:
        """Persist a new TeamMember and flush within the active transaction."""
        member = TeamMember(
            team_id=team_id,
            event_id=event_id,
            user_id=user_id,
            full_name=full_name.strip(),
            email=email.strip().lower(),
            role=role,
            invitation_status=invitation_status,
        )
        db.add(member)
        db.flush()
        db.refresh(member)
        return member

    def get_member_by_id(self, db: Session, member_id: uuid.UUID) -> TeamMember | None:
        """Fetch a TeamMember by ID."""
        return db.scalar(select(TeamMember).where(TeamMember.id == member_id))

    def get_member_by_id_for_update(self, db: Session, member_id: uuid.UUID) -> TeamMember | None:
        """Lock and fetch a TeamMember row using SELECT ... FOR UPDATE."""
        stmt = (
            select(TeamMember)
            .where(TeamMember.id == member_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return db.scalar(stmt)

    def get_member_by_team_and_email(
        self,
        db: Session,
        *,
        team_id: uuid.UUID,
        email: str,
    ) -> TeamMember | None:
        """Fetch a TeamMember by team_id and case-insensitive email."""
        stmt = select(TeamMember).where(
            TeamMember.team_id == team_id,
            func.lower(TeamMember.email) == email.strip().lower(),
        )
        return db.scalar(stmt)

    def list_members_by_team_for_update(
        self,
        db: Session,
        team_id: uuid.UUID,
    ) -> list[TeamMember]:
        """Lock and list all members of a team in deterministic UUID order."""
        stmt = (
            select(TeamMember)
            .where(TeamMember.team_id == team_id)
            .order_by(TeamMember.id.asc())
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return list(db.scalars(stmt).all())

    def delete_member(self, db: Session, member: TeamMember) -> None:
        """Delete a TeamMember and flush within the active transaction."""
        db.delete(member)
        db.flush()

    def find_conflicting_event_member(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        email: str,
        user_id: uuid.UUID | None = None,
        exclude_team_id: uuid.UUID | None = None,
    ) -> TeamMember | None:
        """Find a member on another non-rejected team for the same event."""
        normalized_email = email.strip().lower()
        identity_filters = [func.lower(TeamMember.email) == normalized_email]
        if user_id is not None:
            identity_filters.append(TeamMember.user_id == user_id)

        stmt = (
            select(TeamMember)
            .outerjoin(TeamApplication, TeamApplication.team_id == TeamMember.team_id)
            .where(
                TeamMember.event_id == event_id,
                or_(*identity_filters),
                or_(
                    TeamApplication.id.is_(None),
                    TeamApplication.status != ApplicationStatus.REJECTED,
                ),
            )
        )
        if exclude_team_id is not None:
            stmt = stmt.where(TeamMember.team_id != exclude_team_id)
        return db.scalar(stmt)

    def find_active_ticket_for_event_identity(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        email: str,
        user_id: uuid.UUID | None = None,
    ) -> Ticket | None:
        """Return an active (VALID or USED) ticket for the email or user_id in an event."""
        normalized_email = email.strip().lower()
        identity_filters = [func.lower(Ticket.holder_email) == normalized_email]
        if user_id is not None:
            identity_filters.append(Ticket.participant_id == user_id)

        stmt = select(Ticket).where(
            Ticket.event_id == event_id,
            Ticket.status.in_([TicketStatus.VALID, TicketStatus.USED]),
            or_(*identity_filters),
        )
        return db.scalar(stmt)

    # ------------------------------------------------------------------
    # TeamInvitation CRUD & queries
    # ------------------------------------------------------------------

    def create_invitation(
        self,
        db: Session,
        *,
        team_member_id: uuid.UUID,
        token_hash: str,
        invited_email: str,
        expires_at: datetime,
    ) -> TeamInvitation:
        """Persist a new TeamInvitation with its SHA-256 token hash and flush."""
        invitation = TeamInvitation(
            team_member_id=team_member_id,
            token_hash=token_hash,
            invited_email=invited_email.strip().lower(),
            expires_at=expires_at,
        )
        db.add(invitation)
        db.flush()
        db.refresh(invitation)
        return invitation

    def get_invitation_by_token_hash(
        self,
        db: Session,
        token_hash: str,
    ) -> TeamInvitation | None:
        """Fetch a TeamInvitation by its SHA-256 token hash without locking."""
        stmt = select(TeamInvitation).where(TeamInvitation.token_hash == token_hash)
        return db.scalar(stmt)

    def get_invitation_by_token_hash_for_update(
        self,
        db: Session,
        token_hash: str,
    ) -> TeamInvitation | None:
        """Lock and fetch a TeamInvitation by its SHA-256 token hash."""
        stmt = (
            select(TeamInvitation)
            .where(TeamInvitation.token_hash == token_hash)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return db.scalar(stmt)

    def get_latest_invitation_for_member(
        self,
        db: Session,
        team_member_id: uuid.UUID,
    ) -> TeamInvitation | None:
        """Fetch the most recently created invitation for a TeamMember."""
        stmt = (
            select(TeamInvitation)
            .where(TeamInvitation.team_member_id == team_member_id)
            .order_by(TeamInvitation.created_at.desc())
        )
        return db.scalar(stmt)

    def invalidate_unused_invitations_for_member(
        self,
        db: Session,
        *,
        team_member_id: uuid.UUID,
        used_at: datetime,
    ) -> None:
        """Mark all prior unused invitations for a member as consumed."""
        stmt = select(TeamInvitation).where(
            TeamInvitation.team_member_id == team_member_id,
            TeamInvitation.used_at.is_(None),
        )
        for invitation in db.scalars(stmt).all():
            invitation.used_at = used_at
        db.flush()

    # ------------------------------------------------------------------
    # TeamApplication CRUD & queries
    # ------------------------------------------------------------------

    def create_application(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        team_id: uuid.UUID,
    ) -> TeamApplication:
        """Persist a new PENDING TeamApplication and flush within the active transaction."""
        application = TeamApplication(
            event_id=event_id,
            team_id=team_id,
            status=ApplicationStatus.PENDING,
        )
        db.add(application)
        db.flush()
        db.refresh(application)
        return application

    def get_application_by_id(
        self,
        db: Session,
        application_id: uuid.UUID,
    ) -> TeamApplication | None:
        """Fetch a TeamApplication by ID."""
        return db.scalar(select(TeamApplication).where(TeamApplication.id == application_id))

    def get_application_by_id_for_update(
        self,
        db: Session,
        application_id: uuid.UUID,
    ) -> TeamApplication | None:
        """Lock and fetch a TeamApplication row using SELECT ... FOR UPDATE."""
        stmt = (
            select(TeamApplication)
            .where(TeamApplication.id == application_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return db.scalar(stmt)

    def get_application_by_team_id(
        self,
        db: Session,
        team_id: uuid.UUID,
    ) -> TeamApplication | None:
        """Fetch the TeamApplication associated with a Team."""
        return db.scalar(select(TeamApplication).where(TeamApplication.team_id == team_id))

    def list_applications_by_event(
        self,
        db: Session,
        event_id: uuid.UUID,
        *,
        status_filter: ApplicationStatus | None = None,
    ) -> list[TeamApplication]:
        """List applications for an event ordered by submission time with team & members."""
        stmt = (
            select(TeamApplication)
            .options(joinedload(TeamApplication.team).selectinload(Team.members))
            .where(TeamApplication.event_id == event_id)
        )
        if status_filter is not None:
            stmt = stmt.where(TeamApplication.status == status_filter)
        stmt = stmt.order_by(TeamApplication.submitted_at.asc())
        return list(db.scalars(stmt).unique().all())
