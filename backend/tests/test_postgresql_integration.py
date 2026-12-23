from __future__ import annotations

import hashlib
import os
import threading
import uuid
from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from alembic.config import Config
from dotenv import load_dotenv
from sqlalchemy import Engine, create_engine, inspect, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from alembic import command
from app.core.config import ROOT_DIR, settings
from app.models.enums import (
    ApplicationStatus,
    CapacityType,
    ClubRole,
    ClubStatus,
    EventStatus,
    FieldType,
    InvitationStatus,
    RegistrationStatus,
    RegistrationType,
    TeamMemberRole,
    TicketStatus,
)
from app.models.events import Event
from app.models.forms import EventForm, FormField, FormResponse
from app.models.identity import Club, ClubMembership, PlatformRole, User
from app.models.teams import Team, TeamApplication, TeamMember
from app.models.ticketing import Ticket, TicketCategory

load_dotenv(ROOT_DIR / ".env")

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL", "").strip()

pytestmark = pytest.mark.skipif(
    not TEST_DATABASE_URL,
    reason="TEST_DATABASE_URL is not configured; skipping PostgreSQL integration tests.",
)


def _hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _normalize_pg_host(host: str | None) -> str:
    """Normalize hostname, stripping Neon's '-pooler' suffix so pooled/direct match."""
    normalized = (host or "").lower()
    if ".neon.tech" in normalized and "-pooler." in normalized:
        normalized = normalized.replace("-pooler.", ".", 1)
    return normalized


def _assert_isolated_test_db(test_url_str: str, dev_url_str: str, test_engine: Engine) -> None:
    """Verify TEST_DATABASE_URL is a distinct PostgreSQL DB from DATABASE_URL."""
    test_url = make_url(test_url_str)
    dev_url = make_url(dev_url_str)

    test_target = (_normalize_pg_host(test_url.host), test_url.port or 5432, test_url.database)
    dev_target = (_normalize_pg_host(dev_url.host), dev_url.port or 5432, dev_url.database)
    assert test_target != dev_target, (
        "Refusing to run destructive tests: TEST_DATABASE_URL targets the same "
        "host, port, and database as DATABASE_URL."
    )

    with test_engine.connect() as conn:
        pg_version = conn.execute(text("SELECT version()")).scalar_one()
        assert "PostgreSQL" in pg_version
        test_identity = conn.execute(
            text("SELECT current_database(), inet_server_addr()::text, inet_server_port()")
        ).one()

    if dev_url.drivername.startswith("postgresql") and test_identity[1] != "127.0.0.1/32":
        dev_engine = create_engine(dev_url_str, pool_pre_ping=True)
        try:
            with dev_engine.connect() as dev_conn:
                dev_identity = dev_conn.execute(
                    text("SELECT current_database(), inet_server_addr()::text, inet_server_port()")
                ).one()
            assert tuple(test_identity) != tuple(dev_identity), (
                "Refusing to run destructive tests: TEST_DATABASE_URL resolved to the same "
                "PostgreSQL server and database as DATABASE_URL."
            )
        finally:
            dev_engine.dispose()


@pytest.fixture(scope="module")
def pg_engine() -> Generator[Engine, None, None]:
    """Create an isolated PostgreSQL engine from TEST_DATABASE_URL and run migrations."""
    assert TEST_DATABASE_URL, "TEST_DATABASE_URL must be set."
    assert (
        settings.database_url != TEST_DATABASE_URL
    ), "Refusing to run destructive PostgreSQL tests against DATABASE_URL."
    assert TEST_DATABASE_URL.startswith(
        "postgresql"
    ), "TEST_DATABASE_URL must be a PostgreSQL connection string."

    engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)
    try:
        _assert_isolated_test_db(TEST_DATABASE_URL, settings.database_url, engine)
    except Exception:
        engine.dispose()
        raise

    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))

    original_url = settings.database_url
    settings.database_url = TEST_DATABASE_URL
    try:
        command.downgrade(alembic_cfg, "base")
        command.upgrade(alembic_cfg, "head")
        yield engine
        command.downgrade(alembic_cfg, "base")
    finally:
        settings.database_url = original_url
        engine.dispose()


@pytest.fixture()
def pg_session(pg_engine: Engine) -> Generator[Session, None, None]:
    """Provide a PostgreSQL session and clean up tables between tests."""
    session_factory = sessionmaker(bind=pg_engine, autocommit=False, autoflush=False)
    session = session_factory()
    try:
        yield session
    finally:
        session.rollback()
        session.close()
        with pg_engine.begin() as conn:
            conn.execute(
                text(
                    "TRUNCATE TABLE form_answers, form_responses, form_fields, event_forms, "
                    "attendance_logs, tickets, team_invitations, team_applications, "
                    "team_members, teams, ticket_categories, organizer_permissions, "
                    "event_organizers, permissions, event_persons, notifications, "
                    "outbox_events, events, club_memberships, clubs, users, platform_roles "
                    "RESTART IDENTITY CASCADE"
                )
            )


def _seed_pg_event(
    db: Session,
    *,
    registration_type: RegistrationType = RegistrationType.INDIVIDUAL,
    capacity_type: CapacityType = CapacityType.LIMITED,
    capacity: int | None = 10,
    quota: int | None = 10,
) -> tuple[User, Club, Event, TicketCategory]:
    role = PlatformRole(code=f"USER_{uuid.uuid4().hex[:6]}", name="User")
    db.add(role)
    db.flush()

    user = User(
        platform_role_id=role.id,
        email=f"user_{uuid.uuid4().hex[:8]}@estin.dz",
        password_hash="hashed",
        full_name="PG Tester",
    )
    db.add(user)
    db.flush()

    club = Club(
        name=f"Club {uuid.uuid4().hex[:6]}",
        slug=f"club-{uuid.uuid4().hex[:6]}",
        description="Club",
        status=ClubStatus.ACTIVE,
        created_by_id=user.id,
    )
    db.add(club)
    db.flush()
    db.add(ClubMembership(club_id=club.id, user_id=user.id, role=ClubRole.MANAGER))

    now = datetime.now(UTC)
    ev = Event(
        club_id=club.id,
        created_by_id=user.id,
        title="PG Test Event",
        description="Integration",
        venue_name="Hall A",
        starts_at=now + timedelta(days=3),
        ends_at=now + timedelta(days=3, hours=3),
        status=EventStatus.PUBLISHED,
        registration_type=registration_type,
        capacity_type=capacity_type,
        capacity=capacity if capacity_type == CapacityType.LIMITED else None,
        reserved_seats=0,
        minimum_team_size=2 if registration_type == RegistrationType.TEAM else None,
        maximum_team_size=4 if registration_type == RegistrationType.TEAM else None,
        registration_status=RegistrationStatus.OPEN,
    )
    db.add(ev)
    db.flush()

    cat = TicketCategory(event_id=ev.id, name="Standard", quota=quota, reserved_count=0)
    db.add(cat)
    db.commit()
    return user, club, ev, cat


def test_pg_schema_and_native_enums(pg_engine: Engine) -> None:
    """Verify all 22 tables and native PostgreSQL enum types exist at Alembic head."""
    tables = set(inspect(pg_engine).get_table_names())
    assert {
        "platform_roles",
        "users",
        "clubs",
        "club_memberships",
        "events",
        "event_persons",
        "event_organizers",
        "permissions",
        "organizer_permissions",
        "ticket_categories",
        "tickets",
        "attendance_logs",
        "teams",
        "team_members",
        "team_applications",
        "team_invitations",
        "event_forms",
        "form_fields",
        "form_responses",
        "form_answers",
        "notifications",
        "outbox_events",
        "alembic_version",
    } <= tables

    with pg_engine.connect() as conn:
        enum_names = set(
            conn.execute(
                text(
                    "SELECT t.typname FROM pg_type t "
                    "JOIN pg_namespace n ON n.oid = t.typnamespace "
                    "WHERE t.typtype = 'e' AND n.nspname = 'public'"
                )
            ).scalars()
        )
    assert {"ticket_status", "scan_result", "application_status", "registration_type"} <= enum_names


def test_pg_constraints_partial_indexes_emails_and_composite_fks(pg_session: Session) -> None:
    """Verify partial unique indexes, case-insensitive emails, nullable quotas, XOR, and FKs."""
    user, club, ev1, cat1 = _seed_pg_event(pg_session, quota=None)
    assert cat1.quota is None

    # Case-insensitive email uniqueness on users
    pg_session.add(
        User(
            platform_role_id=user.platform_role_id,
            email=user.email.upper(),
            password_hash="pw",
            full_name="Dup",
        )
    )
    with pytest.raises(IntegrityError):
        pg_session.commit()
    pg_session.rollback()

    # Partial unique index on active tickets (case-insensitive holder_email)
    t1 = Ticket(
        event_id=ev1.id,
        category_id=cat1.id,
        participant_id=user.id,
        holder_email=user.email,
        qr_token_hash=_hash_token("pg-1"),
        status=TicketStatus.VALID,
    )
    pg_session.add(t1)
    pg_session.commit()

    pg_session.add(
        Ticket(
            event_id=ev1.id,
            category_id=cat1.id,
            participant_id=None,
            holder_email=user.email.upper(),
            qr_token_hash=_hash_token("pg-2"),
            status=TicketStatus.VALID,
        )
    )
    with pytest.raises(IntegrityError):
        pg_session.commit()
    pg_session.rollback()

    # FormResponse XOR constraint
    form1 = EventForm(event_id=ev1.id, version_number=1, title="V1", is_active=True)
    pg_session.add(form1)
    pg_session.flush()
    pg_session.add(FormField(form_id=form1.id, label="Name", field_type=FieldType.TEXT))
    pg_session.commit()

    pg_session.add(
        FormResponse(
            event_id=ev1.id,
            form_id=form1.id,
            participant_id=user.id,
            ticket_id=None,
            team_application_id=None,
        )
    )
    with pytest.raises(IntegrityError):
        pg_session.commit()
    pg_session.rollback()


def test_pg_concurrent_last_seat_reservation(pg_engine: Engine, pg_session: Session) -> None:
    """Two concurrent transactions competing for the final seat allow exactly 1 reservation."""
    user1, _club, ev, cat = _seed_pg_event(pg_session, capacity=1, quota=1)
    user2 = User(
        platform_role_id=user1.platform_role_id,
        email=f"user2_{uuid.uuid4().hex[:8]}@estin.dz",
        password_hash="pw",
        full_name="Competitor",
    )
    pg_session.add(user2)
    pg_session.commit()

    barrier = threading.Barrier(2)

    def attempt_reserve(uid: uuid.UUID, email: str, tok: str) -> bool:
        with pg_engine.connect() as conn, conn.begin():
            barrier.wait(timeout=5)
            updated = conn.execute(
                text(
                    "UPDATE events SET reserved_seats = reserved_seats + 1 "
                    "WHERE id = :eid AND reserved_seats + 1 <= capacity "
                    "RETURNING id"
                ),
                {"eid": ev.id},
            ).first()
            if updated is None:
                return False
            conn.execute(
                text(
                    "INSERT INTO tickets (id, event_id, category_id, participant_id, "
                    "holder_email, qr_token_hash, status) "
                    "VALUES (:id, :eid, :cid, :pid, :email, :qhash, 'VALID')"
                ),
                {
                    "id": uuid.uuid4(),
                    "eid": ev.id,
                    "cid": cat.id,
                    "pid": uid,
                    "email": email,
                    "qhash": _hash_token(tok),
                },
            )
            return True

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(attempt_reserve, user1.id, user1.email, "race-1")
        f2 = pool.submit(attempt_reserve, user2.id, user2.email, "race-2")
        results = [f1.result(), f2.result()]

    assert results.count(True) == 1
    assert results.count(False) == 1


def test_pg_concurrent_qr_checkin_single_use(pg_engine: Engine, pg_session: Session) -> None:
    """Two simultaneous scans of the same VALID ticket transition it to USED exactly once."""
    user, _club, ev, cat = _seed_pg_event(pg_session, capacity=10, quota=10)
    ticket_id = uuid.uuid4()
    pg_session.add(
        Ticket(
            id=ticket_id,
            event_id=ev.id,
            category_id=cat.id,
            participant_id=user.id,
            holder_email=user.email,
            qr_token_hash=_hash_token("scan-race"),
            status=TicketStatus.VALID,
        )
    )
    pg_session.commit()
    ev_id = ev.id

    barrier = threading.Barrier(2)

    def attempt_checkin() -> bool:
        with pg_engine.connect() as conn, conn.begin():
            barrier.wait(timeout=5)
            row = conn.execute(
                text(
                    "UPDATE tickets SET status = 'USED', checked_in_at = NOW() "
                    "WHERE id = :tid AND event_id = :eid AND status = 'VALID' "
                    "RETURNING id"
                ),
                {"tid": ticket_id, "eid": ev_id},
            ).first()
            return row is not None

    with ThreadPoolExecutor(max_workers=2) as pool:
        r1 = pool.submit(attempt_checkin)
        r2 = pool.submit(attempt_checkin)
        results = [r1.result(), r2.result()]

    assert results.count(True) == 1
    assert results.count(False) == 1


def test_pg_concurrent_hackathon_team_acceptance(pg_engine: Engine, pg_session: Session) -> None:
    """Two managers concurrently accepting 2-member teams with capacity=2 accept only 1 team."""
    leader, _club, hackathon, std_cat = _seed_pg_event(
        pg_session,
        registration_type=RegistrationType.TEAM,
        capacity=2,
        quota=2,
    )

    team_ids: list[uuid.UUID] = []
    app_ids: list[uuid.UUID] = []
    for idx in range(2):
        t = Team(event_id=hackathon.id, name=f"Team {idx}", leader_user_id=leader.id)
        pg_session.add(t)
        pg_session.flush()
        for m_idx in range(2):
            pg_session.add(
                TeamMember(
                    team_id=t.id,
                    event_id=hackathon.id,
                    full_name=f"Member {idx}-{m_idx}",
                    email=f"m_{idx}_{m_idx}@estin.dz",
                    role=TeamMemberRole.LEADER if m_idx == 0 else TeamMemberRole.MEMBER,
                    invitation_status=InvitationStatus.PENDING,
                )
            )
        app_row = TeamApplication(
            event_id=hackathon.id,
            team_id=t.id,
            status=ApplicationStatus.PENDING,
        )
        pg_session.add(app_row)
        pg_session.flush()
        team_ids.append(t.id)
        app_ids.append(app_row.id)
    pg_session.commit()
    hackathon_id = hackathon.id
    leader_id = leader.id
    std_cat_id = std_cat.id

    barrier = threading.Barrier(2)

    def attempt_accept(app_id: uuid.UUID, team_id: uuid.UUID) -> bool:
        with pg_engine.connect() as conn, conn.begin():
            barrier.wait(timeout=5)
            ev_row = conn.execute(
                text("SELECT capacity, reserved_seats FROM events WHERE id = :eid FOR UPDATE"),
                {"eid": hackathon_id},
            ).first()
            assert ev_row is not None
            cap, reserved = ev_row
            if reserved + 2 > cap:
                return False
            conn.execute(
                text("UPDATE events SET reserved_seats = reserved_seats + 2 WHERE id = :eid"),
                {"eid": hackathon_id},
            )
            conn.execute(
                text(
                    "UPDATE team_applications SET status = 'ACCEPTED', "
                    "reviewed_at = NOW(), reviewed_by_id = :uid WHERE id = :aid"
                ),
                {"uid": leader_id, "aid": app_id},
            )
            members = conn.execute(
                text("SELECT id, email FROM team_members WHERE team_id = :tid"),
                {"tid": team_id},
            ).all()
            for mid, email in members:
                conn.execute(
                    text(
                        "INSERT INTO tickets (id, event_id, category_id, team_member_id, "
                        "holder_email, qr_token_hash, status) "
                        "VALUES (:id, :eid, :cid, :mid, :email, :qhash, 'VALID')"
                    ),
                    {
                        "id": uuid.uuid4(),
                        "eid": hackathon_id,
                        "cid": std_cat_id,
                        "mid": mid,
                        "email": email,
                        "qhash": _hash_token(f"t-{mid}"),
                    },
                )
            return True

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(attempt_accept, app_ids[0], team_ids[0])
        f2 = pool.submit(attempt_accept, app_ids[1], team_ids[1])
        results = [f1.result(), f2.result()]

    assert results.count(True) == 1
    assert results.count(False) == 1


def test_pg_concurrent_category_quota_creation(pg_engine: Engine, pg_session: Session) -> None:
    """Two concurrent category creations competing for remaining capacity allow only one."""
    from app.schemas.event import TicketCategoryCreateRequest
    from app.services.event_service import EventConflictError, EventService

    manager, _club, ev, _std_cat = _seed_pg_event(
        pg_session,
        capacity_type=CapacityType.LIMITED,
        capacity=100,
        quota=60,
    )
    event_id = ev.id
    manager_id = manager.id

    service = EventService()
    session_factory = sessionmaker(bind=pg_engine, autocommit=False, autoflush=False)
    barrier = threading.Barrier(2)

    def attempt_create_category(name: str, quota: int) -> bool:
        db = session_factory()
        try:
            user = db.get(User, manager_id)
            assert user is not None
            barrier.wait(timeout=5)
            service.create_category(
                db,
                event_id=event_id,
                payload=TicketCategoryCreateRequest(name=name, quota=quota),
                current_user=user,
            )
            return True
        except EventConflictError:
            db.rollback()
            return False
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(attempt_create_category, "Student", 30)
        f2 = pool.submit(attempt_create_category, "Staff", 30)
        results = [f1.result(), f2.result()]

    assert results.count(True) == 1
    assert results.count(False) == 1

    with pg_engine.connect() as conn:
        total_quota = conn.execute(
            text(
                "SELECT COALESCE(SUM(quota), 0) FROM ticket_categories "
                "WHERE event_id = :eid AND is_active = TRUE AND quota IS NOT NULL"
            ),
            {"eid": event_id},
        ).scalar_one()
    assert total_quota == 90


def test_pg_concurrent_service_last_category_seat(pg_engine: Engine, pg_session: Session) -> None:
    """Two participants concurrently reserving the last category seat: exactly one succeeds."""
    from app.services.ticket_service import TicketConflictError, TicketService

    u1, _club, ev, cat = _seed_pg_event(
        pg_session,
        capacity_type=CapacityType.LIMITED,
        capacity=10,
        quota=1,
    )
    u2 = User(
        platform_role_id=u1.platform_role_id,
        email=f"u2_{uuid.uuid4().hex[:8]}@estin.dz",
        password_hash="pw",
        full_name="Participant Two",
    )
    pg_session.add(u2)
    pg_session.commit()

    event_id, cat_id, u1_id, u2_id = ev.id, cat.id, u1.id, u2.id
    service = TicketService()
    session_factory = sessionmaker(bind=pg_engine, autocommit=False, autoflush=False)
    barrier = threading.Barrier(2)

    def attempt(uid: uuid.UUID) -> bool:
        db = session_factory()
        try:
            user = db.get(User, uid)
            assert user is not None
            barrier.wait(timeout=5)
            service.reserve_ticket(db, event_id=event_id, category_id=cat_id, participant=user)
            return True
        except TicketConflictError:
            return False
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(attempt, u1_id)
        f2 = pool.submit(attempt, u2_id)
        results = [f1.result(), f2.result()]

    assert results.count(True) == 1
    assert results.count(False) == 1

    with pg_engine.connect() as conn:
        seats, cat_res, ticket_cnt = conn.execute(
            text(
                "SELECT e.reserved_seats, c.reserved_count, "
                "(SELECT COUNT(*) FROM tickets WHERE event_id = :eid) "
                "FROM events e JOIN ticket_categories c ON c.id = :cid WHERE e.id = :eid"
            ),
            {"eid": event_id, "cid": cat_id},
        ).one()
    assert (seats, cat_res, ticket_cnt) == (1, 1, 1)


def test_pg_concurrent_service_last_event_seat_with_unlimited_category(
    pg_engine: Engine,
    pg_session: Session,
) -> None:
    """Two participants competing for the final event seat via an unlimited category: 1 wins."""
    from app.services.ticket_service import TicketConflictError, TicketService

    u1, _club, ev, cat = _seed_pg_event(
        pg_session,
        capacity_type=CapacityType.LIMITED,
        capacity=1,
        quota=None,
    )
    u2 = User(
        platform_role_id=u1.platform_role_id,
        email=f"u2_{uuid.uuid4().hex[:8]}@estin.dz",
        password_hash="pw",
        full_name="Participant Two",
    )
    pg_session.add(u2)
    pg_session.commit()

    event_id, cat_id, u1_id, u2_id = ev.id, cat.id, u1.id, u2.id
    service = TicketService()
    session_factory = sessionmaker(bind=pg_engine, autocommit=False, autoflush=False)
    barrier = threading.Barrier(2)

    def attempt(uid: uuid.UUID) -> bool:
        db = session_factory()
        try:
            user = db.get(User, uid)
            assert user is not None
            barrier.wait(timeout=5)
            service.reserve_ticket(db, event_id=event_id, category_id=cat_id, participant=user)
            return True
        except TicketConflictError:
            return False
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(attempt, u1_id)
        f2 = pool.submit(attempt, u2_id)
        results = [f1.result(), f2.result()]

    assert results.count(True) == 1
    assert results.count(False) == 1

    with pg_engine.connect() as conn:
        seats, cat_res, ticket_cnt = conn.execute(
            text(
                "SELECT e.reserved_seats, c.reserved_count, "
                "(SELECT COUNT(*) FROM tickets WHERE event_id = :eid) "
                "FROM events e JOIN ticket_categories c ON c.id = :cid WHERE e.id = :eid"
            ),
            {"eid": event_id, "cid": cat_id},
        ).one()
    assert (seats, cat_res, ticket_cnt) == (1, 1, 1)


def test_pg_concurrent_service_same_participant_duplicate(
    pg_engine: Engine,
    pg_session: Session,
) -> None:
    """Same participant making two concurrent reservations gets exactly 1 active ticket."""
    from app.services.ticket_service import TicketConflictError, TicketService

    u1, _club, ev, cat = _seed_pg_event(
        pg_session,
        capacity_type=CapacityType.LIMITED,
        capacity=10,
        quota=10,
    )
    event_id, cat_id, u1_id = ev.id, cat.id, u1.id
    service = TicketService()
    session_factory = sessionmaker(bind=pg_engine, autocommit=False, autoflush=False)
    barrier = threading.Barrier(2)

    def attempt() -> bool:
        db = session_factory()
        try:
            user = db.get(User, u1_id)
            assert user is not None
            barrier.wait(timeout=5)
            service.reserve_ticket(db, event_id=event_id, category_id=cat_id, participant=user)
            return True
        except TicketConflictError:
            return False
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(attempt)
        f2 = pool.submit(attempt)
        results = [f1.result(), f2.result()]

    assert results.count(True) == 1
    assert results.count(False) == 1

    with pg_engine.connect() as conn:
        seats, cat_res, ticket_cnt = conn.execute(
            text(
                "SELECT e.reserved_seats, c.reserved_count, "
                "(SELECT COUNT(*) FROM tickets WHERE event_id = :eid) "
                "FROM events e JOIN ticket_categories c ON c.id = :cid WHERE e.id = :eid"
            ),
            {"eid": event_id, "cid": cat_id},
        ).one()
    assert (seats, cat_res, ticket_cnt) == (1, 1, 1)


def test_pg_concurrent_duplicate_team_name_same_event(
    pg_engine: Engine,
    pg_session: Session,
) -> None:
    """Two users concurrently creating same-named teams on one event: exactly one succeeds."""
    from app.schemas.team import TeamCreateRequest
    from app.services.team_service import TeamConflictError, TeamService

    u1, club, _ev, _cat = _seed_pg_event(
        pg_session,
        capacity_type=CapacityType.LIMITED,
        capacity=20,
        quota=20,
    )
    u2 = User(
        platform_role_id=u1.platform_role_id,
        email=f"u2_{uuid.uuid4().hex[:8]}@estin.dz",
        password_hash="pw",
        full_name="Leader Two",
    )
    pg_session.add(u2)
    pg_session.flush()

    now = datetime.now(UTC)
    team_event = Event(
        club_id=club.id,
        created_by_id=u1.id,
        title="Concurrent Hackathon",
        description="TEAM event",
        venue_name="Hall A",
        starts_at=now + timedelta(days=2),
        ends_at=now + timedelta(days=3),
        status=EventStatus.PUBLISHED,
        registration_type=RegistrationType.TEAM,
        capacity_type=CapacityType.LIMITED,
        capacity=20,
        reserved_seats=0,
        minimum_team_size=2,
        maximum_team_size=4,
        registration_status=RegistrationStatus.OPEN,
    )
    pg_session.add(team_event)
    pg_session.commit()

    event_id, u1_id, u2_id = team_event.id, u1.id, u2.id
    service = TeamService()
    session_factory = sessionmaker(bind=pg_engine, autocommit=False, autoflush=False)
    barrier = threading.Barrier(2)

    def attempt(uid: uuid.UUID, name: str) -> bool:
        db = session_factory()
        try:
            user = db.get(User, uid)
            assert user is not None
            barrier.wait(timeout=5)
            service.create_team(
                db,
                event_id=event_id,
                payload=TeamCreateRequest(name=name),
                current_user=user,
            )
            return True
        except TeamConflictError:
            return False
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(attempt, u1_id, "Quantum Coders")
        f2 = pool.submit(attempt, u2_id, "quantum coders")
        results = [f1.result(), f2.result()]

    assert results.count(True) == 1
    assert results.count(False) == 1

    with pg_engine.connect() as conn:
        team_count = conn.execute(
            text("SELECT COUNT(*) FROM teams WHERE event_id = :eid"),
            {"eid": event_id},
        ).scalar_one()
    assert team_count == 1


def test_pg_concurrent_invitation_acceptance(
    pg_engine: Engine,
    pg_session: Session,
) -> None:
    """Two concurrent invitation acceptance calls for the same token: exactly one succeeds."""
    from app.schemas.team import (
        TeamCreateRequest,
        TeamInvitationCreateRequest,
        TeamMemberAddRequest,
    )
    from app.services.team_service import TeamConflictError, TeamService

    u1, club, _ev, _cat = _seed_pg_event(
        pg_session,
        capacity_type=CapacityType.LIMITED,
        capacity=20,
        quota=20,
    )
    u2_email = f"invitee_{uuid.uuid4().hex[:8]}@estin.dz"
    u2 = User(
        platform_role_id=u1.platform_role_id,
        email=u2_email,
        password_hash="pw",
        full_name="Invitee User",
    )
    pg_session.add(u2)
    pg_session.flush()

    now = datetime.now(UTC)
    team_event = Event(
        club_id=club.id,
        created_by_id=u1.id,
        title="Concurrent Invite Hackathon",
        description="TEAM event",
        venue_name="Hall B",
        starts_at=now + timedelta(days=2),
        ends_at=now + timedelta(days=3),
        status=EventStatus.PUBLISHED,
        registration_type=RegistrationType.TEAM,
        capacity_type=CapacityType.LIMITED,
        capacity=20,
        reserved_seats=0,
        minimum_team_size=2,
        maximum_team_size=4,
        registration_status=RegistrationStatus.OPEN,
    )
    pg_session.add(team_event)
    pg_session.commit()

    service = TeamService()
    team_resp = service.create_team(
        pg_session,
        event_id=team_event.id,
        payload=TeamCreateRequest(name="Concurrent Invites"),
        current_user=u1,
    )
    member_resp = service.add_member(
        pg_session,
        team_id=team_resp.id,
        payload=TeamMemberAddRequest(full_name="Invitee User", email=u2_email),
        current_user=u1,
    )
    inv_resp = service.create_invitation(
        pg_session,
        team_id=team_resp.id,
        member_id=member_resp.id,
        payload=TeamInvitationCreateRequest(),
        current_user=u1,
    )

    raw_token = inv_resp.invitation_token
    u2_id, member_id, inv_id = u2.id, member_resp.id, inv_resp.id
    session_factory = sessionmaker(bind=pg_engine, autocommit=False, autoflush=False)
    barrier = threading.Barrier(2)

    def attempt() -> bool:
        db = session_factory()
        try:
            user = db.get(User, u2_id)
            assert user is not None
            barrier.wait(timeout=5)
            service.accept_invitation(db, token=raw_token, current_user=user)
            return True
        except TeamConflictError:
            return False
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(attempt)
        f2 = pool.submit(attempt)
        results = [f1.result(), f2.result()]

    assert results.count(True) == 1
    assert results.count(False) == 1

    with pg_engine.connect() as conn:
        inv_status, used_at = conn.execute(
            text(
                "SELECT m.invitation_status::text, i.used_at "
                "FROM team_members m JOIN team_invitations i ON i.team_member_id = m.id "
                "WHERE m.id = :mid AND i.id = :iid"
            ),
            {"mid": member_id, "iid": inv_id},
        ).one()
    assert inv_status == "ACCEPTED"
    assert used_at is not None


def test_pg_concurrent_team_application_submission(
    pg_engine: Engine,
    pg_session: Session,
) -> None:
    """Two concurrent submissions of the same team: exactly one succeeds."""
    from app.schemas.team import (
        TeamCreateRequest,
        TeamInvitationCreateRequest,
        TeamMemberAddRequest,
    )
    from app.services.team_service import TeamConflictError, TeamService

    u1, club, _ev, _cat = _seed_pg_event(
        pg_session,
        capacity_type=CapacityType.LIMITED,
        capacity=20,
        quota=20,
    )
    u2_email = f"sub_m2_{uuid.uuid4().hex[:8]}@estin.dz"
    u2 = User(
        platform_role_id=u1.platform_role_id,
        email=u2_email,
        password_hash="pw",
        full_name="Member Two",
    )
    pg_session.add(u2)
    pg_session.flush()

    now = datetime.now(UTC)
    team_event = Event(
        club_id=club.id,
        created_by_id=u1.id,
        title="Concurrent Submit Hackathon",
        description="TEAM event",
        venue_name="Hall C",
        starts_at=now + timedelta(days=2),
        ends_at=now + timedelta(days=3),
        status=EventStatus.PUBLISHED,
        registration_type=RegistrationType.TEAM,
        capacity_type=CapacityType.LIMITED,
        capacity=20,
        reserved_seats=0,
        minimum_team_size=2,
        maximum_team_size=4,
        registration_status=RegistrationStatus.OPEN,
    )
    pg_session.add(team_event)
    pg_session.commit()

    service = TeamService()
    team_resp = service.create_team(
        pg_session,
        event_id=team_event.id,
        payload=TeamCreateRequest(name="Concurrent Submitters"),
        current_user=u1,
    )
    member_resp = service.add_member(
        pg_session,
        team_id=team_resp.id,
        payload=TeamMemberAddRequest(full_name="Member Two", email=u2_email),
        current_user=u1,
    )
    inv_resp = service.create_invitation(
        pg_session,
        team_id=team_resp.id,
        member_id=member_resp.id,
        payload=TeamInvitationCreateRequest(),
        current_user=u1,
    )
    service.accept_invitation(pg_session, token=inv_resp.invitation_token, current_user=u2)

    team_id, u1_id = team_resp.id, u1.id
    session_factory = sessionmaker(bind=pg_engine, autocommit=False, autoflush=False)
    barrier = threading.Barrier(2)

    def attempt() -> bool:
        db = session_factory()
        try:
            user = db.get(User, u1_id)
            assert user is not None
            barrier.wait(timeout=5)
            service.submit_application(db, team_id=team_id, current_user=user)
            return True
        except TeamConflictError:
            return False
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(attempt)
        f2 = pool.submit(attempt)
        results = [f1.result(), f2.result()]

    assert results.count(True) == 1
    assert results.count(False) == 1

    with pg_engine.connect() as conn:
        app_count = conn.execute(
            text("SELECT COUNT(*) FROM team_applications WHERE team_id = :tid"),
            {"tid": team_id},
        ).scalar_one()
    assert app_count == 1


def test_pg_concurrent_application_rejection(
    pg_engine: Engine,
    pg_session: Session,
) -> None:
    """Two managers concurrently rejecting the same PENDING application: exactly one succeeds."""
    from app.models.enums import ClubRole
    from app.models.identity import ClubMembership
    from app.schemas.team import (
        TeamApplicationRejectRequest,
        TeamCreateRequest,
        TeamInvitationCreateRequest,
        TeamMemberAddRequest,
    )
    from app.services.team_service import TeamConflictError, TeamService

    u1, club, _ev, _cat = _seed_pg_event(
        pg_session,
        capacity_type=CapacityType.LIMITED,
        capacity=20,
        quota=20,
    )
    u2_email = f"rej_m2_{uuid.uuid4().hex[:8]}@estin.dz"
    u2 = User(
        platform_role_id=u1.platform_role_id,
        email=u2_email,
        password_hash="pw",
        full_name="Member Two",
    )
    m1 = User(
        platform_role_id=u1.platform_role_id,
        email=f"mgr1_{uuid.uuid4().hex[:8]}@estin.dz",
        password_hash="pw",
        full_name="Manager One",
    )
    m2 = User(
        platform_role_id=u1.platform_role_id,
        email=f"mgr2_{uuid.uuid4().hex[:8]}@estin.dz",
        password_hash="pw",
        full_name="Manager Two",
    )
    pg_session.add_all([u2, m1, m2])
    pg_session.flush()

    pg_session.add_all(
        [
            ClubMembership(
                club_id=club.id,
                user_id=m1.id,
                role=ClubRole.MANAGER,
                is_active=True,
            ),
            ClubMembership(
                club_id=club.id,
                user_id=m2.id,
                role=ClubRole.MANAGER,
                is_active=True,
            ),
        ]
    )

    now = datetime.now(UTC)
    team_event = Event(
        club_id=club.id,
        created_by_id=u1.id,
        title="Concurrent Reject Hackathon",
        description="TEAM event",
        venue_name="Hall D",
        starts_at=now + timedelta(days=2),
        ends_at=now + timedelta(days=3),
        status=EventStatus.PUBLISHED,
        registration_type=RegistrationType.TEAM,
        capacity_type=CapacityType.LIMITED,
        capacity=20,
        reserved_seats=0,
        minimum_team_size=2,
        maximum_team_size=4,
        registration_status=RegistrationStatus.OPEN,
    )
    pg_session.add(team_event)
    pg_session.commit()

    service = TeamService()
    team_resp = service.create_team(
        pg_session,
        event_id=team_event.id,
        payload=TeamCreateRequest(name="Concurrent Rejectors"),
        current_user=u1,
    )
    member_resp = service.add_member(
        pg_session,
        team_id=team_resp.id,
        payload=TeamMemberAddRequest(full_name="Member Two", email=u2_email),
        current_user=u1,
    )
    inv_resp = service.create_invitation(
        pg_session,
        team_id=team_resp.id,
        member_id=member_resp.id,
        payload=TeamInvitationCreateRequest(),
        current_user=u1,
    )
    service.accept_invitation(pg_session, token=inv_resp.invitation_token, current_user=u2)
    app_resp = service.submit_application(pg_session, team_id=team_resp.id, current_user=u1)

    app_id, m1_id, m2_id = app_resp.id, m1.id, m2.id
    session_factory = sessionmaker(bind=pg_engine, autocommit=False, autoflush=False)
    barrier = threading.Barrier(2)

    def attempt(uid: uuid.UUID, reason: str) -> bool:
        db = session_factory()
        try:
            user = db.get(User, uid)
            assert user is not None
            barrier.wait(timeout=5)
            service.reject_application(
                db,
                application_id=app_id,
                payload=TeamApplicationRejectRequest(rejection_reason=reason),
                current_user=user,
            )
            return True
        except TeamConflictError:
            return False
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(attempt, m1_id, "Reason from manager 1")
        f2 = pool.submit(attempt, m2_id, "Reason from manager 2")
        results = [f1.result(), f2.result()]

    assert results.count(True) == 1
    assert results.count(False) == 1

    with pg_engine.connect() as conn:
        status_val, rev_at, rev_by = conn.execute(
            text(
                "SELECT status::text, reviewed_at, reviewed_by_id "
                "FROM team_applications WHERE id = :aid"
            ),
            {"aid": app_id},
        ).one()
    assert status_val == "REJECTED"
    assert rev_at is not None
    assert rev_by in {m1_id, m2_id}


def test_pg_concurrent_team_application_acceptance_and_capacity(
    pg_engine: Engine,
    pg_session: Session,
) -> None:
    """Two competing teams of 2 seats each on a 3-seat event: only one team is accepted."""
    from app.models.enums import ClubRole
    from app.models.identity import ClubMembership
    from app.schemas.event import EventCreateRequest, EventPublishRequest
    from app.schemas.team import (
        TeamCreateRequest,
        TeamInvitationCreateRequest,
        TeamMemberAddRequest,
    )
    from app.services.event_service import EventService
    from app.services.team_service import TeamConflictError, TeamService

    u1, club, _ev, _cat = _seed_pg_event(
        pg_session,
        capacity_type=CapacityType.LIMITED,
        capacity=20,
        quota=20,
    )
    users: list[User] = []
    for idx in range(4):
        usr = User(
            platform_role_id=u1.platform_role_id,
            email=f"acc_u{idx}_{uuid.uuid4().hex[:8]}@estin.dz",
            password_hash="pw",
            full_name=f"Member {idx}",
        )
        pg_session.add(usr)
        users.append(usr)
    m1 = User(
        platform_role_id=u1.platform_role_id,
        email=f"acc_mgr1_{uuid.uuid4().hex[:8]}@estin.dz",
        password_hash="pw",
        full_name="Manager One",
    )
    m2 = User(
        platform_role_id=u1.platform_role_id,
        email=f"acc_mgr2_{uuid.uuid4().hex[:8]}@estin.dz",
        password_hash="pw",
        full_name="Manager Two",
    )
    pg_session.add_all([m1, m2])
    pg_session.flush()

    pg_session.add_all(
        [
            ClubMembership(club_id=club.id, user_id=m1.id, role=ClubRole.MANAGER, is_active=True),
            ClubMembership(club_id=club.id, user_id=m2.id, role=ClubRole.MANAGER, is_active=True),
        ]
    )
    pg_session.commit()

    now = datetime.now(UTC)
    ev_service = EventService()
    event_resp = ev_service.create_event(
        pg_session,
        club_id=club.id,
        payload=EventCreateRequest(
            title="Concurrent Accept Hackathon",
            description="TEAM event with 3 seats",
            venue_name="Main Hall",
            starts_at=now + timedelta(days=3),
            ends_at=now + timedelta(days=4),
            registration_type=RegistrationType.TEAM,
            capacity_type=CapacityType.LIMITED,
            capacity=3,
            minimum_team_size=2,
            maximum_team_size=3,
        ),
        current_user=m1,
    )
    ev_service.publish_event(
        pg_session,
        event_id=event_resp.id,
        payload=EventPublishRequest(open_registration=True),
        current_user=m1,
    )

    team_service = TeamService()

    def build_and_submit(leader: User, mate: User, name: str) -> uuid.UUID:
        t = team_service.create_team(
            pg_session,
            event_id=event_resp.id,
            payload=TeamCreateRequest(name=name),
            current_user=leader,
        )
        mem = team_service.add_member(
            pg_session,
            team_id=t.id,
            payload=TeamMemberAddRequest(full_name=mate.full_name, email=mate.email),
            current_user=leader,
        )
        inv = team_service.create_invitation(
            pg_session,
            team_id=t.id,
            member_id=mem.id,
            payload=TeamInvitationCreateRequest(),
            current_user=leader,
        )
        team_service.accept_invitation(pg_session, token=inv.invitation_token, current_user=mate)
        app_res = team_service.submit_application(pg_session, team_id=t.id, current_user=leader)
        return app_res.id

    app1_id = build_and_submit(users[0], users[1], "Team Alpha")
    app2_id = build_and_submit(users[2], users[3], "Team Beta")

    event_id, m1_id, m2_id = event_resp.id, m1.id, m2.id
    session_factory = sessionmaker(bind=pg_engine, autocommit=False, autoflush=False)
    barrier = threading.Barrier(2)

    def attempt(app_id: uuid.UUID, mgr_id: uuid.UUID) -> bool:
        db = session_factory()
        try:
            mgr = db.get(User, mgr_id)
            assert mgr is not None
            barrier.wait(timeout=5)
            team_service.accept_application(db, application_id=app_id, current_user=mgr)
            return True
        except TeamConflictError:
            return False
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(attempt, app1_id, m1_id)
        f2 = pool.submit(attempt, app2_id, m2_id)
        results = [f1.result(), f2.result()]

    assert results.count(True) == 1
    assert results.count(False) == 1

    with pg_engine.connect() as conn:
        seats, cat_res, ticket_cnt, accepted_cnt, pending_cnt = conn.execute(
            text(
                "SELECT e.reserved_seats, c.reserved_count, "
                "(SELECT COUNT(*) FROM tickets WHERE event_id = :eid), "
                "(SELECT COUNT(*) FROM team_applications "
                "WHERE event_id = :eid AND status = 'ACCEPTED'), "
                "(SELECT COUNT(*) FROM team_applications "
                "WHERE event_id = :eid AND status = 'PENDING') "
                "FROM events e JOIN ticket_categories c ON c.event_id = e.id WHERE e.id = :eid"
            ),
            {"eid": event_id},
        ).one()
    assert (seats, cat_res, ticket_cnt, accepted_cnt, pending_cnt) == (2, 2, 2, 1, 1)


def test_pg_concurrent_same_application_acceptance(
    pg_engine: Engine,
    pg_session: Session,
) -> None:
    """Two managers concurrently accepting the same PENDING application: exactly one succeeds."""
    from app.models.enums import ClubRole
    from app.models.identity import ClubMembership
    from app.schemas.event import EventCreateRequest, EventPublishRequest
    from app.schemas.team import (
        TeamCreateRequest,
        TeamInvitationCreateRequest,
        TeamMemberAddRequest,
    )
    from app.services.event_service import EventService
    from app.services.team_service import TeamConflictError, TeamService

    u1, club, _ev, _cat = _seed_pg_event(
        pg_session,
        capacity_type=CapacityType.LIMITED,
        capacity=20,
        quota=20,
    )
    u2 = User(
        platform_role_id=u1.platform_role_id,
        email=f"same_acc_u2_{uuid.uuid4().hex[:8]}@estin.dz",
        password_hash="pw",
        full_name="Member Two",
    )
    m1 = User(
        platform_role_id=u1.platform_role_id,
        email=f"same_mgr1_{uuid.uuid4().hex[:8]}@estin.dz",
        password_hash="pw",
        full_name="Manager One",
    )
    m2 = User(
        platform_role_id=u1.platform_role_id,
        email=f"same_mgr2_{uuid.uuid4().hex[:8]}@estin.dz",
        password_hash="pw",
        full_name="Manager Two",
    )
    pg_session.add_all([u2, m1, m2])
    pg_session.flush()
    pg_session.add_all(
        [
            ClubMembership(club_id=club.id, user_id=m1.id, role=ClubRole.MANAGER, is_active=True),
            ClubMembership(club_id=club.id, user_id=m2.id, role=ClubRole.MANAGER, is_active=True),
        ]
    )
    pg_session.commit()

    now = datetime.now(UTC)
    ev_service = EventService()
    event_resp = ev_service.create_event(
        pg_session,
        club_id=club.id,
        payload=EventCreateRequest(
            title="Same App Accept Hackathon",
            description="TEAM event",
            venue_name="Main Hall",
            starts_at=now + timedelta(days=3),
            ends_at=now + timedelta(days=4),
            registration_type=RegistrationType.TEAM,
            capacity_type=CapacityType.LIMITED,
            capacity=10,
            minimum_team_size=2,
            maximum_team_size=4,
        ),
        current_user=m1,
    )
    ev_service.publish_event(
        pg_session,
        event_id=event_resp.id,
        payload=EventPublishRequest(open_registration=True),
        current_user=m1,
    )

    team_service = TeamService()
    t = team_service.create_team(
        pg_session,
        event_id=event_resp.id,
        payload=TeamCreateRequest(name="Single Accept Team"),
        current_user=u1,
    )
    mem = team_service.add_member(
        pg_session,
        team_id=t.id,
        payload=TeamMemberAddRequest(full_name="Member Two", email=u2.email),
        current_user=u1,
    )
    inv = team_service.create_invitation(
        pg_session,
        team_id=t.id,
        member_id=mem.id,
        payload=TeamInvitationCreateRequest(),
        current_user=u1,
    )
    team_service.accept_invitation(pg_session, token=inv.invitation_token, current_user=u2)
    app_res = team_service.submit_application(pg_session, team_id=t.id, current_user=u1)

    event_id, app_id, m1_id, m2_id = event_resp.id, app_res.id, m1.id, m2.id
    session_factory = sessionmaker(bind=pg_engine, autocommit=False, autoflush=False)
    barrier = threading.Barrier(2)

    def attempt(mgr_id: uuid.UUID) -> bool:
        db = session_factory()
        try:
            mgr = db.get(User, mgr_id)
            assert mgr is not None
            barrier.wait(timeout=5)
            team_service.accept_application(db, application_id=app_id, current_user=mgr)
            return True
        except TeamConflictError:
            return False
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(attempt, m1_id)
        f2 = pool.submit(attempt, m2_id)
        results = [f1.result(), f2.result()]

    assert results.count(True) == 1
    assert results.count(False) == 1

    with pg_engine.connect() as conn:
        seats, ticket_cnt = conn.execute(
            text(
                "SELECT e.reserved_seats, (SELECT COUNT(*) FROM tickets WHERE event_id = :eid) "
                "FROM events e WHERE e.id = :eid"
            ),
            {"eid": event_id},
        ).one()
    assert (seats, ticket_cnt) == (2, 2)


def test_pg_concurrent_service_qr_checkin(
    pg_engine: Engine,
    pg_session: Session,
) -> None:
    """Two simultaneous AttendanceService scans: 1 ACCEPTED, 1 ALREADY_USED, 2 logs."""
    from app.core.security import create_qr_token, hash_qr_token
    from app.models.enums import ClubRole, ScanResult
    from app.models.identity import ClubMembership
    from app.services.attendance_service import AttendanceService

    user, club, ev, cat = _seed_pg_event(pg_session, capacity=10, quota=10)
    mgr = User(
        platform_role_id=user.platform_role_id,
        email=f"scan_mgr_{uuid.uuid4().hex[:8]}@estin.dz",
        password_hash="pw",
        full_name="Scanner Manager",
    )
    pg_session.add(mgr)
    pg_session.flush()
    pg_session.add(
        ClubMembership(club_id=club.id, user_id=mgr.id, role=ClubRole.MANAGER, is_active=True)
    )

    ticket_id = uuid.uuid4()
    qr_token = create_qr_token(ticket_id, ev.id)
    pg_session.add(
        Ticket(
            id=ticket_id,
            event_id=ev.id,
            category_id=cat.id,
            participant_id=user.id,
            holder_email=user.email,
            qr_token_hash=hash_qr_token(qr_token),
            status=TicketStatus.VALID,
        )
    )
    pg_session.commit()

    event_id, mgr_id = ev.id, mgr.id
    service = AttendanceService()
    session_factory = sessionmaker(bind=pg_engine, autocommit=False, autoflush=False)
    barrier = threading.Barrier(2)

    def attempt() -> ScanResult:
        db = session_factory()
        try:
            scanner = db.get(User, mgr_id)
            assert scanner is not None
            barrier.wait(timeout=5)
            res = service.check_in_ticket(
                db,
                event_id=event_id,
                qr_token=qr_token,
                scanner=scanner,
            )
            return res.scan_result
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(attempt)
        f2 = pool.submit(attempt)
        results = [f1.result(), f2.result()]

    assert results.count(ScanResult.ACCEPTED) == 1
    assert results.count(ScanResult.ALREADY_USED) == 1

    with pg_engine.connect() as conn:
        status_val, checked_in_at = conn.execute(
            text("SELECT status::text, checked_in_at FROM tickets WHERE id = :tid"),
            {"tid": ticket_id},
        ).one()
        log_count = conn.execute(
            text("SELECT COUNT(*) FROM attendance_logs WHERE event_id = :eid"),
            {"eid": event_id},
        ).scalar_one()
    assert status_val == "USED"
    assert checked_in_at is not None
    assert log_count == 2


def test_pg_attendance_listing_and_statistics(
    pg_engine: Engine,
    pg_session: Session,
) -> None:
    """Verify PostgreSQL SQL pagination, outerjoin, and GROUP BY statistics."""
    from app.core.security import create_qr_token, hash_qr_token
    from app.models.enums import ClubRole, ScanResult
    from app.models.identity import ClubMembership
    from app.services.attendance_service import AttendanceService

    user, club, ev, cat = _seed_pg_event(pg_session, capacity=10, quota=10)
    mgr = User(
        platform_role_id=user.platform_role_id,
        email=f"stats_mgr_{uuid.uuid4().hex[:8]}@estin.dz",
        password_hash="pw",
        full_name="Stats Manager",
    )
    pg_session.add(mgr)
    pg_session.flush()
    pg_session.add(
        ClubMembership(club_id=club.id, user_id=mgr.id, role=ClubRole.MANAGER, is_active=True)
    )

    t1_id = uuid.uuid4()
    t2_id = uuid.uuid4()
    t1_qr = create_qr_token(t1_id, ev.id)
    pg_session.add_all(
        [
            Ticket(
                id=t1_id,
                event_id=ev.id,
                category_id=cat.id,
                participant_id=user.id,
                holder_email=user.email,
                qr_token_hash=hash_qr_token(t1_qr),
                status=TicketStatus.VALID,
            ),
            Ticket(
                id=t2_id,
                event_id=ev.id,
                category_id=cat.id,
                participant_id=None,
                holder_email=f"other_{uuid.uuid4().hex[:6]}@estin.dz",
                qr_token_hash=hash_qr_token(create_qr_token(t2_id, ev.id)),
                status=TicketStatus.CANCELLED,
                cancelled_at=datetime.now(UTC),
            ),
        ]
    )
    pg_session.commit()

    service = AttendanceService()
    service.check_in_ticket(pg_session, event_id=ev.id, qr_token=t1_qr, scanner=mgr)
    service.check_in_ticket(pg_session, event_id=ev.id, qr_token=t1_qr, scanner=mgr)

    listing = service.list_event_attendance(
        pg_session,
        event_id=ev.id,
        current_user=mgr,
        limit=1,
        offset=0,
    )
    assert listing.total == 2
    assert len(listing.items) == 1
    assert listing.items[0].scan_result == ScanResult.ALREADY_USED
    assert listing.items[0].holder_email == user.email.lower()
    assert listing.items[0].checked_in_at is not None

    stats = service.get_event_attendance_statistics(
        pg_session,
        event_id=ev.id,
        current_user=mgr,
    )
    assert stats.total_tickets == 2
    assert stats.total_active_tickets == 1
    assert stats.used_tickets == 1
    assert stats.cancelled_tickets == 1
    assert stats.checked_in_count == 1
    assert stats.attendance_rate == 1.0
    assert stats.scan_counts[ScanResult.ACCEPTED] == 1
    assert stats.scan_counts[ScanResult.ALREADY_USED] == 1


def test_pg_concurrent_form_submission_and_form_update(
    pg_engine: Engine,
    pg_session: Session,
) -> None:
    """Concurrent form submission and form field update serialize cleanly via Event lock."""
    from app.core.security import create_qr_token, hash_qr_token
    from app.models.enums import ClubRole, FieldType
    from app.models.identity import ClubMembership
    from app.schemas.form import (
        EventFormCreateRequest,
        EventFormUpdateRequest,
        FormAnswerSubmit,
        FormFieldInput,
        FormSubmitRequest,
    )
    from app.services.form_service import FormService, FormValidationError

    user, club, ev, cat = _seed_pg_event(pg_session, capacity=10, quota=10)
    mgr = User(
        platform_role_id=user.platform_role_id,
        email=f"form_mgr_{uuid.uuid4().hex[:8]}@estin.dz",
        password_hash="pw",
        full_name="Form Manager",
    )
    pg_session.add(mgr)
    pg_session.flush()
    pg_session.add(
        ClubMembership(club_id=club.id, user_id=mgr.id, role=ClubRole.MANAGER, is_active=True)
    )

    ticket_id = uuid.uuid4()
    pg_session.add(
        Ticket(
            id=ticket_id,
            event_id=ev.id,
            category_id=cat.id,
            participant_id=user.id,
            holder_email=user.email,
            qr_token_hash=hash_qr_token(create_qr_token(ticket_id, ev.id)),
            status=TicketStatus.VALID,
        )
    )
    pg_session.commit()

    service = FormService()
    v1_form = service.create_form(
        pg_session,
        event_id=ev.id,
        payload=EventFormCreateRequest(
            title="Concurrent Form V1",
            fields=[
                FormFieldInput(
                    label="Bio",
                    field_type=FieldType.TEXT,
                    is_required=True,
                    display_order=1,
                )
            ],
        ),
        current_user=mgr,
    )

    event_id, form_id, v1_field_id, mgr_id, user_id = (
        ev.id,
        v1_form.id,
        v1_form.fields[0].id,
        mgr.id,
        user.id,
    )
    session_factory = sessionmaker(bind=pg_engine, autocommit=False, autoflush=False)
    barrier = threading.Barrier(2)

    def run_submit() -> str:
        db = session_factory()
        try:
            participant = db.get(User, user_id)
            assert participant is not None
            barrier.wait(timeout=5)
            service.submit_form_response(
                db,
                event_id=event_id,
                payload=FormSubmitRequest(
                    ticket_id=ticket_id,
                    answers=[FormAnswerSubmit(field_id=v1_field_id, value="Hello")],
                ),
                current_user=participant,
            )
            return "submitted"
        except FormValidationError:
            # If the update committed first and replaced V1's fields, V1's field_id is rejected
            return "rejected_stale_field"
        finally:
            db.close()

    def run_update() -> str:
        db = session_factory()
        try:
            manager = db.get(User, mgr_id)
            assert manager is not None
            barrier.wait(timeout=5)
            res = service.update_form(
                db,
                event_id=event_id,
                form_id=form_id,
                payload=EventFormUpdateRequest(
                    title="Concurrent Form V2",
                    fields=[
                        FormFieldInput(
                            label="Portfolio",
                            field_type=FieldType.TEXT,
                            is_required=True,
                            display_order=1,
                        )
                    ],
                ),
                current_user=manager,
            )
            return f"v{res.version_number}"
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        f_sub = pool.submit(run_submit)
        f_upd = pool.submit(run_update)
        sub_res = f_sub.result()
        upd_res = f_upd.result()

    # Either submit ran first (update created v2) or update ran first (submit rejected v1 field)
    assert (sub_res, upd_res) in {("submitted", "v2"), ("rejected_stale_field", "v1")}

    with pg_engine.connect() as conn:
        form_count, response_count = conn.execute(
            text(
                "SELECT "
                "(SELECT COUNT(*) FROM event_forms WHERE event_id = :eid), "
                "(SELECT COUNT(*) FROM form_responses WHERE event_id = :eid)"
            ),
            {"eid": event_id},
        ).one()

    if sub_res == "submitted":
        assert (form_count, response_count) == (2, 1)
    else:
        assert (form_count, response_count) == (1, 0)


def test_pg_concurrent_outbox_workers_skip_locked_and_idempotent(
    pg_engine: Engine,
    pg_session: Session,
) -> None:
    """Two concurrent PostgreSQL outbox workers process pending events without duplicates."""
    from app.models.enums import NotificationType, OutboxStatus
    from app.models.notifications import OutboxEvent
    from app.services.notification_service import NotificationService

    user, _club, ev, _cat = _seed_pg_event(pg_session, capacity=10, quota=10)
    outbox_ids: list[uuid.UUID] = []
    for idx in range(4):
        ob = OutboxEvent(
            event_id=ev.id,
            aggregate_type="Event",
            aggregate_id=ev.id,
            event_type=NotificationType.EVENT_UPDATED.value,
            payload_json={
                "notification_type": NotificationType.EVENT_UPDATED.value,
                "recipient_user_ids": [str(user.id)],
                "title": f"Update {idx}",
                "message": f"Body {idx}",
            },
            status=OutboxStatus.PENDING,
        )
        pg_session.add(ob)
        pg_session.flush()
        outbox_ids.append(ob.id)
    pg_session.commit()

    service = NotificationService()
    session_factory = sessionmaker(bind=pg_engine, autocommit=False, autoflush=False)
    barrier = threading.Barrier(2)

    def run_worker() -> tuple[int, int]:
        db = session_factory()
        try:
            barrier.wait(timeout=5)
            res = service.process_pending_outbox_events(db, batch_size=10)
            return res.processed_count, res.notifications_created
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(run_worker)
        f2 = pool.submit(run_worker)
        r1 = f1.result()
        r2 = f2.result()

    assert r1[0] + r2[0] == 4
    assert r1[1] + r2[1] == 4

    with pg_engine.connect() as conn:
        processed_cnt = conn.execute(
            text(
                "SELECT COUNT(*) FROM outbox_events WHERE id = ANY(:oids) AND status = 'PROCESSED'"
            ),
            {"oids": outbox_ids},
        ).scalar_one()
        notif_cnt = conn.execute(
            text("SELECT COUNT(*) FROM notifications WHERE outbox_event_id = ANY(:oids)"),
            {"oids": outbox_ids},
        ).scalar_one()
    assert processed_cnt == 4
    assert notif_cnt == 4
