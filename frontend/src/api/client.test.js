import test from 'node:test';
import assert from 'node:assert/strict';

import { ApiError, apiDelete, apiPatch, apiPut, buildApiUrl, getApiBaseUrl } from './client.js';
import {
  getMe,
  getMyManagedClubs,
  getMyOrganizerAssignments,
  login,
  register,
  searchUsersByEmail,
} from './auth.js';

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

test('default API base URL and /api/v1 path builder', () => {
  assert.equal(getApiBaseUrl(), 'http://127.0.0.1:8000');
  assert.equal(buildApiUrl('/auth/login'), 'http://127.0.0.1:8000/api/v1/auth/login');
  assert.equal(buildApiUrl('clubs/me'), 'http://127.0.0.1:8000/api/v1/clubs/me');
});

test('login sends JSON credentials and returns token response', async () => {
  let captured;
  const restore = mockFetch(async (url, opts) => {
    captured = { url, opts };
    return jsonResponse(200, { access_token: 'jwt-abc', token_type: 'bearer' });
  });

  try {
    const res = await login('aya@estin.dz', 'Secret123!');
    assert.equal(captured.url, 'http://127.0.0.1:8000/api/v1/auth/login');
    assert.equal(captured.opts.method, 'POST');
    assert.equal(captured.opts.headers['Content-Type'], 'application/json');
    assert.equal(captured.opts.headers.Authorization, undefined);
    assert.deepEqual(JSON.parse(captured.opts.body), {
      email: 'aya@estin.dz',
      password: 'Secret123!',
    });
    assert.deepEqual(res, { access_token: 'jwt-abc', token_type: 'bearer' });
  } finally {
    restore();
  }
});

test('register omits blank student_id and returns user object without auto-login', async () => {
  let captured;
  const restore = mockFetch(async (url, opts) => {
    captured = { url, opts };
    return jsonResponse(201, { id: 'user-1', email: 'new@estin.dz', full_name: 'New User' });
  });

  try {
    const res = await register('new@estin.dz', 'Password123!', 'New User', '   ');
    assert.equal(captured.url, 'http://127.0.0.1:8000/api/v1/auth/register');
    assert.deepEqual(JSON.parse(captured.opts.body), {
      email: 'new@estin.dz',
      password: 'Password123!',
      full_name: 'New User',
    });
    assert.equal(res.access_token, undefined);
    assert.equal(res.id, 'user-1');
  } finally {
    restore();
  }
});

test('authenticated endpoints attach Bearer token and hit exact paths', async () => {
  const calls = [];
  const restore = mockFetch(async (url, opts) => {
    calls.push({ url, opts });
    return jsonResponse(200, []);
  });

  try {
    await getMe('tok-1');
    await getMyManagedClubs('tok-1');
    await getMyOrganizerAssignments('tok-1');
    await searchUsersByEmail('tok-1', 'mgr@estin.dz');

    assert.deepEqual(
      calls.map((c) => c.url),
      [
        'http://127.0.0.1:8000/api/v1/auth/me',
        'http://127.0.0.1:8000/api/v1/clubs/me',
        'http://127.0.0.1:8000/api/v1/organizers/me',
        'http://127.0.0.1:8000/api/v1/users/search?email=mgr%40estin.dz',
      ]
    );
    for (const c of calls) {
      assert.equal(c.opts.method, 'GET');
      assert.equal(c.opts.headers.Authorization, 'Bearer tok-1');
    }
  } finally {
    restore();
  }
});

test('normalizes 401, 403, 409, and 422 API errors', async () => {
  const cases = [
    { status: 401, payload: { detail: 'Could not validate credentials.' }, unauthorized: true, msg: 'Could not validate credentials.' },
    { status: 403, payload: { detail: 'Insufficient permissions.' }, unauthorized: false, msg: 'Insufficient permissions.' },
    { status: 409, payload: { detail: 'Email is already registered.' }, unauthorized: false, msg: 'Email is already registered.' },
    {
      status: 422,
      payload: { detail: [{ loc: ['body', 'email'], msg: 'value is not a valid email address' }] },
      unauthorized: false,
      msg: 'email: value is not a valid email address',
    },
  ];

  for (const tc of cases) {
    const restore = mockFetch(async () => jsonResponse(tc.status, tc.payload));
    try {
      await assert.rejects(
        () => getMe('bad-token'),
        (err) => {
          assert.ok(err instanceof ApiError);
          assert.equal(err.status, tc.status);
          assert.equal(err.isUnauthorized, tc.unauthorized);
          assert.equal(err.isNetworkError, false);
          assert.equal(err.message, tc.msg);
          return true;
        }
      );
    } finally {
      restore();
    }
  }
});

test('handles network failures cleanly', async () => {
  const restore = mockFetch(async () => {
    throw new TypeError('Failed to fetch');
  });

  try {
    await assert.rejects(
      () => getMe('tok-1'),
      (err) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.status, 0);
        assert.equal(err.isUnauthorized, false);
        assert.equal(err.isNetworkError, true);
        return true;
      }
    );
  } finally {
    restore();
  }
});

test('apiDelete sends DELETE with Bearer token and handles 204 No Content', async () => {
  let captured;
  const restore = mockFetch(async (url, opts) => {
    captured = { url, opts };
    return {
      ok: true,
      status: 204,
      headers: { get: () => null },
    };
  });

  try {
    const res = await apiDelete('/teams/t-1/members/m-1', { token: 'tok-del' });
    assert.equal(res, null);
    assert.equal(captured.url, 'http://127.0.0.1:8000/api/v1/teams/t-1/members/m-1');
    assert.equal(captured.opts.method, 'DELETE');
    assert.equal(captured.opts.headers.Authorization, 'Bearer tok-del');
  } finally {
    restore();
  }
});

test('apiPut sends JSON body with Bearer token and handles 200 and 204 responses', async () => {
  let captured;
  const restore200 = mockFetch(async (url, opts) => {
    captured = { url, opts };
    return jsonResponse(200, { id: 'form-1', title: 'Updated Form' });
  });

  try {
    const res = await apiPut(
      '/events/evt-1/forms/form-1',
      { title: 'Updated Form', is_active: true },
      { token: 'tok-put' }
    );
    assert.equal(captured.url, 'http://127.0.0.1:8000/api/v1/events/evt-1/forms/form-1');
    assert.equal(captured.opts.method, 'PUT');
    assert.equal(captured.opts.headers['Content-Type'], 'application/json');
    assert.equal(captured.opts.headers.Authorization, 'Bearer tok-put');
    assert.deepEqual(JSON.parse(captured.opts.body), {
      title: 'Updated Form',
      is_active: true,
    });
    assert.deepEqual(res, { id: 'form-1', title: 'Updated Form' });
  } finally {
    restore200();
  }

  const restore204 = mockFetch(async () => ({
    ok: true,
    status: 204,
    headers: { get: () => null },
  }));
  try {
    const res = await apiPut('/events/evt-1/forms/form-1', { title: 'No Content' }, { token: 'tok-put' });
    assert.equal(res, null);
  } finally {
    restore204();
  }
});

test('apiPatch sends JSON body with Bearer token and handles 200, 204, and errors', async () => {
  let captured;
  const restore200 = mockFetch(async (url, opts) => {
    captured = { url, opts };
    return jsonResponse(200, { id: 'club-1', status: 'SUSPENDED' });
  });

  try {
    const res = await apiPatch(
      '/clubs/club-1/status',
      { status: 'SUSPENDED' },
      { token: 'tok-patch' }
    );
    assert.equal(captured.url, 'http://127.0.0.1:8000/api/v1/clubs/club-1/status');
    assert.equal(captured.opts.method, 'PATCH');
    assert.equal(captured.opts.headers['Content-Type'], 'application/json');
    assert.equal(captured.opts.headers.Authorization, 'Bearer tok-patch');
    assert.deepEqual(JSON.parse(captured.opts.body), { status: 'SUSPENDED' });
    assert.deepEqual(res, { id: 'club-1', status: 'SUSPENDED' });
  } finally {
    restore200();
  }

  const restore204 = mockFetch(async () => ({
    ok: true,
    status: 204,
    headers: { get: () => null },
  }));
  try {
    const res = await apiPatch('/clubs/club-1', { name: 'Renamed' }, { token: 'tok-patch' });
    assert.equal(res, null);
  } finally {
    restore204();
  }

  const restoreErr = mockFetch(async () =>
    jsonResponse(403, { detail: 'Administrator privileges required.' })
  );
  try {
    await assert.rejects(
      () => apiPatch('/clubs/club-1/status', { status: 'ACTIVE' }, { token: 'tok-user' }),
      (err) => err instanceof ApiError && err.status === 403 && err.message === 'Administrator privileges required.'
    );
  } finally {
    restoreErr();
  }
});
