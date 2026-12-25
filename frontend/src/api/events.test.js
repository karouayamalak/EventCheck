import test from 'node:test';
import assert from 'node:assert/strict';

import { ApiError } from './client.js';
import {
  cancelEvent,
  createEvent,
  createEventCategory,
  getEventById,
  listEventCategories,
  listEvents,
  publishEvent,
  updateEvent,
  updateEventCategory,
} from './events.js';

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

test('events API wrappers hit all exact endpoints, methods, auth, query params, and payloads', async () => {
  const calls = [];
  const restore = mockFetch(async (url, opts) => {
    calls.push({ url, opts });
    return jsonResponse(200, { ok: true });
  });

  try {
    await createEvent('tok-e', 'club-1', { title: 'Summit' });
    await listEvents('tok-e', {
      clubId: 'club-1',
      status: 'DRAFT',
      registrationType: 'TEAM',
    });
    await listEvents();
    await getEventById('evt-1', { token: 'tok-e' });
    await updateEvent('tok-e', 'evt-1', { title: 'Summit v2' });
    await publishEvent('tok-e', 'evt-1', { openRegistration: false });
    await cancelEvent('tok-e', 'evt-1');
    await listEventCategories('evt-1', { token: 'tok-e' });
    await createEventCategory('tok-e', 'evt-1', { name: 'VIP', quota: 20, is_active: true });
    await updateEventCategory('tok-e', 'evt-1', 'cat-1', { quota: 30 });

    assert.deepEqual(
      calls.map((c) => `${c.opts.method} ${c.url}`),
      [
        'POST http://127.0.0.1:8000/api/v1/clubs/club-1/events',
        'GET http://127.0.0.1:8000/api/v1/events?club_id=club-1&status=DRAFT&registration_type=TEAM',
        'GET http://127.0.0.1:8000/api/v1/events',
        'GET http://127.0.0.1:8000/api/v1/events/evt-1',
        'PATCH http://127.0.0.1:8000/api/v1/events/evt-1',
        'POST http://127.0.0.1:8000/api/v1/events/evt-1/publish',
        'POST http://127.0.0.1:8000/api/v1/events/evt-1/cancel',
        'GET http://127.0.0.1:8000/api/v1/events/evt-1/categories',
        'POST http://127.0.0.1:8000/api/v1/events/evt-1/categories',
        'PATCH http://127.0.0.1:8000/api/v1/events/evt-1/categories/cat-1',
      ]
    );
    assert.equal(calls[2].opts.headers.Authorization, undefined);
    assert.deepEqual(JSON.parse(calls[5].opts.body), { open_registration: false });
    assert.deepEqual(JSON.parse(calls[8].opts.body), { name: 'VIP', quota: 20, is_active: true });
  } finally {
    restore();
  }
});

test('events API wrappers propagate 409 conflict ApiError cleanly', async () => {
  const restore = mockFetch(async () =>
    jsonResponse(409, { detail: 'Only DRAFT events can be published.' })
  );
  try {
    await assert.rejects(
      () => publishEvent('tok-e', 'evt-1'),
      (err) => err instanceof ApiError && err.status === 409
    );
  } finally {
    restore();
  }
});
