import test from 'node:test';
import assert from 'node:assert/strict';

import {
  attachNotificationFocusRefresh,
  getEmptyManagerSearchMessage,
  getEventConfirmDialogLabel,
  getEventLifecycleBusyLabel,
  getEventWorkspaceShortcuts,
  getManagerDeactivateBusyLabel,
  getNotificationHeaderLabel,
  getOrganizerAssignmentShortcuts,
  getOrganizerRevokeDialogLabel,
} from './managementUxHelpers.js';

test('alertdialog labels and action-specific busy labels are clear and scoped', () => {
  assert.equal(
    getEventConfirmDialogLabel('publish', 'Spring Hackathon'),
    'Confirm publishing Spring Hackathon'
  );
  assert.equal(
    getEventConfirmDialogLabel('cancel', 'Spring Hackathon'),
    'Confirm cancelling Spring Hackathon'
  );
  assert.equal(
    getOrganizerRevokeDialogLabel('Amine K.'),
    'Confirm revoking organizer access for Amine K.'
  );

  // Scoped busy labels do not flip when an unrelated action is busy
  assert.equal(getEventLifecycleBusyLabel('edit-ev-1', 'publish', 'ev-1'), 'Confirm Publish');
  assert.equal(getEventLifecycleBusyLabel('publish-ev-1', 'publish', 'ev-1'), 'Publishing...');
  assert.equal(getEventLifecycleBusyLabel('publish-ev-2', 'cancel', 'ev-1'), 'Confirm Cancel');
  assert.equal(getEventLifecycleBusyLabel('cancel-ev-1', 'cancel', 'ev-1'), 'Cancelling...');

  assert.equal(getManagerDeactivateBusyLabel('edit-club-1', 'u-1'), 'Confirm Deactivate');
  assert.equal(getManagerDeactivateBusyLabel('remove-mgr-u-1', 'u-1'), 'Deactivating...');
});

test('empty manager search message and header notification aria-label are helpful', () => {
  assert.equal(
    getEmptyManagerSearchMessage('alice@estin.dz'),
    'No active users matched "alice@estin.dz".'
  );
  assert.equal(getEmptyManagerSearchMessage('   '), 'No active users matched your search.');

  assert.equal(getNotificationHeaderLabel(''), 'Notifications');
  assert.equal(getNotificationHeaderLabel('3'), 'Notifications (3 unread)');
  assert.equal(getNotificationHeaderLabel('99+'), 'Notifications (99+ unread)');
});

test('event and organizer contextual shortcuts respect exact roles and permissions', () => {
  assert.deepEqual(
    getEventWorkspaceShortcuts({ id: 'ev-1' }, { isUniversityAdmin: false, isClubManager: false }),
    []
  );
  const mgrShortcuts = getEventWorkspaceShortcuts(
    { id: 'ev 1' },
    { isUniversityAdmin: false, isClubManager: true }
  );
  assert.deepEqual(
    mgrShortcuts.map((s) => s.href),
    ['#organizers-manage', '#forms', '#form-responses?event=ev%201', '#scanner', '#attendance']
  );

  // Organizer read-only shortcuts strictly match granted permissions
  assert.deepEqual(getOrganizerAssignmentShortcuts(['VIEW_PARTICIPANTS'], 'ev-1'), []);
  assert.deepEqual(
    getOrganizerAssignmentShortcuts(['SCAN_TICKETS'], 'ev-1').map((s) => s.href),
    ['#scanner']
  );
  assert.deepEqual(
    getOrganizerAssignmentShortcuts(['VIEW_ATTENDANCE', 'VIEW_FORM_RESPONSES'], 'ev-1').map(
      (s) => s.href
    ),
    ['#attendance', '#form-responses?event=ev-1']
  );
});

test('attachNotificationFocusRefresh triggers refresh on focus and cleans up listener', () => {
  const listeners = new Map();
  const fakeTarget = {
    addEventListener(name, fn) {
      listeners.set(name, fn);
    },
    removeEventListener(name, fn) {
      if (listeners.get(name) === fn) {
        listeners.delete(name);
      }
    },
  };

  let calls = 0;
  const detach = attachNotificationFocusRefresh(fakeTarget, () => {
    calls += 1;
  });

  assert.equal(listeners.has('focus'), true);
  listeners.get('focus')();
  assert.equal(calls, 1);

  detach();
  assert.equal(listeners.has('focus'), false);
});
