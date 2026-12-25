import test from 'node:test';
import assert from 'node:assert/strict';

import { ApiError } from './client.js';
import {
  assignClubManager,
  createClub,
  deactivateClubManager,
  getClubById,
  listClubManagers,
  listClubs,
  listMyManagedClubs,
  updateClubProfile,
  updateClubStatus,
} from './clubs.js';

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

test('clubs API wrappers hit all exact endpoints, methods, auth, query params, and payloads', async () => {
  const calls = [];
  const restore = mockFetch(async (url, opts) => {
    calls.push({ url, opts });
    return jsonResponse(200, { ok: true });
  });

  try {
    await createClub('tok-c', {
      name: 'AI Club',
      slug: 'ai-club',
      description: 'Campus AI community',
      status: 'ACTIVE',
    });
    await listClubs('tok-c', { status: 'SUSPENDED' });
    await listClubs();
    await listMyManagedClubs('tok-c');
    await getClubById('club-1', { token: 'tok-c' });
    await updateClubProfile('tok-c', 'club-1', { name: 'AI Club Updated' });
    await updateClubStatus('tok-c', 'club-1', 'SUSPENDED');
    await listClubManagers('tok-c', 'club-1');
    await assignClubManager('tok-c', 'club-1', 'user-1');
    await deactivateClubManager('tok-c', 'club-1', 'user-1');

    assert.deepEqual(
      calls.map((c) => `${c.opts.method} ${c.url}`),
      [
        'POST http://127.0.0.1:8000/api/v1/clubs',
        'GET http://127.0.0.1:8000/api/v1/clubs?status=SUSPENDED',
        'GET http://127.0.0.1:8000/api/v1/clubs',
        'GET http://127.0.0.1:8000/api/v1/clubs/me',
        'GET http://127.0.0.1:8000/api/v1/clubs/club-1',
        'PATCH http://127.0.0.1:8000/api/v1/clubs/club-1',
        'PATCH http://127.0.0.1:8000/api/v1/clubs/club-1/status',
        'GET http://127.0.0.1:8000/api/v1/clubs/club-1/managers',
        'POST http://127.0.0.1:8000/api/v1/clubs/club-1/managers',
        'DELETE http://127.0.0.1:8000/api/v1/clubs/club-1/managers/user-1',
      ]
    );
    assert.equal(calls[2].opts.headers.Authorization, undefined);
    assert.equal(calls[0].opts.headers.Authorization, 'Bearer tok-c');
    assert.deepEqual(JSON.parse(calls[6].opts.body), { status: 'SUSPENDED' });
    assert.deepEqual(JSON.parse(calls[8].opts.body), { user_id: 'user-1' });
  } finally {
    restore();
  }
});

test('clubs API wrappers propagate 409 conflict ApiError cleanly', async () => {
  const restore = mockFetch(async () =>
    jsonResponse(409, { detail: 'A club with this name or slug already exists.' })
  );
  try {
    await assert.rejects(
      () => createClub('tok-c', { name: 'Dup', slug: 'dup', description: 'Duplicate club' }),
      (err) => err instanceof ApiError && err.status === 409
    );
  } finally {
    restore();
  }
});
