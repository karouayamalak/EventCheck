import uuid
from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

import app.models  # noqa: F401
from app.core.security import (
    create_access_token,
    create_qr_token,
    hash_password,
    hash_qr_token,
)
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
    TicketStatus,
)
from app.models.events import Event, EventOrganizer, OrganizerPermission, Permission
from app.models.identity import Club, ClubMembership, PlatformRole, User
from app.models.ticketing import AttendanceLog, Ticket, TicketCategory


@pytest.fixture()
def attendance_env(
    tmp_path: Path,
) -> Generator[tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]], None, None]:
    """Provide an isolated SQLite TestClient with events, tickets, and scanner roles."""
    db_file = tmp_path / "attendance_test.db"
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
        scanner_org = User(
            platform_role_id=user_role.id,
            email="scanner@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Scanner Organizer",
        )
        view_only_org = User(
            platform_role_id=user_role.id,
            email="viewer@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="View Only Organizer",
        )
        participant = User(
            platform_role_id=user_role.id,
            email="attendee@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Attendee One",
        )
        db.add_all([admin, manager_a, manager_b, scanner_org, view_only_org, participant])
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
            starts_at=now + timedelta(hours=1),
            ends_at=now + timedelta(hours=5),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.LIMITED,
            capacity=50,
            reserved_seats=1,
            registration_status=RegistrationStatus.OPEN,
        )
        event_b = Event(
            club_id=club_b.id,
            created_by_id=manager_b.id,
            title="Event B",
            description="Desc B",
            venue_name="Hall B",
            starts_at=now + timedelta(hours=1),
            ends_at=now + timedelta(hours=5),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.LIMITED,
            capacity=50,
            reserved_seats=1,
            registration_status=RegistrationStatus.OPEN,
        )
        db.add_all([event_a, event_b])
        db.flush()

        cat_a = TicketCategory(event_id=event_a.id, name="General", quota=50, reserved_count=1)
        cat_b = TicketCategory(event_id=event_b.id, name="General", quota=50, reserved_count=1)
        db.add_all([cat_a, cat_b])
        db.flush()

        # Assign scanner_org with SCAN_TICKETS, view_only_org with VIEW_ATTENDANCE only
        scan_perm = db.scalar(
            select(Permission).where(Permission.code == PermissionCode.SCAN_TICKETS)
        )
        view_perm = db.scalar(
            select(Permission).where(Permission.code == PermissionCode.VIEW_ATTENDANCE)
        )
        assert scan_perm is not None and view_perm is not None

        org_scan = EventOrganizer(
            event_id=event_a.id,
            user_id=scanner_org.id,
            assigned_by_id=manager_a.id,
            is_active=True,
        )
        org_view = EventOrganizer(
            event_id=event_a.id,
            user_id=view_only_org.id,
            assigned_by_id=manager_a.id,
            is_active=True,
        )
        db.add_all([org_scan, org_view])
        db.flush()
        db.add_all(
            [
                OrganizerPermission(event_organizer_id=org_scan.id, permission_id=scan_perm.id),
                OrganizerPermission(event_organizer_id=org_view.id, permission_id=view_perm.id),
            ]
        )

        t_valid_id = uuid.uuid4()
        t_valid_qr = create_qr_token(t_valid_id, event_a.id)
        t_valid = Ticket(
            id=t_valid_id,
            event_id=event_a.id,
            category_id=cat_a.id,
            participant_id=participant.id,
            holder_email=participant.email,
            qr_token_hash=hash_qr_token(t_valid_qr),
            status=TicketStatus.VALID,
        )

        t_other_ev_id = uuid.uuid4()
        t_other_ev_qr = create_qr_token(t_other_ev_id, event_b.id)
        t_other_ev = Ticket(
            id=t_other_ev_id,
            event_id=event_b.id,
            category_id=cat_b.id,
            participant_id=participant.id,
            holder_email=participant.email,
            qr_token_hash=hash_qr_token(t_other_ev_qr),
            status=TicketStatus.VALID,
        )
        db.add_all([t_valid, t_other_ev])
        db.commit()

        ids = {
            "admin": admin.id,
            "manager_a": manager_a.id,
            "manager_b": manager_b.id,
            "scanner_org": scanner_org.id,
            "view_only_org": view_only_org.id,
            "participant": participant.id,
            "event_a": event_a.id,
            "event_b": event_b.id,
            "cat_a": cat_a.id,
            "t_valid": t_valid_id,
            "t_other_ev": t_other_ev_id,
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


def test_checkin_valid_qr_and_duplicate_preserves_timestamp(
    attendance_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """First valid scan marks USED; second scan returns ALREADY_USED and keeps timestamp."""
    client, testing_session, ids = attendance_env
    qr_token = create_qr_token(ids["t_valid"], ids["event_a"])

    resp1 = client.post(
        f"/api/v1/events/{ids['event_a']}/check-in",
        json={"qr_token": qr_token},
        headers=_auth_headers(ids["scanner_org"]),
    )
    assert resp1.status_code == 200
    body1 = resp1.json()
    assert body1["scan_result"] == ScanResult.ACCEPTED
    assert body1["accepted"] is True
    assert body1["ticket_id"] == str(ids["t_valid"])
    assert body1["holder_email"] == "attendee@estin.dz"
    first_checked_in_at = body1["checked_in_at"]
    assert first_checked_in_at is not None

    # Second scan -> ALREADY_USED, original checked_in_at preserved
    resp2 = client.post(
        f"/api/v1/events/{ids['event_a']}/check-in",
        json={"qr_token": qr_token},
        headers=_auth_headers(ids["scanner_org"]),
    )
    assert resp2.status_code == 200
    body2 = resp2.json()
    assert body2["scan_result"] == ScanResult.ALREADY_USED
    assert body2["accepted"] is False
    assert body2["checked_in_at"] == first_checked_in_at

    db = testing_session()
    try:
        logs = list(
            db.scalars(
                select(AttendanceLog)
                .where(AttendanceLog.event_id == ids["event_a"])
                .order_by(AttendanceLog.scanned_at.asc())
            ).all()
        )
        assert len(logs) == 2
        assert logs[0].scan_result == ScanResult.ACCEPTED
        assert logs[1].scan_result == ScanResult.ALREADY_USED
        expected_hash = hash_qr_token(qr_token)
        assert all(log.raw_qr_hash == expected_hash for log in logs)
    finally:
        db.close()


def test_checkin_authorization_roles_and_unauthorized_logging(
    attendance_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Admin and owning manager can scan; cross-club/view-only/participants get 403 + log."""
    client, testing_session, ids = attendance_env
    qr_a = create_qr_token(ids["t_valid"], ids["event_a"])

    # Unauthenticated -> 401
    assert (
        client.post(
            f"/api/v1/events/{ids['event_a']}/check-in",
            json={"qr_token": qr_a},
        ).status_code
        == 401
    )

    # Nonexistent event -> 404
    assert (
        client.post(
            f"/api/v1/events/{uuid.uuid4()}/check-in",
            json={"qr_token": qr_a},
            headers=_auth_headers(ids["admin"]),
        ).status_code
        == 404
    )

    # Participant, cross-club manager, and view-only organizer -> 403 + UNAUTHORIZED log
    for uid in (ids["participant"], ids["manager_b"], ids["view_only_org"]):
        resp = client.post(
            f"/api/v1/events/{ids['event_a']}/check-in",
            json={"qr_token": qr_a},
            headers=_auth_headers(uid),
        )
        assert resp.status_code == 403

    db = testing_session()
    try:
        unauth_logs = list(
            db.scalars(
                select(AttendanceLog).where(
                    AttendanceLog.event_id == ids["event_a"],
                    AttendanceLog.scan_result == ScanResult.UNAUTHORIZED,
                )
            ).all()
        )
        assert len(unauth_logs) == 3
    finally:
        db.close()

    # Owning club manager A succeeds on event_a
    mgr_resp = client.post(
        f"/api/v1/events/{ids['event_a']}/check-in",
        json={"qr_token": qr_a},
        headers=_auth_headers(ids["manager_a"]),
    )
    assert mgr_resp.status_code == 200
    assert mgr_resp.json()["scan_result"] == ScanResult.ACCEPTED

    # University admin succeeds on event_b
    qr_b = create_qr_token(ids["t_other_ev"], ids["event_b"])
    admin_resp = client.post(
        f"/api/v1/events/{ids['event_b']}/check-in",
        json={"qr_token": qr_b},
        headers=_auth_headers(ids["admin"]),
    )
    assert admin_resp.status_code == 200
    assert admin_resp.json()["scan_result"] == ScanResult.ACCEPTED


def test_checkin_invalid_wrong_event_cancelled_expired_and_hash_mismatch(
    attendance_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """All invalid, wrong-event, cancelled, expired, and hash-mismatch scans are logged."""
    client, testing_session, ids = attendance_env
    headers = _auth_headers(ids["scanner_org"])

    # 1. Malformed token -> INVALID_QR
    r_malformed = client.post(
        f"/api/v1/events/{ids['event_a']}/check-in",
        json={"qr_token": "not-a-valid-qr-token"},
        headers=headers,
    )
    assert r_malformed.status_code == 200
    assert r_malformed.json()["scan_result"] == ScanResult.INVALID_QR
    assert r_malformed.json()["accepted"] is False

    # 2. Invalid signature -> INVALID_QR
    valid_qr = create_qr_token(ids["t_valid"], ids["event_a"])
    tampered_sig = ".".join(valid_qr.split(".")[:3] + ["0" * 64])
    r_bad_sig = client.post(
        f"/api/v1/events/{ids['event_a']}/check-in",
        json={"qr_token": tampered_sig},
        headers=headers,
    )
    assert r_bad_sig.json()["scan_result"] == ScanResult.INVALID_QR

    # 3. Missing ticket -> INVALID_QR
    missing_qr = create_qr_token(uuid.uuid4(), ids["event_a"])
    r_missing = client.post(
        f"/api/v1/events/{ids['event_a']}/check-in",
        json={"qr_token": missing_qr},
        headers=headers,
    )
    assert r_missing.json()["scan_result"] == ScanResult.INVALID_QR

    # 4. Wrong event -> WRONG_EVENT
    other_ev_qr = create_qr_token(ids["t_other_ev"], ids["event_b"])
    r_wrong = client.post(
        f"/api/v1/events/{ids['event_a']}/check-in",
        json={"qr_token": other_ev_qr},
        headers=headers,
    )
    assert r_wrong.json()["scan_result"] == ScanResult.WRONG_EVENT

    # 5. Cancelled ticket -> TICKET_CANCELLED
    t_cancel_id = uuid.uuid4()
    t_cancel_qr = create_qr_token(t_cancel_id, ids["event_a"])
    t_exp_id = uuid.uuid4()
    t_exp_qr = create_qr_token(t_exp_id, ids["event_a"])
    t_mismatch_id = uuid.uuid4()
    t_mismatch_qr = create_qr_token(t_mismatch_id, ids["event_a"])

    db = testing_session()
    try:
        db.add_all(
            [
                Ticket(
                    id=t_cancel_id,
                    event_id=ids["event_a"],
                    category_id=ids["cat_a"],
                    participant_id=None,
                    holder_email="cancelled@estin.dz",
                    qr_token_hash=hash_qr_token(t_cancel_qr),
                    status=TicketStatus.CANCELLED,
                    cancelled_at=datetime.now(UTC),
                ),
                Ticket(
                    id=t_exp_id,
                    event_id=ids["event_a"],
                    category_id=ids["cat_a"],
                    participant_id=None,
                    holder_email="expired@estin.dz",
                    qr_token_hash=hash_qr_token(t_exp_qr),
                    status=TicketStatus.EXPIRED,
                ),
                Ticket(
                    id=t_mismatch_id,
                    event_id=ids["event_a"],
                    category_id=ids["cat_a"],
                    participant_id=None,
                    holder_email="mismatch@estin.dz",
                    qr_token_hash="f" * 64,
                    status=TicketStatus.VALID,
                ),
            ]
        )
        db.commit()
    finally:
        db.close()

    r_cancel = client.post(
        f"/api/v1/events/{ids['event_a']}/check-in",
        json={"qr_token": t_cancel_qr},
        headers=headers,
    )
    assert r_cancel.json()["scan_result"] == ScanResult.TICKET_CANCELLED

    # 6. Expired ticket -> TICKET_EXPIRED
    r_exp = client.post(
        f"/api/v1/events/{ids['event_a']}/check-in",
        json={"qr_token": t_exp_qr},
        headers=headers,
    )
    assert r_exp.json()["scan_result"] == ScanResult.TICKET_EXPIRED

    # 7. Hash mismatch -> INVALID_QR
    r_mismatch = client.post(
        f"/api/v1/events/{ids['event_a']}/check-in",
        json={"qr_token": t_mismatch_qr},
        headers=headers,
    )
    assert r_mismatch.json()["scan_result"] == ScanResult.INVALID_QR

    # Verify all 7 scan attempts were logged
    db = testing_session()
    try:
        logs = list(
            db.scalars(select(AttendanceLog).where(AttendanceLog.event_id == ids["event_a"])).all()
        )
        assert len(logs) == 7
    finally:
        db.close()


def test_list_attendance_authorization_scoping_and_pagination(
    attendance_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Listing requires VIEW_ATTENDANCE, scopes to event, paginates, and hides raw_qr_hash."""
    client, testing_session, ids = attendance_env

    # Unauthenticated -> 401
    assert client.get(f"/api/v1/events/{ids['event_a']}/attendance").status_code == 401

    # Nonexistent event -> 404
    assert (
        client.get(
            f"/api/v1/events/{uuid.uuid4()}/attendance",
            headers=_auth_headers(ids["admin"]),
        ).status_code
        == 404
    )

    # SCAN_TICKETS-only organizer, cross-club manager, and participant -> 403
    for uid in (ids["scanner_org"], ids["manager_b"], ids["participant"]):
        assert (
            client.get(
                f"/api/v1/events/{ids['event_a']}/attendance",
                headers=_auth_headers(uid),
            ).status_code
            == 403
        )

    # Empty attendance returns empty items with total=0
    empty_resp = client.get(
        f"/api/v1/events/{ids['event_a']}/attendance",
        headers=_auth_headers(ids["view_only_org"]),
    )
    assert empty_resp.status_code == 200
    assert empty_resp.json()["total"] == 0
    assert empty_resp.json()["items"] == []

    # Generate 2 scans on event_a and 1 scan on event_b
    qr_a = create_qr_token(ids["t_valid"], ids["event_a"])
    qr_b = create_qr_token(ids["t_other_ev"], ids["event_b"])
    assert (
        client.post(
            f"/api/v1/events/{ids['event_a']}/check-in",
            json={"qr_token": qr_a},
            headers=_auth_headers(ids["scanner_org"]),
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/v1/events/{ids['event_a']}/check-in",
            json={"qr_token": "invalid-qr-payload"},
            headers=_auth_headers(ids["scanner_org"]),
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/v1/events/{ids['event_b']}/check-in",
            json={"qr_token": qr_b},
            headers=_auth_headers(ids["manager_b"]),
        ).status_code
        == 200
    )

    # VIEW_ATTENDANCE organizer, owning manager_a, and admin see only event_a's 2 logs
    for uid in (ids["view_only_org"], ids["manager_a"], ids["admin"]):
        resp = client.get(
            f"/api/v1/events/{ids['event_a']}/attendance",
            headers=_auth_headers(uid),
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["event_id"] == str(ids["event_a"])
        assert body["total"] == 2
        assert len(body["items"]) == 2
        assert "raw_qr_hash" not in str(body)

    # Pagination: limit=1, offset=0 then offset=1 returns distinct logs newest-first
    page1 = client.get(
        f"/api/v1/events/{ids['event_a']}/attendance?limit=1&offset=0",
        headers=_auth_headers(ids["manager_a"]),
    ).json()
    page2 = client.get(
        f"/api/v1/events/{ids['event_a']}/attendance?limit=1&offset=1",
        headers=_auth_headers(ids["manager_a"]),
    ).json()
    assert page1["total"] == 2
    assert len(page1["items"]) == 1
    assert len(page2["items"]) == 1
    assert page1["items"][0]["id"] != page2["items"][0]["id"]

    # Filtering by scan_result=ACCEPTED returns only the accepted log with holder_email
    accepted_only = client.get(
        f"/api/v1/events/{ids['event_a']}/attendance?scan_result=ACCEPTED",
        headers=_auth_headers(ids["admin"]),
    ).json()
    assert accepted_only["total"] == 1
    assert accepted_only["items"][0]["holder_email"] == "attendee@estin.dz"
    assert accepted_only["items"][0]["checked_in_at"] is not None


def test_attendance_statistics_counts_rate_and_zero_ticket_event(
    attendance_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Statistics return accurate status counts, rate, zero-ticket safety, and authz."""
    client, testing_session, ids = attendance_env

    # Authorization checks
    assert client.get(f"/api/v1/events/{ids['event_a']}/attendance/statistics").status_code == 401
    assert (
        client.get(
            f"/api/v1/events/{ids['event_a']}/attendance/statistics",
            headers=_auth_headers(ids["scanner_org"]),
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/v1/events/{ids['event_a']}/attendance/statistics",
            headers=_auth_headers(ids["manager_b"]),
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/v1/events/{uuid.uuid4()}/attendance/statistics",
            headers=_auth_headers(ids["admin"]),
        ).status_code
        == 404
    )

    # Add 1 more VALID, 1 CANCELLED, 1 EXPIRED ticket to event_a; check in t_valid
    db = testing_session()
    try:
        t2_id = uuid.uuid4()
        t3_id = uuid.uuid4()
        t4_id = uuid.uuid4()
        db.add_all(
            [
                Ticket(
                    id=t2_id,
                    event_id=ids["event_a"],
                    category_id=ids["cat_a"],
                    participant_id=None,
                    holder_email="valid2@estin.dz",
                    qr_token_hash=hash_qr_token(create_qr_token(t2_id, ids["event_a"])),
                    status=TicketStatus.VALID,
                ),
                Ticket(
                    id=t3_id,
                    event_id=ids["event_a"],
                    category_id=ids["cat_a"],
                    participant_id=None,
                    holder_email="cancelled@estin.dz",
                    qr_token_hash=hash_qr_token(create_qr_token(t3_id, ids["event_a"])),
                    status=TicketStatus.CANCELLED,
                    cancelled_at=datetime.now(UTC),
                ),
                Ticket(
                    id=t4_id,
                    event_id=ids["event_a"],
                    category_id=ids["cat_a"],
                    participant_id=None,
                    holder_email="expired@estin.dz",
                    qr_token_hash=hash_qr_token(create_qr_token(t4_id, ids["event_a"])),
                    status=TicketStatus.EXPIRED,
                ),
            ]
        )
        db.commit()
    finally:
        db.close()

    # Check in t_valid (1 USED out of 2 active VALID+USED tickets -> 0.5 rate)
    assert (
        client.post(
            f"/api/v1/events/{ids['event_a']}/check-in",
            json={"qr_token": create_qr_token(ids["t_valid"], ids["event_a"])},
            headers=_auth_headers(ids["scanner_org"]),
        ).status_code
        == 200
    )

    stats = client.get(
        f"/api/v1/events/{ids['event_a']}/attendance/statistics",
        headers=_auth_headers(ids["view_only_org"]),
    )
    assert stats.status_code == 200
    body = stats.json()
    assert body["total_tickets"] == 4
    assert body["total_active_tickets"] == 2
    assert body["valid_tickets"] == 1
    assert body["used_tickets"] == 1
    assert body["cancelled_tickets"] == 1
    assert body["expired_tickets"] == 1
    assert body["checked_in_count"] == 1
    assert body["attendance_rate"] == 0.5
    assert body["scan_counts"][ScanResult.ACCEPTED] == 1

    # Zero-ticket event -> no division by zero, attendance_rate == 0.0
    db = testing_session()
    try:
        ev_row = db.get(Event, ids["event_b"])
        assert ev_row is not None
        t_b = db.get(Ticket, ids["t_other_ev"])
        assert t_b is not None
        db.delete(t_b)
        db.commit()
    finally:
        db.close()

    zero_stats = client.get(
        f"/api/v1/events/{ids['event_b']}/attendance/statistics",
        headers=_auth_headers(ids["manager_b"]),
    )
    assert zero_stats.status_code == 200
    zbody = zero_stats.json()
    assert zbody["total_tickets"] == 0
    assert zbody["total_active_tickets"] == 0
    assert zbody["checked_in_count"] == 0
    assert zbody["attendance_rate"] == 0.0
