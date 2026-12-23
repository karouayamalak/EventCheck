from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.db.session import get_db
from app.models.identity import User
from app.repositories.user_repository import UserRepository
from app.schemas.auth import UserSearchResponse
from app.services.authorization_service import AuthorizationError, AuthorizationService

router = APIRouter(prefix="/users", tags=["Users"])
_user_repository = UserRepository()
_authorization_service = AuthorizationService()


@router.get(
    "/search",
    response_model=list[UserSearchResponse],
    status_code=status.HTTP_200_OK,
    summary="Search active users by email prefix for manager or organizer assignment",
)
def search_users_by_email(
    email: str = Query(..., min_length=3, max_length=255),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[UserSearchResponse]:
    """Search active users by email prefix (University Admin or active Club Manager only)."""
    cleaned = email.strip()
    if len(cleaned) < 3:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Email search query must contain at least 3 non-whitespace characters.",
        )

    try:
        _authorization_service.ensure_can_search_users(db, user=current_user)
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc

    if _authorization_service.is_university_admin(current_user):
        users = _user_repository.search_active_by_email_prefix(db, email_query=cleaned, limit=10)
    else:
        matched = _user_repository.get_by_email(db, cleaned)
        users = [matched] if matched is not None and matched.is_active else []
    return [UserSearchResponse.model_validate(user) for user in users]
