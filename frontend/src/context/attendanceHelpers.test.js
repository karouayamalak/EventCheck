import test from 'node:test';
import assert from 'node:assert/strict';

import {
  canAccessAttendance,
  canAccessScanner,
  classifyCheckInOutcome,
  createScanGate,
  formatCameraErrorMessage,
  getAuthorizedEventsForPermission,
  stopCameraSafely,
} from './attendanceHelpers.js';

test('permission separation strictly distinguishes SCAN_TICKETS and VIEW_ATTENDANCE', () => {
  const scanOnly = [{ is_active: true, permissions: ['SCAN_TICKETS'] }];
  const viewOnly = [{ is_active: true, permissions: ['VIEW_ATTENDANCE'] }];
  const inactive = [{ is_active: false, permissions: ['SCAN_TICKETS', 'VIEW_ATTENDANCE'] }];

  assert.equal(canAccessScanner({ organizerAssignments: scanOnly }), true);
  assert.equal(canAccessAttendance({ organizerAssignments: scanOnly }), false);

  assert.equal(canAccessScanner({ organizerAssignments: viewOnly }), false);
  assert.equal(canAccessAttendance({ organizerAssignments: viewOnly }), true);

  assert.equal(canAccessScanner({ organizerAssignments: inactive }), false);
  assert.equal(canAccessAttendance({ organizerAssignments: inactive }), false);
});

test('getAuthorizedEventsForPermission scopes events by admin, club manager, and organizer', () => {
  const publishedEvents = [
    { id: 'e-1', clubId: 'club-a', title: 'Club A Live', backendStatus: 'PUBLISHED', isLiveApi: true },
    { id: 'e-2', clubId: 'club-b', title: 'Club B Live', backendStatus: 'PUBLISHED', isLiveApi: true },
    { id: 'e-fake', clubId: 'club-a', title: 'Showcase', isLiveApi: false },
  ];

  // Admin gets all live published events
  assert.deepEqual(
    getAuthorizedEventsForPermission({
      permissionCode: 'SCAN_TICKETS',
      isUniversityAdmin: true,
      publishedEvents,
    }).map((e) => e.id),
    ['e-1', 'e-2']
  );

  // Club manager gets only managed club events
  assert.deepEqual(
    getAuthorizedEventsForPermission({
      permissionCode: 'VIEW_ATTENDANCE',
      isClubManager: true,
      managedClubs: [{ id: 'club-a' }],
      publishedEvents,
    }).map((e) => e.id),
    ['e-1']
  );

  // Organizer gets only active assignments matching permission, and only PUBLISHED for SCAN_TICKETS
  const assignments = [
    {
      is_active: true,
      permissions: ['SCAN_TICKETS'],
      event: { id: 'e-2', club_id: 'club-b', title: 'Club B Live', status: 'PUBLISHED' },
    },
    {
      is_active: true,
      permissions: ['SCAN_TICKETS', 'VIEW_ATTENDANCE'],
      event: { id: 'e-draft', club_id: 'club-b', title: 'Draft Event', status: 'DRAFT' },
    },
  ];
  assert.deepEqual(
    getAuthorizedEventsForPermission({
      permissionCode: 'SCAN_TICKETS',
      organizerAssignments: assignments,
    }).map((e) => e.id),
    ['e-2']
  );
  assert.deepEqual(
    getAuthorizedEventsForPermission({
      permissionCode: 'VIEW_ATTENDANCE',
      organizerAssignments: assignments,
    }).map((e) => e.id),
    ['e-draft']
  );
});

test('classifyCheckInOutcome handles all scan results without exposing holder_email', () => {
  const accepted = classifyCheckInOutcome({
    scan_result: 'ACCEPTED',
    accepted: true,
    holder_email: 'private@estin.dz',
    checked_in_at: '2026-12-23T12:00:00Z',
  });
  assert.equal(accepted.tone, 'success');
  assert.equal(accepted.detail.includes('private@estin.dz'), false);

  for (const code of [
    'ALREADY_USED',
    'WRONG_EVENT',
    'INVALID_QR',
    'TICKET_CANCELLED',
    'TICKET_EXPIRED',
  ]) {
    const res = classifyCheckInOutcome({ scan_result: code, accepted: false });
    assert.equal(res.scanResult, code);
    assert.ok(res.tone === 'warning' || res.tone === 'error');
  }
});

test('createScanGate prevents concurrent requests and requires fresh QR detection after result', () => {
  const gate = createScanGate();
  assert.equal(gate.begin('v1.t1.e1.sig'), true);
  // Concurrent request blocked
  assert.equal(gate.begin('v1.t2.e1.sig'), false);

  gate.complete();
  // Same token blocked until fresh detection or reset
  assert.equal(gate.begin('v1.t1.e1.sig'), false);
  // Different QR token proceeds
  assert.equal(gate.begin('v1.t2.e1.sig'), true);
  gate.complete();
  // Explicit reset allows re-scanning
  gate.resetForNextScan();
  assert.equal(gate.begin('v1.t1.e1.sig'), true);
});

test('stopCameraSafely and formatCameraErrorMessage handle denial and cleanup safely', async () => {
  let stopped = false;
  let cleared = false;
  await stopCameraSafely({
    isScanning: true,
    stop: async () => {
      stopped = true;
    },
    clear: async () => {
      cleared = true;
    },
  });
  assert.equal(stopped, true);
  assert.equal(cleared, true);

  assert.match(
    formatCameraErrorMessage({ name: 'NotAllowedError', message: 'Permission denied' }),
    /permission was denied/i
  );
  assert.match(
    formatCameraErrorMessage({ name: 'NotFoundError', message: 'Requested device not found' }),
    /No camera device/i
  );
});
