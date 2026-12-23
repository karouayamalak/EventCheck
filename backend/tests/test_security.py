import uuid
from datetime import timedelta

import pytest

from app.core.config import Settings
from app.core.security import (
    InvalidQRTokenError,
    InvalidTokenError,
    create_access_token,
    create_qr_token,
    decode_access_token,
    generate_invitation_token,
    hash_invitation_token,
    hash_password,
    hash_qr_token,
    verify_invitation_token_hash,
    verify_password,
    verify_qr_token,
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
        qr_hmac_secret_key="b" * 32,
    )
    assert prod_settings.jwt_algorithm == "HS256"

    with pytest.raises(ValueError, match="QR_HMAC_SECRET_KEY"):
        Settings(
            app_env="production",
            jwt_secret_key="a" * 32,
            qr_hmac_secret_key="CHANGE_ME_QR",
        )


def test_qr_token_generation_reproducibility_and_hashing() -> None:
    """QR token is reproducible, embeds ticket/event UUIDs, and hashes consistently."""
    ticket_id = uuid.uuid4()
    event_id = uuid.uuid4()

    token1 = create_qr_token(ticket_id, event_id)
    token2 = create_qr_token(ticket_id, event_id)

    assert token1 == token2
    assert token1.startswith(f"v1.{ticket_id}.{event_id}.")

    decoded_ticket_id, decoded_event_id = verify_qr_token(token1)
    assert decoded_ticket_id == ticket_id
    assert decoded_event_id == event_id

    digest = hash_qr_token(token1)
    assert len(digest) == 64
    assert digest == hash_qr_token(token2)


def test_qr_token_rejects_tampered_signature_or_identifiers() -> None:
    """Tampering with signature, ticket_id, event_id, or format raises InvalidQRTokenError."""
    ticket_id = uuid.uuid4()
    event_id = uuid.uuid4()
    token = create_qr_token(ticket_id, event_id)
    parts = token.split(".")

    # Invalid signature
    bad_sig = f"v1.{ticket_id}.{event_id}.{'0' * 64}"
    with pytest.raises(InvalidQRTokenError):
        verify_qr_token(bad_sig)

    # Modified ticket_id with original signature
    other_ticket = uuid.uuid4()
    with pytest.raises(InvalidQRTokenError):
        verify_qr_token(f"v1.{other_ticket}.{event_id}.{parts[3]}")

    # Modified event_id with original signature
    other_event = uuid.uuid4()
    with pytest.raises(InvalidQRTokenError):
        verify_qr_token(f"v1.{ticket_id}.{other_event}.{parts[3]}")

    # Malformed / empty tokens
    with pytest.raises(InvalidQRTokenError):
        verify_qr_token("")
    with pytest.raises(InvalidQRTokenError):
        verify_qr_token("v2.abc.def.123")
    with pytest.raises(InvalidQRTokenError):
        verify_qr_token(f"v1.not-a-uuid.{event_id}.{parts[3]}")


def test_invitation_token_generation_hashing_and_verification() -> None:
    """Invitation tokens are random, hash to 64-char SHA-256 hex, and verify safely."""
    token1 = generate_invitation_token()
    token2 = generate_invitation_token()

    assert len(token1) >= 32
    assert token1 != token2

    digest = hash_invitation_token(token1)
    assert len(digest) == 64
    assert digest != token1
    assert verify_invitation_token_hash(token1, digest) is True
    assert verify_invitation_token_hash(token2, digest) is False
    assert verify_invitation_token_hash("", digest) is False
    assert verify_invitation_token_hash(token1, "") is False
