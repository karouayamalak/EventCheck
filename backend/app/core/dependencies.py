import uuid
from collections.abc import Callable

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.security import InvalidTokenError, decode_access_token
from app.db.session import get_db
from app.models.enums import PermissionCode
from app.models.identity import User
from app.repositories.user_repository import UserRepository
from app.services.authorization_service import AuthorizationError, AuthorizationService

bearer_scheme = HTTPBearer(auto_error=False)
_user_repository = UserRepository()
_authorization_service = AuthorizationService()


def _unauthorized_exception(detail: str = "Could not validate credentials.") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def _forbidden_exception(detail: str = "Insufficient permissions.") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=detail,
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Extract and validate a Bearer JWT and return the active authenticated User."""
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise _unauthorized_exception("Authentication credentials were not provided.")

    try:
        payload = decode_access_token(credentials.credentials)
        user_id = uuid.UUID(payload["sub"])
    except (InvalidTokenError, KeyError, ValueError) as exc:
        raise _unauthorized_exception() from exc

    user = _user_repository.get_by_id(db, user_id)
    if user is None or not user.is_active:
        raise _unauthorized_exception()

    return user


def get_optional_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User | None:
    """Return the authenticated User if a Bearer header is present, or None if anonymous."""
    if credentials is None:
        return None
    return get_current_user(credentials=credentials, db=db)


def require_university_admin(
    current_user: User = Depends(get_current_user),
) -> User:
    """Require the authenticated user to hold the UNIVERSITY_ADMIN platform role."""
    try:
        _authorization_service.ensure_university_admin(current_user)
    except AuthorizationError as exc:
        raise _forbidden_exception(str(exc)) from exc
    return current_user


def require_club_manager(
    club_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    """Require global admin or active MANAGER membership for the requested club_id."""
    try:
        _authorization_service.ensure_club_manager(db, user=current_user, club_id=club_id)
    except AuthorizationError as exc:
        raise _forbidden_exception(str(exc)) from exc
    return current_user


def require_event_permission(permission_code: PermissionCode) -> Callable[..., User]:
    """Build a FastAPI dependency enforcing an event-scoped OrganizerPermission."""

    def _dependency(
        event_id: uuid.UUID,
        current_user: User = Depends(get_current_user),
        db: Session = Depends(get_db),
    ) -> User:
        try:
            _authorization_service.ensure_event_organizer_permission(
                db,
                user=current_user,
                event_id=event_id,
                permission_code=permission_code,
            )
        except AuthorizationError as exc:
            raise _forbidden_exception(str(exc)) from exc
        return current_user

    return _dependency


def ensure_resource_owner(
    current_user: User,
    owner_user_id: uuid.UUID | None,
    *,
    allow_admin: bool = False,
) -> None:
    """Enforce resource ownership and raise HTTP 403 when the user is not the owner."""
    try:
        _authorization_service.ensure_resource_owner(
            user=current_user,
            owner_user_id=owner_user_id,
            allow_admin=allow_admin,
        )
    except AuthorizationError as exc:
        raise _forbidden_exception(str(exc)) from exc
