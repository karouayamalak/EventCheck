import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, get_optional_current_user
from app.db.session import get_db
from app.models.club_platform import (
    ClubLeadershipMember,
    ClubWebsiteConfig,
    EventLocation,
    EventMedia,
)
from app.models.enums import EventStatus
from app.models.events import Event
from app.models.identity import Club, User
from app.schemas.club_platform import (
    ClubLeadershipCreateRequest,
    ClubLeadershipResponse,
    ClubLeadershipUpdateRequest,
    ClubWebsiteDraftRequest,
    ClubWebsiteResponse,
    EventLocationResponse,
    EventLocationsReplaceRequest,
    EventMediaReplaceRequest,
    EventMediaResponse,
)
from app.services.authorization_service import AuthorizationError, AuthorizationService

router = APIRouter(tags=["Club Platform"])
auth_service = AuthorizationService()

_ROLE_TIER_RANK = {"PRESIDENT": 0, "MANAGER": 1, "BOARD": 2}


def _get_club_or_404(db: Session, club_id: uuid.UUID) -> Club:
    club = db.get(Club, club_id)
    if club is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Club not found.")
    return club


def _get_event_or_404(db: Session, event_id: uuid.UUID) -> Event:
    event = db.get(Event, event_id)
    if event is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found.")
    return event


def _can_manage_club(db: Session, user: User | None, club_id: uuid.UUID) -> bool:
    if user is None:
        return False
    try:
        auth_service.ensure_club_manager(db, user=user, club_id=club_id)
        return True
    except AuthorizationError:
        return False


def _ensure_club_manager(db: Session, user: User, club_id: uuid.UUID) -> None:
    try:
        auth_service.ensure_club_manager(db, user=user, club_id=club_id)
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


def _can_manage_event(db: Session, user: User | None, club_id: uuid.UUID | None) -> bool:
    if user is None:
        return False
    try:
        auth_service.ensure_event_manager(db, user=user, club_id=club_id)
        return True
    except AuthorizationError:
        return False


def _ensure_event_manager(db: Session, user: User, club_id: uuid.UUID | None) -> None:
    try:
        auth_service.ensure_event_manager(db, user=user, club_id=club_id)
    except AuthorizationError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc


def _serialize_website(
    club_id: uuid.UUID,
    config: ClubWebsiteConfig | None,
    *,
    include_draft: bool,
) -> ClubWebsiteResponse:
    if config is None:
        return ClubWebsiteResponse(
            club_id=club_id,
            template_key="minimal",
            cover_image_url=None,
            contact_email=None,
            social_links={},
            theme={},
            published_sections=[],
            draft_sections=[] if include_draft else None,
            published_at=None,
            updated_at=None,
        )
    return ClubWebsiteResponse(
        club_id=config.club_id,
        template_key=config.template_key,
        cover_image_url=config.cover_image_url,
        contact_email=config.contact_email,
        social_links=dict(config.social_links_json or {}),
        theme=dict(config.theme_json or {}),
        published_sections=list(config.published_sections_json or []),
        draft_sections=list(config.draft_sections_json or []) if include_draft else None,
        published_at=config.published_at,
        updated_at=config.updated_at,
    )


@router.get("/clubs/{club_id}/website", response_model=ClubWebsiteResponse)
def get_club_website(
    club_id: uuid.UUID,
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> ClubWebsiteResponse:
    _get_club_or_404(db, club_id)
    config = db.scalar(select(ClubWebsiteConfig).where(ClubWebsiteConfig.club_id == club_id))
    include_draft = _can_manage_club(db, current_user, club_id)
    return _serialize_website(club_id, config, include_draft=include_draft)


@router.put("/clubs/{club_id}/website/draft", response_model=ClubWebsiteResponse)
def save_club_website_draft(
    club_id: uuid.UUID,
    payload: ClubWebsiteDraftRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ClubWebsiteResponse:
    _get_club_or_404(db, club_id)
    _ensure_club_manager(db, current_user, club_id)

    config = db.scalar(select(ClubWebsiteConfig).where(ClubWebsiteConfig.club_id == club_id))
    if config is None:
        config = ClubWebsiteConfig(club_id=club_id)
        db.add(config)

    config.template_key = payload.template_key
    config.cover_image_url = payload.cover_image_url
    config.contact_email = payload.contact_email.strip() if payload.contact_email else None
    config.social_links_json = dict(payload.social_links)
    config.theme_json = dict(payload.theme)
    config.draft_sections_json = [s.model_dump() for s in payload.sections]
    config.updated_at = datetime.now(UTC)

    db.commit()
    db.refresh(config)
    return _serialize_website(club_id, config, include_draft=True)


@router.post("/clubs/{club_id}/website/publish", response_model=ClubWebsiteResponse)
def publish_club_website(
    club_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ClubWebsiteResponse:
    _get_club_or_404(db, club_id)
    _ensure_club_manager(db, current_user, club_id)

    config = db.scalar(select(ClubWebsiteConfig).where(ClubWebsiteConfig.club_id == club_id))
    if config is None:
        config = ClubWebsiteConfig(
            club_id=club_id, draft_sections_json=[], published_sections_json=[]
        )
        db.add(config)

    now = datetime.now(UTC)
    config.published_sections_json = list(config.draft_sections_json or [])
    config.published_at = now
    config.updated_at = now

    db.commit()
    db.refresh(config)
    return _serialize_website(club_id, config, include_draft=True)


@router.get("/clubs/{club_id}/leadership", response_model=list[ClubLeadershipResponse])
def list_club_leadership(
    club_id: uuid.UUID,
    include_inactive: bool = False,
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> list[ClubLeadershipResponse]:
    _get_club_or_404(db, club_id)
    show_inactive = include_inactive and _can_manage_club(db, current_user, club_id)
    stmt = select(ClubLeadershipMember).where(ClubLeadershipMember.club_id == club_id)
    if not show_inactive:
        stmt = stmt.where(ClubLeadershipMember.is_active.is_(True))
    members = list(db.scalars(stmt).all())
    members.sort(key=lambda m: (_ROLE_TIER_RANK.get(m.role_tier, 99), m.display_order, m.full_name))
    return [ClubLeadershipResponse.model_validate(m) for m in members]


@router.post(
    "/clubs/{club_id}/leadership",
    response_model=ClubLeadershipResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_club_leadership_member(
    club_id: uuid.UUID,
    payload: ClubLeadershipCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ClubLeadershipResponse:
    _get_club_or_404(db, club_id)
    _ensure_club_manager(db, current_user, club_id)

    member = ClubLeadershipMember(
        club_id=club_id,
        user_id=payload.user_id,
        full_name=payload.full_name.strip(),
        role_title=payload.role_title.strip(),
        role_tier=payload.role_tier,
        bio=payload.bio.strip() if payload.bio else None,
        photo_url=payload.photo_url,
        contact_email=payload.contact_email.strip() if payload.contact_email else None,
        display_order=payload.display_order,
        is_active=payload.is_active,
    )
    db.add(member)
    db.commit()
    db.refresh(member)
    return ClubLeadershipResponse.model_validate(member)


@router.patch(
    "/clubs/{club_id}/leadership/{member_id}",
    response_model=ClubLeadershipResponse,
)
def update_club_leadership_member(
    club_id: uuid.UUID,
    member_id: uuid.UUID,
    payload: ClubLeadershipUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ClubLeadershipResponse:
    _get_club_or_404(db, club_id)
    _ensure_club_manager(db, current_user, club_id)

    member = db.scalar(
        select(ClubLeadershipMember).where(
            ClubLeadershipMember.id == member_id,
            ClubLeadershipMember.club_id == club_id,
        )
    )
    if member is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Leadership member not found for this club.",
        )

    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        if isinstance(value, str) and field in ("full_name", "role_title", "bio", "contact_email"):
            value = value.strip() or None if field in ("bio", "contact_email") else value.strip()
        setattr(member, field, value)

    db.commit()
    db.refresh(member)
    return ClubLeadershipResponse.model_validate(member)


@router.delete(
    "/clubs/{club_id}/leadership/{member_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_club_leadership_member(
    club_id: uuid.UUID,
    member_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    _get_club_or_404(db, club_id)
    _ensure_club_manager(db, current_user, club_id)

    member = db.scalar(
        select(ClubLeadershipMember).where(
            ClubLeadershipMember.id == member_id,
            ClubLeadershipMember.club_id == club_id,
        )
    )
    if member is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Leadership member not found for this club.",
        )

    db.delete(member)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/events/{event_id}/locations", response_model=list[EventLocationResponse])
def list_event_locations(
    event_id: uuid.UUID,
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> list[EventLocationResponse]:
    event = _get_event_or_404(db, event_id)
    if event.status != EventStatus.PUBLISHED and not _can_manage_event(
        db, current_user, event.club_id
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Event is not published.")
    rows = list(
        db.scalars(
            select(EventLocation)
            .where(EventLocation.event_id == event_id)
            .order_by(EventLocation.display_order, EventLocation.name)
        ).all()
    )
    return [EventLocationResponse.model_validate(r) for r in rows]


@router.put("/events/{event_id}/locations", response_model=list[EventLocationResponse])
def replace_event_locations(
    event_id: uuid.UUID,
    payload: EventLocationsReplaceRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[EventLocationResponse]:
    event = _get_event_or_404(db, event_id)
    _ensure_event_manager(db, current_user, event.club_id)

    db.execute(delete(EventLocation).where(EventLocation.event_id == event_id))
    created: list[EventLocation] = []
    for idx, loc in enumerate(payload.locations):
        row = EventLocation(
            event_id=event_id,
            name=loc.name.strip(),
            address=loc.address.strip() if loc.address else None,
            map_url=loc.map_url,
            latitude=loc.latitude,
            longitude=loc.longitude,
            display_order=loc.display_order if loc.display_order else idx,
        )
        db.add(row)
        created.append(row)

    db.commit()
    for row in created:
        db.refresh(row)
    created.sort(key=lambda r: (r.display_order, r.name))
    return [EventLocationResponse.model_validate(r) for r in created]


@router.get("/events/{event_id}/media", response_model=list[EventMediaResponse])
def list_event_media(
    event_id: uuid.UUID,
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> list[EventMediaResponse]:
    event = _get_event_or_404(db, event_id)
    if event.status != EventStatus.PUBLISHED and not _can_manage_event(
        db, current_user, event.club_id
    ):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Event is not published.")
    rows = list(
        db.scalars(
            select(EventMedia)
            .where(EventMedia.event_id == event_id)
            .order_by(EventMedia.display_order)
        ).all()
    )
    return [EventMediaResponse.model_validate(r) for r in rows]


@router.put("/events/{event_id}/media", response_model=list[EventMediaResponse])
def replace_event_media(
    event_id: uuid.UUID,
    payload: EventMediaReplaceRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[EventMediaResponse]:
    event = _get_event_or_404(db, event_id)
    _ensure_event_manager(db, current_user, event.club_id)

    db.execute(delete(EventMedia).where(EventMedia.event_id == event_id))
    created: list[EventMedia] = []
    for idx, item in enumerate(payload.media):
        row = EventMedia(
            event_id=event_id,
            media_type=item.media_type,
            url=item.url,
            caption=item.caption.strip() if item.caption else None,
            display_order=item.display_order if item.display_order else idx,
        )
        db.add(row)
        created.append(row)

    db.commit()
    for row in created:
        db.refresh(row)
    created.sort(key=lambda r: r.display_order)
    return [EventMediaResponse.model_validate(r) for r in created]
