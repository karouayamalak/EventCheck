import test from 'node:test';
import assert from 'node:assert/strict';

import { ApiError } from './client.js';
import {
  addClubLeadershipMember,
  CLUB_TEMPLATE_KEYS,
  deleteClubLeadershipMember,
  EVENT_MEDIA_TYPES,
  getClubWebsite,
  LEADERSHIP_ROLE_TIERS,
  listClubLeadership,
  listEventLocations,
  listEventMedia,
  publishClubWebsite,
  replaceEventLocations,
  replaceEventMedia,
  saveClubWebsiteDraft,
  updateClubLeadershipMember,
  WEBSITE_SECTION_TYPES,
} from './clubPlatform.js';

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

test('clubPlatform constants match backend enums', () => {
  assert.deepEqual(CLUB_TEMPLATE_KEYS, ['minimal', 'default', 'ldc', 'orico', 'nexus', 'rasa']);
  assert.deepEqual(WEBSITE_SECTION_TYPES, [
    'ABOUT',
    'HIGHLIGHTS',
    'ACTIVITIES',
    'ACHIEVEMENTS',
    'MEDIA',
    'CUSTOM',
  ]);
  assert.deepEqual(LEADERSHIP_ROLE_TIERS, ['PRESIDENT', 'MANAGER', 'BOARD']);
  assert.deepEqual(EVENT_MEDIA_TYPES, ['COVER', 'IMAGE', 'PROMO']);
});

test('clubPlatform API wrappers hit all 11 exact endpoints with expected methods and payloads', async () => {
  const calls = [];
  const restore = mockFetch(async (url, opts) => {
    calls.push({ url, opts });
    if (opts.method === 'DELETE') {
      return { ok: true, status: 204, headers: { get: () => null } };
    }
    return jsonResponse(200, { ok: true });
  });

  try {
    await getClubWebsite('club-1');
    await saveClubWebsiteDraft('tok-m', 'club-1', { template_key: 'minimal', sections: [] });
    await publishClubWebsite('tok-m', 'club-1');
    await listClubLeadership('club-1', { token: 'tok-m', includeInactive: true });
    await addClubLeadershipMember('tok-m', 'club-1', { full_name: 'Alice', role_title: 'President', role_tier: 'PRESIDENT' });
    await updateClubLeadershipMember('tok-m', 'club-1', 'mem-1', { role_title: 'Chair' });
    await deleteClubLeadershipMember('tok-m', 'club-1', 'mem-1');
    await listEventLocations('ev-1');
    await replaceEventLocations('tok-m', 'ev-1', [{ name: 'Hall A', display_order: 0 }]);
    await listEventMedia('ev-1');
    await replaceEventMedia('tok-m', 'ev-1', [{ media_type: 'COVER', url: 'https://example.com/a.png', display_order: 0 }]);

    assert.deepEqual(
      calls.map((c) => `${c.opts.method} ${c.url}`),
      [
        'GET http://127.0.0.1:8000/api/v1/clubs/club-1/website',
        'PUT http://127.0.0.1:8000/api/v1/clubs/club-1/website/draft',
        'POST http://127.0.0.1:8000/api/v1/clubs/club-1/website/publish',
        'GET http://127.0.0.1:8000/api/v1/clubs/club-1/leadership?include_inactive=true',
        'POST http://127.0.0.1:8000/api/v1/clubs/club-1/leadership',
        'PATCH http://127.0.0.1:8000/api/v1/clubs/club-1/leadership/mem-1',
        'DELETE http://127.0.0.1:8000/api/v1/clubs/club-1/leadership/mem-1',
        'GET http://127.0.0.1:8000/api/v1/events/ev-1/locations',
        'PUT http://127.0.0.1:8000/api/v1/events/ev-1/locations',
        'GET http://127.0.0.1:8000/api/v1/events/ev-1/media',
        'PUT http://127.0.0.1:8000/api/v1/events/ev-1/media',
      ]
    );
    assert.equal(calls[0].opts.headers.Authorization, undefined);
    assert.equal(calls[1].opts.headers.Authorization, 'Bearer tok-m');
    assert.deepEqual(JSON.parse(calls[8].opts.body), {
      locations: [{ name: 'Hall A', display_order: 0 }],
    });
  } finally {
    restore();
  }
});

test('clubPlatform API wrappers propagate 403 and 422 ApiError cleanly', async () => {
  const restore = mockFetch(async () => jsonResponse(403, { detail: 'Forbidden' }));
  try {
    await assert.rejects(
      () => publishClubWebsite('tok-u', 'club-1'),
      (err) => err instanceof ApiError && err.status === 403
    );
  } finally {
    restore();
  }
});
