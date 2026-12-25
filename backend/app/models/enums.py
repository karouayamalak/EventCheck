from enum import StrEnum


class ClubStatus(StrEnum):
    """Lifecycle status of a university club."""

    PENDING = "PENDING"
    ACTIVE = "ACTIVE"
    SUSPENDED = "SUSPENDED"


class ClubRole(StrEnum):
    """Role of a user within a club."""

    MANAGER = "MANAGER"
    MEMBER = "MEMBER"


class EventScope(StrEnum):
    """Ownership scope of an event: official school-wide or club-hosted."""

    SCHOOL = "SCHOOL"
    CLUB = "CLUB"


class EventStatus(StrEnum):
    """Publication lifecycle status of an event."""

    DRAFT = "DRAFT"
    PUBLISHED = "PUBLISHED"
    CANCELLED = "CANCELLED"
    COMPLETED = "COMPLETED"


class RegistrationType(StrEnum):
    """Registration workflow mode for an event."""

    INDIVIDUAL = "INDIVIDUAL"
    TEAM = "TEAM"


class CapacityType(StrEnum):
    """Capacity enforcement mode for an event."""

    LIMITED = "LIMITED"
    UNLIMITED = "UNLIMITED"


class RegistrationStatus(StrEnum):
    """Whether registration is currently open or closed."""

    OPEN = "OPEN"
    CLOSED = "CLOSED"


class EventPersonRole(StrEnum):
    """Role of a featured person on an event."""

    SPEAKER = "SPEAKER"
    MENTOR = "MENTOR"
    JURY = "JURY"


class PermissionCode(StrEnum):
    """Granular per-event permissions assignable to event organizers."""

    SCAN_TICKETS = "SCAN_TICKETS"
    VIEW_PARTICIPANTS = "VIEW_PARTICIPANTS"
    VIEW_FORM_RESPONSES = "VIEW_FORM_RESPONSES"
    VIEW_ATTENDANCE = "VIEW_ATTENDANCE"
    EXPORT_PARTICIPANTS = "EXPORT_PARTICIPANTS"


class TeamMemberRole(StrEnum):
    """Role of a member within a hackathon team."""

    LEADER = "LEADER"
    MEMBER = "MEMBER"


class InvitationStatus(StrEnum):
    """Invitation state for a hackathon team member."""

    NOT_SENT = "NOT_SENT"
    PENDING = "PENDING"
    ACCEPTED = "ACCEPTED"
    DECLINED = "DECLINED"
    EXPIRED = "EXPIRED"


class ApplicationStatus(StrEnum):
    """Review status of a hackathon team application."""

    PENDING = "PENDING"
    ACCEPTED = "ACCEPTED"
    REJECTED = "REJECTED"


class TicketStatus(StrEnum):
    """Lifecycle state of an issued ticket."""

    VALID = "VALID"
    USED = "USED"
    CANCELLED = "CANCELLED"
    EXPIRED = "EXPIRED"


class FieldType(StrEnum):
    """Supported field types for dynamic event registration forms."""

    TEXT = "TEXT"
    EMAIL = "EMAIL"
    NUMBER = "NUMBER"
    DROPDOWN = "DROPDOWN"
    MULTIPLE_CHOICE = "MULTIPLE_CHOICE"
    CHECKBOX = "CHECKBOX"
    DATE = "DATE"


class ScanResult(StrEnum):
    """Outcome recorded for every QR scan attempt."""

    ACCEPTED = "ACCEPTED"
    INVALID_QR = "INVALID_QR"
    WRONG_EVENT = "WRONG_EVENT"
    ALREADY_USED = "ALREADY_USED"
    TICKET_CANCELLED = "TICKET_CANCELLED"
    TICKET_EXPIRED = "TICKET_EXPIRED"
    UNAUTHORIZED = "UNAUTHORIZED"


class NotificationType(StrEnum):
    """Category of user notification."""

    RESERVATION_CONFIRMED = "RESERVATION_CONFIRMED"
    TEAM_APPLIED = "TEAM_APPLIED"
    TEAM_ACCEPTED = "TEAM_ACCEPTED"
    TEAM_REJECTED = "TEAM_REJECTED"
    TEAM_INVITATION = "TEAM_INVITATION"
    ACCOUNT_LINKED = "ACCOUNT_LINKED"
    EVENT_UPDATED = "EVENT_UPDATED"
    EVENT_CANCELLED = "EVENT_CANCELLED"
    EVENT_REMINDER = "EVENT_REMINDER"


class NotificationStatus(StrEnum):
    """Delivery status for notification channels."""

    PENDING = "PENDING"
    SENT = "SENT"
    FAILED = "FAILED"


class OutboxStatus(StrEnum):
    """Processing status for transactional outbox events."""

    PENDING = "PENDING"
    PROCESSED = "PROCESSED"
    FAILED = "FAILED"
