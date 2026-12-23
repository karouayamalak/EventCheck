import test from 'node:test';
import assert from 'node:assert/strict';

import { ApiError } from '../api/client.js';
import { loadPublicCatalog, resolveClubFromCatalog } from './publicCatalogLoader.js';

test('loadPublicCatalog prefers live backend clubs and events when returned', async () => {
  const res = await loadPublicCatalog({
    nowMs: Date.parse('2026-10-01T00:00:00Z'),
    listPublicClubs: async () => [
      {
        id: 'c-ldc',
        name: 'LDC Live',
        slug: 'ldc',
        description: 'Live LDC.',
        logo_url: null,
        status: 'ACTIVE',
      },
    ],
    listPublicEvents: async () => [
      {
        id: 'e-1',
        club_id: 'c-ldc',
        title: 'Live Coastal Trip',
        description: 'Live desc',
        venue_name: 'Gate 1',
        is_outdoor: true,
        starts_at: '2026-10-20T09:00:00Z',
        ends_at: '2026-10-20T17:00:00Z',
        status: 'PUBLISHED',
        registration_type: 'INDIVIDUAL',
        capacity_type: 'LIMITED',
        capacity: 50,
        reserved_seats: 5,
      },
    ],
  });

  assert.equal(res.status, 'ready');
  assert.equal(res.isFallbackClubs, false);
  assert.equal(res.isFallbackEvents, false);
  assert.equal(res.error, null);
  assert.equal(res.clubs.length, 1);
  assert.equal(res.clubs[0].name, 'LDC Live');
  assert.equal(res.clubs[0].events.length, 1);
  assert.equal(res.scheduleEvents.length, 1);
  assert.equal(res.scheduleEvents[0].clubSlug, 'ldc');
});

test('loadPublicCatalog falls back to static showcase only when API returns empty arrays', async () => {
  const res = await loadPublicCatalog({
    listPublicClubs: async () => [],
    listPublicEvents: async () => [],
  });

  assert.equal(res.status, 'ready');
  assert.equal(res.isFallbackClubs, true);
  assert.equal(res.isFallbackEvents, true);
  assert.ok(res.clubs.length > 0);
  assert.ok(res.scheduleEvents.length > 0);
});

test('loadPublicCatalog surfaces error without silent fallback on API failure', async () => {
  const res = await loadPublicCatalog({
    listPublicClubs: async () => {
      throw new ApiError('Network error: unable to reach the EventCheck API.', {
        status: 0,
        isNetworkError: true,
      });
    },
    listPublicEvents: async () => [],
  });

  assert.equal(res.status, 'error');
  assert.equal(res.isFallbackClubs, false);
  assert.equal(res.isFallbackEvents, false);
  assert.deepEqual(res.clubs, []);
  assert.deepEqual(res.scheduleEvents, []);
  assert.match(res.error, /Network error/);
});

test('resolveClubFromCatalog resolves aliases and returns safe fallback for unknown slug', () => {
  const clubs = [{ slug: 'toucan', name: 'Origo Club', events: [] }];
  assert.equal(resolveClubFromCatalog(clubs, 'origo').name, 'Origo Club');

  const unknown = resolveClubFromCatalog(clubs, 'non-existent-club');
  assert.equal(unknown.isUnknownClub, true);
  assert.equal(unknown.slug, 'non-existent-club');
  assert.deepEqual(unknown.events, []);
});
