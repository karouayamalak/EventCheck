import { apiGet, apiPost } from './client.js';

/**
 * List authenticated user's notifications with optional filters and pagination.
 * GET /api/v1/notifications
 */
export function listNotifications(
  token,
  { isRead, type, limit = 50, offset = 0 } = {}
) {
  const params = new URLSearchParams();
  if (typeof isRead === 'boolean') {
    params.set('is_read', String(isRead));
  }
  if (type) {
    params.set('type', type);
  }
  params.set('limit', String(limit));
  params.set('offset', String(offset));
  return apiGet(`/notifications?${params.toString()}`, { token });
}

/**
 * Mark a single notification owned by the current user as read.
 * POST /api/v1/notifications/{notification_id}/read
 */
export function markNotificationRead(token, notificationId) {
  return apiPost(
    `/notifications/${encodeURIComponent(notificationId)}/read`,
    undefined,
    { token }
  );
}

/**
 * Mark all unread notifications owned by the current user as read.
 * POST /api/v1/notifications/read-all
 */
export function markAllNotificationsRead(token) {
  return apiPost('/notifications/read-all', undefined, { token });
}
