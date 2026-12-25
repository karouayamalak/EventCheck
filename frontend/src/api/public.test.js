import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildFallbackClub,
  deriveEventDisplayStatus,
  listPublicClubs,
  listPublicEvents,
  getPublicClub,
  getPublicEvent,
  mapApiEventToClubEvent,
  mapApiEventToScheduleItem,
  mergeClubWithVisualMetadata,
  resolveCanonicalClubVisualSlug,
} from './public.js';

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

test('public API wrappers call exact /api/v1 endpoints without auth header', async () => {
  const calls = [];
  const restore = mockFetch(async (url, opts) => {
    calls.push({ url, opts });
    return jsonResponse(200, []);
  });

  try {
    await listPublicClubs();
    await getPublicClub('club-uuid-1');
    await listPublicEvents();
    await listPublicEvents({ clubId: 'club-uuid-1', registrationType: 'TEAM' });
    await getPublicEvent('event-uuid-1');

    assert.deepEqual(
      calls.map((c) => c.url),
      [
        'http://127.0.0.1:8000/api/v1/clubs',
        'http://127.0.0.1:8000/api/v1/clubs/club-uuid-1',
        'http://127.0.0.1:8000/api/v1/events',
        'http://127.0.0.1:8000/api/v1/events?club_id=club-uuid-1&registration_type=TEAM',
        'http://127.0.0.1:8000/api/v1/events/event-uuid-1',
      ]
    );
    for (const c of calls) {
      assert.equal(c.opts.method, 'GET');
      assert.equal(c.opts.headers.Authorization, undefined);
    }
  } finally {
    restore();
  }
});

test('deriveEventDisplayStatus handles upcoming, past, completed, and cancelled events', () => {
  const nowMs = Date.parse('2026-10-15T12:00:00Z');
  assert.equal(
    deriveEventDisplayStatus({ status: 'PUBLISHED', ends_at: '2026-10-16T12:00:00Z' }, nowMs),
    'upcoming'
  );
  assert.equal(
    deriveEventDisplayStatus({ status: 'PUBLISHED', ends_at: '2026-10-14T12:00:00Z' }, nowMs),
    'past'
  );
  assert.equal(
    deriveEventDisplayStatus({ status: 'COMPLETED', ends_at: '2026-10-20T12:00:00Z' }, nowMs),
    'past'
  );
  assert.equal(
    deriveEventDisplayStatus({ status: 'CANCELLED', ends_at: '2026-10-20T12:00:00Z' }, nowMs),
    'past'
  );
});

test('mapApiEventToClubEvent and mapApiEventToScheduleItem handle limited, unlimited, and missing optional fields', () => {
  const nowMs = Date.parse('2026-10-01T12:00:00Z');
  const limitedEvent = {
    id: 'evt-1',
    club_id: 'club-1',
    title: 'ByteCraft Hackathon',
    description: '48-hour build.',
    venue_name: 'Amphi 1',
    is_outdoor: false,
    starts_at: '2026-11-14T09:00:00Z',
    ends_at: '2026-11-14T18:00:00Z',
    status: 'PUBLISHED',
    registration_type: 'TEAM',
    capacity_type: 'LIMITED',
    capacity: 40,
    reserved_seats: 10,
    registration_status: 'OPEN',
    registration_deadline: null,
    categories: [{ id: 'cat-1', name: 'Standard', is_active: true }],
  };

  const clubEv = mapApiEventToClubEvent(limitedEvent, nowMs);
  assert.equal(clubEv.status, 'upcoming');
  assert.equal(clubEv.seatsTotal, 40);
  assert.equal(clubEv.seatsTaken, 10);
  assert.equal(clubEv.mode, 'TEAM');

  const schedEv = mapApiEventToScheduleItem(limitedEvent, 'bytecraft', nowMs);
  assert.equal(schedEv.clubSlug, 'bytecraft');
  assert.equal(schedEv.tier, 'hackathon');
  assert.equal(schedEv.capacity, 'LIMITED · 30 TEAM SLOTS');

  const unlimitedEvent = {
    id: 'evt-2',
    club_id: 'club-1',
    title: 'Open Talk',
    description: '',
    venue_name: null,
    is_outdoor: true,
    starts_at: '2026-11-20T14:00:00Z',
    ends_at: '2026-11-20T16:00:00Z',
    status: 'PUBLISHED',
    registration_type: 'INDIVIDUAL',
    capacity_type: 'UNLIMITED',
    capacity: null,
    reserved_seats: 0,
  };
  const schedUnlimited = mapApiEventToScheduleItem(unlimitedEvent, 'ldc', nowMs);
  assert.equal(schedUnlimited.capacity, 'UNLIMITED');
  assert.equal(schedUnlimited.outdoor, true);
  assert.match(schedUnlimited.mode, /OUTDOOR/);
});

test('mergeClubWithVisualMetadata preserves known club themes and handles unknown slugs safely', () => {
  const known = mergeClubWithVisualMetadata(
    {
      id: 'uuid-ldc',
      name: 'LDC Live',
      slug: 'ldc',
      description: 'Live description from backend.',
      logo_url: null,
      status: 'ACTIVE',
    },
    []
  );
  assert.equal(known.id, 'uuid-ldc');
  assert.equal(known.name, 'LDC Live');
  assert.equal(known.shortName, 'LDC');
  assert.equal(known.logo, '/assets/clubs/ldc.png');
  assert.equal(known.theme.accent, '#F2CA27');

  const unknown = mergeClubWithVisualMetadata(
    {
      id: 'uuid-q',
      name: 'Quantum AI Society',
      slug: 'quantum-ai',
      description: 'New club.',
      logo_url: null,
      status: 'ACTIVE',
    },
    []
  );
  assert.equal(unknown.slug, 'quantum-ai');
  assert.equal(unknown.theme.accent, '#304FFE');
  assert.equal(unknown.logo, '/assets/eventcheck-logo-dark.png');

  const fallback = buildFallbackClub('missing-slug');
  assert.equal(fallback.isUnknownClub, true);
  assert.deepEqual(fallback.events, []);
});

test('resolveCanonicalClubVisualSlug and mergeClubWithVisualMetadata support verified aliases', () => {
  assert.equal(resolveCanonicalClubVisualSlug('origo'), 'toucan');
  assert.equal(resolveCanonicalClubVisualSlug('ORIGO'), 'toucan');
  assert.equal(resolveCanonicalClubVisualSlug('rasa'), 'flame');
  assert.equal(resolveCanonicalClubVisualSlug('ldc'), 'ldc');
  assert.equal(resolveCanonicalClubVisualSlug('nexus'), 'nexus');
  assert.equal(resolveCanonicalClubVisualSlug('soai'), 'soai');
  assert.equal(resolveCanonicalClubVisualSlug('bytecraft'), 'bytecraft');
  assert.equal(resolveCanonicalClubVisualSlug('custom-club'), 'custom-club');

  const origo = mergeClubWithVisualMetadata(
    {
      id: 'uuid-origo',
      name: 'Origo Club',
      slug: 'origo',
      description: 'Live Origo description.',
      logo_url: null,
      status: 'ACTIVE',
    },
    []
  );
  assert.equal(origo.slug, 'origo');
  assert.equal(origo.shortName, 'ORIGO');
  assert.equal(origo.logo, '/assets/clubs/toucan.png');

  const rasa = mergeClubWithVisualMetadata(
    {
      id: 'uuid-rasa',
      name: 'Rasa Club',
      slug: 'rasa',
      description: 'Live RASA description.',
      logo_url: null,
      status: 'ACTIVE',
    },
    []
  );
  assert.equal(rasa.slug, 'rasa');
  assert.equal(rasa.shortName, 'RASA');
  assert.equal(rasa.logo, '/assets/clubs/flame.png');
});
