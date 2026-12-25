/**
 * Pure UX, accessibility, and contextual navigation helpers for M10G-B.
 */

export function getEventConfirmDialogLabel(type, eventTitle = 'this event') {
  const title = String(eventTitle || 'this event').trim();
  if (type === 'publish') {
    return `Confirm publishing ${title}`;
  }
  if (type === 'unpublish') {
    return `Confirm unpublishing ${title}`;
  }
  if (type === 'cancel') {
    return `Confirm cancelling ${title}`;
  }
  return `Confirm action for ${title}`;
}

export function getEventLifecycleBusyLabel(busyKey, type, eventId) {
  const expectedKey = `${type}-${eventId}`;
  if (type === 'publish') {
    return busyKey === expectedKey ? 'Publishing...' : 'Confirm Publish';
  }
  if (type === 'unpublish') {
    return busyKey === expectedKey ? 'Unpublishing...' : 'Confirm Unpublish';
  }
  if (type === 'cancel') {
    return busyKey === expectedKey ? 'Cancelling...' : 'Confirm Cancel';
  }
  return busyKey === expectedKey ? 'Updating...' : 'Confirm';
}

export function getOrganizerRevokeDialogLabel(nameOrId = 'this organizer') {
  const label = String(nameOrId || 'this organizer').trim();
  return `Confirm revoking organizer access for ${label}`;
}

export function getManagerDeactivateBusyLabel(busyKey, userId) {
  return busyKey === `remove-mgr-${userId}` ? 'Deactivating...' : 'Confirm Deactivate';
}

export function getEmptyManagerSearchMessage(query = '') {
  const trimmed = String(query || '').trim();
  return trimmed
    ? `No active users matched "${trimmed}".`
    : 'No active users matched your search.';
}

export function getNotificationHeaderLabel(unreadBadge = '') {
  return unreadBadge ? `Notifications (${unreadBadge} unread)` : 'Notifications';
}

/**
 * Return contextual workspace shortcuts for an event card inside EventManagementPage.
 * Uses only existing verified routes and requires Admin or Club Manager scope.
 */
export function getEventWorkspaceShortcuts(
  event,
  { isUniversityAdmin = false, isClubManager = false } = {}
) {
  if (!event?.id || (!isUniversityAdmin && !isClubManager)) {
    return [];
  }
  const encodedId = encodeURIComponent(event.id);
  return [
    { id: 'organizers', label: 'Organizers', href: '#organizers-manage' },
    { id: 'forms', label: 'Forms', href: '#forms' },
    { id: 'responses', label: 'Responses', href: `#form-responses?event=${encodedId}` },
    { id: 'scanner', label: 'Scanner', href: '#scanner' },
    { id: 'attendance', label: 'Attendance', href: '#attendance' },
  ];
}

/**
 * Return contextual shortcuts for an organizer's read-only assignment card.
 * Strictly grants only shortcuts backed by an actual assigned permission AND an existing route.
 */
export function getOrganizerAssignmentShortcuts(permissions = [], eventId = null) {
  const granted = new Set(Array.isArray(permissions) ? permissions : []);
  const shortcuts = [];

  if (granted.has('SCAN_TICKETS')) {
    shortcuts.push({ id: 'scanner', label: 'QR Scanner', href: '#scanner' });
  }
  if (granted.has('VIEW_ATTENDANCE')) {
    shortcuts.push({ id: 'attendance', label: 'Attendance', href: '#attendance' });
  }
  if (granted.has('VIEW_FORM_RESPONSES')) {
    const href = eventId
      ? `#form-responses?event=${encodeURIComponent(eventId)}`
      : '#form-responses';
    shortcuts.push({ id: 'responses', label: 'Form Responses', href });
  }

  return shortcuts;
}

/**
 * Attach a window focus listener to refresh notifications and return a cleanup function.
 */
export function attachNotificationFocusRefresh(target, onRefresh) {
  if (!target || typeof target.addEventListener !== 'function' || typeof onRefresh !== 'function') {
    return () => {};
  }
  const handleFocus = () => {
    onRefresh();
  };
  target.addEventListener('focus', handleFocus);
  return () => {
    if (typeof target.removeEventListener === 'function') {
      target.removeEventListener('focus', handleFocus);
    }
  };
}
