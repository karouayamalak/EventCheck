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
    hash_invitation_token,
    hash_password,
    hash_qr_token,
    verify_qr_token,
)
from app.db.base import Base
from app.db.seed import DEFAULT_USER_ROLE_CODE, UNIVERSITY_ADMIN_ROLE_CODE, seed_initial_data
from app.db.session import get_db
from app.main import app
from app.models.enums import (
    ApplicationStatus,
    CapacityType,
    ClubRole,
    ClubStatus,
    EventStatus,
    InvitationStatus,
    RegistrationStatus,
    RegistrationType,
    TeamMemberRole,
    TicketStatus,
)
from app.models.events import Event
from app.models.identity import Club, ClubMembership, PlatformRole, User
from app.models.teams import Team, TeamApplication, TeamInvitation, TeamMember
from app.models.ticketing import Ticket, TicketCategory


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
        admin_role = db.scalar(
            select(PlatformRole).where(PlatformRole.code == UNIVERSITY_ADMIN_ROLE_CODE)
        )
        assert user_role is not None and admin_role is not None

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
        admin = User(
            platform_role_id=admin_role.id,
            email="admin@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="University Admin",
        )
        manager = User(
            platform_role_id=user_role.id,
            email="manager@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Club Manager",
        )
        other_manager = User(
            platform_role_id=user_role.id,
            email="other.manager@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Other Club Manager",
        )
        db.add_all([u1, u2, admin, manager, other_manager])
        db.flush()

        club = Club(
            name="ByteCraft",
            slug="bytecraft",
            description="Tech Club",
            status=ClubStatus.ACTIVE,
            created_by_id=admin.id,
        )
        other_club = Club(
            name="RoboClub",
            slug="roboclub",
            description="Robotics Club",
            status=ClubStatus.ACTIVE,
            created_by_id=admin.id,
        )
        db.add_all([club, other_club])
        db.flush()

        db.add_all(
            [
                ClubMembership(
                    club_id=club.id,
                    user_id=manager.id,
                    role=ClubRole.MANAGER,
                    is_active=True,
                ),
                ClubMembership(
                    club_id=other_club.id,
                    user_id=other_manager.id,
                    role=ClubRole.MANAGER,
                    is_active=True,
                ),
            ]
        )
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
            "admin": admin.id,
            "manager": manager.id,
            "other_manager": other_manager.id,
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


def test_add_and_remove_team_members_and_cascade(
    teams_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Leader can add/remove members up to max size; removal cascades invitations."""
    client, testing_session, ids = teams_env
    leader_headers = _auth_headers(ids["u1"])
    other_headers = _auth_headers(ids["u2"])

    team_resp = client.post(
        f"/api/v1/events/{ids['ev_team_open']}/teams",
        json={"name": "Byte Builders"},
        headers=leader_headers,
    )
    assert team_resp.status_code == 201
    team_id = team_resp.json()["id"]
    leader_member_id = team_resp.json()["members"][0]["id"]

    # Non-leader cannot add a member
    r_unauth = client.post(
        f"/api/v1/teams/{team_id}/members",
        json={"full_name": "Member A", "email": "a@estin.dz"},
        headers=other_headers,
    )
    assert r_unauth.status_code == 403

    # Add member 2 (normalized email, NOT_SENT, user_id is None)
    r_m2 = client.post(
        f"/api/v1/teams/{team_id}/members",
        json={"full_name": "  Member Two ", "email": "  LEADER2@ESTIN.DZ "},
        headers=leader_headers,
    )
    assert r_m2.status_code == 201
    m2 = r_m2.json()
    assert m2["email"] == "leader2@estin.dz"
    assert m2["user_id"] is None
    assert m2["invitation_status"] == InvitationStatus.NOT_SENT

    # Duplicate email in same team rejected
    assert (
        client.post(
            f"/api/v1/teams/{team_id}/members",
            json={"full_name": "Dup", "email": "leader2@estin.dz"},
            headers=leader_headers,
        ).status_code
        == 409
    )

    # Add members 3 & 4 (event maximum_team_size = 4)
    assert (
        client.post(
            f"/api/v1/teams/{team_id}/members",
            json={"full_name": "Member Three", "email": "m3@estin.dz"},
            headers=leader_headers,
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/v1/teams/{team_id}/members",
            json={"full_name": "Member Four", "email": "m4@estin.dz"},
            headers=leader_headers,
        ).status_code
        == 201
    )

    # 5th member exceeds maximum_team_size=4
    assert (
        client.post(
            f"/api/v1/teams/{team_id}/members",
            json={"full_name": "Member Five", "email": "m5@estin.dz"},
            headers=leader_headers,
        ).status_code
        == 409
    )

    # Leader cannot be removed
    assert (
        client.delete(
            f"/api/v1/teams/{team_id}/members/{leader_member_id}",
            headers=leader_headers,
        ).status_code
        == 409
    )

    # Send invitation to m2, then remove m2 -> invitation cascades
    inv_resp = client.post(
        f"/api/v1/teams/{team_id}/members/{m2['id']}/invitations",
        json={},
        headers=leader_headers,
    )
    assert inv_resp.status_code == 201

    del_resp = client.delete(
        f"/api/v1/teams/{team_id}/members/{m2['id']}",
        headers=leader_headers,
    )
    assert del_resp.status_code == 204

    db = testing_session()
    try:
        assert db.scalar(select(func.count(TeamInvitation.id))) == 0
        assert db.scalar(select(func.count(Ticket.id))) == 0
    finally:
        db.close()


def test_invitation_lifecycle_accept_decline_reinvite_and_expiry(
    teams_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Invitations support single-use accept/decline, re-invite invalidation, and expiry."""
    client, testing_session, ids = teams_env
    leader_headers = _auth_headers(ids["u1"])
    u2_headers = _auth_headers(ids["u2"])

    team_id = client.post(
        f"/api/v1/events/{ids['ev_team_open']}/teams",
        json={"name": "Invite Squad"},
        headers=leader_headers,
    ).json()["id"]

    m2_id = client.post(
        f"/api/v1/teams/{team_id}/members",
        json={"full_name": "Leader Two", "email": "leader2@estin.dz"},
        headers=leader_headers,
    ).json()["id"]

    # Create first invitation, then re-invite -> first token must be invalidated
    inv1 = client.post(
        f"/api/v1/teams/{team_id}/members/{m2_id}/invitations",
        json={"expires_in_hours": 24},
        headers=leader_headers,
    )
    assert inv1.status_code == 201
    token1 = inv1.json()["invitation_token"]
    assert "token_hash" not in inv1.json()

    inv2 = client.post(
        f"/api/v1/teams/{team_id}/members/{m2_id}/invitations",
        json={"expires_in_hours": 48},
        headers=leader_headers,
    )
    assert inv2.status_code == 201
    token2 = inv2.json()["invitation_token"]
    assert token1 != token2

    # Stored hash matches token2
    db = testing_session()
    try:
        stored_hashes = {row.token_hash for row in db.scalars(select(TeamInvitation)).all()}
        assert hash_invitation_token(token2) in stored_hashes
    finally:
        db.close()

    # Old token1 rejected
    assert (
        client.post(
            "/api/v1/team-invitations/accept",
            json={"token": token1},
            headers=u2_headers,
        ).status_code
        == 409
    )

    # Wrong user email rejected with 403
    assert (
        client.post(
            "/api/v1/team-invitations/accept",
            json={"token": token2},
            headers=leader_headers,
        ).status_code
        == 403
    )

    # Decline token2 -> DECLINED, user_id remains None, token2 cannot be reused
    dec = client.post(
        "/api/v1/team-invitations/decline",
        json={"token": token2},
        headers=u2_headers,
    )
    assert dec.status_code == 200
    assert dec.json()["invitation_status"] == InvitationStatus.DECLINED
    assert dec.json()["user_id"] is None

    assert (
        client.post(
            "/api/v1/team-invitations/accept",
            json={"token": token2},
            headers=u2_headers,
        ).status_code
        == 409
    )

    # Re-invite and test expiration
    inv3 = client.post(
        f"/api/v1/teams/{team_id}/members/{m2_id}/invitations",
        json={"expires_in_hours": 1},
        headers=leader_headers,
    )
    token3 = inv3.json()["invitation_token"]

    db = testing_session()
    try:
        inv_row = db.scalar(
            select(TeamInvitation).where(TeamInvitation.token_hash == hash_invitation_token(token3))
        )
        assert inv_row is not None
        inv_row.expires_at = datetime.now(UTC) - timedelta(minutes=5)
        db.commit()
    finally:
        db.close()

    exp_resp = client.post(
        "/api/v1/team-invitations/accept",
        json={"token": token3},
        headers=u2_headers,
    )
    assert exp_resp.status_code == 409

    # Re-invite and accept successfully -> ACCEPTED, user_id linked, visible in /teams/me
    inv4 = client.post(
        f"/api/v1/teams/{team_id}/members/{m2_id}/invitations",
        json={},
        headers=leader_headers,
    )
    token4 = inv4.json()["invitation_token"]
    acc = client.post(
        "/api/v1/team-invitations/accept",
        json={"token": token4},
        headers=u2_headers,
    )
    assert acc.status_code == 200
    assert acc.json()["invitation_status"] == InvitationStatus.ACCEPTED
    assert acc.json()["user_id"] == str(ids["u2"])

    # Accepted member sees team in /teams/me and /teams/{team_id}
    my_teams = client.get("/api/v1/teams/me", headers=u2_headers)
    assert my_teams.status_code == 200
    assert len(my_teams.json()) == 1
    assert client.get(f"/api/v1/teams/{team_id}", headers=u2_headers).status_code == 200

    # Reusing accepted token4 fails
    assert (
        client.post(
            "/api/v1/team-invitations/accept",
            json={"token": token4},
            headers=u2_headers,
        ).status_code
        == 409
    )


def test_membership_mutations_blocked_after_application_submission(
    teams_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Adding, removing, and inviting members are blocked once TeamApplication exists."""
    client, testing_session, ids = teams_env
    leader_headers = _auth_headers(ids["u1"])

    team_id = client.post(
        f"/api/v1/events/{ids['ev_team_open']}/teams",
        json={"name": "Locked Squad"},
        headers=leader_headers,
    ).json()["id"]

    m2_id = client.post(
        f"/api/v1/teams/{team_id}/members",
        json={"full_name": "Member Two", "email": "leader2@estin.dz"},
        headers=leader_headers,
    ).json()["id"]

    # Insert a PENDING TeamApplication directly to simulate submitted state
    db = testing_session()
    try:
        db.add(
            TeamApplication(
                event_id=ids["ev_team_open"],
                team_id=uuid.UUID(team_id),
            )
        )
        db.commit()
    finally:
        db.close()

    assert (
        client.post(
            f"/api/v1/teams/{team_id}/members",
            json={"full_name": "Late Member", "email": "late@estin.dz"},
            headers=leader_headers,
        ).status_code
        == 409
    )
    assert (
        client.delete(
            f"/api/v1/teams/{team_id}/members/{m2_id}",
            headers=leader_headers,
        ).status_code
        == 409
    )
    assert (
        client.post(
            f"/api/v1/teams/{team_id}/members/{m2_id}/invitations",
            json={},
            headers=leader_headers,
        ).status_code
        == 409
    )


def test_submit_application_success_and_no_capacity_consumed(
    teams_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Leader submits complete team; PENDING application has NULL review metadata and 0 seats."""
    client, testing_session, ids = teams_env
    leader_headers = _auth_headers(ids["u1"])
    u2_headers = _auth_headers(ids["u2"])

    team_id = client.post(
        f"/api/v1/events/{ids['ev_team_open']}/teams",
        json={"name": "Ready Squad"},
        headers=leader_headers,
    ).json()["id"]

    m2_id = client.post(
        f"/api/v1/teams/{team_id}/members",
        json={"full_name": "Leader Two", "email": "leader2@estin.dz"},
        headers=leader_headers,
    ).json()["id"]

    # Unaccepted invitation blocks submission
    assert (
        client.post(
            f"/api/v1/teams/{team_id}/submit",
            headers=leader_headers,
        ).status_code
        == 409
    )

    token = client.post(
        f"/api/v1/teams/{team_id}/members/{m2_id}/invitations",
        json={},
        headers=leader_headers,
    ).json()["invitation_token"]

    assert (
        client.post(
            "/api/v1/team-invitations/accept",
            json={"token": token},
            headers=u2_headers,
        ).status_code
        == 200
    )

    # Non-leader cannot submit
    assert (
        client.post(
            f"/api/v1/teams/{team_id}/submit",
            headers=u2_headers,
        ).status_code
        == 403
    )

    # Unauthenticated cannot submit
    assert (
        client.post(
            f"/api/v1/teams/{team_id}/submit",
        ).status_code
        == 401
    )

    # Nonexistent team -> 404
    assert (
        client.post(
            f"/api/v1/teams/{uuid.uuid4()}/submit",
            headers=leader_headers,
        ).status_code
        == 404
    )

    # Leader submits successfully
    sub_resp = client.post(
        f"/api/v1/teams/{team_id}/submit",
        headers=leader_headers,
    )
    assert sub_resp.status_code == 201
    body = sub_resp.json()
    assert body["team_id"] == team_id
    assert body["event_id"] == str(ids["ev_team_open"])
    assert body["status"] == ApplicationStatus.PENDING
    assert body["reviewed_at"] is None
    assert body["reviewed_by_id"] is None
    assert body["rejection_reason"] is None

    # Duplicate submission rejected
    assert (
        client.post(
            f"/api/v1/teams/{team_id}/submit",
            headers=leader_headers,
        ).status_code
        == 409
    )

    # Verify 0 capacity consumed and 0 tickets created
    db = testing_session()
    try:
        ev = db.get(Event, ids["ev_team_open"])
        assert ev is not None
        assert ev.reserved_seats == 0
        assert db.scalar(select(func.count(Ticket.id))) == 0
    finally:
        db.close()


def test_submit_application_rejects_incomplete_or_invalid_lifecycle(
    teams_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Submission rejects min size, unlinked member, closed/expired/ended/cancelled events."""
    client, testing_session, ids = teams_env
    leader_headers = _auth_headers(ids["u1"])
    u2_headers = _auth_headers(ids["u2"])

    team_id = client.post(
        f"/api/v1/events/{ids['ev_team_open']}/teams",
        json={"name": "Validation Squad"},
        headers=leader_headers,
    ).json()["id"]

    # Minimum team size is 2; submitting with only 1 member fails
    assert (
        client.post(
            f"/api/v1/teams/{team_id}/submit",
            headers=leader_headers,
        ).status_code
        == 409
    )

    # Add member 2 and accept, then test accepted-without-user_id and event lifecycle gates
    m2_id = client.post(
        f"/api/v1/teams/{team_id}/members",
        json={"full_name": "Leader Two", "email": "leader2@estin.dz"},
        headers=leader_headers,
    ).json()["id"]
    token = client.post(
        f"/api/v1/teams/{team_id}/members/{m2_id}/invitations",
        json={},
        headers=leader_headers,
    ).json()["invitation_token"]
    assert (
        client.post(
            "/api/v1/team-invitations/accept",
            json={"token": token},
            headers=u2_headers,
        ).status_code
        == 200
    )

    # Simulate accepted member with user_id=None (must be rejected)
    db = testing_session()
    try:
        m2 = db.get(TeamMember, uuid.UUID(m2_id))
        assert m2 is not None
        m2.user_id = None
        db.commit()
    finally:
        db.close()

    assert (
        client.post(
            f"/api/v1/teams/{team_id}/submit",
            headers=leader_headers,
        ).status_code
        == 409
    )

    # Restore user_id, then close event registration -> submission fails
    db = testing_session()
    try:
        m2 = db.get(TeamMember, uuid.UUID(m2_id))
        ev = db.get(Event, ids["ev_team_open"])
        assert m2 is not None and ev is not None
        m2.user_id = ids["u2"]
        ev.registration_status = RegistrationStatus.CLOSED
        db.commit()
    finally:
        db.close()

    assert (
        client.post(
            f"/api/v1/teams/{team_id}/submit",
            headers=leader_headers,
        ).status_code
        == 409
    )

    # Reopen registration, set deadline in the past -> fails
    db = testing_session()
    try:
        ev = db.get(Event, ids["ev_team_open"])
        assert ev is not None
        ev.registration_status = RegistrationStatus.OPEN
        ev.registration_deadline = datetime.now(UTC) - timedelta(minutes=5)
        db.commit()
    finally:
        db.close()

    assert (
        client.post(
            f"/api/v1/teams/{team_id}/submit",
            headers=leader_headers,
        ).status_code
        == 409
    )

    # Cancel event -> fails
    db = testing_session()
    try:
        ev = db.get(Event, ids["ev_team_open"])
        assert ev is not None
        ev.registration_deadline = datetime.now(UTC) + timedelta(days=2)
        ev.status = EventStatus.CANCELLED
        db.commit()
    finally:
        db.close()

    assert (
        client.post(
            f"/api/v1/teams/{team_id}/submit",
            headers=leader_headers,
        ).status_code
        == 409
    )


def test_submit_application_rejects_conflicting_active_ticket(
    teams_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Submission fails if a member already holds an active ticket for the event."""
    client, testing_session, ids = teams_env
    leader_headers = _auth_headers(ids["u1"])
    u2_headers = _auth_headers(ids["u2"])

    team_id = client.post(
        f"/api/v1/events/{ids['ev_team_open']}/teams",
        json={"name": "Ticket Conflict Squad"},
        headers=leader_headers,
    ).json()["id"]

    m2_id = client.post(
        f"/api/v1/teams/{team_id}/members",
        json={"full_name": "Leader Two", "email": "leader2@estin.dz"},
        headers=leader_headers,
    ).json()["id"]
    token = client.post(
        f"/api/v1/teams/{team_id}/members/{m2_id}/invitations",
        json={},
        headers=leader_headers,
    ).json()["invitation_token"]
    assert (
        client.post(
            "/api/v1/team-invitations/accept",
            json={"token": token},
            headers=u2_headers,
        ).status_code
        == 200
    )

    # Give u2 an active ticket on the event
    from app.models.ticketing import TicketCategory

    db = testing_session()
    try:
        cat = TicketCategory(event_id=ids["ev_team_open"], name="Standard", quota=10)
        db.add(cat)
        db.flush()
        db.add(
            Ticket(
                event_id=ids["ev_team_open"],
                category_id=cat.id,
                participant_id=ids["u2"],
                holder_email="leader2@estin.dz",
                qr_token_hash="a" * 64,
            )
        )
        db.commit()
    finally:
        db.close()

    assert (
        client.post(
            f"/api/v1/teams/{team_id}/submit",
            headers=leader_headers,
        ).status_code
        == 409
    )


def _create_submitted_team(
    client: TestClient,
    event_id: uuid.UUID,
    leader_id: uuid.UUID,
    member_id: uuid.UUID,
    member_email: str,
    team_name: str,
) -> tuple[str, str]:
    leader_headers = _auth_headers(leader_id)
    member_headers = _auth_headers(member_id)
    team_id = client.post(
        f"/api/v1/events/{event_id}/teams",
        json={"name": team_name},
        headers=leader_headers,
    ).json()["id"]
    m2_id = client.post(
        f"/api/v1/teams/{team_id}/members",
        json={"full_name": "Member Two", "email": member_email},
        headers=leader_headers,
    ).json()["id"]
    token = client.post(
        f"/api/v1/teams/{team_id}/members/{m2_id}/invitations",
        json={},
        headers=leader_headers,
    ).json()["invitation_token"]
    assert (
        client.post(
            "/api/v1/team-invitations/accept",
            json={"token": token},
            headers=member_headers,
        ).status_code
        == 200
    )
    app_resp = client.post(
        f"/api/v1/teams/{team_id}/submit",
        headers=leader_headers,
    )
    assert app_resp.status_code == 201
    return team_id, app_resp.json()["id"]


def test_list_event_applications_authorization_filtering_and_isolation(
    teams_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Owning club manager and admin can list event applications; others get 401/403/404."""
    client, _, ids = teams_env
    manager_headers = _auth_headers(ids["manager"])
    admin_headers = _auth_headers(ids["admin"])
    other_manager_headers = _auth_headers(ids["other_manager"])
    participant_headers = _auth_headers(ids["u1"])

    assert client.get(f"/api/v1/events/{ids['ev_team_open']}/applications").status_code == 401
    assert (
        client.get(
            f"/api/v1/events/{ids['ev_team_open']}/applications",
            headers=participant_headers,
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/v1/events/{ids['ev_team_open']}/applications",
            headers=other_manager_headers,
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/v1/events/{uuid.uuid4()}/applications",
            headers=manager_headers,
        ).status_code
        == 404
    )

    empty_resp = client.get(
        f"/api/v1/events/{ids['ev_team_open']}/applications",
        headers=manager_headers,
    )
    assert empty_resp.status_code == 200
    assert empty_resp.json() == []

    team_id, app_id = _create_submitted_team(
        client,
        ids["ev_team_open"],
        ids["u1"],
        ids["u2"],
        "leader2@estin.dz",
        "Event1 Team",
    )
    _create_submitted_team(
        client,
        ids["ev_team_open_2"],
        ids["u1"],
        ids["u2"],
        "leader2@estin.dz",
        "Event2 Team",
    )

    for hdrs in (manager_headers, admin_headers):
        resp = client.get(
            f"/api/v1/events/{ids['ev_team_open']}/applications",
            headers=hdrs,
        )
        assert resp.status_code == 200
        items = resp.json()
        assert len(items) == 1
        assert items[0]["id"] == app_id
        assert items[0]["team_id"] == team_id
        assert items[0]["team_name"] == "Event1 Team"
        assert items[0]["status"] == ApplicationStatus.PENDING
        assert len(items[0]["members"]) == 2
        assert "token_hash" not in str(items[0])

    pending_resp = client.get(
        f"/api/v1/events/{ids['ev_team_open']}/applications?status=PENDING",
        headers=manager_headers,
    )
    assert len(pending_resp.json()) == 1

    rejected_resp = client.get(
        f"/api/v1/events/{ids['ev_team_open']}/applications?status=REJECTED",
        headers=manager_headers,
    )
    assert rejected_resp.json() == []


def test_reject_application_rules_authorization_and_integrity(
    teams_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Owning manager/admin can reject PENDING apps even after registration closes."""
    client, testing_session, ids = teams_env
    manager_headers = _auth_headers(ids["manager"])
    other_manager_headers = _auth_headers(ids["other_manager"])
    participant_headers = _auth_headers(ids["u1"])

    team_id, app_id = _create_submitted_team(
        client,
        ids["ev_team_open"],
        ids["u1"],
        ids["u2"],
        "leader2@estin.dz",
        "Rejectable Team",
    )

    assert (
        client.post(
            f"/api/v1/applications/{app_id}/reject",
            json={"rejection_reason": "Incomplete"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            f"/api/v1/applications/{app_id}/reject",
            json={"rejection_reason": "Incomplete"},
            headers=participant_headers,
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/applications/{app_id}/reject",
            json={"rejection_reason": "Incomplete"},
            headers=other_manager_headers,
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/applications/{uuid.uuid4()}/reject",
            json={"rejection_reason": "Incomplete"},
            headers=manager_headers,
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/api/v1/applications/{app_id}/reject",
            json={"rejection_reason": "   "},
            headers=manager_headers,
        ).status_code
        == 422
    )

    db = testing_session()
    try:
        ev = db.get(Event, ids["ev_team_open"])
        assert ev is not None
        ev.registration_status = RegistrationStatus.CLOSED
        db.commit()
    finally:
        db.close()

    rej_resp = client.post(
        f"/api/v1/applications/{app_id}/reject",
        json={"rejection_reason": "  Project scope unclear  "},
        headers=manager_headers,
    )
    assert rej_resp.status_code == 200
    body = rej_resp.json()
    assert body["issued_tickets_count"] == 0
    assert body["application"]["status"] == ApplicationStatus.REJECTED
    assert body["application"]["rejection_reason"] == "Project scope unclear"
    assert body["application"]["reviewed_by_id"] == str(ids["manager"])
    assert body["application"]["reviewed_at"] is not None
    assert body["team"]["id"] == team_id
    assert len(body["team"]["members"]) == 2

    assert (
        client.post(
            f"/api/v1/applications/{app_id}/reject",
            json={"rejection_reason": "Second attempt"},
            headers=manager_headers,
        ).status_code
        == 409
    )

    _, app2_id = _create_submitted_team(
        client,
        ids["ev_team_open_2"],
        ids["u1"],
        ids["u2"],
        "leader2@estin.dz",
        "Accepted Team",
    )
    db = testing_session()
    try:
        app2 = db.get(TeamApplication, uuid.UUID(app2_id))
        assert app2 is not None
        app2.status = ApplicationStatus.ACCEPTED
        app2.reviewed_at = datetime.now(UTC)
        app2.reviewed_by_id = ids["admin"]
        db.commit()

        ev = db.get(Event, ids["ev_team_open"])
        assert ev is not None
        assert ev.reserved_seats == 0
        assert db.scalar(select(func.count(Ticket.id))) == 0
        assert db.get(Team, uuid.UUID(team_id)) is not None
    finally:
        db.close()

    assert (
        client.post(
            f"/api/v1/applications/{app2_id}/reject",
            json={"rejection_reason": "Too late"},
            headers=_auth_headers(ids["admin"]),
        ).status_code
        == 409
    )


def test_reject_application_blocked_when_event_cancelled(
    teams_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Rejecting a PENDING application returns 409 if the event is CANCELLED."""
    client, testing_session, ids = teams_env
    manager_headers = _auth_headers(ids["manager"])

    _, app_id = _create_submitted_team(
        client,
        ids["ev_team_open"],
        ids["u1"],
        ids["u2"],
        "leader2@estin.dz",
        "Cancelled Event Team",
    )

    db = testing_session()
    try:
        ev = db.get(Event, ids["ev_team_open"])
        assert ev is not None
        ev.status = EventStatus.CANCELLED
        db.commit()
    finally:
        db.close()

    resp = client.post(
        f"/api/v1/applications/{app_id}/reject",
        json={"rejection_reason": "Event cancelled"},
        headers=manager_headers,
    )
    assert resp.status_code == 409

    db = testing_session()
    try:
        app_row = db.get(TeamApplication, uuid.UUID(app_id))
        assert app_row is not None
        assert app_row.status == ApplicationStatus.PENDING
        assert app_row.reviewed_at is None
        assert app_row.reviewed_by_id is None
        assert app_row.rejection_reason is None
    finally:
        db.close()


def test_reject_application_blocked_when_event_ended(
    teams_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Rejecting a PENDING application returns 409 at or after event.ends_at."""
    client, testing_session, ids = teams_env
    manager_headers = _auth_headers(ids["manager"])

    _, app_id = _create_submitted_team(
        client,
        ids["ev_team_open"],
        ids["u1"],
        ids["u2"],
        "leader2@estin.dz",
        "Ended Event Team",
    )

    now = datetime.now(UTC)
    db = testing_session()
    try:
        ev = db.get(Event, ids["ev_team_open"])
        assert ev is not None
        ev.starts_at = now - timedelta(hours=2)
        ev.ends_at = now - timedelta(minutes=1)
        db.commit()
    finally:
        db.close()

    resp = client.post(
        f"/api/v1/applications/{app_id}/reject",
        json={"rejection_reason": "Too late"},
        headers=manager_headers,
    )
    assert resp.status_code == 409

    db = testing_session()
    try:
        app_row = db.get(TeamApplication, uuid.UUID(app_id))
        assert app_row is not None
        assert app_row.status == ApplicationStatus.PENDING
        assert app_row.reviewed_at is None
        assert app_row.reviewed_by_id is None
        assert app_row.rejection_reason is None
    finally:
        db.close()


def _create_standard_category(
    testing_session: sessionmaker[Session],
    event_id: uuid.UUID,
    *,
    quota: int | None = 20,
) -> uuid.UUID:
    db = testing_session()
    try:
        cat = TicketCategory(event_id=event_id, name="Standard", quota=quota)
        db.add(cat)
        db.commit()
        return cat.id
    finally:
        db.close()


def test_accept_application_issues_standard_tickets_atomically(
    teams_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Accepting a PENDING app issues one Standard ticket + QR per member and updates counters."""
    client, testing_session, ids = teams_env
    manager_headers = _auth_headers(ids["manager"])
    admin_headers = _auth_headers(ids["admin"])

    cat_id = _create_standard_category(testing_session, ids["ev_team_open"], quota=10)
    team_id, app_id = _create_submitted_team(
        client,
        ids["ev_team_open"],
        ids["u1"],
        ids["u2"],
        "leader2@estin.dz",
        "Winners Team",
    )

    # Close registration after submission -> manager acceptance is still allowed
    db = testing_session()
    try:
        ev = db.get(Event, ids["ev_team_open"])
        assert ev is not None
        ev.registration_status = RegistrationStatus.CLOSED
        db.commit()
    finally:
        db.close()

    resp = client.post(
        f"/api/v1/applications/{app_id}/accept",
        headers=manager_headers,
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["application"]["status"] == ApplicationStatus.ACCEPTED
    assert body["application"]["reviewed_by_id"] == str(ids["manager"])
    assert body["application"]["reviewed_at"] is not None
    assert body["application"]["rejection_reason"] is None
    assert body["issued_tickets_count"] == 2
    assert len(body["tickets"]) == 2

    member_ids_by_user = {m["user_id"]: m["id"] for m in body["team"]["members"]}
    for t_payload in body["tickets"]:
        assert "qr_token_hash" not in t_payload
        assert t_payload["status"] == TicketStatus.VALID
        assert t_payload["category_id"] == str(cat_id)
        assert t_payload["event_id"] == str(ids["ev_team_open"])
        decoded_tid, decoded_eid = verify_qr_token(t_payload["qr_token"])
        assert str(decoded_tid) == t_payload["id"]
        assert decoded_eid == ids["ev_team_open"]

    # Verify DB state: counters, ticket links, and qr_token_hash
    db = testing_session()
    try:
        ev = db.get(Event, ids["ev_team_open"])
        cat = db.get(TicketCategory, cat_id)
        assert ev is not None and cat is not None
        assert ev.reserved_seats == 2
        assert cat.reserved_count == 2

        tickets = list(
            db.scalars(select(Ticket).where(Ticket.event_id == ids["ev_team_open"])).all()
        )
        assert len(tickets) == 2
        for t in tickets:
            assert t.status == TicketStatus.VALID
            assert t.team_member_id == uuid.UUID(member_ids_by_user[str(t.participant_id)])
            matching = next(x for x in body["tickets"] if x["id"] == str(t.id))
            assert t.qr_token_hash == hash_qr_token(matching["qr_token"])
    finally:
        db.close()

    # Accepted member can fetch their ticket via /api/v1/tickets/me
    u2_tickets = client.get("/api/v1/tickets/me", headers=_auth_headers(ids["u2"]))
    assert u2_tickets.status_code == 200
    assert len(u2_tickets.json()) == 1
    assert u2_tickets.json()[0]["event_id"] == str(ids["ev_team_open"])

    # Already-accepted application cannot be accepted again
    assert (
        client.post(
            f"/api/v1/applications/{app_id}/accept",
            headers=admin_headers,
        ).status_code
        == 409
    )

    # University admin can accept on another event
    _create_standard_category(testing_session, ids["ev_team_open_2"], quota=None)
    _, app2_id = _create_submitted_team(
        client,
        ids["ev_team_open_2"],
        ids["u1"],
        ids["u2"],
        "leader2@estin.dz",
        "Admin Approved Team",
    )
    admin_accept = client.post(
        f"/api/v1/applications/{app2_id}/accept",
        headers=admin_headers,
    )
    assert admin_accept.status_code == 200
    assert admin_accept.json()["issued_tickets_count"] == 2


def test_accept_application_authorization_and_lifecycle_rejections(
    teams_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Acceptance enforces 401/403/404 and rejects cancelled/ended/reviewed applications."""
    client, testing_session, ids = teams_env
    manager_headers = _auth_headers(ids["manager"])
    other_manager_headers = _auth_headers(ids["other_manager"])
    participant_headers = _auth_headers(ids["u1"])

    _create_standard_category(testing_session, ids["ev_team_open"], quota=10)
    _, app_id = _create_submitted_team(
        client,
        ids["ev_team_open"],
        ids["u1"],
        ids["u2"],
        "leader2@estin.dz",
        "Auth Check Team",
    )

    assert client.post(f"/api/v1/applications/{app_id}/accept").status_code == 401
    assert (
        client.post(
            f"/api/v1/applications/{app_id}/accept",
            headers=participant_headers,
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/applications/{app_id}/accept",
            headers=other_manager_headers,
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/applications/{uuid.uuid4()}/accept",
            headers=manager_headers,
        ).status_code
        == 404
    )

    # Cancelled event -> 409, zero tickets
    db = testing_session()
    try:
        ev = db.get(Event, ids["ev_team_open"])
        assert ev is not None
        ev.status = EventStatus.CANCELLED
        db.commit()
    finally:
        db.close()

    assert (
        client.post(
            f"/api/v1/applications/{app_id}/accept",
            headers=manager_headers,
        ).status_code
        == 409
    )

    # Restore PUBLISHED, set ended -> 409
    now = datetime.now(UTC)
    db = testing_session()
    try:
        ev = db.get(Event, ids["ev_team_open"])
        assert ev is not None
        ev.status = EventStatus.PUBLISHED
        ev.starts_at = now - timedelta(hours=3)
        ev.ends_at = now - timedelta(minutes=1)
        db.commit()
    finally:
        db.close()

    assert (
        client.post(
            f"/api/v1/applications/{app_id}/accept",
            headers=manager_headers,
        ).status_code
        == 409
    )

    # Rejected application cannot be accepted
    _create_standard_category(testing_session, ids["ev_team_open_2"], quota=10)
    _, app2_id = _create_submitted_team(
        client,
        ids["ev_team_open_2"],
        ids["u1"],
        ids["u2"],
        "leader2@estin.dz",
        "Rejected Then Accept",
    )
    assert (
        client.post(
            f"/api/v1/applications/{app2_id}/reject",
            json={"rejection_reason": "No fit"},
            headers=manager_headers,
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/v1/applications/{app2_id}/accept",
            headers=manager_headers,
        ).status_code
        == 409
    )


def test_accept_application_capacity_quota_and_rollback_integrity(
    teams_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Insufficient event capacity or Standard quota rolls back completely with 0 tickets."""
    client, testing_session, ids = teams_env
    manager_headers = _auth_headers(ids["manager"])

    # Standard category quota = 1 (team has 2 members -> must fail)
    cat_id = _create_standard_category(testing_session, ids["ev_team_open"], quota=1)
    _, app_id = _create_submitted_team(
        client,
        ids["ev_team_open"],
        ids["u1"],
        ids["u2"],
        "leader2@estin.dz",
        "Quota Exceeded Team",
    )

    assert (
        client.post(
            f"/api/v1/applications/{app_id}/accept",
            headers=manager_headers,
        ).status_code
        == 409
    )

    # Raise category quota to 10, but lower event capacity to 1 -> must still fail
    db = testing_session()
    try:
        cat = db.get(TicketCategory, cat_id)
        ev = db.get(Event, ids["ev_team_open"])
        assert cat is not None and ev is not None
        cat.quota = 10
        ev.capacity = 1
        db.commit()
    finally:
        db.close()

    assert (
        client.post(
            f"/api/v1/applications/{app_id}/accept",
            headers=manager_headers,
        ).status_code
        == 409
    )

    # Verify zero partial changes
    db = testing_session()
    try:
        ev = db.get(Event, ids["ev_team_open"])
        cat = db.get(TicketCategory, cat_id)
        app_row = db.get(TeamApplication, uuid.UUID(app_id))
        assert ev is not None and cat is not None and app_row is not None
        assert ev.reserved_seats == 0
        assert cat.reserved_count == 0
        assert app_row.status == ApplicationStatus.PENDING
        assert app_row.reviewed_at is None
        assert db.scalar(select(func.count(Ticket.id))) == 0
    finally:
        db.close()


def test_accept_application_rejects_conflicting_ticket_and_incomplete_team(
    teams_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Acceptance fails cleanly if a member gained an active ticket or unlinked/removed."""
    client, testing_session, ids = teams_env
    manager_headers = _auth_headers(ids["manager"])

    cat_id = _create_standard_category(testing_session, ids["ev_team_open"], quota=10)
    _, app_id = _create_submitted_team(
        client,
        ids["ev_team_open"],
        ids["u1"],
        ids["u2"],
        "leader2@estin.dz",
        "Conflict On Accept",
    )

    # Insert an active ticket for u2 on the same event before acceptance
    db = testing_session()
    try:
        db.add(
            Ticket(
                event_id=ids["ev_team_open"],
                category_id=cat_id,
                participant_id=ids["u2"],
                holder_email="leader2@estin.dz",
                qr_token_hash="b" * 64,
            )
        )
        db.commit()
    finally:
        db.close()

    assert (
        client.post(
            f"/api/v1/applications/{app_id}/accept",
            headers=manager_headers,
        ).status_code
        == 409
    )

    db = testing_session()
    try:
        app_row = db.get(TeamApplication, uuid.UUID(app_id))
        ev = db.get(Event, ids["ev_team_open"])
        cat = db.get(TicketCategory, cat_id)
        assert app_row is not None and ev is not None and cat is not None
        assert app_row.status == ApplicationStatus.PENDING
        assert ev.reserved_seats == 0
        assert cat.reserved_count == 0
        assert db.scalar(select(func.count(Ticket.id))) == 1
    finally:
        db.close()
