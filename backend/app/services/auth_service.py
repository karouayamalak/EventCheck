from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.db.seed import DEFAULT_USER_ROLE_CODE
from app.models.identity import User
from app.repositories.user_repository import UserRepository, normalize_email
from app.schemas.auth import RegisterRequest


class EmailAlreadyRegisteredError(Exception):
    """Raised when attempting to register with an email that is already in use."""


class DefaultRoleNotSeededError(Exception):
    """Raised when the required default platform role has not been seeded."""


class AuthService:
    """Business logic for user authentication and registration."""

    def __init__(self, user_repository: UserRepository | None = None) -> None:
        self.user_repository = user_repository or UserRepository()

    def register_user(self, db: Session, payload: RegisterRequest) -> User:
        """Register a new participant account with the default non-admin platform role."""
        normalized_email = normalize_email(str(payload.email))
        if self.user_repository.get_by_email(db, normalized_email) is not None:
            raise EmailAlreadyRegisteredError("An account with this email already exists.")

        default_role = self.user_repository.get_platform_role_by_code(
            db,
            DEFAULT_USER_ROLE_CODE,
        )
        if default_role is None:
            raise DefaultRoleNotSeededError(
                "Default platform role is missing. Run the database seed script first."
            )

        password_hash = hash_password(payload.password)

        try:
            user = self.user_repository.create_user(
                db,
                email=normalized_email,
                password_hash=password_hash,
                full_name=payload.full_name,
                student_id=payload.student_id,
                platform_role_id=default_role.id,
            )
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise EmailAlreadyRegisteredError("An account with this email already exists.") from exc

        loaded_user = self.user_repository.get_by_id(db, user.id)
        if loaded_user is None:
            raise RuntimeError("Newly registered user could not be reloaded.")
        return loaded_user
