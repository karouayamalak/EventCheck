from fastapi import APIRouter

from app.api.routes.attendance import router as attendance_router
from app.api.routes.auth import router as auth_router
from app.api.routes.club_platform import router as club_platform_router
from app.api.routes.clubs import router as clubs_router
from app.api.routes.events import router as events_router
from app.api.routes.forms import router as forms_router
from app.api.routes.health import router as health_router
from app.api.routes.notifications import router as notifications_router
from app.api.routes.organizers import router as organizers_router
from app.api.routes.teams import router as teams_router
from app.api.routes.tickets import router as tickets_router
from app.api.routes.users import router as users_router
from app.core.config import settings

api_router = APIRouter()
api_router.include_router(health_router)
api_router.include_router(auth_router, prefix=settings.api_v1_prefix)
api_router.include_router(clubs_router, prefix=settings.api_v1_prefix)
api_router.include_router(club_platform_router, prefix=settings.api_v1_prefix)
api_router.include_router(events_router, prefix=settings.api_v1_prefix)
api_router.include_router(tickets_router, prefix=settings.api_v1_prefix)
api_router.include_router(teams_router, prefix=settings.api_v1_prefix)
api_router.include_router(organizers_router, prefix=settings.api_v1_prefix)
api_router.include_router(attendance_router, prefix=settings.api_v1_prefix)
api_router.include_router(forms_router, prefix=settings.api_v1_prefix)
api_router.include_router(notifications_router, prefix=settings.api_v1_prefix)
api_router.include_router(users_router, prefix=settings.api_v1_prefix)
