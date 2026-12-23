import hashlib
import hmac
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from jose import JWTError, jwt
from pwdlib import PasswordHash
from pwdlib.exceptions import PwdlibError
from pwdlib.hashers.argon2 import Argon2Hasher

from app.core.config import settings

password_hasher = PasswordHash((Argon2Hasher(),))


class InvalidTokenError(Exception):
    """Raised when a JWT access token is missing, malformed, expired, or invalid."""


class InvalidQRTokenError(Exception):
    """Raised when a QR ticket token is malformed or fails HMAC-SHA256 verification."""


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2."""
    return password_hasher.hash(plain_password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plaintext password against a stored Argon2 hash."""
    if not plain_password or not hashed_password:
        return False
    try:
        return password_hasher.verify(plain_password, hashed_password)
    except (PwdlibError, ValueError):
        return False


def create_access_token(
    subject: str,
    expires_delta: timedelta | None = None,
    extra_claims: dict[str, Any] | None = None,
) -> str:
    """Create a signed JWT access token with subject and expiration claims."""
    now = datetime.now(UTC)
    expire = now + (expires_delta or timedelta(minutes=settings.access_token_expire_minutes))

    payload: dict[str, Any] = {
        "sub": subject,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }
    if extra_claims:
        payload.update(extra_claims)

    return jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode and validate a JWT access token, rejecting expired or tampered tokens."""
    if not token:
        raise InvalidTokenError("Missing authentication token.")
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
            options={"require_sub": True, "require_exp": True},
        )
    except JWTError as exc:
        raise InvalidTokenError("Invalid or expired authentication token.") from exc

    subject = payload.get("sub")
    if not isinstance(subject, str) or not subject.strip():
        raise InvalidTokenError("Token subject claim is missing.")
    try:
        uuid.UUID(subject)
    except ValueError as exc:
        raise InvalidTokenError("Token subject claim must be a valid UUID.") from exc
    return payload


def _sign_qr_payload(payload_str: str) -> str:
    return hmac.new(
        settings.qr_hmac_secret_key.encode("utf-8"),
        payload_str.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def create_qr_token(ticket_id: uuid.UUID, event_id: uuid.UUID) -> str:
    """Create a reproducible HMAC-SHA256 signed QR token (`v1.<ticket_id>.<event_id>.<sig>`)."""
    payload_str = f"v1.{ticket_id}.{event_id}"
    signature = _sign_qr_payload(payload_str)
    return f"{payload_str}.{signature}"


def hash_qr_token(token: str) -> str:
    """Return the SHA-256 hex digest of a complete signed QR token."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def verify_qr_token(token: str) -> tuple[uuid.UUID, uuid.UUID]:
    """Verify an HMAC-SHA256 signed QR token and return (ticket_id, event_id)."""
    if not token or not isinstance(token, str):
        raise InvalidQRTokenError("Missing QR token.")
    parts = token.split(".")
    if len(parts) != 4 or parts[0] != "v1":
        raise InvalidQRTokenError("Invalid QR token format.")

    _, ticket_raw, event_raw, provided_sig = parts
    try:
        ticket_id = uuid.UUID(ticket_raw)
        event_id = uuid.UUID(event_raw)
    except ValueError as exc:
        raise InvalidQRTokenError("Invalid UUID in QR token.") from exc

    if str(ticket_id) != ticket_raw or str(event_id) != event_raw:
        raise InvalidQRTokenError("Non-canonical UUID in QR token.")

    expected_sig = _sign_qr_payload(f"v1.{ticket_id}.{event_id}")
    if not hmac.compare_digest(expected_sig, provided_sig):
        raise InvalidQRTokenError("Invalid QR token signature.")

    return ticket_id, event_id


def generate_invitation_token() -> str:
    """Generate a cryptographically secure URL-safe single-use invitation token."""
    return secrets.token_urlsafe(32)


def hash_invitation_token(token: str) -> str:
    """Return the SHA-256 hex digest of a raw team invitation token."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def verify_invitation_token_hash(token: str, stored_hash: str) -> bool:
    """Verify a raw invitation token against its stored SHA-256 hex digest in constant time."""
    if not token or not stored_hash:
        return False
    computed_hash = hash_invitation_token(token)
    return hmac.compare_digest(computed_hash, stored_hash)
