export const ORGANIZER_PERMISSION_CODES = [
  'SCAN_TICKETS',
  'VIEW_PARTICIPANTS',
  'VIEW_FORM_RESPONSES',
  'VIEW_ATTENDANCE',
  'EXPORT_PARTICIPANTS',
];

export const ORGANIZER_PERMISSION_META = {
  SCAN_TICKETS: {
    label: 'Scan Tickets',
    description: 'Scan and verify participant QR tickets at event entry.',
  },
  VIEW_PARTICIPANTS: {
    label: 'View Participants',
    description: 'View registered participants for the assigned event.',
  },
  VIEW_FORM_RESPONSES: {
    label: 'View Form Responses',
    description: 'Read participant submissions for event registration forms.',
  },
  VIEW_ATTENDANCE: {
    label: 'View Attendance',
    description: 'View attendance logs and check-in statistics.',
  },
  EXPORT_PARTICIPANTS: {
    label: 'Export Participants',
    description: 'Export participant rosters where supported.',
  },
};

export function getPermissionMeta(code) {
  return (
    ORGANIZER_PERMISSION_META[code] || {
      label: String(code || 'Permission').replace(/_/g, ' '),
      description: 'Assigned event permission.',
    }
  );
}

/**
 * Only University Admins and active Club Managers can assign, edit, or revoke organizers.
 */
export function canManageOrganizers({ isUniversityAdmin = false, isClubManager = false } = {}) {
  return Boolean(isUniversityAdmin) || Boolean(isClubManager);
}

/**
 * Organizers (with active assignments), managers, and admins can open #organizers-manage.
 * Ordinary organizers only receive a read-only view of their own assignments.
 */
export function canAccessOrganizerPage({
  isUniversityAdmin = false,
  isClubManager = false,
  organizerAssignments = [],
} = {}) {
  if (canManageOrganizers({ isUniversityAdmin, isClubManager })) {
    return true;
  }
  return Array.isArray(organizerAssignments) && organizerAssignments.length > 0;
}

/**
 * Deduplicate and validate a list of PermissionCode values.
 */
export function normalizeOrganizerPermissions(permissions = []) {
  const allowed = new Set(ORGANIZER_PERMISSION_CODES);
  const seen = new Set();
  const result = [];
  for (const code of Array.isArray(permissions) ? permissions : []) {
    if (allowed.has(code) && !seen.has(code)) {
      seen.add(code);
      result.push(code);
    }
  }
  return result;
}

/**
 * Validate and build EventOrganizerAssignRequest payload.
 */
export function validateOrganizerAssignPayload({ userId = '', permissions = [] } = {}) {
  const errors = [];
  const cleanedUserId = String(userId || '').trim();
  const normalizedPerms = normalizeOrganizerPermissions(permissions);

  if (!cleanedUserId) {
    errors.push('Select an eligible user to assign as an organizer.');
  }
  if (normalizedPerms.length === 0) {
    errors.push('Select at least one permission for the organizer.');
  }

  if (errors.length > 0) {
    return { valid: false, payload: null, errors };
  }

  return {
    valid: true,
    payload: {
      userId: cleanedUserId,
      permissions: normalizedPerms,
    },
    errors: [],
  };
}

/**
 * Validate and build EventOrganizerPermissionsUpdateRequest payload.
 */
export function validateOrganizerPermissionsPayload(permissions = []) {
  const normalizedPerms = normalizeOrganizerPermissions(permissions);
  if (normalizedPerms.length === 0) {
    return {
      valid: false,
      permissions: null,
      errors: ['Select at least one permission before saving.'],
    };
  }
  return {
    valid: true,
    permissions: normalizedPerms,
    errors: [],
  };
}

/**
 * Validate user email search input matching backend min_length=3 rule.
 */
export function validateUserSearchQuery(query = '') {
  const cleaned = String(query || '').trim();
  if (cleaned.length < 3) {
    return {
      valid: false,
      query: cleaned,
      error: 'Enter at least 3 characters of an email address to search.',
    };
  }
  return { valid: true, query: cleaned, error: null };
}
