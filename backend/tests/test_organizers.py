import uuid
from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

import app.models  # noqa: F401
from app.core.dependencies import require_event_permission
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
    ScanResult,
)
from app.models.events import Event, Permission
from app.models.identity import Club, ClubMembership, PlatformRole, User
from app.schemas.attendance import AttendanceLogResponse, CheckInRequest


@pytest.fixture()
def organizers_env(
    tmp_path: Path,
) -> Generator[tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]], None, None]:
    """Provide an isolated SQLite TestClient with seeded roles, clubs, events, and users."""
    db_file = tmp_path / "organizers_test.db"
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
            full_name="University Admin",
        )
        manager_a = User(
            platform_role_id=user_role.id,
            email="mgr.a@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Manager A",
        )
        manager_b = User(
            platform_role_id=user_role.id,
            email="mgr.b@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Manager B",
        )
        staff_user = User(
            platform_role_id=user_role.id,
            email="staff@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Organizer Staff",
        )
        participant = User(
            platform_role_id=user_role.id,
            email="participant@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Participant",
        )
        db.add_all([admin, manager_a, manager_b, staff_user, participant])
        db.flush()

        club_a = Club(
            name="Club A",
            slug="club-a",
            description="Club A",
            status=ClubStatus.ACTIVE,
            created_by_id=admin.id,
        )
        club_b = Club(
            name="Club B",
            slug="club-b",
            description="Club B",
            status=ClubStatus.ACTIVE,
            created_by_id=admin.id,
        )
        db.add_all([club_a, club_b])
        db.flush()

        db.add_all(
            [
                ClubMembership(
                    club_id=club_a.id,
                    user_id=manager_a.id,
                    role=ClubRole.MANAGER,
                    is_active=True,
                ),
                ClubMembership(
                    club_id=club_b.id,
                    user_id=manager_b.id,
                    role=ClubRole.MANAGER,
                    is_active=True,
                ),
            ]
        )

        now = datetime.now(UTC)
        event_a = Event(
            club_id=club_a.id,
            created_by_id=manager_a.id,
            title="Event A",
            description="Desc A",
            venue_name="Hall A",
            starts_at=now + timedelta(days=2),
            ends_at=now + timedelta(days=3),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.LIMITED,
            capacity=50,
            reserved_seats=0,
            registration_status=RegistrationStatus.OPEN,
        )
        event_b = Event(
            club_id=club_b.id,
            created_by_id=manager_b.id,
            title="Event B",
            description="Desc B",
            venue_name="Hall B",
            starts_at=now + timedelta(days=2),
            ends_at=now + timedelta(days=3),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.LIMITED,
            capacity=50,
            reserved_seats=0,
            registration_status=RegistrationStatus.OPEN,
        )
        db.add_all([event_a, event_b])
        db.commit()

        ids = {
            "admin": admin.id,
            "manager_a": manager_a.id,
            "manager_b": manager_b.id,
            "staff_user": staff_user.id,
            "participant": participant.id,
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
    engine.dispose()


def _auth_headers(user_id: uuid.UUID) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(str(user_id))}"}


def test_admin_and_owning_club_manager_organizer_lifecycle(
    organizers_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Admin & owning club manager can assign, list, update, revoke, and re-assign organizers."""
    client, _, ids = organizers_env
    mgr_a_headers = _auth_headers(ids["manager_a"])
    admin_headers = _auth_headers(ids["admin"])

    # Assign organizer with SCAN_TICKETS via owning club manager
    assign_resp = client.post(
        f"/api/v1/events/{ids['event_a']}/organizers",
        json={
            "user_id": str(ids["staff_user"]),
            "permissions": [PermissionCode.SCAN_TICKETS.value, PermissionCode.SCAN_TICKETS.value],
        },
        headers=mgr_a_headers,
    )
    assert assign_resp.status_code == 201
    org_body = assign_resp.json()
    org_id = org_body["id"]
    assert org_body["event_id"] == str(ids["event_a"])
    assert org_body["user_id"] == str(ids["staff_user"])
    assert org_body["is_active"] is True
    assert org_body["permissions"] == [PermissionCode.SCAN_TICKETS.value]
    assert org_body["user"]["email"] == "staff@estin.dz"

    # Duplicate active assignment rejected with 409
    assert (
        client.post(
            f"/api/v1/events/{ids['event_a']}/organizers",
            json={
                "user_id": str(ids["staff_user"]),
                "permissions": [PermissionCode.VIEW_ATTENDANCE.value],
            },
            headers=admin_headers,
        ).status_code
        == 409
    )

    # List organizers
    list_resp = client.get(
        f"/api/v1/events/{ids['event_a']}/organizers",
        headers=mgr_a_headers,
    )
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 1

    # Update permissions as university admin
    upd_resp = client.put(
        f"/api/v1/events/{ids['event_a']}/organizers/{org_id}/permissions",
        json={
            "permissions": [
                PermissionCode.SCAN_TICKETS.value,
                PermissionCode.VIEW_ATTENDANCE.value,
            ]
        },
        headers=admin_headers,
    )
    assert upd_resp.status_code == 200
    assert upd_resp.json()["permissions"] == [
        PermissionCode.SCAN_TICKETS.value,
        PermissionCode.VIEW_ATTENDANCE.value,
    ]

    # Revoke organizer
    assert (
        client.delete(
            f"/api/v1/events/{ids['event_a']}/organizers/{org_id}",
            headers=mgr_a_headers,
        ).status_code
        == 204
    )

    # Updating permissions on revoked organizer fails with 409
    assert (
        client.put(
            f"/api/v1/events/{ids['event_a']}/organizers/{org_id}/permissions",
            json={"permissions": [PermissionCode.SCAN_TICKETS.value]},
            headers=mgr_a_headers,
        ).status_code
        == 409
    )

    # Re-assigning reactivates cleanly with new permissions
    re_assign = client.post(
        f"/api/v1/events/{ids['event_a']}/organizers",
        json={
            "user_id": str(ids["staff_user"]),
            "permissions": [PermissionCode.VIEW_ATTENDANCE.value],
        },
        headers=admin_headers,
    )
    assert re_assign.status_code == 201
    assert re_assign.json()["id"] == org_id
    assert re_assign.json()["is_active"] is True
    assert re_assign.json()["permissions"] == [PermissionCode.VIEW_ATTENDANCE.value]


def test_organizer_management_authorization_and_validation(
    organizers_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Cross-club managers, participants, unauthenticated users, and invalid codes are denied."""
    client, testing_session, ids = organizers_env
    mgr_b_headers = _auth_headers(ids["manager_b"])
    participant_headers = _auth_headers(ids["participant"])
    mgr_a_headers = _auth_headers(ids["manager_a"])

    # Unauthenticated -> 401
    assert client.get(f"/api/v1/events/{ids['event_a']}/organizers").status_code == 401

    # Participant -> 403
    assert (
        client.post(
            f"/api/v1/events/{ids['event_a']}/organizers",
            json={
                "user_id": str(ids["staff_user"]),
                "permissions": [PermissionCode.SCAN_TICKETS.value],
            },
            headers=participant_headers,
        ).status_code
        == 403
    )

    # Cross-club manager (manager_b on event_a) -> 403
    assert (
        client.post(
            f"/api/v1/events/{ids['event_a']}/organizers",
            json={
                "user_id": str(ids["staff_user"]),
                "permissions": [PermissionCode.SCAN_TICKETS.value],
            },
            headers=mgr_b_headers,
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/v1/events/{ids['event_a']}/organizers",
            headers=mgr_b_headers,
        ).status_code
        == 403
    )

    # Invalid permission code -> 422
    assert (
        client.post(
            f"/api/v1/events/{ids['event_a']}/organizers",
            json={
                "user_id": str(ids["staff_user"]),
                "permissions": ["NOT_A_PERMISSION"],
            },
            headers=mgr_a_headers,
        ).status_code
        == 422
    )

    # Empty permissions list -> 422
    assert (
        client.post(
            f"/api/v1/events/{ids['event_a']}/organizers",
            json={"user_id": str(ids["staff_user"]), "permissions": []},
            headers=mgr_a_headers,
        ).status_code
        == 422
    )

    # Unseeded permission code in DB -> 409
    db = testing_session()
    try:
        perm = db.scalar(
            select(Permission).where(Permission.code == PermissionCode.EXPORT_PARTICIPANTS)
        )
        assert perm is not None
        db.delete(perm)
        db.commit()
    finally:
        db.close()

    assert (
        client.post(
            f"/api/v1/events/{ids['event_a']}/organizers",
            json={
                "user_id": str(ids["staff_user"]),
                "permissions": [PermissionCode.EXPORT_PARTICIPANTS.value],
            },
            headers=mgr_a_headers,
        ).status_code
        == 409
    )


def test_scan_and_view_attendance_permission_enforcement(
    organizers_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Admin, owning manager, and explicitly permitted organizer pass; others get 403."""
    client, testing_session, ids = organizers_env

    # Assign staff_user ONLY SCAN_TICKETS on event_a
    assign_resp = client.post(
        f"/api/v1/events/{ids['event_a']}/organizers",
        json={
            "user_id": str(ids["staff_user"]),
            "permissions": [PermissionCode.SCAN_TICKETS.value],
        },
        headers=_auth_headers(ids["manager_a"]),
    )
    assert assign_resp.status_code == 201
    org_id = assign_resp.json()["id"]

    from fastapi import Depends

    @app.get("/_test/events/{event_id}/scan-check")
    def _scan_check(
        _user: User = Depends(require_event_permission(PermissionCode.SCAN_TICKETS)),
    ) -> dict[str, bool]:
        return {"ok": True}

    @app.get("/_test/events/{event_id}/attendance-check")
    def _attendance_check(
        _user: User = Depends(require_event_permission(PermissionCode.VIEW_ATTENDANCE)),
    ) -> dict[str, bool]:
        return {"ok": True}

    try:
        # Admin passes both on event_a and event_b
        assert (
            client.get(
                f"/_test/events/{ids['event_a']}/scan-check",
                headers=_auth_headers(ids["admin"]),
            ).status_code
            == 200
        )
        assert (
            client.get(
                f"/_test/events/{ids['event_b']}/attendance-check",
                headers=_auth_headers(ids["admin"]),
            ).status_code
            == 200
        )

        # Manager A passes both on event_a, denied on event_b
        assert (
            client.get(
                f"/_test/events/{ids['event_a']}/scan-check",
                headers=_auth_headers(ids["manager_a"]),
            ).status_code
            == 200
        )
        assert (
            client.get(
                f"/_test/events/{ids['event_b']}/scan-check",
                headers=_auth_headers(ids["manager_a"]),
            ).status_code
            == 403
        )

        # staff_user passes SCAN_TICKETS on event_a, denied VIEW_ATTENDANCE on event_a
        assert (
            client.get(
                f"/_test/events/{ids['event_a']}/scan-check",
                headers=_auth_headers(ids["staff_user"]),
            ).status_code
            == 200
        )
        assert (
            client.get(
                f"/_test/events/{ids['event_a']}/attendance-check",
                headers=_auth_headers(ids["staff_user"]),
            ).status_code
            == 403
        )

        # Grant VIEW_ATTENDANCE -> now passes both; revoke -> denied both
        assert (
            client.put(
                f"/api/v1/events/{ids['event_a']}/organizers/{org_id}/permissions",
                json={
                    "permissions": [
                        PermissionCode.SCAN_TICKETS.value,
                        PermissionCode.VIEW_ATTENDANCE.value,
                    ]
                },
                headers=_auth_headers(ids["manager_a"]),
            ).status_code
            == 200
        )
        assert (
            client.get(
                f"/_test/events/{ids['event_a']}/attendance-check",
                headers=_auth_headers(ids["staff_user"]),
            ).status_code
            == 200
        )
        assert (
            client.delete(
                f"/api/v1/events/{ids['event_a']}/organizers/{org_id}",
                headers=_auth_headers(ids["manager_a"]),
            ).status_code
            == 204
        )
        assert (
            client.get(
                f"/_test/events/{ids['event_a']}/scan-check",
                headers=_auth_headers(ids["staff_user"]),
            ).status_code
            == 403
        )
    finally:
        app.router.routes = [
            r
            for r in app.router.routes
            if getattr(r, "path", None)
            not in {
                "/_test/events/{event_id}/scan-check",
                "/_test/events/{event_id}/attendance-check",
            }
        ]


def test_attendance_schemas_validate_and_hide_hash() -> None:
    """CheckInRequest trims QR tokens and AttendanceLogResponse never exposes raw_qr_hash."""
    req = CheckInRequest(qr_token="  v1.abc.def.12345  ")
    assert req.qr_token == "v1.abc.def.12345"

    with pytest.raises(ValidationError):
        CheckInRequest(qr_token="   ")

    with pytest.raises(ValidationError):
        CheckInRequest(qr_token="v1.abc.def.12345", extra_field="no")

    log_resp = AttendanceLogResponse(
        id=uuid.uuid4(),
        event_id=uuid.uuid4(),
        ticket_id=None,
        scanned_by_id=uuid.uuid4(),
        scan_result=ScanResult.INVALID_QR,
        rejection_reason="Invalid signature",
        scanned_at=datetime.now(UTC),
    )
    assert "raw_qr_hash" not in log_resp.model_dump()
