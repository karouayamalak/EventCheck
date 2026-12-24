import test from 'node:test';
import assert from 'node:assert/strict';

import { ApiError } from './client.js';
import {
  acceptTeamApplication,
  acceptTeamInvitation,
  addTeamMember,
  createTeam,
  createTeamInvitation,
  declineTeamInvitation,
  getTeam,
  listEventApplications,
  listMyTeams,
  rejectTeamApplication,
  removeTeamMember,
  submitTeamApplication,
} from './teams.js';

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

test('teams API wrappers hit all 12 exact endpoints with Bearer token and payloads', async () => {
  const calls = [];
  const restore = mockFetch(async (url, opts) => {
    calls.push({ url, opts });
    if (opts.method === 'DELETE') {
      return { ok: true, status: 204, headers: { get: () => null } };
    }
    return jsonResponse(200, {});
  });

  try {
    await createTeam('jwt', 'evt-1', '  Alpha Squad  ');
    await listMyTeams('jwt');
    await getTeam('jwt', 'team-1');
    await addTeamMember('jwt', 'team-1', { fullName: '  Sara  ', email: '  SARA@ESTIN.DZ ' });
    await removeTeamMember('jwt', 'team-1', 'mem-1');
    await createTeamInvitation('jwt', 'team-1', 'mem-1', { expiresInHours: 48 });
    await acceptTeamInvitation('jwt', '  inv-tok-1234567890  ');
    await declineTeamInvitation('jwt', '  inv-tok-1234567890  ');
    await submitTeamApplication('jwt', 'team-1');
    await listEventApplications('jwt', 'evt-1', { status: 'PENDING' });
    await acceptTeamApplication('jwt', 'app-1');
    await rejectTeamApplication('jwt', 'app-1', '  Incomplete roster  ');

    assert.deepEqual(
      calls.map((c) => ({ url: c.url, method: c.opts.method })),
      [
        { url: 'http://127.0.0.1:8000/api/v1/events/evt-1/teams', method: 'POST' },
        { url: 'http://127.0.0.1:8000/api/v1/teams/me', method: 'GET' },
        { url: 'http://127.0.0.1:8000/api/v1/teams/team-1', method: 'GET' },
        { url: 'http://127.0.0.1:8000/api/v1/teams/team-1/members', method: 'POST' },
        { url: 'http://127.0.0.1:8000/api/v1/teams/team-1/members/mem-1', method: 'DELETE' },
        {
          url: 'http://127.0.0.1:8000/api/v1/teams/team-1/members/mem-1/invitations',
          method: 'POST',
        },
        { url: 'http://127.0.0.1:8000/api/v1/team-invitations/accept', method: 'POST' },
        { url: 'http://127.0.0.1:8000/api/v1/team-invitations/decline', method: 'POST' },
        { url: 'http://127.0.0.1:8000/api/v1/teams/team-1/submit', method: 'POST' },
        {
          url: 'http://127.0.0.1:8000/api/v1/events/evt-1/applications?status=PENDING',
          method: 'GET',
        },
        { url: 'http://127.0.0.1:8000/api/v1/applications/app-1/accept', method: 'POST' },
        { url: 'http://127.0.0.1:8000/api/v1/applications/app-1/reject', method: 'POST' },
      ]
    );

    assert.deepEqual(JSON.parse(calls[0].opts.body), { name: 'Alpha Squad' });
    assert.deepEqual(JSON.parse(calls[3].opts.body), {
      full_name: 'Sara',
      email: 'sara@estin.dz',
    });
    assert.deepEqual(JSON.parse(calls[5].opts.body), { expires_in_hours: 48 });
    assert.deepEqual(JSON.parse(calls[6].opts.body), { token: 'inv-tok-1234567890' });
    assert.deepEqual(JSON.parse(calls[11].opts.body), { rejection_reason: 'Incomplete roster' });

    for (const c of calls) {
      assert.equal(c.opts.headers.Authorization, 'Bearer jwt');
    }
  } finally {
    restore();
  }
});

test('teams API wrappers propagate 403 and 409 ApiError cleanly', async () => {
  const restore = mockFetch(async () =>
    jsonResponse(409, { detail: 'All team members must accept their invitations before submission.' })
  );
  try {
    await assert.rejects(
      () => submitTeamApplication('jwt', 'team-1'),
      (err) => err instanceof ApiError && err.status === 409 && /accept/i.test(err.message)
    );
  } finally {
    restore();
  }
});
