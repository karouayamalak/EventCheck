import uuid
from datetime import timedelta

import pytest

from app.core.config import Settings
from app.core.security import (
    InvalidTokenError,
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)


def test_argon2_password_hashing_and_verification() -> None:
    """Verify Argon2 hashes passwords securely and validates matching/non-matching passwords."""
    plain = "StrongPassw0rd!"
    hashed = hash_password(plain)

    assert hashed != plain
    assert hashed.startswith("$argon2")
    assert verify_password(plain, hashed) is True
    assert verify_password("WrongPassword!", hashed) is False
    assert verify_password("", hashed) is False


def test_malformed_or_unsupported_stored_hashes_return_false() -> None:
    """Verify invalid or unsupported stored password hashes return False safely."""
    assert verify_password("StrongPassw0rd!", "not-a-valid-hash") is False
    assert verify_password("StrongPassw0rd!", "$2b$12$unsupportedbcrypthashvalue") is False
    assert (
        verify_password(
            "StrongPassw0rd!",
            "$argon2id$v=19$m=65536,t=3,p=4$bad$bad",
        )
        is False
    )


def test_create_and_decode_access_token() -> None:
    """Verify JWT access tokens encode sub/exp/iat and decode cleanly."""
    subject_id = str(uuid.uuid4())
    token = create_access_token(
        subject=subject_id,
        extra_claims={"role": "USER"},
    )
    payload = decode_access_token(token)

    assert payload["sub"] == subject_id
    assert payload["role"] == "USER"
    assert isinstance(payload["exp"], int)
    assert isinstance(payload["iat"], int)
    assert payload["exp"] > payload["iat"]


def test_expired_access_token_is_rejected() -> None:
    """Verify expired JWT tokens raise InvalidTokenError."""
    token = create_access_token(
        subject=str(uuid.uuid4()),
        expires_delta=timedelta(seconds=-5),
    )

    with pytest.raises(InvalidTokenError):
        decode_access_token(token)


def test_malformed_or_tampered_access_token_is_rejected() -> None:
    """Verify tampered, empty, or malformed JWT tokens raise InvalidTokenError."""
    valid_token = create_access_token(subject=str(uuid.uuid4()))
    tampered_token = f"{valid_token[:-4]}xxxx"

    with pytest.raises(InvalidTokenError):
        decode_access_token(tampered_token)

    with pytest.raises(InvalidTokenError):
        decode_access_token("not.a.jwt")

    with pytest.raises(InvalidTokenError):
        decode_access_token("")


def test_non_uuid_subject_is_rejected() -> None:
    """Verify JWT tokens with a non-UUID sub claim raise InvalidTokenError."""
    token = create_access_token(subject="not-a-valid-uuid")

    with pytest.raises(InvalidTokenError, match="UUID"):
        decode_access_token(token)


def test_production_settings_reject_insecure_jwt_secret() -> None:
    """Verify production mode fails safely if JWT_SECRET_KEY is weak or a placeholder."""
    with pytest.raises(ValueError, match="JWT_SECRET_KEY"):
        Settings(
            app_env="production",
            jwt_secret_key="CHANGE_ME_TO_A_LONG_RANDOM_SECRET",
        )

    with pytest.raises(ValueError, match="JWT_SECRET_KEY"):
        Settings(
            app_env="production",
            jwt_secret_key="too-short",
        )

    prod_settings = Settings(
        app_env="production",
        jwt_secret_key="a" * 32,
    )
    assert prod_settings.jwt_algorithm == "HS256"
