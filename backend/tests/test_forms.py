import uuid
from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

import app.models  # noqa: F401
from app.core.security import create_access_token, create_qr_token, hash_password, hash_qr_token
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
    FieldType,
    InvitationStatus,
    PermissionCode,
    RegistrationStatus,
    RegistrationType,
    TeamMemberRole,
    TicketStatus,
)
from app.models.events import Event, EventOrganizer, OrganizerPermission, Permission
from app.models.identity import Club, ClubMembership, PlatformRole, User
from app.models.teams import Team, TeamApplication, TeamMember
from app.models.ticketing import Ticket, TicketCategory


@pytest.fixture()
def forms_env(
    tmp_path: Path,
) -> Generator[tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]], None, None]:
    """Provide an isolated SQLite TestClient with events, tickets, teams, and organizers."""
    db_file = tmp_path / "forms_test.db"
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
        org_forms = User(
            platform_role_id=user_role.id,
            email="org.forms@estin.dz",
            password_hash=hash_password("Pass1234!"),
            full_name="Form Reviewer",
        )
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
        db.add_all([admin, manager_a, manager_b, org_forms, p1, p2])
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
        ev_a = Event(
            club_id=club_a.id,
            created_by_id=manager_a.id,
            title="Event A",
            description="Conference",
            venue_name="Hall A",
            starts_at=now + timedelta(days=2),
            ends_at=now + timedelta(days=3),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.LIMITED,
            capacity=50,
            reserved_seats=2,
            registration_status=RegistrationStatus.OPEN,
        )
        ev_b = Event(
            club_id=club_b.id,
            created_by_id=manager_b.id,
            title="Event B",
            description="Other Conference",
            venue_name="Hall B",
            starts_at=now + timedelta(days=2),
            ends_at=now + timedelta(days=3),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.LIMITED,
            capacity=50,
            reserved_seats=1,
            registration_status=RegistrationStatus.OPEN,
        )
        ev_draft = Event(
            club_id=club_a.id,
            created_by_id=manager_a.id,
            title="Draft Event",
            description="Draft",
            venue_name="Hall C",
            starts_at=now + timedelta(days=4),
            ends_at=now + timedelta(days=5),
            status=EventStatus.DRAFT,
            registration_type=RegistrationType.INDIVIDUAL,
            capacity_type=CapacityType.LIMITED,
            capacity=20,
            reserved_seats=0,
            registration_status=RegistrationStatus.CLOSED,
        )
        ev_team = Event(
            club_id=club_a.id,
            created_by_id=manager_a.id,
            title="Hackathon A",
            description="Team Event",
            venue_name="Lab",
            starts_at=now + timedelta(days=6),
            ends_at=now + timedelta(days=7),
            status=EventStatus.PUBLISHED,
            registration_type=RegistrationType.TEAM,
            capacity_type=CapacityType.LIMITED,
            capacity=20,
            reserved_seats=0,
            minimum_team_size=1,
            maximum_team_size=4,
            registration_status=RegistrationStatus.OPEN,
        )
        db.add_all([ev_a, ev_b, ev_draft, ev_team])
        db.flush()

        cat_a = TicketCategory(event_id=ev_a.id, name="General", quota=50, reserved_count=2)
        cat_b = TicketCategory(event_id=ev_b.id, name="General", quota=50, reserved_count=1)
        db.add_all([cat_a, cat_b])
        db.flush()

        t_p1_id = uuid.uuid4()
        t_p2_id = uuid.uuid4()
        t_b_id = uuid.uuid4()
        db.add_all(
            [
                Ticket(
                    id=t_p1_id,
                    event_id=ev_a.id,
                    category_id=cat_a.id,
                    participant_id=p1.id,
                    holder_email=p1.email,
                    qr_token_hash=hash_qr_token(create_qr_token(t_p1_id, ev_a.id)),
                    status=TicketStatus.VALID,
                ),
                Ticket(
                    id=t_p2_id,
                    event_id=ev_a.id,
                    category_id=cat_a.id,
                    participant_id=p2.id,
                    holder_email=p2.email,
                    qr_token_hash=hash_qr_token(create_qr_token(t_p2_id, ev_a.id)),
                    status=TicketStatus.VALID,
                ),
                Ticket(
                    id=t_b_id,
                    event_id=ev_b.id,
                    category_id=cat_b.id,
                    participant_id=p1.id,
                    holder_email=p1.email,
                    qr_token_hash=hash_qr_token(create_qr_token(t_b_id, ev_b.id)),
                    status=TicketStatus.VALID,
                ),
            ]
        )

        team = Team(event_id=ev_team.id, name="Form Squad", leader_user_id=p1.id)
        db.add(team)
        db.flush()
        db.add(
            TeamMember(
                team_id=team.id,
                event_id=ev_team.id,
                user_id=p1.id,
                full_name=p1.full_name,
                email=p1.email,
                role=TeamMemberRole.LEADER,
                invitation_status=InvitationStatus.ACCEPTED,
            )
        )
        team_app = TeamApplication(
            event_id=ev_team.id,
            team_id=team.id,
            status=ApplicationStatus.PENDING,
        )
        db.add(team_app)

        view_forms_perm = db.scalar(
            select(Permission).where(Permission.code == PermissionCode.VIEW_FORM_RESPONSES)
        )
        assert view_forms_perm is not None
        eo = EventOrganizer(
            event_id=ev_a.id,
            user_id=org_forms.id,
            assigned_by_id=manager_a.id,
            is_active=True,
        )
        db.add(eo)
        db.flush()
        db.add(
            OrganizerPermission(
                event_organizer_id=eo.id,
                permission_id=view_forms_perm.id,
            )
        )
        db.commit()

        ids = {
            "admin": admin.id,
            "manager_a": manager_a.id,
            "manager_b": manager_b.id,
            "org_forms": org_forms.id,
            "p1": p1.id,
            "p2": p2.id,
            "ev_a": ev_a.id,
            "ev_b": ev_b.id,
            "ev_draft": ev_draft.id,
            "ev_team": ev_team.id,
            "t_p1": t_p1_id,
            "t_p2": t_p2_id,
            "t_b": t_b_id,
            "team_app": team_app.id,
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


def _sample_fields_payload() -> list[dict]:
    return [
        {
            "label": "Short Bio",
            "field_type": FieldType.TEXT.value,
            "is_required": True,
            "validation_rules_json": {"multiline": False, "min_length": 2, "max_length": 50},
            "display_order": 2,
        },
        {
            "label": "Motivation",
            "field_type": FieldType.TEXT.value,
            "is_required": False,
            "validation_rules_json": {"multiline": True, "max_length": 500},
            "display_order": 1,
        },
        {
            "label": "Contact Email",
            "field_type": FieldType.EMAIL.value,
            "is_required": True,
            "display_order": 3,
        },
        {
            "label": "Years of Experience",
            "field_type": FieldType.NUMBER.value,
            "is_required": True,
            "validation_rules_json": {"min_value": 0, "max_value": 20},
            "display_order": 4,
        },
        {
            "label": "T-Shirt Size",
            "field_type": FieldType.DROPDOWN.value,
            "is_required": True,
            "options_json": ["S", "M", "L"],
            "display_order": 5,
        },
        {
            "label": "Tracks",
            "field_type": FieldType.MULTIPLE_CHOICE.value,
            "is_required": True,
            "options_json": ["AI", "Web", "Security"],
            "display_order": 6,
        },
        {
            "label": "Accept Code of Conduct",
            "field_type": FieldType.CHECKBOX.value,
            "is_required": True,
            "display_order": 7,
        },
        {
            "label": "Arrival Date",
            "field_type": FieldType.DATE.value,
            "is_required": True,
            "display_order": 8,
        },
    ]


def test_form_creation_ordering_retrieval_and_authorization(
    forms_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Managers/admins create forms; fields are ordered; public sees only published active."""
    client, _, ids = forms_env
    mgr_a = _auth_headers(ids["manager_a"])
    mgr_b = _auth_headers(ids["manager_b"])
    p1_hdr = _auth_headers(ids["p1"])

    # Unauthorized creation
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_a']}/forms",
            json={"title": "Reg Form", "fields": _sample_fields_payload()},
        ).status_code
        == 401
    )
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_a']}/forms",
            json={"title": "Reg Form", "fields": _sample_fields_payload()},
            headers=p1_hdr,
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_a']}/forms",
            json={"title": "Reg Form", "fields": _sample_fields_payload()},
            headers=mgr_b,
        ).status_code
        == 403
    )

    # Manager A creates form -> fields sorted by display_order (Motivation=1 before Short Bio=2)
    create_resp = client.post(
        f"/api/v1/events/{ids['ev_a']}/forms",
        json={"title": "Conference Registration", "fields": _sample_fields_payload()},
        headers=mgr_a,
    )
    assert create_resp.status_code == 201
    form = create_resp.json()
    assert form["version_number"] == 1
    assert form["is_active"] is True
    assert [f["label"] for f in form["fields"][:2]] == ["Motivation", "Short Bio"]

    # Public retrieval works for published event
    pub_resp = client.get(f"/api/v1/events/{ids['ev_a']}/form")
    assert pub_resp.status_code == 200
    assert pub_resp.json()["id"] == form["id"]

    # Draft event form hidden from public (404), visible to owning manager
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_draft']}/forms",
            json={"title": "Draft Form", "fields": _sample_fields_payload()[:1]},
            headers=mgr_a,
        ).status_code
        == 201
    )
    assert client.get(f"/api/v1/events/{ids['ev_draft']}/form").status_code == 404
    assert client.get(f"/api/v1/events/{ids['ev_draft']}/form", headers=mgr_a).status_code == 200


def test_form_submission_validation_and_versioning_preservation(
    forms_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Submissions validate all field types, preserve historical versions, and prevent dups."""
    client, _, ids = forms_env
    mgr_a = _auth_headers(ids["manager_a"])
    p1_hdr = _auth_headers(ids["p1"])
    p2_hdr = _auth_headers(ids["p2"])

    form = client.post(
        f"/api/v1/events/{ids['ev_a']}/forms",
        json={"title": "V1 Form", "fields": _sample_fields_payload()},
        headers=mgr_a,
    ).json()
    by_label = {f["label"]: f["id"] for f in form["fields"]}

    valid_answers = [
        {"field_id": by_label["Short Bio"], "value": "Backend Dev"},
        {"field_id": by_label["Contact Email"], "value": "  P1@ESTIN.DZ "},
        {"field_id": by_label["Years of Experience"], "value": 3},
        {"field_id": by_label["T-Shirt Size"], "value": "M"},
        {"field_id": by_label["Tracks"], "value": ["AI", "Security"]},
        {"field_id": by_label["Accept Code of Conduct"], "value": True},
        {"field_id": by_label["Arrival Date"], "value": "2026-12-25"},
    ]

    # Missing required field -> 422
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_a']}/form/responses",
            json={"ticket_id": str(ids["t_p1"]), "answers": valid_answers[1:]},
            headers=p1_hdr,
        ).status_code
        == 422
    )

    # Unknown field ID -> 422
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_a']}/form/responses",
            json={
                "ticket_id": str(ids["t_p1"]),
                "answers": valid_answers + [{"field_id": str(uuid.uuid4()), "value": "x"}],
            },
            headers=p1_hdr,
        ).status_code
        == 422
    )

    # Invalid values (bad email, out-of-range number, bad dropdown, bad date) -> 422
    bad_cases = [
        {"field_id": by_label["Contact Email"], "value": "not-an-email"},
        {"field_id": by_label["Years of Experience"], "value": 99},
        {"field_id": by_label["T-Shirt Size"], "value": "XXL"},
        {"field_id": by_label["Arrival Date"], "value": "25-12-2026"},
    ]
    for bad in bad_cases:
        patched = [a if a["field_id"] != bad["field_id"] else bad for a in valid_answers]
        assert (
            client.post(
                f"/api/v1/events/{ids['ev_a']}/form/responses",
                json={"ticket_id": str(ids["t_p1"]), "answers": patched},
                headers=p1_hdr,
            ).status_code
            == 422
        )

    # Ownership & cross-event checks
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_a']}/form/responses",
            json={"ticket_id": str(ids["t_p2"]), "answers": valid_answers},
            headers=p1_hdr,
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_a']}/form/responses",
            json={"ticket_id": str(ids["t_b"]), "answers": valid_answers},
            headers=p1_hdr,
        ).status_code
        == 409
    )

    # Valid submission succeeds -> 201
    sub1 = client.post(
        f"/api/v1/events/{ids['ev_a']}/form/responses",
        json={"ticket_id": str(ids["t_p1"]), "answers": valid_answers},
        headers=p1_hdr,
    )
    assert sub1.status_code == 201
    assert sub1.json()["form_id"] == form["id"]

    # Duplicate submission for same ticket -> 409
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_a']}/form/responses",
            json={"ticket_id": str(ids["t_p1"]), "answers": valid_answers},
            headers=p1_hdr,
        ).status_code
        == 409
    )

    # Updating form fields when responses exist creates V2 and keeps V1 historical answers intact
    v2_resp = client.put(
        f"/api/v1/events/{ids['ev_a']}/forms/{form['id']}",
        json={
            "title": "V2 Form",
            "fields": [
                {
                    "label": "GitHub URL",
                    "field_type": FieldType.TEXT.value,
                    "is_required": True,
                    "display_order": 1,
                }
            ],
        },
        headers=mgr_a,
    )
    assert v2_resp.status_code == 200
    v2 = v2_resp.json()
    assert v2["id"] != form["id"]
    assert v2["version_number"] == 2
    assert v2["is_active"] is True

    # P2 submits to V2
    sub2 = client.post(
        f"/api/v1/events/{ids['ev_a']}/form/responses",
        json={
            "ticket_id": str(ids["t_p2"]),
            "answers": [{"field_id": v2["fields"][0]["id"], "value": "https://github.com/p2"}],
        },
        headers=p2_hdr,
    )
    assert sub2.status_code == 201
    assert sub2.json()["form_id"] == v2["id"]


def test_team_application_form_submission_and_organizer_pagination(
    forms_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Team applications can submit forms; VIEW_FORM_RESPONSES organizers paginate responses."""
    client, _, ids = forms_env
    mgr_a = _auth_headers(ids["manager_a"])
    p1_hdr = _auth_headers(ids["p1"])
    p2_hdr = _auth_headers(ids["p2"])
    org_hdr = _auth_headers(ids["org_forms"])
    mgr_b = _auth_headers(ids["manager_b"])

    # Team event form & submission
    team_form = client.post(
        f"/api/v1/events/{ids['ev_team']}/forms",
        json={
            "title": "Hackathon Form",
            "fields": [
                {
                    "label": "Project Idea",
                    "field_type": FieldType.TEXT.value,
                    "is_required": True,
                    "display_order": 1,
                }
            ],
        },
        headers=mgr_a,
    ).json()

    # Non-member p2 cannot submit for p1's team application
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_team']}/form/responses",
            json={
                "team_application_id": str(ids["team_app"]),
                "answers": [{"field_id": team_form["fields"][0]["id"], "value": "Stealth"}],
            },
            headers=p2_hdr,
        ).status_code
        == 403
    )

    # Team leader p1 submits successfully
    assert (
        client.post(
            f"/api/v1/events/{ids['ev_team']}/form/responses",
            json={
                "team_application_id": str(ids["team_app"]),
                "answers": [{"field_id": team_form["fields"][0]["id"], "value": "AI Assistant"}],
            },
            headers=p1_hdr,
        ).status_code
        == 201
    )

    # Organizer response listing on ev_a
    ev_a_form = client.post(
        f"/api/v1/events/{ids['ev_a']}/forms",
        json={
            "title": "Simple Form",
            "fields": [
                {
                    "label": "City",
                    "field_type": FieldType.TEXT.value,
                    "is_required": True,
                    "display_order": 1,
                }
            ],
        },
        headers=mgr_a,
    ).json()
    field_id = ev_a_form["fields"][0]["id"]
    for t_key, u_key, city in (("t_p1", "p1", "Algiers"), ("t_p2", "p2", "Bejaia")):
        assert (
            client.post(
                f"/api/v1/events/{ids['ev_a']}/form/responses",
                json={
                    "ticket_id": str(ids[t_key]),
                    "answers": [{"field_id": field_id, "value": city}],
                },
                headers=_auth_headers(ids[u_key]),
            ).status_code
            == 201
        )

    # Unauthorized organizer listing
    assert client.get(f"/api/v1/events/{ids['ev_a']}/form/responses").status_code == 401
    assert (
        client.get(f"/api/v1/events/{ids['ev_a']}/form/responses", headers=p1_hdr).status_code
        == 403
    )
    assert (
        client.get(f"/api/v1/events/{ids['ev_a']}/form/responses", headers=mgr_b).status_code == 403
    )

    # Authorized VIEW_FORM_RESPONSES organizer paginates responses
    page1 = client.get(
        f"/api/v1/events/{ids['ev_a']}/form/responses?limit=1&offset=0",
        headers=org_hdr,
    )
    assert page1.status_code == 200
    assert page1.json()["total"] == 2
    assert len(page1.json()["items"]) == 1

    page2 = client.get(
        f"/api/v1/events/{ids['ev_a']}/form/responses?limit=1&offset=1",
        headers=org_hdr,
    )
    assert page2.status_code == 200
    assert len(page2.json()["items"]) == 1
    assert page1.json()["items"][0]["id"] != page2.json()["items"][0]["id"]


def test_team_member_invitation_status_authorization_on_form_submission(
    forms_env: tuple[TestClient, sessionmaker[Session], dict[str, uuid.UUID]],
) -> None:
    """Only leader or ACCEPTED linked member can submit; PENDING/DECLINED/EXPIRED/NOT_SENT 403."""
    client, testing_session, ids = forms_env
    mgr_a = _auth_headers(ids["manager_a"])
    p2_hdr = _auth_headers(ids["p2"])

    team_form = client.post(
        f"/api/v1/events/{ids['ev_team']}/forms",
        json={
            "title": "Team Auth Form",
            "fields": [
                {
                    "label": "Pitch",
                    "field_type": FieldType.TEXT.value,
                    "is_required": True,
                    "display_order": 1,
                }
            ],
        },
        headers=mgr_a,
    ).json()
    field_id = team_form["fields"][0]["id"]

    # Create a second team with PENDING application and p2 as a TeamMember with user_id=p2.id
    db = testing_session()
    try:
        t2 = Team(event_id=ids["ev_team"], name="Status Check Team", leader_user_id=ids["p1"])
        db.add(t2)
        db.flush()
        db.add(
            TeamMember(
                team_id=t2.id,
                event_id=ids["ev_team"],
                user_id=ids["p1"],
                full_name="Leader",
                email="p1@estin.dz",
                role=TeamMemberRole.LEADER,
                invitation_status=InvitationStatus.ACCEPTED,
            )
        )
        m2 = TeamMember(
            team_id=t2.id,
            event_id=ids["ev_team"],
            user_id=ids["p2"],
            full_name="Member Two",
            email="p2@estin.dz",
            role=TeamMemberRole.MEMBER,
            invitation_status=InvitationStatus.PENDING,
        )
        db.add(m2)
        app2 = TeamApplication(
            event_id=ids["ev_team"],
            team_id=t2.id,
            status=ApplicationStatus.PENDING,
        )
        db.add(app2)
        db.commit()
        m2_id, app2_id = m2.id, app2.id
    finally:
        db.close()

    # PENDING, NOT_SENT, DECLINED, EXPIRED (even with matching user_id) must be rejected with 403
    for bad_status in (
        InvitationStatus.PENDING,
        InvitationStatus.NOT_SENT,
        InvitationStatus.DECLINED,
        InvitationStatus.EXPIRED,
    ):
        db = testing_session()
        try:
            member_row = db.get(TeamMember, m2_id)
            assert member_row is not None
            member_row.invitation_status = bad_status
            db.commit()
        finally:
            db.close()

        resp = client.post(
            f"/api/v1/events/{ids['ev_team']}/form/responses",
            json={
                "team_application_id": str(app2_id),
                "answers": [{"field_id": field_id, "value": "Attempt"}],
            },
            headers=p2_hdr,
        )
        assert resp.status_code == 403, f"Expected 403 for {bad_status}, got {resp.status_code}"

    # Once ACCEPTED, linked member p2 can submit while TeamApplication is still PENDING
    db = testing_session()
    try:
        member_row = db.get(TeamMember, m2_id)
        assert member_row is not None
        member_row.invitation_status = InvitationStatus.ACCEPTED
        db.commit()
    finally:
        db.close()

    ok_resp = client.post(
        f"/api/v1/events/{ids['ev_team']}/form/responses",
        json={
            "team_application_id": str(app2_id),
            "answers": [{"field_id": field_id, "value": "Accepted Member Pitch"}],
        },
        headers=p2_hdr,
    )
    assert ok_resp.status_code == 201
    assert ok_resp.json()["team_application_id"] == str(app2_id)
