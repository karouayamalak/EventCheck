import threading
from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session, sessionmaker

import app.models  # noqa: F401
from app.core.security import verify_password
from app.db.base import Base
from app.db.seed import DEFAULT_USER_ROLE_CODE, seed_initial_data
from app.db.session import get_db
from app.main import app
from app.models.events import Permission
from app.models.identity import PlatformRole, User


@pytest.fixture()
def auth_client(tmp_path: Path) -> Generator[tuple[TestClient, sessionmaker[Session]], None, None]:
    """Provide a TestClient and isolated SQLite database with seeded roles."""
    db_file = tmp_path / "auth_register_test.db"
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
            yield client, testing_session
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def test_seed_initial_data_is_idempotent(
    auth_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Running seed_initial_data multiple times must not duplicate roles or permissions."""
    _client, testing_session = auth_client
    db = testing_session()
    try:
        seed_initial_data(db)
        seed_initial_data(db)
        role_count = db.scalar(select(func.count()).select_from(PlatformRole))
        perm_count = db.scalar(select(func.count()).select_from(Permission))
        assert role_count == 2
        assert perm_count == 5
    finally:
        db.close()


def test_register_success_hashes_password_and_assigns_default_role(
    auth_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Successful registration returns 201, hides password_hash, and assigns USER role."""
    client, testing_session = auth_client
    response = client.post(
        "/api/v1/auth/register",
        json={
            "email": "  Alice.Student@ESTIN.DZ ",
            "password": "StrongPassword123!",
            "full_name": "  Alice Student  ",
            "student_id": "2026-0042",
        },
    )

    assert response.status_code == 201
    data = response.json()
    assert data["email"] == "alice.student@estin.dz"
    assert data["full_name"] == "Alice Student"
    assert data["student_id"] == "2026-0042"
    assert data["is_active"] is True
    assert data["platform_role"]["code"] == DEFAULT_USER_ROLE_CODE
    assert "password" not in data
    assert "password_hash" not in data

    db = testing_session()
    try:
        stored_user = db.scalar(select(User).where(User.email == "alice.student@estin.dz"))
        assert stored_user is not None
        assert stored_user.password_hash != "StrongPassword123!"
        assert stored_user.password_hash.startswith("$argon2")
        assert verify_password("StrongPassword123!", stored_user.password_hash) is True
    finally:
        db.close()


def test_register_duplicate_and_case_insensitive_email_rejected(
    auth_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Registering an existing email (even with different casing/whitespace) returns 409."""
    client, _session_factory = auth_client
    first = client.post(
        "/api/v1/auth/register",
        json={
            "email": "bob@estin.dz",
            "password": "StrongPassword123!",
            "full_name": "Bob One",
        },
    )
    assert first.status_code == 201

    exact_dup = client.post(
        "/api/v1/auth/register",
        json={
            "email": "bob@estin.dz",
            "password": "AnotherPassword123!",
            "full_name": "Bob Two",
        },
    )
    assert exact_dup.status_code == 409

    case_dup = client.post(
        "/api/v1/auth/register",
        json={
            "email": "  BOB@ESTIN.DZ ",
            "password": "AnotherPassword123!",
            "full_name": "Bob Three",
        },
    )
    assert case_dup.status_code == 409


def test_register_invalid_email_and_missing_fields_rejected(
    auth_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Invalid email format or missing required fields return 422."""
    client, _session_factory = auth_client

    bad_email = client.post(
        "/api/v1/auth/register",
        json={
            "email": "not-an-email",
            "password": "StrongPassword123!",
            "full_name": "Invalid Email",
        },
    )
    assert bad_email.status_code == 422

    missing_fields = client.post(
        "/api/v1/auth/register",
        json={"email": "onlyemail@estin.dz"},
    )
    assert missing_fields.status_code == 422


def test_register_cannot_assign_admin_role(
    auth_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Public registration rejects role or platform_role_id escalation attempts."""
    client, _session_factory = auth_client

    with_role = client.post(
        "/api/v1/auth/register",
        json={
            "email": "hacker@estin.dz",
            "password": "StrongPassword123!",
            "full_name": "Role Escalation",
            "role": "UNIVERSITY_ADMIN",
        },
    )
    assert with_role.status_code == 422

    with_role_id = client.post(
        "/api/v1/auth/register",
        json={
            "email": "hacker2@estin.dz",
            "password": "StrongPassword123!",
            "full_name": "Role ID Escalation",
            "platform_role_id": "00000000-0000-0000-0000-000000000001",
        },
    )
    assert with_role_id.status_code == 422


def test_register_concurrent_duplicate_email_allows_only_one(
    auth_client: tuple[TestClient, sessionmaker[Session]],
) -> None:
    """Concurrent registration attempts with the same email produce one 201 and one 409."""
    client, _session_factory = auth_client
    barrier = threading.Barrier(2)

    def submit_register(name: str) -> int:
        barrier.wait(timeout=5)
        resp = client.post(
            "/api/v1/auth/register",
            json={
                "email": "race@estin.dz",
                "password": "StrongPassword123!",
                "full_name": name,
            },
        )
        return resp.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(submit_register, "User One")
        f2 = pool.submit(submit_register, "User Two")
        statuses = [f1.result(), f2.result()]

    assert sorted(statuses) == [201, 409]
