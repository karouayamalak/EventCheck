from fastapi import APIRouter

from app.core.config import settings

router = APIRouter(tags=["Health"])


@router.get("/health", summary="Health Check")
def health_check() -> dict[str, str]:
    """Return basic application liveness status without querying the database."""
    return {
        "status": "ok",
        "app": settings.app_name,
    }
