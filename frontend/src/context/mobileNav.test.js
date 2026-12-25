import test from 'node:test';
import assert from 'node:assert/strict';

import { getMobileBottomNavItems, isBottomNavItemActive } from './mobileNav.js';

test('getMobileBottomNavItems returns guest navigation when logged out', () => {
  const items = getMobileBottomNavItems({ isAuthenticated: false });
  assert.deepEqual(
    items.map((i) => i.href),
    ['#top', '#section-schedule', '#section-partners', '#login']
  );
  assert.equal(items.length, 4);
});

test('getMobileBottomNavItems returns participant navigation with active ticket badge', () => {
  const items = getMobileBottomNavItems({
    isAuthenticated: true,
    activeTicketsCount: 2,
  });
  assert.deepEqual(
    items.map((i) => i.href),
    ['#top', '#section-schedule', '#passes', '#account']
  );
  assert.deepEqual(
    items.map((i) => i.label),
    ['Home', 'Events', 'QR Codes', 'Profile']
  );
  assert.equal(items[2].badge, 2);
});

test('getMobileBottomNavItems returns organizer navigation matching exact permissions', () => {
  const scannerAndAtt = getMobileBottomNavItems({
    isAuthenticated: true,
    organizerAssignments: [{ is_active: true, permissions: ['SCAN_TICKETS', 'VIEW_ATTENDANCE'] }],
  });
  assert.deepEqual(
    scannerAndAtt.map((i) => i.href),
    ['#top', '#scanner', '#attendance', '#account']
  );

  const responseOnly = getMobileBottomNavItems({
    isAuthenticated: true,
    organizerAssignments: [{ is_active: true, permissions: ['VIEW_FORM_RESPONSES'] }],
  });
  assert.deepEqual(
    responseOnly.map((i) => i.href),
    ['#top', '#form-responses', '#passes', '#account']
  );
});

test('getMobileBottomNavItems returns manager and admin navigation using real routes only', () => {
  const manager = getMobileBottomNavItems({
    isAuthenticated: true,
    isClubManager: true,
  });
  assert.deepEqual(
    manager.map((i) => i.href),
    ['#top', '#applications', '#forms', '#account']
  );

  const admin = getMobileBottomNavItems({
    isAuthenticated: true,
    isUniversityAdmin: true,
  });
  assert.deepEqual(
    admin.map((i) => i.href),
    ['#top', '#applications', '#forms', '#account']
  );
});

test('isBottomNavItemActive highlights matching views and groups forms/responses', () => {
  assert.equal(isBottomNavItemActive({ id: 'home', view: 'landing' }, 'landing'), true);
  assert.equal(isBottomNavItemActive({ id: 'clubs', view: 'clubs' }, 'club'), true);
  assert.equal(isBottomNavItemActive({ id: 'forms', view: 'forms' }, 'form-responses'), true);
  assert.equal(isBottomNavItemActive({ id: 'passes', view: 'passes' }, 'account'), false);
});
