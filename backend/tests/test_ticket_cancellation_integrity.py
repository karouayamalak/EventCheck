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
def cancel_integrity_env(
    tmp_path: Path,
) -> Generator[tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]], None, None]:
    """Provide an isolated SQLite DB with a reserved ticket for counter integrity tests."""
    db_file = tmp_path / "cancel_integrity.db"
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

        user = User(
            platform_role_id=user_role.id,
            email="participant@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Participant",
        )
        db.add(user)
        db.flush()

        club = Club(
            name="Tech Club",
            slug="tech-club",
            description="Club",
            status=ClubStatus.ACTIVE,
            created_by_id=user.id,
        )
        db.add(club)
        db.flush()

        now = datetime.now(UTC)
        ev = Event(
            club_id=club.id,
            created_by_id=user.id,
            title="Workshop",
            description="Desc",
            venue_name="Hall",
            starts_at=now + timedelta(days=3),
            ends_at=now + timedelta(days=3, hours=3),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.LIMITED,
            capacity=20,
            reserved_seats=0,
            registration_status=RegistrationStatus.OPEN,
        )
        db.add(ev)
        db.flush()

        cat = TicketCategory(
            event_id=ev.id,
            name="Standard",
            quota=20,
            reserved_count=0,
            is_active=True,
        )
        db.add(cat)
        db.commit()

        ids = {"user": user.id, "event": ev.id, "category": cat.id}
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


def test_cancel_fails_and_rolls_back_when_counters_are_inconsistent(
    cancel_integrity_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Cancellation must fail and keep ticket VALID if reserved_seats or reserved_count is 0."""
    client, testing_session, ids = cancel_integrity_env
    headers = {"Authorization": f"Bearer {create_access_token(subject=str(ids['user']))}"}

    res = client.post(
        f"/api/v1/events/{ids['event']}/tickets",
        json={"category_id": str(ids["category"])},
        headers=headers,
    )
    assert res.status_code == 201
    ticket_id = uuid.UUID(res.json()["id"])

    # Corrupt Event.reserved_seats to 0 while category.reserved_count is 1
    db = testing_session()
    try:
        ev = db.get(Event, ids["event"])
        assert ev is not None
        ev.reserved_seats = 0
        db.commit()
    finally:
        db.close()

    fail1 = client.post(f"/api/v1/tickets/{ticket_id}/cancel", headers=headers)
    assert fail1.status_code == 500

    db = testing_session()
    try:
        ticket = db.get(Ticket, ticket_id)
        ev = db.get(Event, ids["event"])
        cat = db.get(TicketCategory, ids["category"])
        assert ticket is not None and ev is not None and cat is not None
        assert ticket.status == TicketStatus.VALID
        assert ticket.cancelled_at is None
        assert cat.reserved_count == 1
        assert ev.reserved_seats == 0

        # Now restore ev.reserved_seats = 1 and corrupt cat.reserved_count = 0
        ev.reserved_seats = 1
        cat.reserved_count = 0
        db.commit()
    finally:
        db.close()

    fail2 = client.post(f"/api/v1/tickets/{ticket_id}/cancel", headers=headers)
    assert fail2.status_code == 500

    db = testing_session()
    try:
        ticket = db.get(Ticket, ticket_id)
        ev = db.get(Event, ids["event"])
        assert ticket is not None and ev is not None
        assert ticket.status == TicketStatus.VALID
        assert ticket.cancelled_at is None
        assert ev.reserved_seats == 1
    finally:
        db.close()
