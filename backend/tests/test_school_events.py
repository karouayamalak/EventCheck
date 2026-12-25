import uuid
from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.exc import IntegrityError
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
    EventScope,
    EventStatus,
    PermissionCode,
    RegistrationStatus,
    RegistrationType,
)
from app.models.events import Event
from app.models.identity import Club, ClubMembership, PlatformRole, User


def _auth(user_id: uuid.UUID) -> dict[str, str]:
    token = create_access_token(subject=str(user_id))
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def school_env(
    tmp_path: Path,
) -> Generator[tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]], None, None]:
    """Isolated SQLite database with admin, club manager, participant, and an ACTIVE club."""
    db_file = tmp_path / "school_events_test.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    testing_session = sessionmaker(bind=engine, autocommit=False, autoflush=False)

    db = testing_session()
    try:
        seed_initial_data(db)
        user_role = db.scalar(select(PlatformRole).where(PlatformRole.code == DEFAULT_USER_ROLE_CODE))
        admin_role = db.scalar(
            select(PlatformRole).where(PlatformRole.code == UNIVERSITY_ADMIN_ROLE_CODE)
        )
        assert user_role is not None and admin_role is not None

        admin = User(
            platform_role_id=admin_role.id,
            email="admin@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="ESTIN Admin",
        )
        manager = User(
            platform_role_id=user_role.id,
            email="manager@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Club Manager",
        )
        student = User(
            platform_role_id=user_role.id,
            email="student@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Student Participant",
        )
        db.add_all([admin, manager, student])
        db.flush()

        club = Club(
            name="Test Club",
            slug="test-club",
            description="Active student club",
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
        db.commit()
        ids = {
            "admin": admin.id,
            "manager": manager.id,
            "student": student.id,
            "club": club.id,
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
        engine.dispose()


def _event_payload(title: str = "ESTIN Official Opening") -> dict[str, object]:
    now = datetime.now(UTC)
    return {
        "title": title,
        "description": "Official university-wide ceremony hosted by ESTIN administration.",
        "venue_name": "Main Auditorium",
        "is_outdoor": False,
        "starts_at": (now + timedelta(days=5)).isoformat(),
        "ends_at": (now + timedelta(days=5, hours=3)).isoformat(),
        "registration_type": RegistrationType.INDIVIDUAL.value,
        "capacity_type": CapacityType.LIMITED.value,
        "capacity": 100,
    }


def test_db_check_constraint_enforces_scope_club_consistency(
    school_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """SQLite CHECK constraint rejects SCHOOL with club_id or CLUB without club_id."""
    _, testing_session, ids = school_env
    now = datetime.now(UTC)

    with testing_session() as db:
        db.add(
            Event(
                scope=EventScope.SCHOOL,
                club_id=ids["club"],
                created_by_id=ids["admin"],
                title="Invalid School Event",
                description="Must fail check constraint",
                venue_name="Hall",
                starts_at=now + timedelta(days=1),
                ends_at=now + timedelta(days=2),
                registration_type=RegistrationType.INDIVIDUAL,
                capacity_type=CapacityType.UNLIMITED,
            )
        )
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()

        db.add(
            Event(
                scope=EventScope.CLUB,
                club_id=None,
                created_by_id=ids["manager"],
                title="Invalid Club Event",
                description="Must fail check constraint",
                venue_name="Hall",
                starts_at=now + timedelta(days=1),
                ends_at=now + timedelta(days=2),
                registration_type=RegistrationType.INDIVIDUAL,
                capacity_type=CapacityType.UNLIMITED,
            )
        )
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()


def test_admin_creates_school_event_and_club_manager_is_blocked(
    school_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Only UNIVERSITY_ADMIN can create, modify, publish, unpublish, or configure SCHOOL events."""
    client, _, ids = school_env

    # Club manager and student cannot create a SCHOOL event
    assert (
        client.post(
            "/api/v1/school/events",
            json=_event_payload(),
            headers=_auth(ids["manager"]),
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/school/events",
            json=_event_payload(),
            headers=_auth(ids["student"]),
        ).status_code
        == 403
    )

    # Admin creates a SCHOOL event with club_id = None
    res = client.post(
        "/api/v1/school/events",
        json=_event_payload(),
        headers=_auth(ids["admin"]),
    )
    assert res.status_code == 201
    event = res.json()
    event_id = event["id"]
    assert event["scope"] == "SCHOOL"
    assert event["club_id"] is None
    assert event["status"] == "DRAFT"

    # Club manager cannot inspect draft, list non-published SCHOOL, edit, publish, add category,
    # assign organizer, or update locations/media on the SCHOOL event
    assert client.get(f"/api/v1/events/{event_id}", headers=_auth(ids["manager"])).status_code == 403
    assert (
        client.get(
            "/api/v1/events?scope=SCHOOL&status=DRAFT",
            headers=_auth(ids["manager"]),
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/events/{event_id}",
            json={"title": "Hacked Title"},
            headers=_auth(ids["manager"]),
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/events/{event_id}/publish",
            json={"open_registration": True},
            headers=_auth(ids["manager"]),
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/events/{event_id}/categories",
            json={"name": "General", "quota": 50},
            headers=_auth(ids["manager"]),
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/events/{event_id}/organizers",
            json={
                "user_id": str(ids["student"]),
                "permissions": [PermissionCode.SCAN_TICKETS.value],
            },
            headers=_auth(ids["manager"]),
        ).status_code
        == 403
    )
    assert (
        client.put(
            f"/api/v1/events/{event_id}/locations",
            json={"locations": [{"name": "Hijacked Hall", "display_order": 0}]},
            headers=_auth(ids["manager"]),
        ).status_code
        == 403
    )


def test_scope_filtering_and_safe_unpublish_preserves_tickets(
    school_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Public discovery returns both scopes; unpublish hides event & preserves QR tickets."""
    client, _, ids = school_env

    # Admin creates & publishes a SCHOOL event
    school_ev = client.post(
        "/api/v1/school/events",
        json=_event_payload("ESTIN Open Day"),
        headers=_auth(ids["admin"]),
    ).json()
    school_id = school_ev["id"]
    cat_res = client.post(
        f"/api/v1/events/{school_id}/categories",
        json={"name": "General Admission", "quota": 50, "is_active": True},
        headers=_auth(ids["admin"]),
    )
    assert cat_res.status_code == 201
    cat_id = cat_res.json()["id"]

    pub_res = client.post(
        f"/api/v1/events/{school_id}/publish",
        json={"open_registration": True},
        headers=_auth(ids["admin"]),
    )
    assert pub_res.status_code == 200
    assert pub_res.json()["status"] == "PUBLISHED"
    assert pub_res.json()["registration_status"] == "OPEN"

    # Club manager creates & publishes a CLUB event
    club_ev = client.post(
        f"/api/v1/clubs/{ids['club']}/events",
        json=_event_payload("Club Workshop"),
        headers=_auth(ids["manager"]),
    ).json()
    club_ev_id = club_ev["id"]
    assert club_ev["scope"] == "CLUB"
    assert club_ev["club_id"] == str(ids["club"])
    assert (
        client.post(
            f"/api/v1/events/{club_ev_id}/categories",
            json={"name": "Standard", "quota": 40, "is_active": True},
            headers=_auth(ids["manager"]),
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/v1/events/{club_ev_id}/publish",
            json={"open_registration": True},
            headers=_auth(ids["manager"]),
        ).status_code
        == 200
    )

    # Public discovery returns both scopes and filters accurately
    all_pub = client.get("/api/v1/events").json()
    assert {e["id"] for e in all_pub} == {school_id, club_ev_id}

    only_school = client.get("/api/v1/events?scope=SCHOOL").json()
    assert [e["id"] for e in only_school] == [school_id]

    only_club = client.get("/api/v1/events?scope=CLUB").json()
    assert [e["id"] for e in only_club] == [club_ev_id]

    # Student reserves a QR ticket for the SCHOOL event
    ticket_res = client.post(
        f"/api/v1/events/{school_id}/tickets",
        json={"category_id": cat_id},
        headers=_auth(ids["student"]),
    )
    assert ticket_res.status_code == 201
    ticket = ticket_res.json()
    assert ticket["qr_token"]
    assert ticket["status"] == "VALID"

    # Club manager cannot unpublish SCHOOL event
    assert (
        client.post(
            f"/api/v1/events/{school_id}/unpublish",
            headers=_auth(ids["manager"]),
        ).status_code
        == 403
    )

    # Admin safely unpublishes SCHOOL event
    unpub_res = client.post(
        f"/api/v1/events/{school_id}/unpublish",
        headers=_auth(ids["admin"]),
    )
    assert unpub_res.status_code == 200
    assert unpub_res.json()["status"] == "DRAFT"
    assert unpub_res.json()["registration_status"] == "CLOSED"

    # Hidden from public discovery
    pub_after = client.get("/api/v1/events").json()
    assert [e["id"] for e in pub_after] == [club_ev_id]

    # Existing QR ticket is preserved in participant's tickets
    my_tickets = client.get("/api/v1/tickets/me", headers=_auth(ids["student"])).json()
    assert len(my_tickets) == 1
    assert my_tickets[0]["id"] == ticket["id"]
    assert my_tickets[0]["qr_token"] == ticket["qr_token"]
    assert my_tickets[0]["status"] == "VALID"

    # Admin can still inspect draft event and its reserved seat count
    admin_draft = client.get(f"/api/v1/events/{school_id}", headers=_auth(ids["admin"])).json()
    assert admin_draft["status"] == "DRAFT"
    assert admin_draft["reserved_seats"] == 1
