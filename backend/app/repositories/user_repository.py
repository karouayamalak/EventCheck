import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models.identity import PlatformRole, User


def normalize_email(email: str) -> str:
    """Normalize an email address by trimming whitespace and lowercasing."""
    return email.strip().lower()


class UserRepository:
    """Data-access layer for User and PlatformRole persistence."""

    def get_by_email(self, db: Session, email: str) -> User | None:
        """Fetch a user by normalized email, eager-loading their platform role."""
        normalized = normalize_email(email)
        stmt = (
            select(User)
            .options(joinedload(User.platform_role))
            .where(func.lower(User.email) == normalized)
        )
        return db.scalar(stmt)

    def get_by_id(self, db: Session, user_id: uuid.UUID) -> User | None:
        """Fetch a user by primary key, eager-loading their platform role."""
        stmt = select(User).options(joinedload(User.platform_role)).where(User.id == user_id)
        return db.scalar(stmt)

    def get_platform_role_by_code(self, db: Session, code: str) -> PlatformRole | None:
        """Fetch a platform role by its unique code."""
        stmt = select(PlatformRole).where(PlatformRole.code == code)
        return db.scalar(stmt)

    def create_user(
        self,
        db: Session,
        *,
        email: str,
        password_hash: str,
        full_name: str,
        student_id: str | None,
        platform_role_id: uuid.UUID,
    ) -> User:
        """Persist a new User instance and flush it within the active transaction."""
        user = User(
            email=normalize_email(email),
            password_hash=password_hash,
            full_name=full_name,
            student_id=student_id,
            platform_role_id=platform_role_id,
            is_active=True,
        )
        db.add(user)
        db.flush()
        db.refresh(user)
        return user
