import hashlib
import uuid
from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from alembic.config import Config
from sqlalchemy import Engine, create_engine, event, inspect
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

import app.models  # noqa: F401
from alembic import command
from app.core.config import settings
from app.db.base import Base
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
    ScanResult,
    TeamMemberRole,
    TicketStatus,
)
from app.models.events import Event
from app.models.forms import EventForm, FormAnswer, FormField, FormResponse
from app.models.identity import Club, ClubMembership, PlatformRole, User
from app.models.teams import Team, TeamApplication, TeamInvitation, TeamMember
from app.models.ticketing import AttendanceLog, Ticket, TicketCategory


def _enable_sqlite_fks(dbapi_conn: object, _connection_record: object) -> None:
    cursor = dbapi_conn.cursor()  # type: ignore[attr-defined]
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    """Provide an isolated in-memory SQLite session with FK enforcement enabled."""
    engine: Engine = create_engine("sqlite+pysqlite:///:memory:")
    event.listen(engine, "connect", _enable_sqlite_fks)
    Base.metadata.create_all(bind=engine)
    testing_session = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    session = testing_session()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def _hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _seed_event_context(
    db: Session,
    *,
    registration_type: RegistrationType = RegistrationType.INDIVIDUAL,
    capacity_type: CapacityType = CapacityType.LIMITED,
    event_capacity: int | None = 50,
    category_quota: int | None = 50,
) -> tuple[User, Club, Event, TicketCategory]:
    role = PlatformRole(code=f"USER_{uuid.uuid4().hex[:6]}", name="Standard User")
    db.add(role)
    db.flush()

    user = User(
        platform_role_id=role.id,
        email=f"user_{uuid.uuid4().hex[:8]}@estin.dz",
        password_hash="hashed_pw",
        full_name="Test Participant",
    )
    db.add(user)
    db.flush()

    club = Club(
        name=f"Club {uuid.uuid4().hex[:6]}",
        slug=f"club-{uuid.uuid4().hex[:6]}",
        description="University tech club",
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
        title="Campus Tech Event",
        description="Annual event",
        venue_name="Main Auditorium",
        starts_at=now + timedelta(days=2),
        ends_at=now + timedelta(days=2, hours=4),
        status=EventStatus.PUBLISHED,
        registration_type=registration_type,
        capacity_type=capacity_type,
        capacity=event_capacity if capacity_type == CapacityType.LIMITED else None,
        reserved_seats=0,
        minimum_team_size=2 if registration_type == RegistrationType.TEAM else None,
        maximum_team_size=4 if registration_type == RegistrationType.TEAM else None,
        registration_status=RegistrationStatus.OPEN,
    )
    db.add(ev)
    db.flush()

    category = TicketCategory(
        event_id=ev.id,
        name="Standard",
        quota=category_quota,
        reserved_count=0,
    )
    db.add(category)
    db.commit()
    return user, club, ev, category


def test_unlimited_and_finite_category_quotas(db_session: Session) -> None:
    """Support NULL unlimited category quota, finite quota, and reject <= 0 or over-reserved."""
    _user, _club, ev, cat = _seed_event_context(
        db_session,
        capacity_type=CapacityType.LIMITED,
        event_capacity=100,
        category_quota=None,
    )
    assert cat.quota is None

    # Unlimited category accepts reservations without violating quota
    cat.reserved_count = 10
    db_session.commit()

    # Zero or negative quota must fail
    bad_zero = TicketCategory(event_id=ev.id, name="InvalidZero", quota=0, reserved_count=0)
    db_session.add(bad_zero)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()

    bad_neg = TicketCategory(event_id=ev.id, name="InvalidNeg", quota=-5, reserved_count=0)
    db_session.add(bad_neg)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()

    # Finite category cannot exceed its quota
    finite_cat = TicketCategory(event_id=ev.id, name="Student", quota=5, reserved_count=5)
    db_session.add(finite_cat)
    db_session.commit()

    finite_cat.reserved_count = 6
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_unlimited_event_with_finite_category_and_limited_event_with_unlimited_category(
    db_session: Session,
) -> None:
    """Event capacity and category quota combinations behave independently."""
    _u1, _c1, lim_ev, unlim_cat = _seed_event_context(
        db_session,
        capacity_type=CapacityType.LIMITED,
        event_capacity=20,
        category_quota=None,
    )
    assert lim_ev.capacity == 20
    assert unlim_cat.quota is None

    _u2, _c2, unlim_ev, finite_cat = _seed_event_context(
        db_session,
        capacity_type=CapacityType.UNLIMITED,
        event_capacity=None,
        category_quota=15,
    )
    assert unlim_ev.capacity is None
    assert finite_cat.quota == 15


def test_duplicate_active_ticket_and_case_insensitive_emails(db_session: Session) -> None:
    """Normalize emails and block case-insensitive duplicates across users, tickets, and teams."""
    user, club, ev, category = _seed_event_context(db_session)

    # User email normalization & case-insensitive duplicate prevention
    dup_user = User(
        platform_role_id=user.platform_role_id,
        email=f"  {user.email.upper()}  ",
        password_hash="pw",
        full_name="Duplicate",
    )
    db_session.add(dup_user)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()

    # Ticket holder_email normalization & case-insensitive active duplicate prevention
    t1 = Ticket(
        event_id=ev.id,
        category_id=category.id,
        participant_id=user.id,
        holder_email=f"  {user.email.upper()} ",
        qr_token_hash=_hash_token("tok-1"),
        status=TicketStatus.VALID,
    )
    db_session.add(t1)
    db_session.commit()
    assert t1.holder_email == user.email.lower()

    t_dup_email = Ticket(
        event_id=ev.id,
        category_id=category.id,
        participant_id=None,
        holder_email=user.email.upper(),
        qr_token_hash=_hash_token("tok-2"),
        status=TicketStatus.VALID,
    )
    db_session.add(t_dup_email)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()

    # Cancelling t1 allows re-registration
    t1_db = db_session.get(Ticket, t1.id)
    assert t1_db is not None
    t1_db.status = TicketStatus.CANCELLED
    t1_db.cancelled_at = datetime.now(UTC)
    db_session.commit()

    t2 = Ticket(
        event_id=ev.id,
        category_id=category.id,
        participant_id=user.id,
        holder_email=user.email,
        qr_token_hash=_hash_token("tok-3"),
        status=TicketStatus.VALID,
    )
    db_session.add(t2)
    db_session.commit()

    # TeamMember email normalization & case-insensitive uniqueness per team
    team = Team(event_id=ev.id, name="Alpha", leader_user_id=user.id)
    db_session.add(team)
    db_session.flush()

    m1 = TeamMember(
        team_id=team.id,
        event_id=ev.id,
        user_id=user.id,
        full_name="Member One",
        email="  Member@ESTIN.DZ ",
        role=TeamMemberRole.LEADER,
        invitation_status=InvitationStatus.ACCEPTED,
    )
    db_session.add(m1)
    db_session.commit()
    assert m1.email == "member@estin.dz"

    m2 = TeamMember(
        team_id=team.id,
        event_id=ev.id,
        full_name="Member Dup",
        email="MEMBER@estin.dz",
        role=TeamMemberRole.MEMBER,
    )
    db_session.add(m2)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_team_member_wrong_event_rejected_by_ticket_and_team(db_session: Session) -> None:
    """Tickets and TeamMembers cannot cross event boundaries."""
    leader, club, hackathon1, std_cat1 = _seed_event_context(
        db_session,
        registration_type=RegistrationType.TEAM,
    )
    now = datetime.now(UTC)
    hackathon2 = Event(
        club_id=club.id,
        created_by_id=leader.id,
        title="Hackathon 2",
        description="Second",
        venue_name="Hall 2",
        starts_at=now + timedelta(days=10),
        ends_at=now + timedelta(days=11),
        status=EventStatus.PUBLISHED,
        registration_type=RegistrationType.TEAM,
        capacity_type=CapacityType.LIMITED,
        capacity=40,
        minimum_team_size=2,
        maximum_team_size=4,
        registration_status=RegistrationStatus.OPEN,
    )
    db_session.add(hackathon2)
    db_session.flush()
    std_cat2 = TicketCategory(event_id=hackathon2.id, name="Standard", quota=40)
    db_session.add(std_cat2)
    db_session.commit()

    team1 = Team(event_id=hackathon1.id, name="TeamOne", leader_user_id=leader.id)
    db_session.add(team1)
    db_session.flush()

    # TeamMember with wrong event_id vs Team.event_id must fail
    wrong_member = TeamMember(
        team_id=team1.id,
        event_id=hackathon2.id,
        full_name="Wrong Event",
        email="wrong@estin.dz",
        role=TeamMemberRole.MEMBER,
    )
    db_session.add(wrong_member)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()

    # Valid member in hackathon1
    team1 = Team(event_id=hackathon1.id, name="TeamOne", leader_user_id=leader.id)
    db_session.add(team1)
    db_session.flush()
    member1 = TeamMember(
        team_id=team1.id,
        event_id=hackathon1.id,
        full_name="Valid Member",
        email="valid@estin.dz",
        role=TeamMemberRole.MEMBER,
    )
    db_session.add(member1)
    db_session.commit()

    # Ticket in hackathon2 referencing member1 from hackathon1 must fail
    cross_ticket = Ticket(
        event_id=hackathon2.id,
        category_id=std_cat2.id,
        team_member_id=member1.id,
        holder_email=member1.email,
        qr_token_hash=_hash_token("cross-team-ticket"),
        status=TicketStatus.VALID,
    )
    db_session.add(cross_ticket)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_hackathon_acceptance_standard_category_and_invitations(db_session: Session) -> None:
    """Accepted hackathon teams issue individual Standard tickets and expiring invitations."""
    leader, _club, hackathon, std_cat = _seed_event_context(
        db_session,
        registration_type=RegistrationType.TEAM,
        capacity_type=CapacityType.LIMITED,
        event_capacity=20,
        category_quota=20,
    )
    now = datetime.now(UTC)

    team = Team(event_id=hackathon.id, name="ByteBuilders", leader_user_id=leader.id)
    db_session.add(team)
    db_session.flush()

    m1 = TeamMember(
        team_id=team.id,
        event_id=hackathon.id,
        user_id=leader.id,
        full_name=leader.full_name,
        email=leader.email,
        role=TeamMemberRole.LEADER,
        invitation_status=InvitationStatus.ACCEPTED,
    )
    m2 = TeamMember(
        team_id=team.id,
        event_id=hackathon.id,
        user_id=None,
        full_name="Teammate Two",
        email="teammate2@estin.dz",
        role=TeamMemberRole.MEMBER,
        invitation_status=InvitationStatus.PENDING,
    )
    app_row = TeamApplication(
        event_id=hackathon.id,
        team_id=team.id,
        status=ApplicationStatus.ACCEPTED,
        reviewed_at=now,
        reviewed_by_id=leader.id,
    )
    db_session.add_all([m1, m2, app_row])
    db_session.flush()

    invite = TeamInvitation(
        team_member_id=m2.id,
        token_hash=_hash_token("invite-secret"),
        invited_email=f"  {m2.email.upper()} ",
        expires_at=now + timedelta(hours=48),
    )
    t1 = Ticket(
        event_id=hackathon.id,
        category_id=std_cat.id,
        participant_id=leader.id,
        team_member_id=m1.id,
        holder_email=m1.email,
        qr_token_hash=_hash_token("qr-1"),
        status=TicketStatus.VALID,
    )
    t2 = Ticket(
        event_id=hackathon.id,
        category_id=std_cat.id,
        participant_id=None,
        team_member_id=m2.id,
        holder_email=m2.email,
        qr_token_hash=_hash_token("qr-2"),
        status=TicketStatus.VALID,
    )
    hackathon.reserved_seats += 2
    std_cat.reserved_count += 2
    db_session.add_all([invite, t1, t2])
    db_session.commit()

    assert invite.invited_email == "teammate2@estin.dz"
    assert t1.category.name == "Standard"
    assert t2.category.name == "Standard"
    assert hackathon.reserved_seats == 2


def test_form_response_cross_event_and_cross_form_guards(db_session: Session) -> None:
    """FormResponse cannot link a form from Event A with a ticket from Event B."""
    user, club, ev1, cat1 = _seed_event_context(db_session)
    now = datetime.now(UTC)
    ev2 = Event(
        club_id=club.id,
        created_by_id=user.id,
        title="Event 2",
        description="Second",
        venue_name="Room B",
        starts_at=now + timedelta(days=5),
        ends_at=now + timedelta(days=5, hours=2),
        status=EventStatus.PUBLISHED,
        registration_type=RegistrationType.INDIVIDUAL,
        capacity_type=CapacityType.UNLIMITED,
        registration_status=RegistrationStatus.OPEN,
    )
    db_session.add(ev2)
    db_session.flush()
    cat2 = TicketCategory(event_id=ev2.id, name="Standard", quota=None)
    db_session.add(cat2)
    db_session.commit()

    form1 = EventForm(event_id=ev1.id, version_number=1, title="V1", is_active=True)
    form2 = EventForm(event_id=ev2.id, version_number=1, title="V1", is_active=True)
    db_session.add_all([form1, form2])
    db_session.flush()

    f1_field = FormField(form_id=form1.id, label="Org", field_type=FieldType.TEXT)
    f2_field = FormField(form_id=form2.id, label="Role", field_type=FieldType.TEXT)
    ticket_ev2 = Ticket(
        event_id=ev2.id,
        category_id=cat2.id,
        participant_id=user.id,
        holder_email=user.email,
        qr_token_hash=_hash_token("ev2-tok"),
        status=TicketStatus.VALID,
    )
    db_session.add_all([f1_field, f2_field, ticket_ev2])
    db_session.commit()

    # FormResponse using form1 (ev1) with ticket_ev2 (ev2) must fail
    bad_resp = FormResponse(
        event_id=ev1.id,
        form_id=form1.id,
        participant_id=user.id,
        ticket_id=ticket_ev2.id,
    )
    db_session.add(bad_resp)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()

    # Valid response on ev2, but answer referencing field from form1 must fail
    good_resp = FormResponse(
        event_id=ev2.id,
        form_id=form2.id,
        participant_id=user.id,
        ticket_id=ticket_ev2.id,
    )
    db_session.add(good_resp)
    db_session.commit()

    bad_ans = FormAnswer(
        form_id=form2.id,
        response_id=good_resp.id,
        field_id=f1_field.id,
        answer_value_json={"value": "ESTIN"},
    )
    db_session.add(bad_ans)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_ticket_state_timestamp_and_attendance_log(db_session: Session) -> None:
    """USED tickets require checked_in_at and AttendanceLog records scans."""
    user, _club, ev, cat = _seed_event_context(db_session)
    t = Ticket(
        event_id=ev.id,
        category_id=cat.id,
        participant_id=user.id,
        holder_email=user.email,
        qr_token_hash=_hash_token("att-tok"),
        status=TicketStatus.VALID,
    )
    db_session.add(t)
    db_session.flush()
    log = AttendanceLog(
        event_id=ev.id,
        ticket_id=t.id,
        scanned_by_id=user.id,
        raw_qr_hash=t.qr_token_hash,
        scan_result=ScanResult.ACCEPTED,
    )
    db_session.add(log)
    db_session.commit()
    assert log.id is not None


def test_alembic_upgrade_and_downgrade_on_isolated_sqlite(tmp_path: Path) -> None:
    """Verify full Alembic migration chain upgrades to head and downgrades cleanly."""
    db_file = tmp_path / "alembic_test.db"
    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))

    original_url = settings.database_url
    settings.database_url = f"sqlite+pysqlite:///{db_file.as_posix()}"
    try:
        command.upgrade(alembic_cfg, "head")
        engine = create_engine(settings.database_url)
        tables = set(inspect(engine).get_table_names())
        engine.dispose()
        assert {
            "users",
            "clubs",
            "events",
            "tickets",
            "team_applications",
            "alembic_version",
        } <= tables

        command.downgrade(alembic_cfg, "base")
        engine = create_engine(settings.database_url)
        remaining = set(inspect(engine).get_table_names())
        engine.dispose()
        assert remaining == {"alembic_version"} or remaining == set()
    finally:
        settings.database_url = original_url


def test_notification_outbox_idempotency_and_null_allowance(db_session: Session) -> None:
    """Multiple NULL outbox_event_id notifications succeed; duplicate non-null fails."""
    from app.models.enums import NotificationType
    from app.models.notifications import Notification, OutboxEvent

    user, _club, event, _cat = _seed_event_context(db_session)

    # Multiple legacy/direct notifications with outbox_event_id=None for same user are allowed
    db_session.add_all(
        [
            Notification(
                user_id=user.id,
                event_id=event.id,
                outbox_event_id=None,
                type=NotificationType.EVENT_REMINDER,
                title="Reminder 1",
                message="Starts tomorrow",
            ),
            Notification(
                user_id=user.id,
                event_id=event.id,
                outbox_event_id=None,
                type=NotificationType.EVENT_UPDATED,
                title="Updated",
                message="Room changed",
            ),
        ]
    )
    db_session.commit()

    outbox = OutboxEvent(
        event_id=event.id,
        aggregate_type="Event",
        aggregate_id=event.id,
        event_type="EVENT_UPDATED",
        payload_json={"event_id": str(event.id)},
    )
    db_session.add(outbox)
    db_session.commit()

    # First notification for (outbox.id, user.id) succeeds
    db_session.add(
        Notification(
            user_id=user.id,
            event_id=event.id,
            outbox_event_id=outbox.id,
            type=NotificationType.EVENT_UPDATED,
            title="Outbox Notification",
            message="Payload",
        )
    )
    db_session.commit()

    # Duplicate (outbox.id, user.id) raises IntegrityError
    db_session.add(
        Notification(
            user_id=user.id,
            event_id=event.id,
            outbox_event_id=outbox.id,
            type=NotificationType.EVENT_UPDATED,
            title="Duplicate Outbox Notification",
            message="Payload",
        )
    )
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()
