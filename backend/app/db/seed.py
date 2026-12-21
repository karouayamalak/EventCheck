from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.models.enums import PermissionCode
from app.models.events import Permission
from app.models.identity import PlatformRole

DEFAULT_USER_ROLE_CODE = "USER"
UNIVERSITY_ADMIN_ROLE_CODE = "UNIVERSITY_ADMIN"

INITIAL_PLATFORM_ROLES: tuple[tuple[str, str, str], ...] = (
    (
        DEFAULT_USER_ROLE_CODE,
        "Standard User",
        "Default non-administrative platform account for participants, organizers, and managers.",
    ),
    (
        UNIVERSITY_ADMIN_ROLE_CODE,
        "University Administrator",
        "Global platform administrator with cross-club oversight.",
    ),
)

INITIAL_PERMISSIONS: tuple[tuple[PermissionCode, str], ...] = (
    (PermissionCode.SCAN_TICKETS, "Scan and validate participant QR tickets at event entry."),
    (PermissionCode.VIEW_PARTICIPANTS, "View registered participants for an assigned event."),
    (PermissionCode.VIEW_FORM_RESPONSES, "View dynamic registration form submissions."),
    (PermissionCode.VIEW_ATTENDANCE, "View attendance logs and check-in metrics."),
    (PermissionCode.EXPORT_PARTICIPANTS, "Export event participant lists."),
)


def seed_platform_roles(db: Session) -> None:
    """Idempotently insert initial platform roles if they do not exist."""
    existing_codes = set(db.scalars(select(PlatformRole.code)).all())
    for code, name, description in INITIAL_PLATFORM_ROLES:
        if code not in existing_codes:
            db.add(PlatformRole(code=code, name=name, description=description))


def seed_permissions(db: Session) -> None:
    """Idempotently insert initial per-event organizer permissions if they do not exist."""
    existing_codes = set(db.scalars(select(Permission.code)).all())
    for code, description in INITIAL_PERMISSIONS:
        if code not in existing_codes:
            db.add(Permission(code=code, description=description))


def seed_initial_data(db: Session) -> None:
    """Seed all required baseline reference data safely and idempotently."""
    seed_platform_roles(db)
    seed_permissions(db)
    db.commit()


def main() -> None:
    """CLI entrypoint to seed baseline platform roles and permissions."""
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()


if __name__ == "__main__":
    main()
