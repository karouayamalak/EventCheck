import test from 'node:test';
import assert from 'node:assert/strict';

import {
  canAccessClubManagement,
  canManageClubAdministration,
  CLUB_STATUS_VALUES,
  normalizeClubSlug,
  validateClubCreatePayload,
  validateClubUpdatePayload,
} from './clubManagementHelpers.js';

test('club management permission helpers separate admin actions from manager access', () => {
  assert.deepEqual(CLUB_STATUS_VALUES, ['ACTIVE', 'PENDING', 'SUSPENDED']);

  assert.equal(canAccessClubManagement({ isUniversityAdmin: true }), true);
  assert.equal(canAccessClubManagement({ isClubManager: true }), true);
  assert.equal(canAccessClubManagement({ isUniversityAdmin: false, isClubManager: false }), false);

  assert.equal(canManageClubAdministration({ isUniversityAdmin: true }), true);
  assert.equal(canManageClubAdministration({ isUniversityAdmin: false, isClubManager: true }), false);
});

test('normalizeClubSlug generates lowercase hyphenated URL-safe slugs', () => {
  assert.equal(normalizeClubSlug('  AI & Robotics Club!  '), 'ai-robotics-club');
  assert.equal(normalizeClubSlug('ByteCraft_2026'), 'bytecraft-2026');
  assert.equal(normalizeClubSlug('---'), '');
});

test('validateClubCreatePayload validates fields and normalizes optional logo_url', () => {
  const valid = validateClubCreatePayload({
    name: '  Robotics Club  ',
    slug: 'robotics-club',
    description: '  Student robotics & embedded systems club.  ',
    logoUrl: '   ',
    status: 'PENDING',
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.payload, {
    name: 'Robotics Club',
    slug: 'robotics-club',
    description: 'Student robotics & embedded systems club.',
    logo_url: null,
    status: 'PENDING',
  });

  const invalid = validateClubCreatePayload({
    name: 'A',
    slug: 'Bad Slug!',
    description: 'Hi',
    status: 'ARCHIVED',
  });
  assert.equal(invalid.valid, false);
  assert.equal(invalid.errors.length, 4);
});

test('validateClubUpdatePayload validates profile fields and preserves null logo_url', () => {
  const ok = validateClubUpdatePayload({
    name: 'Updated Name',
    description: 'Updated club description text.',
    logoUrl: 'https://example.com/logo.png',
  });
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.payload, {
    name: 'Updated Name',
    description: 'Updated club description text.',
    logo_url: 'https://example.com/logo.png',
  });

  const bad = validateClubUpdatePayload({ name: ' ', description: 'no' });
  assert.equal(bad.valid, false);
  assert.equal(bad.errors.length, 2);
});
