import uuid
from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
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
    NotificationStatus,
    NotificationType,
    OutboxStatus,
    RegistrationStatus,
    RegistrationType,
)
from app.models.events import Event
from app.models.identity import Club, ClubMembership, PlatformRole, User
from app.models.notifications import Notification, OutboxEvent
from app.models.ticketing import TicketCategory
from app.services.notification_service import NotificationService


@pytest.fixture()
def notifications_env(
    tmp_path: Path,
) -> Generator[tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]], None, None]:
    """Provide an isolated SQLite TestClient with users, club, event, and categories."""
    db_file = tmp_path / "notifications_test.db"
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

        manager = User(
            platform_role_id=user_role.id,
            email="mgr@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Club Manager",
        )
        u1 = User(
            platform_role_id=user_role.id,
            email="u1@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="User One",
        )
        u2 = User(
            platform_role_id=user_role.id,
            email="u2@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="User Two",
        )
        db.add_all([manager, u1, u2])
        db.flush()

        club = Club(
            name="ByteCraft",
            slug="bytecraft",
            description="Tech Club",
            status=ClubStatus.ACTIVE,
            created_by_id=manager.id,
        )
        db.add(club)
        db.flush()
        db.add(
            ClubMembership(
                club_id=club.id,
                user_id=manager.id,
                role=ClubRole.MANAGER,
                is_active=True,
            )
        )

        now = datetime.now(UTC)
        ev_ind = Event(
            club_id=club.id,
            created_by_id=manager.id,
            title="Conf 2026",
            description="Conference",
            venue_name="Hall A",
            starts_at=now + timedelta(days=3),
            ends_at=now + timedelta(days=4),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.LIMITED,
            capacity=1,
            reserved_seats=0,
            registration_status=RegistrationStatus.OPEN,
        )
        ev_team = Event(
            club_id=club.id,
            created_by_id=manager.id,
            title="Hack 2026",
            description="Hackathon",
            venue_name="Hall B",
            starts_at=now + timedelta(days=5),
            ends_at=now + timedelta(days=6),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.TEAM,
            capacity_type=CapacityType.LIMITED,
            capacity=10,
            reserved_seats=0,
            minimum_team_size=2,
            maximum_team_size=4,
            registration_status=RegistrationStatus.OPEN,
        )
        db.add_all([ev_ind, ev_team])
        db.flush()

        cat_ind = TicketCategory(event_id=ev_ind.id, name="General", quota=1, reserved_count=0)
        cat_team = TicketCategory(event_id=ev_team.id, name="Standard", quota=10, reserved_count=0)
        db.add_all([cat_ind, cat_team])
        db.commit()

        ids = {
            "manager": manager.id,
            "u1": u1.id,
            "u2": u2.id,
            "club": club.id,
            "ev_ind": ev_ind.id,
            "ev_team": ev_team.id,
            "cat_ind": cat_ind.id,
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


def test_notification_listing_pagination_filtering_and_read_isolation(
    notifications_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Users list/filter/paginate only their own notifications and mark one/all read."""
    client, testing_session, ids = notifications_env
    u1_hdr = _auth_headers(ids["u1"])
    u2_hdr = _auth_headers(ids["u2"])

    assert client.get("/api/v1/notifications").status_code == 401

    db = testing_session()
    try:
        n1 = Notification(
            user_id=ids["u1"],
            event_id=ids["ev_ind"],
            type=NotificationType.RESERVATION_CONFIRMED,
            title="Ticket Confirmed",
            message="Seat reserved",
            channel_status=NotificationStatus.SENT,
            is_read=False,
        )
        n2 = Notification(
            user_id=ids["u1"],
            event_id=ids["ev_ind"],
            type=NotificationType.EVENT_UPDATED,
            title="Event Updated",
            message="New room",
            channel_status=NotificationStatus.SENT,
            is_read=False,
        )
        n3 = Notification(
            user_id=ids["u2"],
            event_id=ids["ev_ind"],
            type=NotificationType.EVENT_CANCELLED,
            title="Other User Notification",
            message="Private",
            channel_status=NotificationStatus.SENT,
            is_read=False,
        )
        db.add_all([n1, n2, n3])
        db.commit()
        n1_id, n3_id = n1.id, n3.id
    finally:
        db.close()

    # Listing & pagination
    page1 = client.get("/api/v1/notifications?limit=1&offset=0", headers=u1_hdr)
    assert page1.status_code == 200
    assert page1.json()["total"] == 2
    assert page1.json()["unread_count"] == 2
    assert len(page1.json()["items"]) == 1

    # Type filter
    by_type = client.get(
        f"/api/v1/notifications?type={NotificationType.EVENT_UPDATED.value}",
        headers=u1_hdr,
    )
    assert by_type.status_code == 200
    assert by_type.json()["total"] == 1
    assert by_type.json()["items"][0]["title"] == "Event Updated"

    # Cross-user ownership protection -> 403, missing -> 404
    assert client.post(f"/api/v1/notifications/{n3_id}/read", headers=u1_hdr).status_code == 403
    assert (
        client.post(f"/api/v1/notifications/{uuid.uuid4()}/read", headers=u1_hdr).status_code == 404
    )

    # Mark one read
    mark1 = client.post(f"/api/v1/notifications/{n1_id}/read", headers=u1_hdr)
    assert mark1.status_code == 200
    assert mark1.json()["is_read"] is True

    # Filter unread
    unread = client.get("/api/v1/notifications?is_read=false", headers=u1_hdr)
    assert unread.json()["total"] == 1
    assert unread.json()["unread_count"] == 1

    # Mark all read for u1 -> does not affect u2
    mark_all = client.post("/api/v1/notifications/read-all", headers=u1_hdr)
    assert mark_all.status_code == 200
    assert mark_all.json()["updated_count"] == 1

    u2_list = client.get("/api/v1/notifications", headers=u2_hdr)
    assert u2_list.json()["unread_count"] == 1


def test_outbox_processing_idempotency_retry_and_terminal_failure(
    notifications_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Outbox creates notifications idempotently, retries failures, and marks FAILED."""
    _, testing_session, ids = notifications_env
    service = NotificationService()

    db = testing_session()
    try:
        outbox_ok = OutboxEvent(
            event_id=ids["ev_ind"],
            aggregate_type="Ticket",
            aggregate_id=uuid.uuid4(),
            event_type=NotificationType.RESERVATION_CONFIRMED.value,
            payload_json={
                "notification_type": NotificationType.RESERVATION_CONFIRMED.value,
                "recipient_user_ids": [str(ids["u1"]), str(ids["u1"])],
                "title": "Confirmed",
                "message": "See you there",
            },
            status=OutboxStatus.PENDING,
        )
        # Pre-seed duplicate notification for outbox_ok + u1 to prove idempotency
        db.add(outbox_ok)
        db.flush()
        db.add(
            Notification(
                user_id=ids["u1"],
                event_id=ids["ev_ind"],
                outbox_event_id=outbox_ok.id,
                type=NotificationType.RESERVATION_CONFIRMED,
                title="Confirmed",
                message="Pre-existing",
                channel_status=NotificationStatus.SENT,
            )
        )

        # Malformed outbox event -> retries twice, then transitions to FAILED on max_retries=2
        outbox_bad = OutboxEvent(
            event_id=ids["ev_ind"],
            aggregate_type="Event",
            aggregate_id=ids["ev_ind"],
            event_type="INVALID_ENUM",
            payload_json={"notification_type": "INVALID_ENUM", "title": "Bad", "message": "Bad"},
            status=OutboxStatus.PENDING,
        )
        db.add(outbox_bad)
        db.commit()
        ok_id, bad_id = outbox_ok.id, outbox_bad.id
    finally:
        db.close()

    # First run: outbox_ok -> PROCESSED (0 new duplicates created), outbox_bad -> retry 1 (PENDING)
    db = testing_session()
    try:
        res1 = service.process_pending_outbox_events(db, max_retries=2)
        assert res1.processed_count == 1
        assert res1.notifications_created == 0
        assert res1.retried_count == 1
        assert res1.failed_count == 0
    finally:
        db.close()

    # Second run: outbox_ok not re-processed, outbox_bad -> retry 2 -> FAILED
    db = testing_session()
    try:
        res2 = service.process_pending_outbox_events(db, max_retries=2)
        assert res2.processed_count == 0
        assert res2.retried_count == 0
        assert res2.failed_count == 1

        ok_row = db.get(OutboxEvent, ok_id)
        bad_row = db.get(OutboxEvent, bad_id)
        assert ok_row is not None and bad_row is not None
        assert ok_row.status == OutboxStatus.PROCESSED
        assert ok_row.processed_at is not None
        assert bad_row.status == OutboxStatus.FAILED
        assert bad_row.retry_count == 2
        assert db.scalar(select(func.count(Notification.id))) == 1
    finally:
        db.close()


def test_business_integration_recipient_snapshot_and_rollback(
    notifications_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Reservations, team events, and event updates emit atomic outbox snapshots."""
    client, testing_session, ids = notifications_env
    u1_hdr = _auth_headers(ids["u1"])
    u2_hdr = _auth_headers(ids["u2"])
    mgr_hdr = _auth_headers(ids["manager"])
    notif_service = NotificationService()

    # 1. u1 reserves last seat on ev_ind -> 1 outbox event
    r1 = client.post(
        f"/api/v1/events/{ids['ev_ind']}/tickets",
        json={"category_id": str(ids["cat_ind"])},
        headers=u1_hdr,
    )
    assert r1.status_code == 201

    # 2. u2 fails to reserve (capacity=1) -> rollback must leave NO extra outbox event
    r2 = client.post(
        f"/api/v1/events/{ids['ev_ind']}/tickets",
        json={"category_id": str(ids["cat_ind"])},
        headers=u2_hdr,
    )
    assert r2.status_code == 409

    # 3. Manager updates ev_ind -> snapshots only u1 (before any later ticket could be added)
    upd = client.patch(
        f"/api/v1/events/{ids['ev_ind']}",
        json={"title": "Conf 2026 Updated"},
        headers=mgr_hdr,
    )
    assert upd.status_code == 200

    # 4. Team flow: create, invite u2, submit -> TEAM_APPLIED to manager, accept -> TEAM_ACCEPTED
    t_id = client.post(
        f"/api/v1/events/{ids['ev_team']}/teams",
        json={"name": "Outbox Squad"},
        headers=u1_hdr,
    ).json()["id"]
    m2_id = client.post(
        f"/api/v1/teams/{t_id}/members",
        json={"full_name": "User Two", "email": "u2@estin.dz"},
        headers=u1_hdr,
    ).json()["id"]
    inv_tok = client.post(
        f"/api/v1/teams/{t_id}/members/{m2_id}/invitations",
        json={},
        headers=u1_hdr,
    ).json()["invitation_token"]
    assert (
        client.post(
            "/api/v1/team-invitations/accept",
            json={"token": inv_tok},
            headers=u2_hdr,
        ).status_code
        == 200
    )
    app_id = client.post(f"/api/v1/teams/{t_id}/submit", headers=u1_hdr).json()["id"]
    assert client.post(f"/api/v1/applications/{app_id}/accept", headers=mgr_hdr).status_code == 200

    # Process all pending outbox events
    db = testing_session()
    try:
        result = notif_service.process_pending_outbox_events(db, batch_size=20)
        assert result.processed_count == 4
        assert result.notifications_created == 5
    finally:
        db.close()

    # u1: RESERVATION_CONFIRMED + EVENT_UPDATED + TEAM_ACCEPTED (3)
    u1_notifs = client.get("/api/v1/notifications", headers=u1_hdr).json()
    assert u1_notifs["total"] == 3
    assert {item["type"] for item in u1_notifs["items"]} == {
        NotificationType.RESERVATION_CONFIRMED.value,
        NotificationType.EVENT_UPDATED.value,
        NotificationType.TEAM_ACCEPTED.value,
    }

    # u2: TEAM_ACCEPTED only (1) — did not get RESERVATION_CONFIRMED on rolled-back reserve
    u2_notifs = client.get("/api/v1/notifications", headers=u2_hdr).json()
    assert u2_notifs["total"] == 1
    assert u2_notifs["items"][0]["type"] == NotificationType.TEAM_ACCEPTED.value

    # manager: TEAM_APPLIED (1)
    mgr_notifs = client.get("/api/v1/notifications", headers=mgr_hdr).json()
    assert mgr_notifs["total"] == 1
    assert mgr_notifs["items"][0]["type"] == NotificationType.TEAM_APPLIED.value


def test_event_cancelled_and_team_rejected_outbox_notifications(
    notifications_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """EVENT_CANCELLED notifies active ticket holders; TEAM_REJECTED notifies team members."""
    client, testing_session, ids = notifications_env
    u1_hdr = _auth_headers(ids["u1"])
    u2_hdr = _auth_headers(ids["u2"])
    mgr_hdr = _auth_headers(ids["manager"])
    notif_service = NotificationService()

    # Reserve u1 on ev_ind, then cancel ev_ind
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_ind']}/tickets",
            json={"category_id": str(ids["cat_ind"])},
            headers=u1_hdr,
        ).status_code
        == 201
    )
    assert client.post(f"/api/v1/events/{ids['ev_ind']}/cancel", headers=mgr_hdr).status_code == 200

    # Submit team (u1 + u2) on ev_team, then reject it
    t_id = client.post(
        f"/api/v1/events/{ids['ev_team']}/teams",
        json={"name": "Rejected Squad"},
        headers=u1_hdr,
    ).json()["id"]
    m2_id = client.post(
        f"/api/v1/teams/{t_id}/members",
        json={"full_name": "User Two", "email": "u2@estin.dz"},
        headers=u1_hdr,
    ).json()["id"]
    inv_tok = client.post(
        f"/api/v1/teams/{t_id}/members/{m2_id}/invitations",
        json={},
        headers=u1_hdr,
    ).json()["invitation_token"]
    assert (
        client.post(
            "/api/v1/team-invitations/accept",
            json={"token": inv_tok},
            headers=u2_hdr,
        ).status_code
        == 200
    )
    app_id = client.post(f"/api/v1/teams/{t_id}/submit", headers=u1_hdr).json()["id"]
    assert (
        client.post(
            f"/api/v1/applications/{app_id}/reject",
            json={"rejection_reason": "Missing architecture summary"},
            headers=mgr_hdr,
        ).status_code
        == 200
    )

    db = testing_session()
    try:
        pending_types = {
            row.event_type
            for row in db.scalars(
                select(OutboxEvent).where(OutboxEvent.status == OutboxStatus.PENDING)
            ).all()
        }
        assert NotificationType.EVENT_CANCELLED.value in pending_types
        assert NotificationType.TEAM_REJECTED.value in pending_types

        res = notif_service.process_pending_outbox_events(db, batch_size=20)
        assert res.processed_count == 4
    finally:
        db.close()

    u1_types = {
        item["type"] for item in client.get("/api/v1/notifications", headers=u1_hdr).json()["items"]
    }
    u2_types = {
        item["type"] for item in client.get("/api/v1/notifications", headers=u2_hdr).json()["items"]
    }
    assert NotificationType.EVENT_CANCELLED.value in u1_types
    assert NotificationType.TEAM_REJECTED.value in u1_types
    assert NotificationType.TEAM_REJECTED.value in u2_types
    assert NotificationType.EVENT_CANCELLED.value not in u2_types


def test_event_update_recipient_snapshot_isolation(
    notifications_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """User B reserving after an event update must NOT receive that earlier EVENT_UPDATED."""
    client, testing_session, ids = notifications_env
    u1_hdr = _auth_headers(ids["u1"])
    u2_hdr = _auth_headers(ids["u2"])
    mgr_hdr = _auth_headers(ids["manager"])
    notif_service = NotificationService()

    # Allow 2 seats on ev_ind and cat_ind
    db = testing_session()
    try:
        ev = db.get(Event, ids["ev_ind"])
        cat = db.get(TicketCategory, ids["cat_ind"])
        assert ev is not None and cat is not None
        ev.capacity = 2
        cat.quota = 2
        db.commit()
    finally:
        db.close()

    # 1. User A (u1) reserves a ticket
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_ind']}/tickets",
            json={"category_id": str(ids["cat_ind"])},
            headers=u1_hdr,
        ).status_code
        == 201
    )

    # 2. Event update occurs (must snapshot only u1)
    assert (
        client.patch(
            f"/api/v1/events/{ids['ev_ind']}",
            json={"venue_name": "Grand Amphitheater"},
            headers=mgr_hdr,
        ).status_code
        == 200
    )

    # 3. User B (u2) reserves a ticket AFTER the update
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_ind']}/tickets",
            json={"category_id": str(ids["cat_ind"])},
            headers=u2_hdr,
        ).status_code
        == 201
    )

    # 4. Process all pending outbox events
    db = testing_session()
    try:
        res = notif_service.process_pending_outbox_events(db, batch_size=20)
        assert res.processed_count == 3
        assert res.notifications_created == 3
    finally:
        db.close()

    # 5. Only u1 receives EVENT_UPDATED; u2 receives only RESERVATION_CONFIRMED
    u1_types = {
        item["type"] for item in client.get("/api/v1/notifications", headers=u1_hdr).json()["items"]
    }
    u2_types = [
        item["type"] for item in client.get("/api/v1/notifications", headers=u2_hdr).json()["items"]
    ]
    assert u1_types == {
        NotificationType.RESERVATION_CONFIRMED.value,
        NotificationType.EVENT_UPDATED.value,
    }
    assert u2_types == [NotificationType.RESERVATION_CONFIRMED.value]
