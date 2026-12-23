import test from 'node:test';
import assert from 'node:assert/strict';

import { ApiError } from './client.js';
import {
  cancelTicket,
  canCancelTicket,
  getTicket,
  listMyTickets,
  reserveTicket,
} from './tickets.js';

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

test('ticket API wrappers hit exact /api/v1 endpoints with Bearer token and payloads', async () => {
  const calls = [];
  const restore = mockFetch(async (url, opts) => {
    calls.push({ url, opts });
    return jsonResponse(200, {});
  });

  try {
    await reserveTicket('jwt-1', 'evt-1', 'cat-1');
    await listMyTickets('jwt-1');
    await getTicket('jwt-1', 'tkt-1');
    await cancelTicket('jwt-1', 'tkt-1');

    assert.deepEqual(
      calls.map((c) => ({ url: c.url, method: c.opts.method })),
      [
        { url: 'http://127.0.0.1:8000/api/v1/events/evt-1/tickets', method: 'POST' },
        { url: 'http://127.0.0.1:8000/api/v1/tickets/me', method: 'GET' },
        { url: 'http://127.0.0.1:8000/api/v1/tickets/tkt-1', method: 'GET' },
        { url: 'http://127.0.0.1:8000/api/v1/tickets/tkt-1/cancel', method: 'POST' },
      ]
    );
    assert.deepEqual(JSON.parse(calls[0].opts.body), { category_id: 'cat-1' });
    assert.equal(calls[3].opts.body, undefined);
    for (const c of calls) {
      assert.equal(c.opts.headers.Authorization, 'Bearer jwt-1');
    }
  } finally {
    restore();
  }
});

test('ticket API wrappers propagate 401 and 409 ApiError cleanly', async () => {
  const restore401 = mockFetch(async () =>
    jsonResponse(401, { detail: 'Could not validate credentials.' })
  );
  try {
    await assert.rejects(
      () => listMyTickets('bad-jwt'),
      (err) => err instanceof ApiError && err.isUnauthorized === true
    );
  } finally {
    restore401();
  }

  const restore409 = mockFetch(async () =>
    jsonResponse(409, { detail: 'Event capacity has been reached.' })
  );
  try {
    await assert.rejects(
      () => reserveTicket('jwt-1', 'evt-1', 'cat-1'),
      (err) => err instanceof ApiError && err.status === 409 && /capacity/i.test(err.message)
    );
  } finally {
    restore409();
  }
});

test('canCancelTicket checks VALID status and event starts_at', () => {
  const nowMs = Date.parse('2026-10-10T10:00:00Z');
  assert.equal(
    canCancelTicket({ status: 'VALID', event: { starts_at: '2026-10-11T10:00:00Z' } }, nowMs),
    true
  );
  assert.equal(
    canCancelTicket({ status: 'VALID', event: { starts_at: '2026-10-09T10:00:00Z' } }, nowMs),
    false
  );
  assert.equal(
    canCancelTicket({ status: 'CANCELLED', event: { starts_at: '2026-10-11T10:00:00Z' } }, nowMs),
    false
  );
  assert.equal(
    canCancelTicket({ status: 'USED', event: { starts_at: '2026-10-11T10:00:00Z' } }, nowMs),
    false
  );
});
