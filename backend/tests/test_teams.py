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
from app.db.seed import DEFAULT_USER_ROLE_CODE, seed_initial_data
from app.db.session import get_db
from app.main import app
from app.models.enums import (
    CapacityType,
    ClubStatus,
    EventStatus,
    InvitationStatus,
    RegistrationStatus,
    RegistrationType,
    TeamMemberRole,
)
from app.models.events import Event
from app.models.identity import Club, PlatformRole, User
from app.models.teams import Team, TeamApplication, TeamInvitation, TeamMember
from app.models.ticketing import Ticket


@pytest.fixture()
def teams_env(
    tmp_path: Path,
) -> Generator[tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]], None, None]:
    """Provide an isolated SQLite TestClient with seeded users, clubs, and events."""
    db_file = tmp_path / "teams_api_test.db"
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

        u1 = User(
            platform_role_id=user_role.id,
            email="leader1@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Leader One",
        )
        u2 = User(
            platform_role_id=user_role.id,
            email="leader2@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Leader Two",
        )
        db.add_all([u1, u2])
        db.flush()

        club = Club(
            name="ByteCraft",
            slug="bytecraft",
            description="Tech Club",
            status=ClubStatus.ACTIVE,
            created_by_id=u1.id,
        )
        db.add(club)
        db.flush()

        now = datetime.now(UTC)

        ev_team_open = Event(
            club_id=club.id,
            created_by_id=u1.id,
            title="HackESTIN 2026",
            description="Annual Hackathon",
            venue_name="Main Hall",
            starts_at=now + timedelta(days=5),
            ends_at=now + timedelta(days=6),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.TEAM,
            capacity_type=CapacityType.LIMITED,
            capacity=40,
            reserved_seats=0,
            minimum_team_size=2,
            maximum_team_size=4,
            registration_deadline=now + timedelta(days=4),
            registration_status=RegistrationStatus.OPEN,
        )
        ev_team_open_2 = Event(
            club_id=club.id,
            created_by_id=u1.id,
            title="AI Hack 2026",
            description="AI Hackathon",
            venue_name="Lab B",
            starts_at=now + timedelta(days=10),
            ends_at=now + timedelta(days=11),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.TEAM,
            capacity_type=CapacityType.UNLIMITED,
            capacity=None,
            reserved_seats=0,
            minimum_team_size=2,
            maximum_team_size=5,
            registration_deadline=now + timedelta(days=9),
            registration_status=RegistrationStatus.OPEN,
        )
        ev_individual = Event(
            club_id=club.id,
            created_by_id=u1.id,
            title="Tech Talk",
            description="Individual Talk",
            venue_name="Auditorium",
            starts_at=now + timedelta(days=3),
            ends_at=now + timedelta(days=3, hours=2),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.LIMITED,
            capacity=50,
            reserved_seats=0,
            registration_status=RegistrationStatus.OPEN,
        )
        ev_draft = Event(
            club_id=club.id,
            created_by_id=u1.id,
            title="Draft Hackathon",
            description="Not published",
            venue_name="Room 1",
            starts_at=now + timedelta(days=7),
            ends_at=now + timedelta(days=8),
            status=EventStatus.DRAFT,
            registration_type=RegistrationType.TEAM,
            capacity_type=CapacityType.LIMITED,
            capacity=20,
            reserved_seats=0,
            minimum_team_size=2,
            maximum_team_size=4,
            registration_status=RegistrationStatus.OPEN,
        )
        ev_closed = Event(
            club_id=club.id,
            created_by_id=u1.id,
            title="Closed Hackathon",
            description="Registration closed",
            venue_name="Room 2",
            starts_at=now + timedelta(days=7),
            ends_at=now + timedelta(days=8),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.TEAM,
            capacity_type=CapacityType.LIMITED,
            capacity=20,
            reserved_seats=0,
            minimum_team_size=2,
            maximum_team_size=4,
            registration_status=RegistrationStatus.CLOSED,
        )
        ev_expired_deadline = Event(
            club_id=club.id,
            created_by_id=u1.id,
            title="Expired Deadline Hackathon",
            description="Past deadline",
            venue_name="Room 3",
            starts_at=now + timedelta(days=2),
            ends_at=now + timedelta(days=3),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.TEAM,
            capacity_type=CapacityType.LIMITED,
            capacity=20,
            reserved_seats=0,
            minimum_team_size=2,
            maximum_team_size=4,
            registration_deadline=now - timedelta(hours=1),
            registration_status=RegistrationStatus.OPEN,
        )
        ev_ended = Event(
            club_id=club.id,
            created_by_id=u1.id,
            title="Ended Hackathon",
            description="Already ended",
            venue_name="Room 4",
            starts_at=now - timedelta(days=2),
            ends_at=now - timedelta(days=1),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.TEAM,
            capacity_type=CapacityType.LIMITED,
            capacity=20,
            reserved_seats=0,
            minimum_team_size=2,
            maximum_team_size=4,
            registration_status=RegistrationStatus.OPEN,
        )
        db.add_all(
            [
                ev_team_open,
                ev_team_open_2,
                ev_individual,
                ev_draft,
                ev_closed,
                ev_expired_deadline,
                ev_ended,
            ]
        )
        db.commit()

        ids = {
            "u1": u1.id,
            "u2": u2.id,
            "ev_team_open": ev_team_open.id,
            "ev_team_open_2": ev_team_open_2.id,
            "ev_individual": ev_individual.id,
            "ev_draft": ev_draft.id,
            "ev_closed": ev_closed.id,
            "ev_expired_deadline": ev_expired_deadline.id,
            "ev_ended": ev_ended.id,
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


def test_create_team_success_and_leader_membership(
    teams_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Creating a team sets up Team and LEADER TeamMember atomically without tickets/invites."""
    client, testing_session, ids = teams_env

    resp = client.post(
        f"/api/v1/events/{ids['ev_team_open']}/teams",
        json={"name": "  Byte Builders  "},
        headers=_auth_headers(ids["u1"]),
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["name"] == "Byte Builders"
    assert body["event_id"] == str(ids["ev_team_open"])
    assert body["leader_user_id"] == str(ids["u1"])
    assert body["application"] is None
    assert len(body["members"]) == 1

    leader_member = body["members"][0]
    assert leader_member["user_id"] == str(ids["u1"])
    assert leader_member["email"] == "leader1@estin.dz"
    assert leader_member["full_name"] == "Leader One"
    assert leader_member["role"] == TeamMemberRole.LEADER
    assert leader_member["invitation_status"] == InvitationStatus.ACCEPTED

    db = testing_session()
    try:
        assert db.scalar(select(func.count(Team.id))) == 1
        assert db.scalar(select(func.count(TeamMember.id))) == 1
        assert db.scalar(select(func.count(TeamInvitation.id))) == 0
        assert db.scalar(select(func.count(TeamApplication.id))) == 0
        assert db.scalar(select(func.count(Ticket.id))) == 0
    finally:
        db.close()


def test_create_team_duplicate_name_case_insensitive_and_same_name_across_events(
    teams_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Team names are unique case-insensitively per event, but reusable across events."""
    client, _, ids = teams_env

    r1 = client.post(
        f"/api/v1/events/{ids['ev_team_open']}/teams",
        json={"name": "Alpha Squad"},
        headers=_auth_headers(ids["u1"]),
    )
    assert r1.status_code == 201

    # Different user, same event, different capitalization -> 409
    r_dup = client.post(
        f"/api/v1/events/{ids['ev_team_open']}/teams",
        json={"name": "  alpha squad "},
        headers=_auth_headers(ids["u2"]),
    )
    assert r_dup.status_code == 409

    # Same user cannot create a second team with a different name in the same event -> 409
    r_conflict_member = client.post(
        f"/api/v1/events/{ids['ev_team_open']}/teams",
        json={"name": "Beta Squad"},
        headers=_auth_headers(ids["u1"]),
    )
    assert r_conflict_member.status_code == 409

    # Different event, same team name -> 201
    r_other_event = client.post(
        f"/api/v1/events/{ids['ev_team_open_2']}/teams",
        json={"name": "alpha squad"},
        headers=_auth_headers(ids["u2"]),
    )
    assert r_other_event.status_code == 201


def test_create_team_rejects_invalid_events_and_lifecycle_states(
    teams_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Nonexistent, INDIVIDUAL, DRAFT, CLOSED, past-deadline, and ended events are rejected."""
    client, _, ids = teams_env
    headers = _auth_headers(ids["u1"])

    assert (
        client.post(
            f"/api/v1/events/{uuid.uuid4()}/teams",
            json={"name": "Ghost Team"},
            headers=headers,
        ).status_code
        == 404
    )

    for key in ("ev_individual", "ev_draft", "ev_closed", "ev_expired_deadline", "ev_ended"):
        resp = client.post(
            f"/api/v1/events/{ids[key]}/teams",
            json={"name": "Valid Name"},
            headers=headers,
        )
        assert resp.status_code == 409, f"Expected 409 for {key}, got {resp.status_code}"


def test_create_team_rejects_blank_names_and_unauthenticated_requests(
    teams_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Blank team names return 422 and missing/invalid auth returns 401."""
    client, _, ids = teams_env

    assert (
        client.post(
            f"/api/v1/events/{ids['ev_team_open']}/teams",
            json={"name": "Valid Team"},
        ).status_code
        == 401
    )

    assert (
        client.post(
            f"/api/v1/events/{ids['ev_team_open']}/teams",
            json={"name": "   "},
            headers=_auth_headers(ids["u1"]),
        ).status_code
        == 422
    )
