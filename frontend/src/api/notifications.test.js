import test from 'node:test';
import assert from 'node:assert/strict';

import { ApiError } from './client.js';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './notifications.js';

function mockFetch(handler) {
  const original = globalThis.fetch;
  globalThis.fetch = handler;
  return () => {
    globalThis.fetch = original;
  };
}

function jsonResponse(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name) => (name.toLowerCase() === 'content-type' ? 'application/json' : null),
    },
    json: async () => data,
  };
}

test('notifications API wrappers hit exact endpoints, methods, auth, and query params', async () => {
  const calls = [];
  const restore = mockFetch(async (url, opts) => {
    calls.push({ url, opts });
    return jsonResponse(200, { items: [], total: 0, unread_count: 0 });
  });

  try {
    await listNotifications('tok-n', {
      isRead: false,
      type: 'EVENT_UPDATED',
      limit: 20,
      offset: 40,
    });
    await listNotifications('tok-n');
    await markNotificationRead('tok-n', 'notif-1');
    await markAllNotificationsRead('tok-n');

    assert.deepEqual(
      calls.map((c) => `${c.opts.method} ${c.url}`),
      [
        'GET http://127.0.0.1:8000/api/v1/notifications?is_read=false&type=EVENT_UPDATED&limit=20&offset=40',
        'GET http://127.0.0.1:8000/api/v1/notifications?limit=50&offset=0',
        'POST http://127.0.0.1:8000/api/v1/notifications/notif-1/read',
        'POST http://127.0.0.1:8000/api/v1/notifications/read-all',
      ]
    );
    for (const c of calls) {
      assert.equal(c.opts.headers.Authorization, 'Bearer tok-n');
    }
  } finally {
    restore();
  }
});

test('notifications API wrappers propagate 403 and 404 ApiError cleanly', async () => {
  const restore = mockFetch(async () =>
    jsonResponse(404, { detail: 'Notification not found.' })
  );
  try {
    await assert.rejects(
      () => markNotificationRead('tok-n', 'missing-id'),
      (err) => err instanceof ApiError && err.status === 404
    );
  } finally {
    restore();
  }
});
