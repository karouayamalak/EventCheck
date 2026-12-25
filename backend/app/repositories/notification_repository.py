import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.enums import (
    ClubRole,
    NotificationStatus,
    NotificationType,
    OutboxStatus,
    TicketStatus,
)
from app.models.identity import ClubMembership
from app.models.notifications import Notification, OutboxEvent
from app.models.ticketing import Ticket


class NotificationRepository:
    """Data-access layer for user notifications and the transactional outbox."""

    # ------------------------------------------------------------------
    # User Notification Queries & Updates
    # ------------------------------------------------------------------

    def list_notifications_for_user(
        self,
        db: Session,
        user_id: uuid.UUID,
        *,
        is_read: bool | None = None,
        notification_type: NotificationType | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[Notification], int, int]:
        """Return paginated notifications, filtered total, and unread count for user_id."""
        base_filter = [Notification.user_id == user_id]
        if is_read is not None:
            base_filter.append(Notification.is_read.is_(is_read))
        if notification_type is not None:
            base_filter.append(Notification.type == notification_type)

        total = db.scalar(select(func.count(Notification.id)).where(*base_filter)) or 0
        unread_count = (
            db.scalar(
                select(func.count(Notification.id)).where(
                    Notification.user_id == user_id,
                    Notification.is_read.is_(False),
                )
            )
            or 0
        )

        stmt = (
            select(Notification)
            .where(*base_filter)
            .order_by(Notification.created_at.desc(), Notification.id.desc())
            .limit(limit)
            .offset(offset)
        )
        items = list(db.scalars(stmt).all())
        return items, total, unread_count

    def get_notification_by_id(
        self,
        db: Session,
        notification_id: uuid.UUID,
    ) -> Notification | None:
        """Fetch a Notification by primary key."""
        return db.scalar(select(Notification).where(Notification.id == notification_id))

    def mark_all_as_read(self, db: Session, user_id: uuid.UUID) -> int:
        """Mark all unread notifications for user_id as read and return updated count."""
        stmt = (
            update(Notification)
            .where(Notification.user_id == user_id, Notification.is_read.is_(False))
            .values(is_read=True)
        )
        result = db.execute(stmt)
        db.flush()
        return int(result.rowcount or 0)

    # ------------------------------------------------------------------
    # Recipient Snapshot Helpers (used inside business transactions)
    # ------------------------------------------------------------------

    def list_active_ticket_participant_ids(
        self,
        db: Session,
        event_id: uuid.UUID,
    ) -> list[uuid.UUID]:
        """Return distinct participant user IDs holding VALID or USED tickets for event_id."""
        stmt = (
            select(Ticket.participant_id)
            .where(
                Ticket.event_id == event_id,
                Ticket.participant_id.is_not(None),
                Ticket.status.in_([TicketStatus.VALID, TicketStatus.USED]),
            )
            .distinct()
        )
        return [uid for uid in db.scalars(stmt).all() if uid is not None]

    def list_active_club_manager_user_ids(
        self,
        db: Session,
        club_id: uuid.UUID,
    ) -> list[uuid.UUID]:
        """Return distinct user IDs of active MANAGER memberships for club_id."""
        stmt = (
            select(ClubMembership.user_id)
            .where(
                ClubMembership.club_id == club_id,
                ClubMembership.role == ClubRole.MANAGER,
                ClubMembership.is_active.is_(True),
            )
            .distinct()
        )
        return list(db.scalars(stmt).all())

    def list_active_university_admin_user_ids(
        self,
        db: Session,
    ) -> list[uuid.UUID]:
        """Return distinct user IDs of active UNIVERSITY_ADMIN users."""
        from app.db.seed import UNIVERSITY_ADMIN_ROLE_CODE
        from app.models.identity import PlatformRole, User

        stmt = (
            select(User.id)
            .join(PlatformRole, PlatformRole.id == User.platform_role_id)
            .where(
                PlatformRole.code == UNIVERSITY_ADMIN_ROLE_CODE,
                User.is_active.is_(True),
            )
            .distinct()
        )
        return list(db.scalars(stmt).all())

    # ------------------------------------------------------------------
    # Transactional Outbox Operations
    # ------------------------------------------------------------------

    def enqueue_outbox_event(
        self,
        db: Session,
        *,
        event_id: uuid.UUID | None,
        aggregate_type: str,
        aggregate_id: uuid.UUID,
        event_type: str,
        payload_json: dict[str, Any],
    ) -> OutboxEvent:
        """Insert a PENDING OutboxEvent and flush within the caller's active transaction."""
        outbox = OutboxEvent(
            event_id=event_id,
            aggregate_type=aggregate_type,
            aggregate_id=aggregate_id,
            event_type=event_type,
            payload_json=payload_json,
            status=OutboxStatus.PENDING,
            retry_count=0,
        )
        db.add(outbox)
        db.flush()
        return outbox

    def claim_next_pending_outbox_event_for_update(
        self,
        db: Session,
        *,
        exclude_ids: set[uuid.UUID] | None = None,
    ) -> OutboxEvent | None:
        """Lock and claim the next PENDING OutboxEvent using FOR UPDATE SKIP LOCKED."""
        stmt = select(OutboxEvent).where(OutboxEvent.status == OutboxStatus.PENDING)
        if exclude_ids:
            stmt = stmt.where(OutboxEvent.id.notin_(exclude_ids))
        stmt = (
            stmt.order_by(OutboxEvent.created_at.asc(), OutboxEvent.id.asc())
            .limit(1)
            .with_for_update(skip_locked=True)
            .execution_options(populate_existing=True)
        )
        return db.scalar(stmt)

    def get_outbox_event_by_id_for_update(
        self,
        db: Session,
        outbox_id: uuid.UUID,
    ) -> OutboxEvent | None:
        """Lock and fetch an OutboxEvent by ID."""
        stmt = (
            select(OutboxEvent)
            .where(OutboxEvent.id == outbox_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return db.scalar(stmt)

    def create_notification_idempotent(
        self,
        db: Session,
        *,
        user_id: uuid.UUID,
        event_id: uuid.UUID | None,
        outbox_event_id: uuid.UUID,
        notification_type: NotificationType,
        title: str,
        message: str,
        sent_at: datetime,
    ) -> bool:
        """Insert a Notification using a savepoint; return False if already created."""
        try:
            with db.begin_nested():
                notification = Notification(
                    user_id=user_id,
                    event_id=event_id,
                    outbox_event_id=outbox_event_id,
                    type=notification_type,
                    title=title[:200],
                    message=message,
                    channel_status=NotificationStatus.SENT,
                    is_read=False,
                    sent_at=sent_at,
                )
                db.add(notification)
                db.flush()
            return True
        except IntegrityError:
            return False
