import { listNotifications } from '../api/notifications.js';

export const NOTIFICATION_TYPES = [
  'RESERVATION_CONFIRMED',
  'TEAM_APPLIED',
  'TEAM_ACCEPTED',
  'TEAM_REJECTED',
  'TEAM_INVITATION',
  'ACCOUNT_LINKED',
  'EVENT_UPDATED',
  'EVENT_CANCELLED',
  'EVENT_REMINDER',
];

export const NOTIFICATION_TYPE_LABELS = {
  RESERVATION_CONFIRMED: 'Reservation Confirmed',
  TEAM_APPLIED: 'Team Application Submitted',
  TEAM_ACCEPTED: 'Team Accepted',
  TEAM_REJECTED: 'Team Rejected',
  TEAM_INVITATION: 'Team Invitation',
  ACCOUNT_LINKED: 'Account Linked',
  EVENT_UPDATED: 'Event Updated',
  EVENT_CANCELLED: 'Event Cancelled',
  EVENT_REMINDER: 'Event Reminder',
};

export function getNotificationTypeLabel(type) {
  if (!type) return 'Notification';
  return NOTIFICATION_TYPE_LABELS[type] || String(type).replace(/_/g, ' ');
}

export function formatNotificationBadgeCount(unreadCount) {
  const n = Number(unreadCount) || 0;
  if (n <= 0) return '';
  return n > 99 ? '99+' : String(Math.floor(n));
}

export function computeNotificationPagination({ total = 0, limit = 20, offset = 0 } = {}) {
  const safeLimit = Math.max(1, Number(limit) || 20);
  const safeTotal = Math.max(0, Number(total) || 0);
  const safeOffset = Math.max(0, Number(offset) || 0);
  const pageCount = Math.max(1, Math.ceil(safeTotal / safeLimit));
  const currentPage = Math.min(pageCount, Math.floor(safeOffset / safeLimit) + 1);
  const start = safeTotal === 0 ? 0 : Math.min(safeTotal, safeOffset + 1);
  const end = safeTotal === 0 ? 0 : Math.min(safeTotal, safeOffset + safeLimit);
  return {
    currentPage,
    pageCount,
    hasPrev: safeOffset > 0,
    hasNext: safeOffset + safeLimit < safeTotal,
    prevOffset: Math.max(0, safeOffset - safeLimit),
    nextOffset: safeOffset + safeLimit,
    start,
    end,
    total: safeTotal,
  };
}

/**
 * Load paginated notifications for the authenticated user using the existing API wrapper.
 */
export async function fetchNotificationsState(
  token,
  { isRead, type, limit = 20, offset = 0 } = {},
  { listFn = listNotifications, onUnauthorized } = {}
) {
  if (!token) {
    return {
      ok: true,
      total: 0,
      unreadCount: 0,
      limit,
      offset: 0,
      items: [],
      error: null,
    };
  }

  try {
    const data = await listFn(token, { isRead, type, limit, offset });
    return {
      ok: true,
      total: Number(data?.total) || 0,
      unreadCount: Number(data?.unread_count) || 0,
      limit: Number(data?.limit) || limit,
      offset: Number(data?.offset) || offset,
      items: Array.isArray(data?.items) ? data.items : [],
      error: null,
    };
  } catch (err) {
    if (err?.isUnauthorized || err?.status === 401) {
      onUnauthorized?.();
      return {
        ok: false,
        unauthorized: true,
        total: 0,
        unreadCount: 0,
        limit,
        offset,
        items: [],
        error: 'Your session has expired. Please sign in again.',
      };
    }
    return {
      ok: false,
      unauthorized: false,
      total: 0,
      unreadCount: 0,
      limit,
      offset,
      items: [],
      error: err?.message || 'Unable to load notifications.',
    };
  }
}

/**
 * Return updated state after a single notification is marked read by the backend.
 */
export function applyMarkOneRead(state, notificationId, updatedNotification = null) {
  const prevItems = Array.isArray(state?.items) ? state.items : [];
  let wasUnread = false;

  const nextItems = prevItems.map((item) => {
    if (item.id !== notificationId) return item;
    if (!item.is_read) wasUnread = true;
    return updatedNotification ? { ...item, ...updatedNotification, is_read: true } : { ...item, is_read: true };
  });

  const nextUnread = wasUnread
    ? Math.max(0, (Number(state?.unreadCount) || 0) - 1)
    : Number(state?.unreadCount) || 0;

  return {
    ...state,
    items: nextItems,
    unreadCount: nextUnread,
  };
}

/**
 * Return updated state after all unread notifications are marked read by the backend.
 */
export function applyMarkAllRead(state) {
  const prevItems = Array.isArray(state?.items) ? state.items : [];
  return {
    ...state,
    items: prevItems.map((item) => ({ ...item, is_read: true })),
    unreadCount: 0,
  };
}

/**
 * Determine the next pagination offset after removing an item from a filtered view
 * (for example, marking the last unread notification on page N as read).
 */
export function resolveOffsetAfterRemoval({
  currentOffset = 0,
  limit = 20,
  remainingItemsCount = 0,
  nextTotal = 0,
} = {}) {
  const safeLimit = Math.max(1, Number(limit) || 20);
  const safeOffset = Math.max(0, Number(currentOffset) || 0);
  const safeTotal = Math.max(0, Number(nextTotal) || 0);
  if (remainingItemsCount > 0) {
    return safeOffset;
  }
  if (safeTotal <= 0) {
    return 0;
  }
  if (safeOffset >= safeTotal) {
    return Math.max(0, Math.floor((safeTotal - 1) / safeLimit) * safeLimit);
  }
  return safeOffset;
}
