import uuid
from collections.abc import Generator
from datetime import timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from jose import jwt
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

import app.models  # noqa: F401
from app.core.config import settings
from app.core.security import create_access_token
from app.db.base import Base
from app.db.seed import DEFAULT_USER_ROLE_CODE, seed_initial_data
from app.db.session import get_db
from app.main import app
from app.models.identity import User


@pytest.fixture()
def auth_me_client(
    tmp_path: Path,
) -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
    """Provide an isolated SQLite TestClient with a registered user and login token."""
    db_file = tmp_path / "auth_me_test.db"
    engine = create_engine(
        f"sqlite+pysqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    testing_session = sessionmaker(bind=engine, autocommit=False, autoflush=False)

    seed_db = testing_session()
    try:
        seed_initial_data(seed_db)
    finally:
        seed_db.close()

    def override_get_db() -> Generator[Session, None, None]:
        db = testing_session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as client:
            reg = client.post(
                "/api/v1/auth/register",
                json={
                    "email": "me.user@estin.dz",
                    "password": "StrongPassword123!",
                    "full_name": "Current User",
                    "student_id": "2026-1001",
                },
            )
            assert reg.status_code == 201
            yield client, testing_session
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def _login_token(client: TestClient) -> str:
    resp = client.post(
        "/api/v1/auth/login",
        json={"email": "me.user@estin.dz", "password": "StrongPassword123!"},
    )
    assert resp.status_code == 200
    return str(resp.json()["access_token"])


def test_get_me_with_valid_token_returns_current_user(
    auth_me_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Valid Bearer JWT returns 200 with safe UserResponse and no password_hash."""
    client, _session_factory = auth_me_client
    token = _login_token(client)

    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["email"] == "me.user@estin.dz"
    assert data["full_name"] == "Current User"
    assert data["student_id"] == "2026-1001"
    assert data["is_active"] is True
    assert data["platform_role"]["code"] == DEFAULT_USER_ROLE_CODE
    assert "password" not in data
    assert "password_hash" not in data


def test_get_me_missing_or_malformed_token_returns_401(
    auth_me_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Missing Authorization header or malformed token returns 401 with Bearer header."""
    client, _session_factory = auth_me_client

    missing = client.get("/api/v1/auth/me")
    malformed = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer not.a.jwt"},
    )

    assert missing.status_code == 401
    assert missing.headers.get("www-authenticate") == "Bearer"
    assert malformed.status_code == 401
    assert malformed.headers.get("www-authenticate") == "Bearer"


def test_get_me_invalid_signature_and_expired_token_return_401(
    auth_me_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Tokens signed with a wrong secret or expired tokens return 401."""
    client, testing_session = auth_me_client
    db = testing_session()
    try:
        user = db.scalar(select(User).where(User.email == "me.user@estin.dz"))
        assert user is not None
        user_id = str(user.id)
    finally:
        db.close()

    wrong_sig_token = jwt.encode(
        {"sub": user_id, "exp": 9999999999},
        "wrong-secret-key-at-least-32-chars",
        algorithm=settings.jwt_algorithm,
    )
    expired_token = create_access_token(
        subject=user_id,
        expires_delta=timedelta(seconds=-10),
    )

    resp_sig = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {wrong_sig_token}"},
    )
    resp_exp = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {expired_token}"},
    )

    assert resp_sig.status_code == 401
    assert resp_exp.status_code == 401


def test_get_me_invalid_uuid_subject_and_nonexistent_user_return_401(
    auth_me_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Tokens with non-UUID sub or unknown user UUID return 401."""
    client, _session_factory = auth_me_client

    non_uuid_token = create_access_token(subject="not-a-uuid")
    unknown_user_token = create_access_token(subject=str(uuid.uuid4()))

    resp_non_uuid = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {non_uuid_token}"},
    )
    resp_unknown = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {unknown_user_token}"},
    )

    assert resp_non_uuid.status_code == 401
    assert resp_unknown.status_code == 401


def test_get_me_inactive_user_returns_401(
    auth_me_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """A previously issued token for an inactive user is rejected with 401."""
    client, testing_session = auth_me_client
    token = _login_token(client)

    db = testing_session()
    try:
        user = db.scalar(select(User).where(User.email == "me.user@estin.dz"))
        assert user is not None
        user.is_active = False
        db.commit()
    finally:
        db.close()

    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert response.status_code == 401
    assert response.headers.get("www-authenticate") == "Bearer"
