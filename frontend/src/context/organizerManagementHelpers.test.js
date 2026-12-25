import test from 'node:test';
import assert from 'node:assert/strict';

import {
  canAccessOrganizerPage,
  canManageOrganizers,
  getPermissionMeta,
  normalizeOrganizerPermissions,
  ORGANIZER_PERMISSION_CODES,
  validateOrganizerAssignPayload,
  validateOrganizerPermissionsPayload,
  validateUserSearchQuery,
} from './organizerManagementHelpers.js';

test('ORGANIZER_PERMISSION_CODES matches all 5 backend PermissionCode values', () => {
  assert.deepEqual(ORGANIZER_PERMISSION_CODES, [
    'SCAN_TICKETS',
    'VIEW_PARTICIPANTS',
    'VIEW_FORM_RESPONSES',
    'VIEW_ATTENDANCE',
    'EXPORT_PARTICIPANTS',
  ]);
  assert.equal(getPermissionMeta('SCAN_TICKETS').label, 'Scan Tickets');
  assert.ok(getPermissionMeta('VIEW_FORM_RESPONSES').description.length > 0);
});

test('role-based access separates management from organizer read-only view', () => {
  const orgOnly = [{ id: 'a-1', is_active: true, permissions: ['SCAN_TICKETS'] }];

  assert.equal(canManageOrganizers({ isUniversityAdmin: true }), true);
  assert.equal(canManageOrganizers({ isClubManager: true }), true);
  assert.equal(canManageOrganizers({ isUniversityAdmin: false, isClubManager: false }), false);

  assert.equal(canAccessOrganizerPage({ isUniversityAdmin: true }), true);
  assert.equal(canAccessOrganizerPage({ isClubManager: true }), true);
  assert.equal(canAccessOrganizerPage({ organizerAssignments: orgOnly }), true);
  assert.equal(canAccessOrganizerPage({ organizerAssignments: [] }), false);
});

test('normalizeOrganizerPermissions deduplicates and filters invalid codes', () => {
  assert.deepEqual(
    normalizeOrganizerPermissions([
      'SCAN_TICKETS',
      'INVALID_CODE',
      'SCAN_TICKETS',
      'VIEW_ATTENDANCE',
    ]),
    ['SCAN_TICKETS', 'VIEW_ATTENDANCE']
  );
});

test('validateOrganizerAssignPayload and validateOrganizerPermissionsPayload reject empty sets', () => {
  const missingBoth = validateOrganizerAssignPayload({ userId: '', permissions: [] });
  assert.equal(missingBoth.valid, false);
  assert.equal(missingBoth.errors.length, 2);

  const validAssign = validateOrganizerAssignPayload({
    userId: 'user-1',
    permissions: ['SCAN_TICKETS', 'SCAN_TICKETS', 'VIEW_ATTENDANCE'],
  });
  assert.equal(validAssign.valid, true);
  assert.deepEqual(validAssign.payload, {
    userId: 'user-1',
    permissions: ['SCAN_TICKETS', 'VIEW_ATTENDANCE'],
  });

  const emptyUpdate = validateOrganizerPermissionsPayload(['BOGUS']);
  assert.equal(emptyUpdate.valid, false);
  assert.equal(emptyUpdate.errors.length, 1);

  const validUpdate = validateOrganizerPermissionsPayload(['VIEW_FORM_RESPONSES']);
  assert.equal(validUpdate.valid, true);
  assert.deepEqual(validUpdate.permissions, ['VIEW_FORM_RESPONSES']);
});

test('validateUserSearchQuery enforces backend min_length=3 rule', () => {
  assert.equal(validateUserSearchQuery('  ab ').valid, false);
  assert.deepEqual(validateUserSearchQuery('  mgr@estin.dz  '), {
    valid: true,
    query: 'mgr@estin.dz',
    error: null,
  });
});
