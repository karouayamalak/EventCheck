export const SCAN_RESULT_OPTIONS = [
  'ACCEPTED',
  'ALREADY_USED',
  'INVALID_QR',
  'WRONG_EVENT',
  'TICKET_CANCELLED',
  'TICKET_EXPIRED',
  'UNAUTHORIZED',
];

export function hasOrganizerPermission(organizerAssignments = [], permissionCode) {
  return (organizerAssignments || []).some(
    (assignment) =>
      assignment &&
      assignment.is_active !== false &&
      Array.isArray(assignment.permissions) &&
      assignment.permissions.includes(permissionCode)
  );
}

export function canAccessScanner({
  isUniversityAdmin = false,
  isClubManager = false,
  organizerAssignments = [],
} = {}) {
  return (
    Boolean(isUniversityAdmin) ||
    Boolean(isClubManager) ||
    hasOrganizerPermission(organizerAssignments, 'SCAN_TICKETS')
  );
}

export function canAccessAttendance({
  isUniversityAdmin = false,
  isClubManager = false,
  organizerAssignments = [],
} = {}) {
  return (
    Boolean(isUniversityAdmin) ||
    Boolean(isClubManager) ||
    hasOrganizerPermission(organizerAssignments, 'VIEW_ATTENDANCE')
  );
}

/**
 * Resolve authorized events for SCAN_TICKETS or VIEW_ATTENDANCE strictly from backend scope.
 * Only PUBLISHED events are offered when permissionCode === 'SCAN_TICKETS'.
 */
export function getAuthorizedEventsForPermission({
  permissionCode,
  isUniversityAdmin = false,
  isClubManager = false,
  managedClubs = [],
  organizerAssignments = [],
  publishedEvents = [],
} = {}) {
  const byId = new Map();
  const livePublished = (publishedEvents || []).filter(
    (ev) => ev && ev.isLiveApi && (ev.backendStatus || ev.status) === 'PUBLISHED'
  );
  const managedClubIds = new Set((managedClubs || []).map((c) => c.id));

  if (isUniversityAdmin) {
    for (const ev of livePublished) {
      byId.set(ev.id, {
        id: ev.id,
        clubId: ev.clubId,
        title: ev.title,
        status: ev.backendStatus || 'PUBLISHED',
        startsAt: ev.startsAt || null,
      });
    }
  } else if (isClubManager) {
    for (const ev of livePublished) {
      if (managedClubIds.has(ev.clubId)) {
        byId.set(ev.id, {
          id: ev.id,
          clubId: ev.clubId,
          title: ev.title,
          status: ev.backendStatus || 'PUBLISHED',
          startsAt: ev.startsAt || null,
        });
      }
    }
  }

  for (const assignment of organizerAssignments || []) {
    if (
      !assignment ||
      assignment.is_active === false ||
      !Array.isArray(assignment.permissions) ||
      !assignment.permissions.includes(permissionCode) ||
      !assignment.event
    ) {
      continue;
    }
    if (permissionCode === 'SCAN_TICKETS' && assignment.event.status !== 'PUBLISHED') {
      continue;
    }
    if (!byId.has(assignment.event.id)) {
      byId.set(assignment.event.id, {
        id: assignment.event.id,
        clubId: assignment.event.club_id,
        title: assignment.event.title,
        status: assignment.event.status,
        startsAt: assignment.event.starts_at || null,
      });
    }
  }

  return Array.from(byId.values());
}

/**
 * Map a backend CheckInResponse to a safe UI banner model without exposing holder_email or raw tokens.
 */
export function classifyCheckInOutcome(response) {
  if (!response) {
    return null;
  }

  const result = response.scan_result;
  if (result === 'ACCEPTED' && response.accepted) {
    return {
      tone: 'success',
      title: 'Entry Granted (ACCEPTED)',
      detail: response.checked_in_at
        ? `Ticket validated and checked in at ${new Date(response.checked_in_at).toLocaleTimeString()}.`
        : 'Ticket validated and marked USED.',
      scanResult: result,
    };
  }

  const messages = {
    ALREADY_USED: {
      tone: 'warning',
      title: 'Already Checked In (ALREADY_USED)',
      detail: response.checked_in_at
        ? `This ticket was already used at ${new Date(response.checked_in_at).toLocaleTimeString()}.`
        : response.rejection_reason || 'Ticket has already been checked in.',
    },
    WRONG_EVENT: {
      tone: 'error',
      title: 'Wrong Event (WRONG_EVENT)',
      detail: response.rejection_reason || 'This ticket belongs to a different event.',
    },
    INVALID_QR: {
      tone: 'error',
      title: 'Invalid QR Ticket (INVALID_QR)',
      detail: response.rejection_reason || 'QR signature or ticket record is invalid.',
    },
    TICKET_CANCELLED: {
      tone: 'error',
      title: 'Ticket Cancelled (TICKET_CANCELLED)',
      detail: response.rejection_reason || 'This ticket reservation has been cancelled.',
    },
    TICKET_EXPIRED: {
      tone: 'error',
      title: 'Ticket Expired (TICKET_EXPIRED)',
      detail: response.rejection_reason || 'This ticket has expired.',
    },
  };

  const mapped = messages[result] || {
    tone: 'error',
    title: `Rejected (${result || 'UNKNOWN'})`,
    detail: response.rejection_reason || 'Check-in was rejected.',
  };

  return {
    ...mapped,
    scanResult: result,
  };
}

/**
 * Prevents concurrent check-in requests and requires a fresh QR detection (or explicit reset)
 * after a scan completes rather than relying on a timer cooldown.
 */
export function createScanGate() {
  let inFlight = false;
  let lastScannedToken = null;
  let awaitingFreshDetection = false;

  return {
    canProcess(rawToken) {
      const normalized = typeof rawToken === 'string' ? rawToken.trim() : '';
      if (!normalized || inFlight) {
        return false;
      }
      if (awaitingFreshDetection && normalized === lastScannedToken) {
        return false;
      }
      return true;
    },
    begin(rawToken) {
      const normalized = typeof rawToken === 'string' ? rawToken.trim() : '';
      if (!this.canProcess(normalized)) {
        return false;
      }
      inFlight = true;
      lastScannedToken = normalized;
      return true;
    },
    complete() {
      inFlight = false;
      awaitingFreshDetection = true;
    },
    resetForNextScan() {
      inFlight = false;
      lastScannedToken = null;
      awaitingFreshDetection = false;
    },
    getState() {
      return { inFlight, lastScannedToken, awaitingFreshDetection };
    },
  };
}

/**
 * Safe camera lifecycle helper for start, stop, permission denial, and unmount cleanup.
 */
export async function stopCameraSafely(instance) {
  if (!instance) return;
  try {
    if (typeof instance.isScanning === 'boolean' ? instance.isScanning : true) {
      await instance.stop();
    }
  } catch {
    // Ignore stop errors if scanner was already stopped or never started.
  }
  try {
    if (typeof instance.clear === 'function') {
      await instance.clear();
    }
  } catch {
    // Ignore DOM cleanup errors.
  }
}

export function formatCameraErrorMessage(err) {
  const name = err?.name || '';
  const msg = String(err?.message || err || '');
  if (/NotAllowedError|Permission|denied/i.test(name + ' ' + msg)) {
    return 'Camera permission was denied. Allow camera access or use manual QR token entry below.';
  }
  if (/NotFoundError|DevicesNotFound|no camera|requested device not found/i.test(name + ' ' + msg)) {
    return 'No camera device was found on this device. Use manual QR token entry below.';
  }
  return 'Unable to start camera scanner. Use manual QR token entry below.';
}
