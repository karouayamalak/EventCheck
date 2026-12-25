import test from 'node:test';
import assert from 'node:assert/strict';

import {
  applyMarkAllRead,
  applyMarkOneRead,
  computeNotificationPagination,
  fetchNotificationsState,
  formatNotificationBadgeCount,
  getNotificationTypeLabel,
  NOTIFICATION_TYPES,
  resolveOffsetAfterRemoval,
} from './notificationsHelpers.js';

test('NOTIFICATION_TYPES matches all 9 backend enum values and labels are readable', () => {
  assert.deepEqual(NOTIFICATION_TYPES, [
    'RESERVATION_CONFIRMED',
    'TEAM_APPLIED',
    'TEAM_ACCEPTED',
    'TEAM_REJECTED',
    'TEAM_INVITATION',
    'ACCOUNT_LINKED',
    'EVENT_UPDATED',
    'EVENT_CANCELLED',
    'EVENT_REMINDER',
  ]);
  assert.equal(getNotificationTypeLabel('RESERVATION_CONFIRMED'), 'Reservation Confirmed');
  assert.equal(getNotificationTypeLabel('CUSTOM_TYPE'), 'CUSTOM TYPE');
});

test('formatNotificationBadgeCount handles zero, normal, and 99+ counts', () => {
  assert.equal(formatNotificationBadgeCount(0), '');
  assert.equal(formatNotificationBadgeCount(-3), '');
  assert.equal(formatNotificationBadgeCount(5), '5');
  assert.equal(formatNotificationBadgeCount(99), '99');
  assert.equal(formatNotificationBadgeCount(120), '99+');
});

test('computeNotificationPagination handles empty and multi-page totals', () => {
  assert.deepEqual(computeNotificationPagination({ total: 0, limit: 20, offset: 0 }), {
    currentPage: 1,
    pageCount: 1,
    hasPrev: false,
    hasNext: false,
    prevOffset: 0,
    nextOffset: 20,
    start: 0,
    end: 0,
    total: 0,
  });

  assert.deepEqual(computeNotificationPagination({ total: 45, limit: 20, offset: 20 }), {
    currentPage: 2,
    pageCount: 3,
    hasPrev: true,
    hasNext: true,
    prevOffset: 0,
    nextOffset: 40,
    start: 21,
    end: 40,
    total: 45,
  });
});

test('fetchNotificationsState handles loading, filters, errors, and 401 unauthorized', async () => {
  const emptyUnauth = await fetchNotificationsState(null);
  assert.equal(emptyUnauth.ok, true);
  assert.deepEqual(emptyUnauth.items, []);

  let captured;
  const okRes = await fetchNotificationsState(
    'tok-1',
    { isRead: false, type: 'EVENT_UPDATED', limit: 20, offset: 20 },
    {
      listFn: async (token, opts) => {
        captured = { token, opts };
        return {
          total: 25,
          unread_count: 3,
          limit: 20,
          offset: 20,
          items: [{ id: 'n-1', is_read: false, title: 'Updated' }],
        };
      },
    }
  );
  assert.equal(okRes.ok, true);
  assert.equal(okRes.total, 25);
  assert.equal(okRes.unreadCount, 3);
  assert.equal(okRes.items.length, 1);
  assert.deepEqual(captured, {
    token: 'tok-1',
    opts: { isRead: false, type: 'EVENT_UPDATED', limit: 20, offset: 20 },
  });

  const errRes = await fetchNotificationsState(
    'tok-1',
    {},
    {
      listFn: async () => {
        const err = new Error('Server error');
        err.status = 500;
        throw err;
      },
    }
  );
  assert.equal(errRes.ok, false);
  assert.equal(errRes.unauthorized, false);
  assert.equal(errRes.error, 'Server error');

  let loggedOut = false;
  const unauthRes = await fetchNotificationsState(
    'bad-tok',
    {},
    {
      listFn: async () => {
        const err = new Error('Unauthorized');
        err.status = 401;
        err.isUnauthorized = true;
        throw err;
      },
      onUnauthorized: () => {
        loggedOut = true;
      },
    }
  );
  assert.equal(unauthRes.ok, false);
  assert.equal(unauthRes.unauthorized, true);
  assert.equal(loggedOut, true);
});

test('applyMarkOneRead and applyMarkAllRead update read status and unread count safely', () => {
  const initial = {
    unreadCount: 2,
    items: [
      { id: 'n-1', is_read: false, title: 'One' },
      { id: 'n-2', is_read: false, title: 'Two' },
      { id: 'n-3', is_read: true, title: 'Three' },
    ],
  };

  const afterOne = applyMarkOneRead(initial, 'n-1');
  assert.equal(afterOne.unreadCount, 1);
  assert.equal(afterOne.items[0].is_read, true);
  assert.equal(afterOne.items[1].is_read, false);

  // Marking an already-read item does not double-decrement
  const afterDup = applyMarkOneRead(afterOne, 'n-1');
  assert.equal(afterDup.unreadCount, 1);

  const afterAll = applyMarkAllRead(afterOne);
  assert.equal(afterAll.unreadCount, 0);
  assert.ok(afterAll.items.every((item) => item.is_read === true));
});

test('resolveOffsetAfterRemoval steps back when last unread item on page N is cleared', () => {
  // Items still remain on current page -> keep offset
  assert.equal(
    resolveOffsetAfterRemoval({ currentOffset: 20, limit: 20, remainingItemsCount: 3, nextTotal: 23 }),
    20
  );
  // Last item on page 2 removed, total dropped to 20 -> step back to page 1 (offset 0)
  assert.equal(
    resolveOffsetAfterRemoval({ currentOffset: 20, limit: 20, remainingItemsCount: 0, nextTotal: 20 }),
    0
  );
  // Last item on page 3 removed, total dropped to 40 -> step back to page 2 (offset 20)
  assert.equal(
    resolveOffsetAfterRemoval({ currentOffset: 40, limit: 20, remainingItemsCount: 0, nextTotal: 40 }),
    20
  );
  // Last item overall removed -> offset 0
  assert.equal(
    resolveOffsetAfterRemoval({ currentOffset: 0, limit: 20, remainingItemsCount: 0, nextTotal: 0 }),
    0
  );
  // Last item visible on page 1 removed, but more items exist beyond -> stay at 0 so caller refetches
  assert.equal(
    resolveOffsetAfterRemoval({ currentOffset: 0, limit: 20, remainingItemsCount: 0, nextTotal: 5 }),
    0
  );
});
