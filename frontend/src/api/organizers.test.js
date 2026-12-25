import test from 'node:test';
import assert from 'node:assert/strict';

import { ApiError } from './client.js';
import {
  assignEventOrganizer,
  listEventOrganizers,
  revokeEventOrganizer,
  updateEventOrganizerPermissions,
} from './organizers.js';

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

test('organizers API wrappers hit all exact endpoints, methods, auth, payloads, and 204', async () => {
  const calls = [];
  const restore = mockFetch(async (url, opts) => {
    calls.push({ url, opts });
    if (opts.method === 'DELETE') {
      return { ok: true, status: 204, headers: { get: () => null } };
    }
    return jsonResponse(opts.method === 'POST' ? 201 : 200, { ok: true });
  });

  try {
    await listEventOrganizers('tok-o', 'evt-1');
    await assignEventOrganizer('tok-o', 'evt-1', {
      userId: 'user-1',
      permissions: ['SCAN_TICKETS', 'VIEW_ATTENDANCE'],
    });
    await updateEventOrganizerPermissions('tok-o', 'evt-1', 'org-1', ['VIEW_FORM_RESPONSES']);
    const revoked = await revokeEventOrganizer('tok-o', 'evt-1', 'org-1');

    assert.equal(revoked, null);
    assert.deepEqual(
      calls.map((c) => `${c.opts.method} ${c.url}`),
      [
        'GET http://127.0.0.1:8000/api/v1/events/evt-1/organizers',
        'POST http://127.0.0.1:8000/api/v1/events/evt-1/organizers',
        'PUT http://127.0.0.1:8000/api/v1/events/evt-1/organizers/org-1/permissions',
        'DELETE http://127.0.0.1:8000/api/v1/events/evt-1/organizers/org-1',
      ]
    );
    assert.deepEqual(JSON.parse(calls[1].opts.body), {
      user_id: 'user-1',
      permissions: ['SCAN_TICKETS', 'VIEW_ATTENDANCE'],
    });
    assert.deepEqual(JSON.parse(calls[2].opts.body), {
      permissions: ['VIEW_FORM_RESPONSES'],
    });
    for (const c of calls) {
      assert.equal(c.opts.headers.Authorization, 'Bearer tok-o');
    }
  } finally {
    restore();
  }
});

test('organizers API wrappers propagate 403 ApiError cleanly', async () => {
  const restore = mockFetch(async () =>
    jsonResponse(403, { detail: 'Insufficient club manager permissions.' })
  );
  try {
    await assert.rejects(
      () => listEventOrganizers('tok-o', 'evt-other'),
      (err) => err instanceof ApiError && err.status === 403
    );
  } finally {
    restore();
  }
});
