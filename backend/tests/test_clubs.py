import uuid
from collections.abc import Generator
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
from app.models.enums import ClubRole, ClubStatus
from app.models.identity import Club, ClubMembership, PlatformRole, User


@pytest.fixture()
def clubs_env(
    tmp_path: Path,
) -> Generator[tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]], None, None]:
    """Provide an isolated SQLite TestClient with seeded users and clubs."""
    db_file = tmp_path / "clubs_test.db"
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
            full_name="Regular Participant",
        )
        inactive_manager = User(
            platform_role_id=user_role.id,
            email="inactive.mgr@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Inactive Manager",
        )
        db.add_all([admin, manager_a, manager_b, participant, inactive_manager])
        db.flush()

        club_active = Club(
            name="ByteCraft Club",
            slug="bytecraft-club",
            description="Computer science and software engineering club.",
            status=ClubStatus.ACTIVE,
            created_by_id=admin.id,
        )
        club_pending = Club(
            name="Robotics Club",
            slug="robotics-club",
            description="Embedded systems and robotics club.",
            status=ClubStatus.PENDING,
            created_by_id=admin.id,
        )
        club_suspended = Club(
            name="Legacy Club",
            slug="legacy-club",
            description="Temporarily suspended club.",
            status=ClubStatus.SUSPENDED,
            created_by_id=admin.id,
        )
        db.add_all([club_active, club_pending, club_suspended])
        db.flush()

        db.add_all(
            [
                ClubMembership(
                    club_id=club_active.id,
                    user_id=manager_a.id,
                    assigned_by_id=admin.id,
                    role=ClubRole.MANAGER,
                    is_active=True,
                ),
                ClubMembership(
                    club_id=club_pending.id,
                    user_id=manager_b.id,
                    assigned_by_id=admin.id,
                    role=ClubRole.MANAGER,
                    is_active=True,
                ),
                ClubMembership(
                    club_id=club_active.id,
                    user_id=inactive_manager.id,
                    assigned_by_id=admin.id,
                    role=ClubRole.MANAGER,
                    is_active=False,
                ),
            ]
        )
        db.commit()

        ids = {
            "admin": admin.id,
            "manager_a": manager_a.id,
            "manager_b": manager_b.id,
            "participant": participant.id,
            "inactive_manager": inactive_manager.id,
            "club_active": club_active.id,
            "club_pending": club_pending.id,
            "club_suspended": club_suspended.id,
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


def _auth_header(user_id: uuid.UUID) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(subject=str(user_id))}"}


def test_create_club_admin_only_and_validation(
    clubs_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Admin creates clubs; non-admins are denied; duplicates return 409; invalid data 422."""
    client, testing_session, ids = clubs_env

    payload = {
        "name": "AI Society",
        "slug": "ai-society",
        "description": "University artificial intelligence research club.",
        "logo_url": "https://example.com/ai-logo.png",
    }

    # Missing auth -> 401
    assert client.post("/api/v1/clubs", json=payload).status_code == 401
    # Participant & Club Manager -> 403
    assert (
        client.post(
            "/api/v1/clubs",
            json=payload,
            headers=_auth_header(ids["participant"]),
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/clubs",
            json=payload,
            headers=_auth_header(ids["manager_a"]),
        ).status_code
        == 403
    )

    # Admin creates club -> 201
    created = client.post("/api/v1/clubs", json=payload, headers=_auth_header(ids["admin"]))
    assert created.status_code == 201
    data = created.json()
    assert data["name"] == "AI Society"
    assert data["slug"] == "ai-society"
    assert data["status"] == ClubStatus.ACTIVE.value
    assert data["created_by_id"] == str(ids["admin"])

    db = testing_session()
    try:
        stored = db.get(Club, uuid.UUID(data["id"]))
        assert stored is not None
        assert stored.name == "AI Society"
    finally:
        db.close()

    # Duplicate name (case-insensitive) -> 409
    dup_name = client.post(
        "/api/v1/clubs",
        json={**payload, "name": "ai society", "slug": "ai-society-2"},
        headers=_auth_header(ids["admin"]),
    )
    assert dup_name.status_code == 409

    # Duplicate slug -> 409
    dup_slug = client.post(
        "/api/v1/clubs",
        json={**payload, "name": "AI Society Two", "slug": "ai-society"},
        headers=_auth_header(ids["admin"]),
    )
    assert dup_slug.status_code == 409

    # Invalid slug / extra field -> 422
    bad_slug = client.post(
        "/api/v1/clubs",
        json={**payload, "name": "Bad Slug Club", "slug": "Invalid Slug!"},
        headers=_auth_header(ids["admin"]),
    )
    assert bad_slug.status_code == 422

    extra_field = client.post(
        "/api/v1/clubs",
        json={**payload, "name": "Extra Club", "slug": "extra-club", "unknown": "x"},
        headers=_auth_header(ids["admin"]),
    )
    assert extra_field.status_code == 422


def test_club_visibility_rules(
    clubs_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Public sees only ACTIVE clubs; admin sees all; owning manager sees own non-active club."""
    client, _sf, ids = clubs_env

    # Public list returns only ACTIVE
    public_list = client.get("/api/v1/clubs")
    assert public_list.status_code == 200
    assert [c["slug"] for c in public_list.json()] == ["bytecraft-club"]

    # Non-admin requesting non-active filter -> 403
    assert client.get("/api/v1/clubs?status=PENDING").status_code == 403
    assert (
        client.get(
            "/api/v1/clubs?status=SUSPENDED",
            headers=_auth_header(ids["participant"]),
        ).status_code
        == 403
    )

    # Admin sees all statuses and can filter
    admin_all = client.get("/api/v1/clubs", headers=_auth_header(ids["admin"]))
    assert admin_all.status_code == 200
    assert len(admin_all.json()) == 3

    admin_pending = client.get("/api/v1/clubs?status=PENDING", headers=_auth_header(ids["admin"]))
    assert admin_pending.status_code == 200
    assert [c["slug"] for c in admin_pending.json()] == ["robotics-club"]

    # Detail visibility
    assert client.get(f"/api/v1/clubs/{ids['club_active']}").status_code == 200
    assert client.get(f"/api/v1/clubs/{ids['club_pending']}").status_code == 403
    assert client.get(f"/api/v1/clubs/{ids['club_suspended']}").status_code == 403

    # Owning manager can view their own PENDING club; another manager cannot
    assert (
        client.get(
            f"/api/v1/clubs/{ids['club_pending']}",
            headers=_auth_header(ids["manager_b"]),
        ).status_code
        == 200
    )
    assert (
        client.get(
            f"/api/v1/clubs/{ids['club_pending']}",
            headers=_auth_header(ids["manager_a"]),
        ).status_code
        == 403
    )

    # Admin can view any club; unknown ID -> 404
    assert (
        client.get(
            f"/api/v1/clubs/{ids['club_suspended']}",
            headers=_auth_header(ids["admin"]),
        ).status_code
        == 200
    )
    assert client.get(f"/api/v1/clubs/{uuid.uuid4()}").status_code == 404


def test_update_club_profile_and_status_authorization(
    clubs_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Owning manager and admin update profile; only admin updates status."""
    client, testing_session, ids = clubs_env

    # Manager A updates own club profile
    updated = client.patch(
        f"/api/v1/clubs/{ids['club_active']}",
        json={"description": "Updated CS club description.", "logo_url": ""},
        headers=_auth_header(ids["manager_a"]),
    )
    assert updated.status_code == 200
    assert updated.json()["description"] == "Updated CS club description."
    assert updated.json()["logo_url"] is None

    # Admin updates club name
    admin_updated = client.patch(
        f"/api/v1/clubs/{ids['club_active']}",
        json={"name": "ByteCraft ESTIN"},
        headers=_auth_header(ids["admin"]),
    )
    assert admin_updated.status_code == 200
    assert admin_updated.json()["name"] == "ByteCraft ESTIN"

    # Manager A cannot update Club B (pending); participant & inactive manager denied
    assert (
        client.patch(
            f"/api/v1/clubs/{ids['club_pending']}",
            json={"description": "Unauthorized edit attempt"},
            headers=_auth_header(ids["manager_a"]),
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/clubs/{ids['club_active']}",
            json={"description": "Participant edit attempt"},
            headers=_auth_header(ids["participant"]),
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/clubs/{ids['club_active']}",
            json={"description": "Inactive manager edit"},
            headers=_auth_header(ids["inactive_manager"]),
        ).status_code
        == 403
    )

    # Manager cannot sneak status into profile update (extra="forbid" -> 422)
    sneak_status = client.patch(
        f"/api/v1/clubs/{ids['club_pending']}",
        json={"status": "ACTIVE"},
        headers=_auth_header(ids["manager_b"]),
    )
    assert sneak_status.status_code == 422

    # Manager cannot call admin-only /status endpoint
    assert (
        client.patch(
            f"/api/v1/clubs/{ids['club_pending']}/status",
            json={"status": "ACTIVE"},
            headers=_auth_header(ids["manager_b"]),
        ).status_code
        == 403
    )

    # Admin activates pending club
    activated = client.patch(
        f"/api/v1/clubs/{ids['club_pending']}/status",
        json={"status": "ACTIVE"},
        headers=_auth_header(ids["admin"]),
    )
    assert activated.status_code == 200
    assert activated.json()["status"] == ClubStatus.ACTIVE.value

    db = testing_session()
    try:
        stored = db.get(Club, ids["club_pending"])
        assert stored is not None
        assert stored.status == ClubStatus.ACTIVE
    finally:
        db.close()


def test_assign_reactivate_and_deactivate_club_manager(
    clubs_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Admin assigns, reactivates, and deactivates club managers; non-admins denied."""
    client, testing_session, ids = clubs_env

    # Non-admin cannot assign managers
    assert (
        client.post(
            f"/api/v1/clubs/{ids['club_active']}/managers",
            json={"user_id": str(ids["participant"])},
            headers=_auth_header(ids["manager_a"]),
        ).status_code
        == 403
    )

    # Admin assigns participant as manager of club_active
    assign = client.post(
        f"/api/v1/clubs/{ids['club_active']}/managers",
        json={"user_id": str(ids["participant"])},
        headers=_auth_header(ids["admin"]),
    )
    assert assign.status_code == 200
    assert assign.json()["role"] == ClubRole.MANAGER.value
    assert assign.json()["is_active"] is True

    # Admin reactivates previously inactive manager
    reactivate = client.post(
        f"/api/v1/clubs/{ids['club_active']}/managers",
        json={"user_id": str(ids["inactive_manager"])},
        headers=_auth_header(ids["admin"]),
    )
    assert reactivate.status_code == 200
    assert reactivate.json()["is_active"] is True

    # Active managers list visible to manager_a, denied to manager_b
    list_ok = client.get(
        f"/api/v1/clubs/{ids['club_active']}/managers",
        headers=_auth_header(ids["manager_a"]),
    )
    assert list_ok.status_code == 200
    assert len(list_ok.json()) == 3

    assert (
        client.get(
            f"/api/v1/clubs/{ids['club_active']}/managers",
            headers=_auth_header(ids["manager_b"]),
        ).status_code
        == 403
    )

    # Non-admin cannot deactivate a manager
    assert (
        client.delete(
            f"/api/v1/clubs/{ids['club_active']}/managers/{ids['participant']}",
            headers=_auth_header(ids["manager_a"]),
        ).status_code
        == 403
    )

    # Admin deactivates participant
    deact = client.delete(
        f"/api/v1/clubs/{ids['club_active']}/managers/{ids['participant']}",
        headers=_auth_header(ids["admin"]),
    )
    assert deact.status_code == 200
    assert deact.json()["is_active"] is False

    # Verify DB state
    db = testing_session()
    try:
        m = db.scalar(
            select(ClubMembership).where(
                ClubMembership.club_id == ids["club_active"],
                ClubMembership.user_id == ids["participant"],
            )
        )
        assert m is not None
        assert m.role == ClubRole.MANAGER
        assert m.is_active is False
    finally:
        db.close()

    # Deactivated manager can no longer update the club
    assert (
        client.patch(
            f"/api/v1/clubs/{ids['club_active']}",
            json={"description": "Should fail now"},
            headers=_auth_header(ids["participant"]),
        ).status_code
        == 403
    )


def test_clubs_invalid_token_returns_401(
    clubs_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Invalid Bearer token returns 401 on both optional-auth and required-auth routes."""
    client, _sf, ids = clubs_env
    bad_header = {"Authorization": "Bearer invalid.jwt.token"}

    assert client.get("/api/v1/clubs", headers=bad_header).status_code == 401
    assert client.get(f"/api/v1/clubs/{ids['club_active']}", headers=bad_header).status_code == 401
    assert (
        client.patch(
            f"/api/v1/clubs/{ids['club_active']}",
            json={"description": "Invalid token"},
            headers=bad_header,
        ).status_code
        == 401
    )
    assert (
        client.post(
            f"/api/v1/clubs/{ids['club_active']}/managers",
            json={"user_id": str(ids["participant"])},
            headers=bad_header,
        ).status_code
        == 401
    )
