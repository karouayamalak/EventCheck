import uuid
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.models.enums import NotificationType, OutboxStatus
from app.models.identity import User
from app.repositories.notification_repository import NotificationRepository
from app.schemas.notification import (
    MarkAllReadResponse,
    NotificationListResponse,
    NotificationResponse,
    OutboxProcessResult,
)
from app.services.authorization_service import AuthorizationService


class NotificationNotFoundError(Exception):
    """Raised when a requested notification does not exist."""


def _deduplicate_user_ids(user_ids: list[uuid.UUID]) -> list[uuid.UUID]:
    seen: set[uuid.UUID] = set()
    unique: list[uuid.UUID] = []
    for uid in user_ids:
        if uid not in seen:
            seen.add(uid)
            unique.append(uid)
    return unique


class NotificationService:
    """Business logic for user notifications and reliable transactional outbox processing."""

    def __init__(
        self,
        notification_repository: NotificationRepository | None = None,
        authorization_service: AuthorizationService | None = None,
    ) -> None:
        self.notification_repository = notification_repository or NotificationRepository()
        self.authorization_service = authorization_service or AuthorizationService()

    # ------------------------------------------------------------------
    # User Notification API
    # ------------------------------------------------------------------

    def list_my_notifications(
        self,
        db: Session,
        *,
        current_user: User,
        is_read: bool | None = None,
        notification_type: NotificationType | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> NotificationListResponse:
        """Return paginated notifications and unread count scoped to current_user."""
        items, total, unread_count = self.notification_repository.list_notifications_for_user(
            db,
            current_user.id,
            is_read=is_read,
            notification_type=notification_type,
            limit=limit,
            offset=offset,
        )
        return NotificationListResponse(
            total=total,
            unread_count=unread_count,
            limit=limit,
            offset=offset,
            items=[NotificationResponse.model_validate(item) for item in items],
        )

    def mark_notification_read(
        self,
        db: Session,
        *,
        notification_id: uuid.UUID,
        current_user: User,
    ) -> NotificationResponse:
        """Mark a single notification owned by current_user as read."""
        notification = self.notification_repository.get_notification_by_id(db, notification_id)
        if notification is None:
            raise NotificationNotFoundError("Notification not found.")

        self.authorization_service.ensure_resource_owner(
            user=current_user,
            owner_user_id=notification.user_id,
        )

        if not notification.is_read:
            notification.is_read = True
            db.commit()
            db.refresh(notification)

        return NotificationResponse.model_validate(notification)

    def mark_all_notifications_read(
        self,
        db: Session,
        *,
        current_user: User,
    ) -> MarkAllReadResponse:
        """Mark all unread notifications for current_user as read."""
        updated_count = self.notification_repository.mark_all_as_read(db, current_user.id)
        db.commit()
        return MarkAllReadResponse(updated_count=updated_count)

    # ------------------------------------------------------------------
    # Transactional Outbox Enqueue & Worker Processing
    # ------------------------------------------------------------------

    def enqueue_notification_outbox(
        self,
        db: Session,
        *,
        event_id: uuid.UUID | None,
        aggregate_type: str,
        aggregate_id: uuid.UUID,
        notification_type: NotificationType,
        recipient_user_ids: list[uuid.UUID],
        title: str,
        message: str,
    ) -> None:
        """Snapshot recipients into a PENDING OutboxEvent inside the active transaction."""
        unique_recipients = _deduplicate_user_ids(recipient_user_ids)
        if not unique_recipients:
            return

        self.notification_repository.enqueue_outbox_event(
            db,
            event_id=event_id,
            aggregate_type=aggregate_type,
            aggregate_id=aggregate_id,
            event_type=notification_type.value,
            payload_json={
                "notification_type": notification_type.value,
                "recipient_user_ids": [str(uid) for uid in unique_recipients],
                "title": title,
                "message": message,
            },
        )

    def process_pending_outbox_events(
        self,
        db: Session,
        *,
        batch_size: int = 50,
        max_retries: int = 3,
    ) -> OutboxProcessResult:
        """Claim and process pending outbox events with idempotent inserts and retries."""
        processed_count = 0
        retried_count = 0
        failed_count = 0
        notifications_created = 0
        attempted_ids: set[uuid.UUID] = set()

        for _ in range(batch_size):
            outbox = self.notification_repository.claim_next_pending_outbox_event_for_update(
                db,
                exclude_ids=attempted_ids,
            )
            if outbox is None:
                break

            outbox_id = outbox.id
            attempted_ids.add(outbox_id)
            now = datetime.now(UTC)

            try:
                payload = outbox.payload_json or {}
                notif_type_raw = payload.get("notification_type") or outbox.event_type
                notif_type = NotificationType(notif_type_raw)
                title = str(payload["title"])
                message = str(payload["message"])
                raw_recipients = payload.get("recipient_user_ids", [])
                if not isinstance(raw_recipients, list):
                    raise ValueError("recipient_user_ids must be a list.")

                recipient_ids = _deduplicate_user_ids([uuid.UUID(str(r)) for r in raw_recipients])
                for uid in recipient_ids:
                    created = self.notification_repository.create_notification_idempotent(
                        db,
                        user_id=uid,
                        event_id=outbox.event_id,
                        outbox_event_id=outbox.id,
                        notification_type=notif_type,
                        title=title,
                        message=message,
                        sent_at=now,
                    )
                    if created:
                        notifications_created += 1

                outbox.status = OutboxStatus.PROCESSED
                outbox.processed_at = now
                db.commit()
                processed_count += 1
            except Exception:
                db.rollback()
                # Update retry state in a clean transaction so pending events are never lost
                locked = self.notification_repository.get_outbox_event_by_id_for_update(
                    db, outbox_id
                )
                if locked is not None and locked.status == OutboxStatus.PENDING:
                    locked.retry_count += 1
                    if locked.retry_count >= max_retries:
                        locked.status = OutboxStatus.FAILED
                        failed_count += 1
                    else:
                        retried_count += 1
                    db.commit()

        return OutboxProcessResult(
            processed_count=processed_count,
            retried_count=retried_count,
            failed_count=failed_count,
            notifications_created=notifications_created,
        )
