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
    PermissionCode,
    RegistrationStatus,
    RegistrationType,
)
from app.models.events import Event, EventOrganizer, OrganizerPermission, Permission
from app.models.identity import Club, ClubMembership, PlatformRole, User


@pytest.fixture()
def scope_env(
    tmp_path: Path,
) -> Generator[tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]], None, None]:
    """Provide an isolated SQLite TestClient with clubs, events, organizers, and users."""
    db_file = tmp_path / "scope_discovery_test.db"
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
            password_hash=hash_password("Pass1234!"),
            full_name="University Admin",
        )
        manager_a = User(
            platform_role_id=user_role.id,
            email="manager.a@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Manager Alpha",
            student_id="STD-1001",
        )
        member_a = User(
            platform_role_id=user_role.id,
            email="member.a@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Club Member",
        )
        inactive_mgr = User(
            platform_role_id=user_role.id,
            email="inactive.mgr@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Inactive Manager",
        )
        organizer_user = User(
            platform_role_id=user_role.id,
            email="organizer.one@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Organizer One",
            student_id="STD-2002",
        )
        participant = User(
            platform_role_id=user_role.id,
            email="participant@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Plain Participant",
        )
        inactive_user = User(
            platform_role_id=user_role.id,
            email="inactive.target@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Inactive Target",
            is_active=False,
        )
        db.add_all(
            [
                admin,
                manager_a,
                member_a,
                inactive_mgr,
                organizer_user,
                participant,
                inactive_user,
            ]
        )
        db.flush()

        club_a = Club(
            name="Alpha Tech Club",
            slug="alpha-tech",
            description="Alpha club description.",
            status=ClubStatus.ACTIVE,
            created_by_id=admin.id,
        )
        club_b = Club(
            name="Beta Robotics Club",
            slug="beta-robotics",
            description="Beta club description.",
            status=ClubStatus.PENDING,
            created_by_id=admin.id,
        )
        db.add_all([club_a, club_b])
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
                    club_id=club_a.id,
                    user_id=member_a.id,
                    assigned_by_id=admin.id,
                    role=ClubRole.MEMBER,
                    is_active=True,
                ),
                ClubMembership(
                    club_id=club_b.id,
                    user_id=inactive_mgr.id,
                    assigned_by_id=admin.id,
                    role=ClubRole.MANAGER,
                    is_active=False,
                ),
            ]
        )

        now = datetime.now(UTC)
        event_a = Event(
            club_id=club_a.id,
            created_by_id=manager_a.id,
            title="Alpha Hackathon",
            description="Annual coding event.",
            venue_name="Amphi 1",
            is_outdoor=False,
            starts_at=now + timedelta(days=5),
            ends_at=now + timedelta(days=6),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.LIMITED,
            capacity=100,
            reserved_seats=0,
            registration_status=RegistrationStatus.OPEN,
        )
        event_b = Event(
            club_id=club_b.id,
            created_by_id=admin.id,
            title="Beta Workshop",
            description="Robotics workshop.",
            venue_name="Lab 2",
            is_outdoor=False,
            starts_at=now + timedelta(days=10),
            ends_at=now + timedelta(days=11),
            status=EventStatus.DRAFT,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.UNLIMITED,
            capacity=None,
            reserved_seats=0,
            registration_status=RegistrationStatus.CLOSED,
        )
        db.add_all([event_a, event_b])
        db.flush()

        scan_perm = db.scalar(
            select(Permission).where(Permission.code == PermissionCode.SCAN_TICKETS)
        )
        view_att_perm = db.scalar(
            select(Permission).where(Permission.code == PermissionCode.VIEW_ATTENDANCE)
        )
        assert scan_perm is not None and view_att_perm is not None

        active_org = EventOrganizer(
            event_id=event_a.id,
            user_id=organizer_user.id,
            assigned_by_id=manager_a.id,
            is_active=True,
        )
        inactive_org = EventOrganizer(
            event_id=event_b.id,
            user_id=organizer_user.id,
            assigned_by_id=admin.id,
            is_active=False,
        )
        db.add_all([active_org, inactive_org])
        db.flush()

        db.add(
            OrganizerPermission(
                event_organizer_id=active_org.id,
                permission_id=scan_perm.id,
            )
        )
        db.add(
            OrganizerPermission(
                event_organizer_id=inactive_org.id,
                permission_id=view_att_perm.id,
            )
        )
        db.commit()

        ids = {
            "admin": admin.id,
            "manager_a": manager_a.id,
            "member_a": member_a.id,
            "inactive_mgr": inactive_mgr.id,
            "organizer_user": organizer_user.id,
            "participant": participant.id,
            "inactive_user": inactive_user.id,
            "club_a": club_a.id,
            "club_b": club_b.id,
            "event_a": event_a.id,
            "event_b": event_b.id,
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
    with TestClient(app) as client:
        yield client, testing_session, ids
    app.dependency_overrides.clear()


def _auth(user_id: uuid.UUID) -> dict[str, str]:
    token = create_access_token(subject=str(user_id))
    return {"Authorization": f"Bearer {token}"}


def test_clubs_me_requires_auth(scope_env) -> None:
    client, _, _ = scope_env
    res = client.get("/api/v1/clubs/me")
    assert res.status_code == 401


def test_clubs_me_returns_managed_clubs_only(scope_env) -> None:
    client, _, ids = scope_env

    # Admin receives all clubs
    admin_res = client.get("/api/v1/clubs/me", headers=_auth(ids["admin"]))
    assert admin_res.status_code == 200
    assert {c["id"] for c in admin_res.json()} == {str(ids["club_a"]), str(ids["club_b"])}

    # Active ClubManager receives only their managed club
    mgr_res = client.get("/api/v1/clubs/me", headers=_auth(ids["manager_a"]))
    assert mgr_res.status_code == 200
    assert [c["id"] for c in mgr_res.json()] == [str(ids["club_a"])]

    # Ordinary ClubRole.MEMBER, inactive manager, and plain participant receive []
    for key in ("member_a", "inactive_mgr", "participant"):
        res = client.get("/api/v1/clubs/me", headers=_auth(ids[key]))
        assert res.status_code == 200
        assert res.json() == []


def test_organizers_me_requires_auth(scope_env) -> None:
    client, _, _ = scope_env
    res = client.get("/api/v1/organizers/me")
    assert res.status_code == 401


def test_organizers_me_returns_exact_active_assignments(scope_env) -> None:
    client, _, ids = scope_env

    # Assigned organizer receives only active assignment (event_a), with exact permissions
    org_res = client.get("/api/v1/organizers/me", headers=_auth(ids["organizer_user"]))
    assert org_res.status_code == 200
    data = org_res.json()
    assert len(data) == 1
    assert data[0]["event_id"] == str(ids["event_a"])
    assert data[0]["permissions"] == ["SCAN_TICKETS"]
    assert data[0]["event"]["title"] == "Alpha Hackathon"

    # Admin, club manager, and participant without explicit EventOrganizer rows receive []
    for key in ("admin", "manager_a", "participant"):
        res = client.get("/api/v1/organizers/me", headers=_auth(ids[key]))
        assert res.status_code == 200
        assert res.json() == []


def test_user_search_authorization_and_validation(scope_env) -> None:
    client, _, ids = scope_env

    # Unauthenticated -> 401
    assert client.get("/api/v1/users/search?email=org").status_code == 401

    # Ordinary participant, member, inactive manager, and event-only organizer -> 403
    for key in ("participant", "member_a", "inactive_mgr", "organizer_user"):
        res = client.get(
            "/api/v1/users/search?email=org",
            headers=_auth(ids[key]),
        )
        assert res.status_code == 403

    # Missing or too-short / whitespace query -> 422
    assert client.get("/api/v1/users/search", headers=_auth(ids["admin"])).status_code == 422
    assert (
        client.get("/api/v1/users/search?email=ab", headers=_auth(ids["admin"])).status_code == 422
    )
    assert (
        client.get("/api/v1/users/search?email=%20%20%20", headers=_auth(ids["admin"])).status_code
        == 422
    )

    # Wildcard characters are escaped and do not enumerate arbitrary users
    wildcard_res = client.get(
        "/api/v1/users/search?email=%25%25%25",
        headers=_auth(ids["manager_a"]),
    )
    assert wildcard_res.status_code == 200
    assert wildcard_res.json() == []


def test_user_search_minimal_fields_and_assignment_workflow(scope_env) -> None:
    client, _, ids = scope_env

    # Admin retains email-prefix search (case-insensitive)
    admin_search_res = client.get(
        "/api/v1/users/search?email=ORGANIZER.",
        headers=_auth(ids["admin"]),
    )
    assert admin_search_res.status_code == 200
    admin_results = admin_search_res.json()
    assert len(admin_results) == 1
    assert set(admin_results[0].keys()) == {"id", "email", "full_name"}
    assert admin_results[0]["id"] == str(ids["organizer_user"])

    # Club manager cannot enumerate users by email prefix
    mgr_prefix_res = client.get(
        "/api/v1/users/search?email=ORGANIZER.",
        headers=_auth(ids["manager_a"]),
    )
    assert mgr_prefix_res.status_code == 200
    assert mgr_prefix_res.json() == []

    # Club manager can resolve an active user via exact normalized email match
    mgr_exact_res = client.get(
        "/api/v1/users/search?email=%20PARTICIPANT@ESTIN.DZ%20",
        headers=_auth(ids["manager_a"]),
    )
    assert mgr_exact_res.status_code == 200
    mgr_results = mgr_exact_res.json()
    assert len(mgr_results) == 1
    assert set(mgr_results[0].keys()) == {"id", "email", "full_name"}
    assert mgr_results[0]["id"] == str(ids["participant"])

    # Inactive users are not returned (prefix for admin, exact for manager)
    inactive_admin_res = client.get(
        "/api/v1/users/search?email=inactive.target",
        headers=_auth(ids["admin"]),
    )
    assert inactive_admin_res.status_code == 200
    assert inactive_admin_res.json() == []

    inactive_mgr_res = client.get(
        "/api/v1/users/search?email=inactive.target@estin.dz",
        headers=_auth(ids["manager_a"]),
    )
    assert inactive_mgr_res.status_code == 200
    assert inactive_mgr_res.json() == []

    # Admin can assign a manager using the looked-up user ID
    assign_mgr = client.post(
        f"/api/v1/clubs/{ids['club_b']}/managers",
        headers=_auth(ids["admin"]),
        json={"user_id": admin_results[0]["id"]},
    )
    assert assign_mgr.status_code == 200


def test_manager_can_assign_organizer_only_to_own_club_event(scope_env) -> None:
    client, _, ids = scope_env

    # Manager resolves target user by exact email
    search_res = client.get(
        "/api/v1/users/search?email=participant@estin.dz",
        headers=_auth(ids["manager_a"]),
    )
    assert search_res.status_code == 200
    target_user_id = search_res.json()[0]["id"]

    # Manager assigns organizer to their own club's event -> 201
    own_assign = client.post(
        f"/api/v1/events/{ids['event_a']}/organizers",
        headers=_auth(ids["manager_a"]),
        json={
            "user_id": target_user_id,
            "permissions": ["SCAN_TICKETS", "VIEW_ATTENDANCE"],
        },
    )
    assert own_assign.status_code == 201
    body = own_assign.json()
    assert body["event_id"] == str(ids["event_a"])
    assert body["user_id"] == target_user_id
    assert body["is_active"] is True
    assert body["permissions"] == ["SCAN_TICKETS", "VIEW_ATTENDANCE"]

    # Same manager cannot assign organizer to another club's event -> 403
    cross_assign = client.post(
        f"/api/v1/events/{ids['event_b']}/organizers",
        headers=_auth(ids["manager_a"]),
        json={
            "user_id": target_user_id,
            "permissions": ["SCAN_TICKETS"],
        },
    )
    assert cross_assign.status_code == 403
