import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isValidOptionalHttpUrl,
  reorderItems,
  sortLeadershipMembers,
  validateEventLocationsPayload,
  validateLeadershipPayload,
  validateWebsiteDraftPayload,
} from './clubPlatformHelpers.js';

test('isValidOptionalHttpUrl allows empty and HTTP/HTTPS only', () => {
  assert.equal(isValidOptionalHttpUrl(''), true);
  assert.equal(isValidOptionalHttpUrl('https://example.com/pic.png'), true);
  assert.equal(isValidOptionalHttpUrl('http://localhost:8000/a.png'), true);
  assert.equal(isValidOptionalHttpUrl('javascript:alert(1)'), false);
  assert.equal(isValidOptionalHttpUrl('ftp://example.com/a'), false);
  assert.equal(isValidOptionalHttpUrl('not a url'), false);
});

test('reorderItems moves elements immutably and reassigns display_order', () => {
  const original = [
    { id: 'a', display_order: 0 },
    { id: 'b', display_order: 1 },
    { id: 'c', display_order: 2 },
  ];
  const moved = reorderItems(original, 2, 0);
  assert.deepEqual(moved.map((i) => i.id), ['c', 'a', 'b']);
  assert.deepEqual(moved.map((i) => i.display_order), [0, 1, 2]);
  assert.deepEqual(original.map((i) => i.id), ['a', 'b', 'c']);
});

test('validateWebsiteDraftPayload validates template, URLs, and sections', () => {
  const ok = validateWebsiteDraftPayload({
    templateKey: 'ldc',
    coverImageUrl: 'https://example.com/cover.png',
    contactEmail: 'club@estin.dz',
    socialLinks: { instagram: 'https://instagram.com/club', github: '  ' },
    sections: [{ id: 's1', type: 'ABOUT', title: 'About', body: 'Hello', visible: true }],
  });
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.payload.social_links, { instagram: 'https://instagram.com/club' });

  const bad = validateWebsiteDraftPayload({
    templateKey: 'invalid-tpl',
    coverImageUrl: 'javascript:alert(1)',
    socialLinks: { x: 'ftp://bad' },
    sections: [{ id: 's1', title: '  ', image_url: 'bad-url' }],
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 4);
});

test('validateLeadershipPayload and sortLeadershipMembers enforce tier ordering', () => {
  const ok = validateLeadershipPayload({
    fullName: 'Alice',
    roleTitle: 'President',
    roleTier: 'PRESIDENT',
    photoUrl: 'https://example.com/a.png',
  });
  assert.equal(ok.valid, true);

  const bad = validateLeadershipPayload({
    fullName: 'A',
    roleTitle: '',
    roleTier: 'KING',
    photoUrl: 'javascript:void(0)',
  });
  assert.equal(bad.valid, false);
  assert.equal(bad.errors.length, 4);

  const sorted = sortLeadershipMembers([
    { full_name: 'Zed', role_tier: 'BOARD', display_order: 0 },
    { full_name: 'Bob', role_tier: 'MANAGER', display_order: 2 },
    { full_name: 'Ann', role_tier: 'PRESIDENT', display_order: 5 },
  ]);
  assert.deepEqual(sorted.map((m) => m.full_name), ['Ann', 'Bob', 'Zed']);
});

test('validateEventLocationsPayload handles multiple ordered physical and online locations', () => {
  const ok = validateEventLocationsPayload([
    { name: 'Main Hall', address: 'Campus', map_url: 'https://maps.google.com/?q=ESTIN', latitude: '36.66', longitude: '4.91' },
    { name: 'Online Stream', map_url: 'https://meet.example.com/room' },
  ]);
  assert.equal(ok.valid, true);
  assert.equal(ok.locations.length, 2);
  assert.equal(ok.locations[0].display_order, 0);
  assert.equal(ok.locations[1].display_order, 1);

  const bad = validateEventLocationsPayload([
    { name: '', map_url: 'javascript:alert(1)', latitude: '120', longitude: '-200' },
  ]);
  assert.equal(bad.valid, false);
  assert.equal(bad.errors.length, 4);
});
