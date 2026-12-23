import test from 'node:test';
import assert from 'node:assert/strict';

import { ApiError } from './client.js';
import {
  checkInTicket,
  getEventAttendanceStatistics,
  listEventAttendance,
} from './attendance.js';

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

test('attendance API wrappers hit exact endpoints with Bearer token, query params, and payload', async () => {
  const calls = [];
  const restore = mockFetch(async (url, opts) => {
    calls.push({ url, opts });
    return jsonResponse(200, {});
  });

  try {
    await checkInTicket('jwt-org', 'evt-1', '  v1.tkt-1.evt-1.sig12345  ');
    await listEventAttendance('jwt-org', 'evt-1', {
      scanResult: 'ACCEPTED',
      limit: 25,
      offset: 50,
    });
    await getEventAttendanceStatistics('jwt-org', 'evt-1');

    assert.deepEqual(
      calls.map((c) => ({ url: c.url, method: c.opts.method })),
      [
        { url: 'http://127.0.0.1:8000/api/v1/events/evt-1/check-in', method: 'POST' },
        {
          url: 'http://127.0.0.1:8000/api/v1/events/evt-1/attendance?scan_result=ACCEPTED&limit=25&offset=50',
          method: 'GET',
        },
        {
          url: 'http://127.0.0.1:8000/api/v1/events/evt-1/attendance/statistics',
          method: 'GET',
        },
      ]
    );
    assert.deepEqual(JSON.parse(calls[0].opts.body), { qr_token: 'v1.tkt-1.evt-1.sig12345' });
    for (const c of calls) {
      assert.equal(c.opts.headers.Authorization, 'Bearer jwt-org');
    }
  } finally {
    restore();
  }
});

test('attendance API wrappers propagate 403 and 409 ApiError cleanly', async () => {
  const restore403 = mockFetch(async () =>
    jsonResponse(403, { detail: "Missing organizer permission 'SCAN_TICKETS' for this event." })
  );
  try {
    await assert.rejects(
      () => checkInTicket('jwt-org', 'evt-1', 'v1.tkt-1.evt-1.sig12345'),
      (err) => err instanceof ApiError && err.status === 403
    );
  } finally {
    restore403();
  }

  const restore409 = mockFetch(async () =>
    jsonResponse(409, { detail: 'Check-in is only allowed for published events.' })
  );
  try {
    await assert.rejects(
      () => checkInTicket('jwt-org', 'evt-1', 'v1.tkt-1.evt-1.sig12345'),
      (err) => err instanceof ApiError && err.status === 409
    );
  } finally {
    restore409();
  }
});
