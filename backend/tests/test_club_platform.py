import uuid
from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

import app.models  # noqa: F401
from app.core.security import create_access_token, hash_password
from app.db.base import Base
from app.db.seed import DEFAULT_USER_ROLE_CODE, UNIVERSITY_ADMIN_ROLE_CODE, seed_initial_data
from app.db.session import get_db
from app.main import app
from app.models.enums import (
    CapacityType,
    ClubRole,
    ClubStatus,
    EventStatus,
    RegistrationStatus,
    RegistrationType,
)
from app.models.events import Event
from app.models.identity import Club, ClubMembership, PlatformRole, User


@pytest.fixture()
def platform_env(
    tmp_path: Path,
) -> Generator[tuple[TestClient, dict[str, uuid.UUID]], None, None]:
    """Isolated SQLite database with admin, club manager, outsider, club, and events."""
    db_file = tmp_path / "club_platform_test.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    testing_session = sessionmaker(bind=engine, autocommit=False, autoflush=False)

    db = testing_session()
    try:
        seed_initial_data(db)
        user_role = db.scalar(
            select(PlatformRole).where(PlatformRole.code == DEFAULT_USER_ROLE_CODE)
        )
        admin_role = db.scalar(
            select(PlatformRole).where(PlatformRole.code == UNIVERSITY_ADMIN_ROLE_CODE)
        )
        assert user_role is not None and admin_role is not None

        admin = User(
            platform_role_id=admin_role.id,
            email="admin@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Admin User",
        )
        manager = User(
            platform_role_id=user_role.id,
            email="manager@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Club Manager",
        )
        outsider = User(
            platform_role_id=user_role.id,
            email="outsider@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Outsider User",
        )
        db.add_all([admin, manager, outsider])
        db.flush()

        club = Club(
            name="Test Robotics",
            slug="test-robotics",
            description="Robotics club",
            status=ClubStatus.ACTIVE,
            created_by_id=admin.id,
        )
        db.add(club)
        db.flush()

        db.add(
            ClubMembership(
                club_id=club.id,
                user_id=manager.id,
                assigned_by_id=admin.id,
                role=ClubRole.MANAGER,
                is_active=True,
            )
        )

        now = datetime.now(UTC)
        ev_pub = Event(
            club_id=club.id,
            created_by_id=manager.id,
            title="Published Expo",
            description="Robotics Expo",
            venue_name="Main Hall",
            starts_at=now + timedelta(days=5),
            ends_at=now + timedelta(days=5, hours=3),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.UNLIMITED,
            registration_status=RegistrationStatus.OPEN,
        )
        ev_draft = Event(
            club_id=club.id,
            created_by_id=manager.id,
            title="Draft Meetup",
            description="Internal draft",
            venue_name="Room 2",
            starts_at=now + timedelta(days=10),
            ends_at=now + timedelta(days=10, hours=2),
            status=EventStatus.DRAFT,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.UNLIMITED,
            registration_status=RegistrationStatus.CLOSED,
        )
        db.add_all([ev_pub, ev_draft])
        db.commit()

        ids = {
            "admin": admin.id,
            "manager": manager.id,
            "outsider": outsider.id,
            "club": club.id,
            "ev_pub": ev_pub.id,
            "ev_draft": ev_draft.id,
        }
    finally:
        db.close()

    def override_get_db() -> Generator[Session, None, None]:
        session = testing_session()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as client:
            yield client, ids
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def _auth(user_id: uuid.UUID) -> dict[str, str]:
    token = create_access_token(str(user_id))
    return {"Authorization": f"Bearer {token}"}


def test_club_website_draft_publish_and_url_security(platform_env) -> None:
    client, ids = platform_env
    club_id = ids["club"]

    # Default unconfigured club returns minimal template with no draft leak to public
    res_pub = client.get(f"/api/v1/clubs/{club_id}/website")
    assert res_pub.status_code == 200
    body = res_pub.json()
    assert body["template_key"] == "minimal"
    assert body["published_sections"] == []
    assert body["draft_sections"] is None

    # Outsider cannot save draft
    res_forb = client.put(
        f"/api/v1/clubs/{club_id}/website/draft",
        headers=_auth(ids["outsider"]),
        json={"template_key": "default", "sections": []},
    )
    assert res_forb.status_code == 403

    # Unsafe URL rejected with 422
    res_bad = client.put(
        f"/api/v1/clubs/{club_id}/website/draft",
        headers=_auth(ids["manager"]),
        json={
            "template_key": "default",
            "cover_image_url": "javascript:alert(1)",
            "sections": [],
        },
    )
    assert res_bad.status_code == 422

    # Club manager saves draft
    res_draft = client.put(
        f"/api/v1/clubs/{club_id}/website/draft",
        headers=_auth(ids["manager"]),
        json={
            "template_key": "ldc",
            "cover_image_url": "https://example.com/cover.png",
            "social_links": {"instagram": "https://instagram.com/test"},
            "sections": [
                {
                    "id": "about-1",
                    "type": "ABOUT",
                    "title": "About Us",
                    "body": "We build autonomous robots.",
                    "visible": True,
                    "display_order": 0,
                }
            ],
        },
    )
    assert res_draft.status_code == 200
    assert len(res_draft.json()["draft_sections"]) == 1
    assert res_draft.json()["published_sections"] == []

    # Public still does NOT see draft before publish
    res_pub2 = client.get(f"/api/v1/clubs/{club_id}/website")
    assert res_pub2.json()["published_sections"] == []
    assert res_pub2.json()["draft_sections"] is None

    # Publish copies draft -> published
    res_pub_act = client.post(
        f"/api/v1/clubs/{club_id}/website/publish",
        headers=_auth(ids["manager"]),
    )
    assert res_pub_act.status_code == 200
    assert len(res_pub_act.json()["published_sections"]) == 1
    assert res_pub_act.json()["published_at"] is not None


def test_club_leadership_ordering_and_permissions(platform_env) -> None:
    client, ids = platform_env
    club_id = ids["club"]

    # Outsider cannot add member
    assert (
        client.post(
            f"/api/v1/clubs/{club_id}/leadership",
            headers=_auth(ids["outsider"]),
            json={"full_name": "Evil", "role_title": "Hacker", "role_tier": "PRESIDENT"},
        ).status_code
        == 403
    )

    m_mgr = client.post(
        f"/api/v1/clubs/{club_id}/leadership",
        headers=_auth(ids["manager"]),
        json={
            "full_name": "Bob Manager",
            "role_title": "Events Manager",
            "role_tier": "MANAGER",
            "display_order": 1,
        },
    )
    assert m_mgr.status_code == 201

    m_pres = client.post(
        f"/api/v1/clubs/{club_id}/leadership",
        headers=_auth(ids["manager"]),
        json={
            "full_name": "Alice President",
            "role_title": "President",
            "role_tier": "PRESIDENT",
            "bio": "Leading the club this year.",
            "photo_url": "https://example.com/alice.png",
            "display_order": 5,
        },
    )
    assert m_pres.status_code == 201

    # Public listing orders PRESIDENT before MANAGER regardless of display_order
    listed = client.get(f"/api/v1/clubs/{club_id}/leadership")
    assert listed.status_code == 200
    names = [m["full_name"] for m in listed.json()]
    assert names == ["Alice President", "Bob Manager"]

    # Update & delete
    upd = client.patch(
        f"/api/v1/clubs/{club_id}/leadership/{m_mgr.json()['id']}",
        headers=_auth(ids["manager"]),
        json={"role_title": "Vice President"},
    )
    assert upd.status_code == 200
    assert upd.json()["role_title"] == "Vice President"

    dele = client.delete(
        f"/api/v1/clubs/{club_id}/leadership/{m_mgr.json()['id']}",
        headers=_auth(ids["manager"]),
    )
    assert dele.status_code == 204
    assert len(client.get(f"/api/v1/clubs/{club_id}/leadership").json()) == 1


def test_multiple_event_locations_and_media(platform_env) -> None:
    client, ids = platform_env
    ev_pub = ids["ev_pub"]
    ev_draft = ids["ev_draft"]

    # Draft event locations hidden from public
    assert client.get(f"/api/v1/events/{ev_draft}/locations").status_code == 403

    # Manager replaces ordered multiple locations
    put_locs = client.put(
        f"/api/v1/events/{ev_pub}/locations",
        headers=_auth(ids["manager"]),
        json={
            "locations": [
                {
                    "name": "Workshop Room B",
                    "address": "Building 2, Floor 1",
                    "map_url": "https://maps.google.com/?q=Room+B",
                    "display_order": 1,
                },
                {
                    "name": "Main Auditorium",
                    "address": "ESTIN Campus",
                    "latitude": 36.6634,
                    "longitude": 4.9125,
                    "display_order": 0,
                },
            ]
        },
    )
    assert put_locs.status_code == 200
    locs = client.get(f"/api/v1/events/{ev_pub}/locations").json()
    assert [loc["name"] for loc in locs] == ["Main Auditorium", "Workshop Room B"]

    # Promotional media references
    put_media = client.put(
        f"/api/v1/events/{ev_pub}/media",
        headers=_auth(ids["manager"]),
        json={
            "media": [
                {
                    "media_type": "COVER",
                    "url": "https://example.com/banner.jpg",
                    "caption": "Main Banner",
                    "display_order": 0,
                },
                {
                    "media_type": "PROMO",
                    "url": "https://example.com/teaser.mp4",
                    "display_order": 1,
                },
            ]
        },
    )
    assert put_media.status_code == 200
    assert len(client.get(f"/api/v1/events/{ev_pub}/media").json()) == 2
