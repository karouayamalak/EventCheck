import test from 'node:test';
import assert from 'node:assert/strict';

import {
  canAccessClubManagement,
  canManageClubAdministration,
  CLUB_STATUS_VALUES,
  getLogoPreviewState,
  normalizeClubSlug,
  validateClubCreatePayload,
  validateClubLogoUrl,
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

test('validateClubLogoUrl accepts HTTP/HTTPS and empty values, rejects invalid/unsafe URLs', () => {
  assert.deepEqual(validateClubLogoUrl(''), { valid: true, normalized: null, error: null });
  assert.deepEqual(validateClubLogoUrl('   '), { valid: true, normalized: null, error: null });

  assert.deepEqual(validateClubLogoUrl('https://cdn.example.com/logo.png'), {
    valid: true,
    normalized: 'https://cdn.example.com/logo.png',
    error: null,
  });
  assert.deepEqual(validateClubLogoUrl('http://localhost:8000/static/club.png'), {
    valid: true,
    normalized: 'http://localhost:8000/static/club.png',
    error: null,
  });

  // Unsupported protocols
  assert.equal(validateClubLogoUrl('javascript:alert(1)').valid, false);
  assert.equal(validateClubLogoUrl('data:image/png;base64,abc').valid, false);
  assert.equal(validateClubLogoUrl('ftp://example.com/logo.png').valid, false);

  // Malformed URL
  assert.equal(validateClubLogoUrl('not a url').valid, false);

  // Length limit > 500
  const tooLong = `https://example.com/${'a'.repeat(490)}.png`;
  assert.equal(validateClubLogoUrl(tooLong).valid, false);

  // Integrated into create/update payloads
  const badCreate = validateClubCreatePayload({
    name: 'Valid Club',
    slug: 'valid-club',
    description: 'Valid club description.',
    logoUrl: 'javascript:alert(1)',
    status: 'ACTIVE',
  });
  assert.equal(badCreate.valid, false);
  assert.ok(badCreate.errors.some((e) => e.includes('http:// or https://')));

  const badUpdate = validateClubUpdatePayload({
    name: 'Valid Club',
    description: 'Valid club description.',
    logoUrl: 'bad-url',
  });
  assert.equal(badUpdate.valid, false);
  assert.ok(badUpdate.errors.some((e) => e.includes('valid HTTP or HTTPS')));
});

test('getLogoPreviewState handles empty, invalid, broken-image fallback, and ready states', () => {
  assert.equal(getLogoPreviewState({ logoUrl: '' }).status, 'empty');
  assert.equal(getLogoPreviewState({ logoUrl: 'javascript:void(0)' }).status, 'invalid');
  assert.deepEqual(
    getLogoPreviewState({ logoUrl: 'https://example.com/missing.png', loadFailed: true }),
    {
      status: 'error',
      url: 'https://example.com/missing.png',
      message: 'Preview unavailable — image could not be loaded from this URL.',
    }
  );
  assert.deepEqual(
    getLogoPreviewState({ logoUrl: 'https://example.com/logo.png', loadFailed: false }),
    {
      status: 'ready',
      url: 'https://example.com/logo.png',
      message: null,
    }
  );
});
