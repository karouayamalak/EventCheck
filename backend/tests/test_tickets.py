import uuid
from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session, sessionmaker

import app.models  # noqa: F401
from app.core.security import (
    create_access_token,
    hash_password,
    hash_qr_token,
    verify_qr_token,
)
from app.db.base import Base
from app.db.seed import DEFAULT_USER_ROLE_CODE, seed_initial_data
from app.db.session import get_db
from app.main import app
from app.models.enums import (
    CapacityType,
    ClubStatus,
    EventStatus,
    RegistrationStatus,
    RegistrationType,
    TicketStatus,
)
from app.models.events import Event
from app.models.identity import Club, PlatformRole, User
from app.models.ticketing import Ticket, TicketCategory


@pytest.fixture()
def tickets_env(
    tmp_path: Path,
) -> Generator[tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]], None, None]:
    """Provide an isolated SQLite TestClient with seeded users, clubs, events, and categories."""
    db_file = tmp_path / "tickets_api_test.db"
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
        assert user_role is not None

        p1 = User(
            platform_role_id=user_role.id,
            email="p1@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Participant One",
        )
        p2 = User(
            platform_role_id=user_role.id,
            email="p2@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Participant Two",
        )
        db.add_all([p1, p2])
        db.flush()

        club = Club(
            name="ByteCraft",
            slug="bytecraft",
            description="Tech Club",
            status=ClubStatus.ACTIVE,
            created_by_id=p1.id,
        )
        db.add(club)
        db.flush()

        now = datetime.now(UTC)

        # Open INDIVIDUAL event with limited capacity (2) and categories
        ev_open = Event(
            club_id=club.id,
            created_by_id=p1.id,
            title="Open Conference",
            description="Conference",
            venue_name="Auditorium",
            starts_at=now + timedelta(days=4),
            ends_at=now + timedelta(days=4, hours=4),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.LIMITED,
            capacity=2,
            reserved_seats=0,
            registration_deadline=now + timedelta(days=3),
            registration_status=RegistrationStatus.OPEN,
        )
        # TEAM hackathon event (must reject individual reservations)
        ev_team = Event(
            club_id=club.id,
            created_by_id=p1.id,
            title="Hackathon",
            description="Team event",
            venue_name="Lab",
            starts_at=now + timedelta(days=6),
            ends_at=now + timedelta(days=7),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.TEAM,
            capacity_type=CapacityType.LIMITED,
            capacity=20,
            reserved_seats=0,
            minimum_team_size=2,
            maximum_team_size=4,
            registration_status=RegistrationStatus.OPEN,
        )
        # Closed registration / draft / expired deadline events
        ev_draft = Event(
            club_id=club.id,
            created_by_id=p1.id,
            title="Draft Event",
            description="Draft",
            venue_name="Room 1",
            starts_at=now + timedelta(days=5),
            ends_at=now + timedelta(days=5, hours=2),
            status=EventStatus.DRAFT,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.UNLIMITED,
            registration_status=RegistrationStatus.OPEN,
        )
        ev_closed = Event(
            club_id=club.id,
            created_by_id=p1.id,
            title="Closed Reg Event",
            description="Closed",
            venue_name="Room 2",
            starts_at=now + timedelta(days=5),
            ends_at=now + timedelta(days=5, hours=2),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.UNLIMITED,
            registration_status=RegistrationStatus.CLOSED,
        )
        ev_expired_deadline = Event(
            club_id=club.id,
            created_by_id=p1.id,
            title="Expired Deadline Event",
            description="Expired",
            venue_name="Room 3",
            starts_at=now + timedelta(days=5),
            ends_at=now + timedelta(days=5, hours=2),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.UNLIMITED,
            registration_deadline=now - timedelta(minutes=5),
            registration_status=RegistrationStatus.OPEN,
        )
        ev_ended = Event(
            club_id=club.id,
            created_by_id=p1.id,
            title="Ended Event",
            description="Ended",
            venue_name="Room 4",
            starts_at=now - timedelta(hours=5),
            ends_at=now - timedelta(hours=1),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.UNLIMITED,
            registration_status=RegistrationStatus.OPEN,
        )
        db.add_all([ev_open, ev_team, ev_draft, ev_closed, ev_expired_deadline, ev_ended])
        db.flush()

        cat_std = TicketCategory(
            event_id=ev_open.id,
            name="Standard",
            quota=1,
            reserved_count=0,
            is_active=True,
        )
        cat_unlim = TicketCategory(
            event_id=ev_open.id,
            name="VIP",
            quota=None,
            reserved_count=0,
            is_active=True,
        )
        cat_inactive = TicketCategory(
            event_id=ev_open.id,
            name="Inactive",
            quota=10,
            reserved_count=0,
            is_active=False,
        )
        cat_team = TicketCategory(
            event_id=ev_team.id,
            name="Standard",
            quota=20,
            reserved_count=0,
            is_active=True,
        )
        cat_draft = TicketCategory(
            event_id=ev_draft.id,
            name="Standard",
            quota=None,
            reserved_count=0,
            is_active=True,
        )
        cat_closed = TicketCategory(
            event_id=ev_closed.id,
            name="Standard",
            quota=None,
            reserved_count=0,
            is_active=True,
        )
        cat_expired = TicketCategory(
            event_id=ev_expired_deadline.id,
            name="Standard",
            quota=None,
            reserved_count=0,
            is_active=True,
        )
        cat_ended = TicketCategory(
            event_id=ev_ended.id,
            name="Standard",
            quota=None,
            reserved_count=0,
            is_active=True,
        )
        db.add_all(
            [
                cat_std,
                cat_unlim,
                cat_inactive,
                cat_team,
                cat_draft,
                cat_closed,
                cat_expired,
                cat_ended,
            ]
        )
        db.commit()

        ids = {
            "p1": p1.id,
            "p2": p2.id,
            "ev_open": ev_open.id,
            "ev_team": ev_team.id,
            "ev_draft": ev_draft.id,
            "ev_closed": ev_closed.id,
            "ev_expired": ev_expired_deadline.id,
            "ev_ended": ev_ended.id,
            "cat_std": cat_std.id,
            "cat_unlim": cat_unlim.id,
            "cat_inactive": cat_inactive.id,
            "cat_team": cat_team.id,
            "cat_draft": cat_draft.id,
            "cat_closed": cat_closed.id,
            "cat_expired": cat_expired.id,
            "cat_ended": cat_ended.id,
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


def test_reserve_ticket_success_qr_security_and_duplicate_rejected(
    tickets_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Reserve ticket cleanly, return signed QR without hash/secret, and block duplicates."""
    client, testing_session, ids = tickets_env

    # Unauthenticated -> 401
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_open']}/tickets",
            json={"category_id": str(ids["cat_std"])},
        ).status_code
        == 401
    )

    # Successful reservation -> 201
    resp = client.post(
        f"/api/v1/events/{ids['ev_open']}/tickets",
        json={"category_id": str(ids["cat_std"])},
        headers=_auth(ids["p1"]),
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["status"] == TicketStatus.VALID.value
    assert data["participant_id"] == str(ids["p1"])
    assert data["event"]["id"] == str(ids["ev_open"])
    assert data["category"]["id"] == str(ids["cat_std"])
    assert "qr_token_hash" not in data
    assert "qr_hmac_secret_key" not in data

    tid, eid = verify_qr_token(data["qr_token"])
    assert tid == uuid.UUID(data["id"])
    assert eid == ids["ev_open"]

    # Verify DB stores only SHA-256 hash & increments counters
    db = testing_session()
    try:
        t = db.get(Ticket, tid)
        ev = db.get(Event, ids["ev_open"])
        cat = db.get(TicketCategory, ids["cat_std"])
        assert t is not None and ev is not None and cat is not None
        assert t.qr_token_hash == hash_qr_token(data["qr_token"])
        assert ev.reserved_seats == 1
        assert cat.reserved_count == 1
    finally:
        db.close()

    # Duplicate active ticket for same participant -> 409 and counters stay 1
    dup = client.post(
        f"/api/v1/events/{ids['ev_open']}/tickets",
        json={"category_id": str(ids["cat_unlim"])},
        headers=_auth(ids["p1"]),
    )
    assert dup.status_code == 409


def test_reserve_ticket_rejects_team_closed_draft_expired_and_bad_categories(
    tickets_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Reject TEAM events, non-published/closed/expired/ended events, and invalid categories."""
    client, _sf, ids = tickets_env
    h = _auth(ids["p1"])

    assert (
        client.post(
            f"/api/v1/events/{ids['ev_team']}/tickets",
            json={"category_id": str(ids["cat_team"])},
            headers=h,
        ).status_code
        == 409
    )
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_draft']}/tickets",
            json={"category_id": str(ids["cat_draft"])},
            headers=h,
        ).status_code
        == 409
    )
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_closed']}/tickets",
            json={"category_id": str(ids["cat_closed"])},
            headers=h,
        ).status_code
        == 409
    )
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_expired']}/tickets",
            json={"category_id": str(ids["cat_expired"])},
            headers=h,
        ).status_code
        == 409
    )
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_ended']}/tickets",
            json={"category_id": str(ids["cat_ended"])},
            headers=h,
        ).status_code
        == 409
    )
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_open']}/tickets",
            json={"category_id": str(ids["cat_inactive"])},
            headers=h,
        ).status_code
        == 409
    )
    # Category belonging to another event -> 404
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_open']}/tickets",
            json={"category_id": str(ids["cat_team"])},
            headers=h,
        ).status_code
        == 404
    )
    # Unknown event -> 404
    assert (
        client.post(
            f"/api/v1/events/{uuid.uuid4()}/tickets",
            json={"category_id": str(ids["cat_std"])},
            headers=h,
        ).status_code
        == 404
    )


def test_category_quota_and_event_capacity_limits(
    tickets_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Enforce both category quota and overall event capacity (even with unlimited category)."""
    client, testing_session, ids = tickets_env

    # P1 takes the only seat in cat_std (quota=1)
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_open']}/tickets",
            json={"category_id": str(ids["cat_std"])},
            headers=_auth(ids["p1"]),
        ).status_code
        == 201
    )

    # P2 blocked from cat_std because category quota is reached (1/1) -> 409
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_open']}/tickets",
            json={"category_id": str(ids["cat_std"])},
            headers=_auth(ids["p2"]),
        ).status_code
        == 409
    )

    # P2 takes the 2nd overall event seat using unlimited VIP category -> 201
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_open']}/tickets",
            json={"category_id": str(ids["cat_unlim"])},
            headers=_auth(ids["p2"]),
        ).status_code
        == 201
    )

    # A 3rd user cannot bypass event capacity (2/2) even via unlimited VIP category
    db = testing_session()
    try:
        role = db.scalar(select(PlatformRole).where(PlatformRole.code == DEFAULT_USER_ROLE_CODE))
        assert role is not None
        p3 = User(
            platform_role_id=role.id,
            email="p3@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Participant Three",
        )
        db.add(p3)
        db.commit()
        p3_id = p3.id
    finally:
        db.close()

    assert (
        client.post(
            f"/api/v1/events/{ids['ev_open']}/tickets",
            json={"category_id": str(ids["cat_unlim"])},
            headers=_auth(p3_id),
        ).status_code
        == 409
    )


def test_list_get_and_cancel_ticket_ownership_and_lifecycle(
    tickets_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """List/get tickets with ownership enforcement, cancel releases seats, and allows re-reserve."""
    client, testing_session, ids = tickets_env

    created = client.post(
        f"/api/v1/events/{ids['ev_open']}/tickets",
        json={"category_id": str(ids["cat_std"])},
        headers=_auth(ids["p1"]),
    )
    assert created.status_code == 201
    ticket_id = created.json()["id"]
    issued_qr = created.json()["qr_token"]

    # GET /tickets/me returns P1's ticket with reproducible QR; P2 sees []
    my_list = client.get("/api/v1/tickets/me", headers=_auth(ids["p1"]))
    assert my_list.status_code == 200
    assert len(my_list.json()) == 1
    assert my_list.json()[0]["qr_token"] == issued_qr
    assert client.get("/api/v1/tickets/me", headers=_auth(ids["p2"])).json() == []

    # GET /tickets/{id} ownership check
    assert client.get(f"/api/v1/tickets/{ticket_id}", headers=_auth(ids["p1"])).status_code == 200
    assert client.get(f"/api/v1/tickets/{ticket_id}", headers=_auth(ids["p2"])).status_code == 403
    assert (
        client.get(f"/api/v1/tickets/{uuid.uuid4()}", headers=_auth(ids["p1"])).status_code == 404
    )

    # P2 cannot cancel P1's ticket
    assert (
        client.post(f"/api/v1/tickets/{ticket_id}/cancel", headers=_auth(ids["p2"])).status_code
        == 403
    )

    # P1 cancels -> 200, counters decremented to 0
    cancelled = client.post(f"/api/v1/tickets/{ticket_id}/cancel", headers=_auth(ids["p1"]))
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == TicketStatus.CANCELLED.value

    db = testing_session()
    try:
        ev = db.get(Event, ids["ev_open"])
        cat = db.get(TicketCategory, ids["cat_std"])
        assert ev is not None and cat is not None
        assert ev.reserved_seats == 0
        assert cat.reserved_count == 0
    finally:
        db.close()

    # Cancelling again -> 409
    assert (
        client.post(f"/api/v1/tickets/{ticket_id}/cancel", headers=_auth(ids["p1"])).status_code
        == 409
    )

    # Re-reserving after cancellation succeeds
    re_res = client.post(
        f"/api/v1/events/{ids['ev_open']}/tickets",
        json={"category_id": str(ids["cat_std"])},
        headers=_auth(ids["p1"]),
    )
    assert re_res.status_code == 201
    new_tid = uuid.UUID(re_res.json()["id"])

    # USED ticket cannot be cancelled -> 409; started event ticket cannot be cancelled -> 409
    db = testing_session()
    try:
        t_used = db.get(Ticket, new_tid)
        assert t_used is not None
        t_used.status = TicketStatus.USED
        t_used.checked_in_at = datetime.now(UTC)
        db.commit()
    finally:
        db.close()

    assert (
        client.post(f"/api/v1/tickets/{new_tid}/cancel", headers=_auth(ids["p1"])).status_code
        == 409
    )

    # Verify total tickets count in DB for ev_open is 2 (1 CANCELLED, 1 USED)
    db = testing_session()
    try:
        total = db.scalar(
            select(func.count()).select_from(Ticket).where(Ticket.event_id == ids["ev_open"])
        )
        assert total == 2
    finally:
        db.close()


def test_cancel_after_event_starts_rejected(
    tickets_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Valid ticket cannot be cancelled once event.starts_at has passed."""
    client, testing_session, ids = tickets_env

    created = client.post(
        f"/api/v1/events/{ids['ev_open']}/tickets",
        json={"category_id": str(ids["cat_std"])},
        headers=_auth(ids["p1"]),
    )
    assert created.status_code == 201
    ticket_id = created.json()["id"]

    db = testing_session()
    try:
        ev = db.get(Event, ids["ev_open"])
        assert ev is not None
        ev.starts_at = datetime.now(UTC) - timedelta(minutes=10)
        db.commit()
    finally:
        db.close()

    assert (
        client.post(f"/api/v1/tickets/{ticket_id}/cancel", headers=_auth(ids["p1"])).status_code
        == 409
    )
