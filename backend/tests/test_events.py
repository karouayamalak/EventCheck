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
from app.models.ticketing import TicketCategory


@pytest.fixture()
def events_env(
    tmp_path: Path,
) -> Generator[tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]], None, None]:
    """Provide an isolated SQLite TestClient with seeded users and clubs."""
    db_file = tmp_path / "events_test.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    testing_session = sessionmaker(bind=engine, autocommit=False, autoflush=False)

    db = testing_session()
    try:
        seed_initial_data(db)
        admin_role = db.scalar(
            select(PlatformRole).where(PlatformRole.code == UNIVERSITY_ADMIN_ROLE_CODE)
        )
        user_role = db.scalar(
            select(PlatformRole).where(PlatformRole.code == DEFAULT_USER_ROLE_CODE)
        )
        assert admin_role is not None and user_role is not None

        admin = User(
            platform_role_id=admin_role.id,
            email="admin@estin.dz",
            password_hash=hash_password("AdminPass123!"),
            full_name="University Admin",
        )
        manager_a = User(
            platform_role_id=user_role.id,
            email="manager.a@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Manager Alpha",
        )
        manager_b = User(
            platform_role_id=user_role.id,
            email="manager.b@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Manager Beta",
        )
        participant = User(
            platform_role_id=user_role.id,
            email="participant@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Participant",
        )
        db.add_all([admin, manager_a, manager_b, participant])
        db.flush()

        club_a = Club(
            name="Alpha Club",
            slug="alpha-club",
            description="Active alpha club.",
            status=ClubStatus.ACTIVE,
            created_by_id=admin.id,
        )
        club_b = Club(
            name="Beta Club",
            slug="beta-club",
            description="Active beta club.",
            status=ClubStatus.ACTIVE,
            created_by_id=admin.id,
        )
        club_pending = Club(
            name="Pending Club",
            slug="pending-club",
            description="Not yet active.",
            status=ClubStatus.PENDING,
            created_by_id=admin.id,
        )
        db.add_all([club_a, club_b, club_pending])
        db.flush()

        db.add_all(
            [
                ClubMembership(
                    club_id=club_a.id,
                    user_id=manager_a.id,
                    assigned_by_id=admin.id,
                    role=ClubRole.MANAGER,
                    is_active=True,
                ),
                ClubMembership(
                    club_id=club_b.id,
                    user_id=manager_b.id,
                    assigned_by_id=admin.id,
                    role=ClubRole.MANAGER,
                    is_active=True,
                ),
                ClubMembership(
                    club_id=club_pending.id,
                    user_id=manager_a.id,
                    assigned_by_id=admin.id,
                    role=ClubRole.MANAGER,
                    is_active=True,
                ),
            ]
        )
        db.commit()

        ids = {
            "admin": admin.id,
            "manager_a": manager_a.id,
            "manager_b": manager_b.id,
            "participant": participant.id,
            "club_a": club_a.id,
            "club_b": club_b.id,
            "club_pending": club_pending.id,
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
            yield client, testing_session, ids
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def _auth(user_id: uuid.UUID) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(subject=str(user_id))}"}


def _base_event_payload(
    *,
    title: str = "AI Conference 2026",
    registration_type: str = "INDIVIDUAL",
    capacity_type: str = "LIMITED",
    capacity: int | None = 100,
    minimum_team_size: int | None = None,
    maximum_team_size: int | None = None,
    days_ahead: int = 5,
    deadline_hours_before: int | None = 2,
) -> dict[str, object]:
    start = datetime.now(UTC) + timedelta(days=days_ahead)
    end = start + timedelta(hours=4)
    payload: dict[str, object] = {
        "title": title,
        "description": "University software engineering conference.",
        "venue_name": "Main Auditorium",
        "is_outdoor": False,
        "starts_at": start.isoformat(),
        "ends_at": end.isoformat(),
        "registration_type": registration_type,
        "capacity_type": capacity_type,
    }
    if capacity is not None:
        payload["capacity"] = capacity
    if minimum_team_size is not None:
        payload["minimum_team_size"] = minimum_team_size
    if maximum_team_size is not None:
        payload["maximum_team_size"] = maximum_team_size
    if deadline_hours_before is not None:
        payload["registration_deadline"] = (
            start - timedelta(hours=deadline_hours_before)
        ).isoformat()
    return payload


def test_event_creation_roles_inactive_club_and_validation(
    events_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Admin and owning manager create events; unauthorized/inactive/invalid fail."""
    client, _sf, ids = events_env
    payload = _base_event_payload()

    # Unauthenticated -> 401; other manager & participant -> 403
    assert client.post(f"/api/v1/clubs/{ids['club_a']}/events", json=payload).status_code == 401
    assert (
        client.post(
            f"/api/v1/clubs/{ids['club_a']}/events",
            json=payload,
            headers=_auth(ids["manager_b"]),
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/clubs/{ids['club_a']}/events",
            json=payload,
            headers=_auth(ids["participant"]),
        ).status_code
        == 403
    )

    # Inactive club cannot host new events -> 409
    assert (
        client.post(
            f"/api/v1/clubs/{ids['club_pending']}/events",
            json=payload,
            headers=_auth(ids["manager_a"]),
        ).status_code
        == 409
    )

    # Invalid dates (ends_at <= starts_at) -> 422
    bad_dates = _base_event_payload()
    bad_dates["ends_at"] = bad_dates["starts_at"]
    assert (
        client.post(
            f"/api/v1/clubs/{ids['club_a']}/events",
            json=bad_dates,
            headers=_auth(ids["manager_a"]),
        ).status_code
        == 422
    )

    # Registration deadline after starts_at -> 422
    bad_deadline = _base_event_payload(deadline_hours_before=-2)
    assert (
        client.post(
            f"/api/v1/clubs/{ids['club_a']}/events",
            json=bad_deadline,
            headers=_auth(ids["manager_a"]),
        ).status_code
        == 422
    )

    # LIMITED without capacity -> 422; UNLIMITED with capacity -> 422
    assert (
        client.post(
            f"/api/v1/clubs/{ids['club_a']}/events",
            json=_base_event_payload(capacity_type="LIMITED", capacity=None),
            headers=_auth(ids["manager_a"]),
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/v1/clubs/{ids['club_a']}/events",
            json=_base_event_payload(capacity_type="UNLIMITED", capacity=50),
            headers=_auth(ids["manager_a"]),
        ).status_code
        == 422
    )

    # INDIVIDUAL event succeeds with NO auto-created categories
    ind = client.post(
        f"/api/v1/clubs/{ids['club_a']}/events",
        json=payload,
        headers=_auth(ids["manager_a"]),
    )
    assert ind.status_code == 201
    assert ind.json()["status"] == EventStatus.DRAFT.value
    assert ind.json()["registration_status"] == RegistrationStatus.CLOSED.value
    assert ind.json()["categories"] == []

    # TEAM event created by admin automatically gets a Standard category
    team_resp = client.post(
        f"/api/v1/clubs/{ids['club_b']}/events",
        json=_base_event_payload(
            title="Hackathon 2026",
            registration_type="TEAM",
            capacity_type="LIMITED",
            capacity=40,
            minimum_team_size=2,
            maximum_team_size=4,
        ),
        headers=_auth(ids["admin"]),
    )
    assert team_resp.status_code == 201
    cats = team_resp.json()["categories"]
    assert len(cats) == 1
    assert cats[0]["name"] == "Standard"
    assert cats[0]["quota"] == 40
    assert cats[0]["is_active"] is True


def test_event_visibility_and_cross_club_isolation(
    events_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Public sees only PUBLISHED events; DRAFT/CANCELLED/COMPLETED are scoped to owner/admin."""
    client, testing_session, ids = events_env

    # Create draft event under club_a
    draft_resp = client.post(
        f"/api/v1/clubs/{ids['club_a']}/events",
        json=_base_event_payload(title="Draft Event"),
        headers=_auth(ids["manager_a"]),
    )
    assert draft_resp.status_code == 201
    draft_id = draft_resp.json()["id"]

    # Create and publish event under club_a
    pub_resp = client.post(
        f"/api/v1/clubs/{ids['club_a']}/events",
        json=_base_event_payload(title="Published Event"),
        headers=_auth(ids["manager_a"]),
    )
    pub_id = pub_resp.json()["id"]
    cat_resp = client.post(
        f"/api/v1/events/{pub_id}/categories",
        json={"name": "Student", "quota": 50},
        headers=_auth(ids["manager_a"]),
    )
    assert cat_resp.status_code == 201
    assert (
        client.post(
            f"/api/v1/events/{pub_id}/publish",
            headers=_auth(ids["manager_a"]),
        ).status_code
        == 200
    )

    # Mark a third event COMPLETED directly in DB
    comp_resp = client.post(
        f"/api/v1/clubs/{ids['club_a']}/events",
        json=_base_event_payload(title="Completed Event"),
        headers=_auth(ids["manager_a"]),
    )
    comp_id = comp_resp.json()["id"]
    db = testing_session()
    try:
        ev = db.get(Event, uuid.UUID(comp_id))
        assert ev is not None
        ev.status = EventStatus.COMPLETED
        db.commit()
    finally:
        db.close()

    # Public list shows only PUBLISHED
    public_list = client.get("/api/v1/events")
    assert public_list.status_code == 200
    assert [e["title"] for e in public_list.json()] == ["Published Event"]

    # Public cannot filter DRAFT or view DRAFT/COMPLETED detail
    assert client.get("/api/v1/events?status=DRAFT").status_code == 403
    assert client.get(f"/api/v1/events/{draft_id}").status_code == 403
    assert client.get(f"/api/v1/events/{comp_id}").status_code == 403
    assert client.get(f"/api/v1/events/{pub_id}").status_code == 200

    # Cross-club manager cannot view club_a DRAFT or list its DRAFT events
    assert (
        client.get(
            f"/api/v1/events/{draft_id}",
            headers=_auth(ids["manager_b"]),
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/v1/events?club_id={ids['club_a']}&status=DRAFT",
            headers=_auth(ids["manager_b"]),
        ).status_code
        == 403
    )

    # Owning manager & admin can access DRAFT and COMPLETED
    assert (
        client.get(
            f"/api/v1/events/{draft_id}",
            headers=_auth(ids["manager_a"]),
        ).status_code
        == 200
    )
    owner_drafts = client.get(
        f"/api/v1/events?club_id={ids['club_a']}&status=DRAFT",
        headers=_auth(ids["manager_a"]),
    )
    assert owner_drafts.status_code == 200
    assert [e["title"] for e in owner_drafts.json()] == ["Draft Event"]
    assert (
        client.get(
            f"/api/v1/events/{comp_id}",
            headers=_auth(ids["admin"]),
        ).status_code
        == 200
    )


def test_event_lifecycle_publish_cancel_and_update_rules(
    events_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Enforce category requirement before publish, cancellation rules, and update invariants."""
    client, testing_session, ids = events_env

    ev = client.post(
        f"/api/v1/clubs/{ids['club_a']}/events",
        json=_base_event_payload(capacity=50),
        headers=_auth(ids["manager_a"]),
    ).json()
    ev_id = ev["id"]

    # Publishing with 0 active categories -> 409
    assert (
        client.post(f"/api/v1/events/{ev_id}/publish", headers=_auth(ids["manager_a"])).status_code
        == 409
    )

    # Cannot change registration_type via PATCH (extra="forbid" -> 422)
    assert (
        client.patch(
            f"/api/v1/events/{ev_id}",
            json={"registration_type": "TEAM"},
            headers=_auth(ids["manager_a"]),
        ).status_code
        == 422
    )

    # Add category with quota 30, then try reducing event capacity to 20 -> 409
    cat_resp = client.post(
        f"/api/v1/events/{ev_id}/categories",
        json={"name": "Standard", "quota": 30},
        headers=_auth(ids["manager_a"]),
    )
    assert cat_resp.status_code == 201
    assert (
        client.patch(
            f"/api/v1/events/{ev_id}",
            json={"capacity": 20},
            headers=_auth(ids["manager_a"]),
        ).status_code
        == 409
    )

    # Simulate 25 reserved seats in DB; reducing capacity to 20 -> 409
    db = testing_session()
    try:
        ev_row = db.get(Event, uuid.UUID(ev_id))
        assert ev_row is not None
        ev_row.reserved_seats = 25
        db.commit()
    finally:
        db.close()

    assert (
        client.patch(
            f"/api/v1/events/{ev_id}",
            json={"capacity": 20},
            headers=_auth(ids["manager_a"]),
        ).status_code
        == 409
    )

    # Publish succeeds now
    pub = client.post(
        f"/api/v1/events/{ev_id}/publish",
        headers=_auth(ids["manager_a"]),
    )
    assert pub.status_code == 200
    assert pub.json()["status"] == EventStatus.PUBLISHED.value
    assert pub.json()["registration_status"] == RegistrationStatus.OPEN.value

    # Re-publishing a PUBLISHED event -> 409
    assert (
        client.post(f"/api/v1/events/{ev_id}/publish", headers=_auth(ids["manager_a"])).status_code
        == 409
    )

    # Cancel event closes registration
    cancel = client.post(
        f"/api/v1/events/{ev_id}/cancel",
        headers=_auth(ids["manager_a"]),
    )
    assert cancel.status_code == 200
    assert cancel.json()["status"] == EventStatus.CANCELLED.value
    assert cancel.json()["registration_status"] == RegistrationStatus.CLOSED.value

    # Cancelling again -> 409; reopening registration on cancelled event -> 409
    assert (
        client.post(f"/api/v1/events/{ev_id}/cancel", headers=_auth(ids["manager_a"])).status_code
        == 409
    )
    assert (
        client.patch(
            f"/api/v1/events/{ev_id}",
            json={"registration_status": "OPEN"},
            headers=_auth(ids["manager_a"]),
        ).status_code
        == 409
    )


def test_ticket_category_rules_and_team_standard_protection(
    events_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Enforce CI uniqueness, quota bounds, active-category guard, and TEAM Standard lock."""
    client, testing_session, ids = events_env

    # INDIVIDUAL event with capacity 50
    ev1 = client.post(
        f"/api/v1/clubs/{ids['club_a']}/events",
        json=_base_event_payload(title="Workshop", capacity=50),
        headers=_auth(ids["manager_a"]),
    ).json()
    ev1_id = ev1["id"]

    # Create finite & unlimited categories
    c1 = client.post(
        f"/api/v1/events/{ev1_id}/categories",
        json={"name": "Student", "quota": 30},
        headers=_auth(ids["manager_a"]),
    )
    assert c1.status_code == 201
    c1_id = c1.json()["id"]

    # Case-insensitive duplicate -> 409
    assert (
        client.post(
            f"/api/v1/events/{ev1_id}/categories",
            json={"name": "student", "quota": 10},
            headers=_auth(ids["manager_a"]),
        ).status_code
        == 409
    )

    # Sum exceeding event capacity (30 + 25 > 50) -> 409
    assert (
        client.post(
            f"/api/v1/events/{ev1_id}/categories",
            json={"name": "Staff", "quota": 25},
            headers=_auth(ids["manager_a"]),
        ).status_code
        == 409
    )

    # Invalid quota <= 0 -> 422
    assert (
        client.post(
            f"/api/v1/events/{ev1_id}/categories",
            json={"name": "Zero", "quota": 0},
            headers=_auth(ids["manager_a"]),
        ).status_code
        == 422
    )

    # Cannot reduce quota below reserved_count
    db = testing_session()
    try:
        cat_row = db.get(TicketCategory, uuid.UUID(c1_id))
        assert cat_row is not None
        cat_row.reserved_count = 15
        db.commit()
    finally:
        db.close()

    assert (
        client.patch(
            f"/api/v1/events/{ev1_id}/categories/{c1_id}",
            json={"quota": 10},
            headers=_auth(ids["manager_a"]),
        ).status_code
        == 409
    )

    # Publish ev1, then verify last active category cannot be deactivated while OPEN
    assert (
        client.post(f"/api/v1/events/{ev1_id}/publish", headers=_auth(ids["manager_a"])).status_code
        == 200
    )
    assert (
        client.patch(
            f"/api/v1/events/{ev1_id}/categories/{c1_id}",
            json={"is_active": False},
            headers=_auth(ids["manager_a"]),
        ).status_code
        == 409
    )

    # Cross-event category/event mismatch -> 404
    team_ev = client.post(
        f"/api/v1/clubs/{ids['club_a']}/events",
        json=_base_event_payload(
            title="Hackathon",
            registration_type=RegistrationType.TEAM.value,
            capacity_type=CapacityType.LIMITED.value,
            capacity=40,
            minimum_team_size=2,
            maximum_team_size=4,
        ),
        headers=_auth(ids["manager_a"]),
    ).json()
    team_ev_id = team_ev["id"]
    std_cat_id = team_ev["categories"][0]["id"]

    assert (
        client.patch(
            f"/api/v1/events/{ev1_id}/categories/{std_cat_id}",
            json={"quota": 20},
            headers=_auth(ids["manager_a"]),
        ).status_code
        == 404
    )

    # TEAM event's dedicated Standard category cannot be renamed or deactivated
    assert (
        client.patch(
            f"/api/v1/events/{team_ev_id}/categories/{std_cat_id}",
            json={"name": "General"},
            headers=_auth(ids["manager_a"]),
        ).status_code
        == 409
    )
    assert (
        client.patch(
            f"/api/v1/events/{team_ev_id}/categories/{std_cat_id}",
            json={"is_active": False},
            headers=_auth(ids["manager_a"]),
        ).status_code
        == 409
    )

    # Unlimited category allowed inside LIMITED event
    unlim = client.post(
        f"/api/v1/events/{ev1_id}/categories",
        json={"name": "VIP", "quota": None},
        headers=_auth(ids["manager_a"]),
    )
    assert unlim.status_code == 201
    assert unlim.json()["quota"] is None

    # List categories visible publicly once published
    listed = client.get(f"/api/v1/events/{ev1_id}/categories")
    assert listed.status_code == 200
    assert {c["name"] for c in listed.json()} == {"Student", "VIP"}
