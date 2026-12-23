import uuid
from datetime import UTC, datetime, timedelta

import pytest
from pydantic import ValidationError

from app.models.enums import ApplicationStatus, InvitationStatus, TeamMemberRole
from app.schemas.team import (
    TeamApplicationRejectRequest,
    TeamApplicationResponse,
    TeamCreateRequest,
    TeamInvitationCreatedResponse,
    TeamInvitationCreateRequest,
    TeamInvitationRespondRequest,
    TeamInvitationResponse,
    TeamMemberAddRequest,
    TeamMemberResponse,
    TeamResponse,
)


def test_team_create_and_member_add_normalize_and_validate() -> None:
    """Team names and member fields are trimmed/normalized and reject blanks or extras."""
    team_req = TeamCreateRequest(name="  Byte Builders  ")
    assert team_req.name == "Byte Builders"

    with pytest.raises(ValidationError):
        TeamCreateRequest(name="   ")

    with pytest.raises(ValidationError):
        TeamCreateRequest(name="Alpha", extra_field="forbidden")

    member_req = TeamMemberAddRequest(full_name="  Alice Doe ", email="  ALICE@ESTIN.DZ ")
    assert member_req.full_name == "Alice Doe"
    assert member_req.email == "alice@estin.dz"

    with pytest.raises(ValidationError):
        TeamMemberAddRequest(full_name=" ", email="alice@estin.dz")

    with pytest.raises(ValidationError):
        TeamMemberAddRequest(full_name="Alice Doe", email="not-an-email")


def test_invitation_and_rejection_schemas_validate_correctly() -> None:
    """Invitation request/response schemas enforce bounds and never expose token_hash."""
    create_req = TeamInvitationCreateRequest()
    assert create_req.expires_in_hours == 72

    with pytest.raises(ValidationError):
        TeamInvitationCreateRequest(expires_in_hours=0)

    respond_req = TeamInvitationRespondRequest(token="  " + ("a" * 32) + "  ")
    assert respond_req.token == "a" * 32

    with pytest.raises(ValidationError):
        TeamInvitationRespondRequest(token="short")

    with pytest.raises(ValidationError):
        TeamApplicationRejectRequest(rejection_reason="   ")

    reject_req = TeamApplicationRejectRequest(rejection_reason="  Incomplete team details  ")
    assert reject_req.rejection_reason == "Incomplete team details"

    now = datetime.now(UTC)
    inv_resp = TeamInvitationResponse(
        id=uuid.uuid4(),
        team_member_id=uuid.uuid4(),
        invited_email="bob@estin.dz",
        expires_at=now + timedelta(hours=72),
        used_at=None,
        created_at=now,
    )
    assert "token_hash" not in inv_resp.model_dump()

    created_resp = TeamInvitationCreatedResponse(
        **inv_resp.model_dump(),
        invitation_token="raw-secret-token-value",
    )
    dumped = created_resp.model_dump()
    assert dumped["invitation_token"] == "raw-secret-token-value"
    assert "token_hash" not in dumped


def test_team_response_serializes_enums_and_nested_models() -> None:
    """TeamResponse serializes members and application using domain enums."""
    now = datetime.now(UTC)
    team_id = uuid.uuid4()
    event_id = uuid.uuid4()
    leader_id = uuid.uuid4()

    member = TeamMemberResponse(
        id=uuid.uuid4(),
        team_id=team_id,
        event_id=event_id,
        user_id=leader_id,
        full_name="Leader",
        email="leader@estin.dz",
        role=TeamMemberRole.LEADER,
        invitation_status=InvitationStatus.ACCEPTED,
        created_at=now,
    )
    app_resp = TeamApplicationResponse(
        id=uuid.uuid4(),
        event_id=event_id,
        team_id=team_id,
        status=ApplicationStatus.PENDING,
        submitted_at=now,
        reviewed_at=None,
        reviewed_by_id=None,
        rejection_reason=None,
    )
    team_resp = TeamResponse(
        id=team_id,
        event_id=event_id,
        name="HackSquad",
        leader_user_id=leader_id,
        created_at=now,
        members=[member],
        application=app_resp,
    )
    assert team_resp.members[0].role == TeamMemberRole.LEADER
    assert team_resp.application is not None
    assert team_resp.application.status == ApplicationStatus.PENDING
