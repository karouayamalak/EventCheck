import uuid
from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

import app.models  # noqa: F401
from app.core.dependencies import (
    ensure_resource_owner,
    get_current_user,
    require_club_manager,
    require_event_permission,
    require_university_admin,
)
from app.core.security import create_access_token, hash_password
from app.db.base import Base
from app.db.seed import DEFAULT_USER_ROLE_CODE, UNIVERSITY_ADMIN_ROLE_CODE, seed_initial_data
from app.db.session import get_db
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
from app.services.authorization_service import AuthorizationError, AuthorizationService


def _build_test_app() -> FastAPI:
    """Create an isolated FastAPI test app exercising RBAC dependencies."""
    test_app = FastAPI()

    @test_app.get("/admin-only")
    def admin_only(_admin: User = Depends(require_university_admin)) -> dict[str, str]:
        return {"status": "ok"}

    @test_app.get("/clubs/{club_id}/manage")
    def club_manage(
        club_id: uuid.UUID,
        _manager: User = Depends(require_club_manager),
    ) -> dict[str, str]:
        return {"club_id": str(club_id)}

    @test_app.post("/events/{event_id}/scan")
    def event_scan(
        event_id: uuid.UUID,
        _org: User = Depends(require_event_permission(PermissionCode.SCAN_TICKETS)),
    ) -> dict[str, str]:
        return {"event_id": str(event_id)}

    @test_app.get("/events/{event_id}/export")
    def event_export(
        event_id: uuid.UUID,
        _org: User = Depends(require_event_permission(PermissionCode.EXPORT_PARTICIPANTS)),
    ) -> dict[str, str]:
        return {"event_id": str(event_id)}

    @test_app.get("/resources/{owner_id}")
    def read_owned_resource(
        owner_id: uuid.UUID,
        current_user: User = Depends(get_current_user),
    ) -> dict[str, str]:
        ensure_resource_owner(current_user, owner_id)
        return {"owner_id": str(owner_id)}

    return test_app


@pytest.fixture()
def authz_env(
    tmp_path: Path,
) -> Generator[tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]], None, None]:
    """Provide an isolated SQLite DB with admin, managers, organizers, and participants."""
    db_file = tmp_path / "authz_test.db"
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
            password_hash=hash_password("AdminPass123!"),
            full_name="University Admin",
        )
        manager_a = User(
            platform_role_id=user_role.id,
            email="manager.a@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Manager A",
        )
        organizer_a = User(
            platform_role_id=user_role.id,
            email="org.a@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Organizer A",
        )
        participant = User(
            platform_role_id=user_role.id,
            email="participant@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Participant",
        )
        db.add_all([admin, manager_a, organizer_a, participant])
        db.flush()

        club_a = Club(
            name="Club Alpha",
            slug="club-alpha",
            description="Alpha",
            status=ClubStatus.ACTIVE,
            created_by_id=admin.id,
        )
        club_b = Club(
            name="Club Beta",
            slug="club-beta",
            description="Beta",
            status=ClubStatus.ACTIVE,
            created_by_id=admin.id,
        )
        db.add_all([club_a, club_b])
        db.flush()

        db.add(
            ClubMembership(
                club_id=club_a.id,
                user_id=manager_a.id,
                role=ClubRole.MANAGER,
                is_active=True,
            )
        )
        db.add(
            ClubMembership(
                club_id=club_a.id,
                user_id=organizer_a.id,
                role=ClubRole.MEMBER,
                is_active=True,
            )
        )
        db.add(
            ClubMembership(
                club_id=club_b.id,
                user_id=participant.id,
                role=ClubRole.MANAGER,
                is_active=False,
            )
        )

        now = datetime.now(UTC)
        event_a = Event(
            club_id=club_a.id,
            created_by_id=manager_a.id,
            title="Event A",
            description="Desc",
            venue_name="Hall A",
            starts_at=now + timedelta(days=2),
            ends_at=now + timedelta(days=2, hours=3),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.UNLIMITED,
            registration_status=RegistrationStatus.OPEN,
        )
        event_b = Event(
            club_id=club_b.id,
            created_by_id=admin.id,
            title="Event B",
            description="Desc",
            venue_name="Hall B",
            starts_at=now + timedelta(days=3),
            ends_at=now + timedelta(days=3, hours=3),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.UNLIMITED,
            registration_status=RegistrationStatus.OPEN,
        )
        db.add_all([event_a, event_b])
        db.flush()

        org_assign_a = EventOrganizer(
            event_id=event_a.id,
            user_id=organizer_a.id,
            assigned_by_id=manager_a.id,
            is_active=True,
        )
        org_assign_inactive = EventOrganizer(
            event_id=event_b.id,
            user_id=participant.id,
            assigned_by_id=admin.id,
            is_active=False,
        )
        db.add_all([org_assign_a, org_assign_inactive])
        db.flush()

        scan_perm = db.scalar(
            select(Permission).where(Permission.code == PermissionCode.SCAN_TICKETS)
        )
        assert scan_perm is not None
        db.add(
            OrganizerPermission(
                event_organizer_id=org_assign_a.id,
                permission_id=scan_perm.id,
            )
        )
        db.add(
            OrganizerPermission(
                event_organizer_id=org_assign_inactive.id,
                permission_id=scan_perm.id,
            )
        )
        db.commit()

        ids = {
            "admin": admin.id,
            "manager_a": manager_a.id,
            "organizer_a": organizer_a.id,
            "participant": participant.id,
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

    test_app = _build_test_app()
    test_app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(test_app) as client:
            yield client, testing_session, ids
    finally:
        test_app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def _auth_header(user_id: uuid.UUID) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(subject=str(user_id))}"}


def test_university_admin_global_access_and_non_admin_denied(
    authz_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Admin can access global admin and club routes; non-admins get 403; unauth gets 401."""
    client, _sf, ids = authz_env

    assert client.get("/admin-only").status_code == 401
    assert client.get("/admin-only", headers=_auth_header(ids["admin"])).status_code == 200
    assert (
        client.get(f"/clubs/{ids['club_b']}/manage", headers=_auth_header(ids["admin"])).status_code
        == 200
    )
    assert client.get("/admin-only", headers=_auth_header(ids["manager_a"])).status_code == 403
    assert client.get("/admin-only", headers=_auth_header(ids["participant"])).status_code == 403


def test_club_manager_scoped_to_own_active_club(
    authz_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Club manager can manage own club, is denied on other clubs, and inactive/member denied."""
    client, _sf, ids = authz_env

    assert client.get(f"/clubs/{ids['club_a']}/manage").status_code == 401
    assert (
        client.get(
            f"/clubs/{ids['club_a']}/manage",
            headers=_auth_header(ids["manager_a"]),
        ).status_code
        == 200
    )
    assert (
        client.get(
            f"/clubs/{ids['club_b']}/manage",
            headers=_auth_header(ids["manager_a"]),
        ).status_code
        == 403
    )
    # Active regular MEMBER of club_a must not have manager access
    assert (
        client.get(
            f"/clubs/{ids['club_a']}/manage",
            headers=_auth_header(ids["organizer_a"]),
        ).status_code
        == 403
    )
    # Inactive manager membership on club_b must be rejected
    assert (
        client.get(
            f"/clubs/{ids['club_b']}/manage",
            headers=_auth_header(ids["participant"]),
        ).status_code
        == 403
    )


def test_event_organizer_assignment_and_granular_permissions(
    authz_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Organizers require active assignment on the event AND the specific permission."""
    client, _sf, ids = authz_env

    assert client.post(f"/events/{ids['event_a']}/scan").status_code == 401

    # Granted SCAN_TICKETS on event_a
    assert (
        client.post(
            f"/events/{ids['event_a']}/scan",
            headers=_auth_header(ids["organizer_a"]),
        ).status_code
        == 200
    )
    # Missing EXPORT_PARTICIPANTS on event_a
    assert (
        client.get(
            f"/events/{ids['event_a']}/export",
            headers=_auth_header(ids["organizer_a"]),
        ).status_code
        == 403
    )
    # Unassigned on event_b
    assert (
        client.post(
            f"/events/{ids['event_b']}/scan",
            headers=_auth_header(ids["organizer_a"]),
        ).status_code
        == 403
    )
    # Inactive organizer assignment on event_b (even with SCAN_TICKETS linked) must be rejected
    assert (
        client.post(
            f"/events/{ids['event_b']}/scan",
            headers=_auth_header(ids["participant"]),
        ).status_code
        == 403
    )
    # University Admin and owning Club Manager A can scan event_a; Manager A denied event_b
    assert (
        client.post(
            f"/events/{ids['event_a']}/scan",
            headers=_auth_header(ids["admin"]),
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/events/{ids['event_a']}/scan",
            headers=_auth_header(ids["manager_a"]),
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/events/{ids['event_b']}/scan",
            headers=_auth_header(ids["manager_a"]),
        ).status_code
        == 403
    )


def test_participant_resource_ownership(
    authz_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Participants can access their own resource and are denied another or unlinked resource."""
    client, testing_session, ids = authz_env

    assert client.get(f"/resources/{ids['participant']}").status_code == 401
    assert (
        client.get(
            f"/resources/{ids['participant']}",
            headers=_auth_header(ids["participant"]),
        ).status_code
        == 200
    )
    assert (
        client.get(
            f"/resources/{ids['manager_a']}",
            headers=_auth_header(ids["participant"]),
        ).status_code
        == 403
    )

    db = testing_session()
    try:
        user = db.get(User, ids["participant"])
        assert user is not None
        with pytest.raises(AuthorizationError):
            AuthorizationService().ensure_resource_owner(user=user, owner_user_id=None)
    finally:
        db.close()
