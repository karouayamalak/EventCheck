import uuid

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.models.enums import ClubRole, ClubStatus
from app.models.identity import Club, ClubMembership


class ClubRepository:
    """Data-access layer for Club and ClubMembership persistence."""

    def get_by_id(self, db: Session, club_id: uuid.UUID) -> Club | None:
        """Fetch a club by primary key."""
        return db.scalar(select(Club).where(Club.id == club_id))

    def get_by_name_or_slug(self, db: Session, *, name: str, slug: str) -> Club | None:
        """Check if a club already exists with the same name or slug."""
        stmt = select(Club).where(
            or_(func.lower(Club.name) == name.strip().lower(), Club.slug == slug.strip().lower())
        )
        return db.scalar(stmt)

    def get_by_name_excluding_id(
        self,
        db: Session,
        *,
        name: str,
        exclude_club_id: uuid.UUID,
    ) -> Club | None:
        """Check if another club already uses the given name."""
        stmt = select(Club).where(
            func.lower(Club.name) == name.strip().lower(),
            Club.id != exclude_club_id,
        )
        return db.scalar(stmt)

    def list_clubs(
        self,
        db: Session,
        *,
        status_filter: ClubStatus | None = None,
    ) -> list[Club]:
        """List clubs ordered by name, optionally filtered by status."""
        stmt = select(Club)
        if status_filter is not None:
            stmt = stmt.where(Club.status == status_filter)
        stmt = stmt.order_by(Club.name.asc())
        return list(db.scalars(stmt).all())

    def list_managed_clubs_by_user(self, db: Session, user_id: uuid.UUID) -> list[Club]:
        """List clubs where the user holds an active MANAGER membership."""
        stmt = (
            select(Club)
            .join(ClubMembership, ClubMembership.club_id == Club.id)
            .where(
                ClubMembership.user_id == user_id,
                ClubMembership.role == ClubRole.MANAGER,
                ClubMembership.is_active.is_(True),
            )
            .order_by(Club.name.asc())
        )
        return list(db.scalars(stmt).all())

    def create_club(
        self,
        db: Session,
        *,
        name: str,
        slug: str,
        description: str,
        logo_url: str | None,
        status: ClubStatus,
        created_by_id: uuid.UUID,
    ) -> Club:
        """Persist a new Club and flush it within the current transaction."""
        club = Club(
            name=name,
            slug=slug,
            description=description,
            logo_url=logo_url,
            status=status,
            created_by_id=created_by_id,
        )
        db.add(club)
        db.flush()
        db.refresh(club)
        return club

    def get_membership(
        self,
        db: Session,
        *,
        club_id: uuid.UUID,
        user_id: uuid.UUID,
    ) -> ClubMembership | None:
        """Fetch a user's membership record in a specific club."""
        stmt = select(ClubMembership).where(
            ClubMembership.club_id == club_id,
            ClubMembership.user_id == user_id,
        )
        return db.scalar(stmt)

    def upsert_manager_membership(
        self,
        db: Session,
        *,
        club_id: uuid.UUID,
        user_id: uuid.UUID,
        assigned_by_id: uuid.UUID,
    ) -> ClubMembership:
        """Assign or reactivate a user as an active MANAGER of the given club."""
        membership = self.get_membership(db, club_id=club_id, user_id=user_id)
        if membership is None:
            membership = ClubMembership(
                club_id=club_id,
                user_id=user_id,
                assigned_by_id=assigned_by_id,
                role=ClubRole.MANAGER,
                is_active=True,
            )
            db.add(membership)
        else:
            membership.role = ClubRole.MANAGER
            membership.is_active = True
            membership.assigned_by_id = assigned_by_id
        db.flush()
        db.refresh(membership)
        return membership

    def list_managers(self, db: Session, club_id: uuid.UUID) -> list[ClubMembership]:
        """List active manager memberships for a club."""
        stmt = (
            select(ClubMembership)
            .where(
                ClubMembership.club_id == club_id,
                ClubMembership.role == ClubRole.MANAGER,
                ClubMembership.is_active.is_(True),
            )
            .order_by(ClubMembership.joined_at.asc())
        )
        return list(db.scalars(stmt).all())
