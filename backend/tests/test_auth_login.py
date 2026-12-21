from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

import app.models  # noqa: F401
from app.core.config import settings
from app.core.security import decode_access_token
from app.db.base import Base
from app.db.seed import seed_initial_data
from app.db.session import get_db
from app.main import app
from app.models.identity import User
from app.services import auth_service as auth_service_module


@pytest.fixture()
def login_client(tmp_path: Path) -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
    """Provide an isolated SQLite TestClient with seeded roles and a registered user."""
    db_file = tmp_path / "auth_login_test.db"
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
                    "email": "student@estin.dz",
                    "password": "StrongPassword123!",
                    "full_name": "Test Student",
                },
            )
            assert reg.status_code == 201
            yield client, testing_session
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def test_login_success_and_jwt_claims(
    login_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Successful login returns 200, Bearer JWT, matching sub claim, and no secrets."""
    client, testing_session = login_client
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "student@estin.dz",
            "password": "StrongPassword123!",
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert set(data.keys()) == {"access_token", "token_type"}
    assert data["token_type"] == "bearer"
    assert isinstance(data["access_token"], str) and len(data["access_token"]) > 20
    assert "password" not in data
    assert "password_hash" not in data

    payload = decode_access_token(data["access_token"])
    db = testing_session()
    try:
        user = db.scalar(select(User).where(User.email == "student@estin.dz"))
        assert user is not None
        assert payload["sub"] == str(user.id)
        assert payload["exp"] - payload["iat"] == settings.access_token_expire_minutes * 60
    finally:
        db.close()


def test_login_case_insensitive_and_trimmed_email_succeeds(
    login_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Login normalizes whitespace and casing on the submitted email."""
    client, _session_factory = login_client
    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": "  STUDENT@ESTIN.DZ ",
            "password": "StrongPassword123!",
        },
    )

    assert response.status_code == 200
    assert response.json()["token_type"] == "bearer"


def test_login_wrong_password_and_unknown_email_return_same_401(
    login_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Wrong password and unknown email return identical 401 responses with Bearer header."""
    client, _session_factory = login_client

    wrong_pw = client.post(
        "/api/v1/auth/login",
        json={"email": "student@estin.dz", "password": "WrongPassword!"},
    )
    unknown_email = client.post(
        "/api/v1/auth/login",
        json={"email": "nobody@estin.dz", "password": "StrongPassword123!"},
    )

    assert wrong_pw.status_code == 401
    assert unknown_email.status_code == 401
    assert wrong_pw.headers.get("www-authenticate") == "Bearer"
    assert unknown_email.headers.get("www-authenticate") == "Bearer"
    assert wrong_pw.json()["detail"] == unknown_email.json()["detail"]


def test_login_inactive_account_rejected_with_generic_401(
    login_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Inactive accounts cannot log in and receive the same generic 401 error."""
    client, testing_session = login_client
    db = testing_session()
    try:
        user = db.scalar(select(User).where(User.email == "student@estin.dz"))
        assert user is not None
        user.is_active = False
        db.commit()
    finally:
        db.close()

    response = client.post(
        "/api/v1/auth/login",
        json={"email": "student@estin.dz", "password": "StrongPassword123!"},
    )
    assert response.status_code == 401
    assert response.headers.get("www-authenticate") == "Bearer"
    assert response.json()["detail"] == "Invalid email or password."


def test_login_malformed_requests_rejected(
    login_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Malformed email, missing password, or extra fields return 422."""
    client, _session_factory = login_client

    bad_email = client.post(
        "/api/v1/auth/login",
        json={"email": "not-an-email", "password": "StrongPassword123!"},
    )
    missing_pw = client.post(
        "/api/v1/auth/login",
        json={"email": "student@estin.dz"},
    )
    extra_field = client.post(
        "/api/v1/auth/login",
        json={
            "email": "student@estin.dz",
            "password": "StrongPassword123!",
            "role": "UNIVERSITY_ADMIN",
        },
    )

    assert bad_email.status_code == 422
    assert missing_pw.status_code == 422
    assert extra_field.status_code == 422


def test_login_unknown_email_runs_dummy_password_verification(
    login_client: tuple[TestClient, sessionmaker[Session]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Unknown-email login must run Argon2 verification against DUMMY_PASSWORD_HASH."""
    client, _session_factory = login_client
    observed_hashes: list[str] = []
    real_verify = auth_service_module.verify_password

    def spy_verify(plain_password: str, hashed_password: str) -> bool:
        observed_hashes.append(hashed_password)
        return real_verify(plain_password, hashed_password)

    monkeypatch.setattr(auth_service_module, "verify_password", spy_verify)

    response = client.post(
        "/api/v1/auth/login",
        json={"email": "unknown.user@estin.dz", "password": "SomePassword123!"},
    )

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid email or password."
    assert observed_hashes == [auth_service_module.DUMMY_PASSWORD_HASH]
