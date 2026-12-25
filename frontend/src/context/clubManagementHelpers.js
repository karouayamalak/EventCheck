export const CLUB_STATUS_VALUES = ['ACTIVE', 'PENDING', 'SUSPENDED'];

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Only University Admins and active Club Managers can access the club management workspace.
 */
export function canAccessClubManagement({ isUniversityAdmin = false, isClubManager = false } = {}) {
  return Boolean(isUniversityAdmin) || Boolean(isClubManager);
}

/**
 * Creating clubs, changing administrative status, and assigning/deactivating club managers
 * are restricted strictly to University Administrators.
 */
export function canManageClubAdministration({ isUniversityAdmin = false } = {}) {
  return Boolean(isUniversityAdmin);
}

/**
 * Normalize a club name or raw slug input into a URL-safe slug matching backend rules.
 */
export function normalizeClubSlug(raw = '') {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Validate and build a ClubCreateRequest payload matching backend/app/schemas/club.py.
 */
export function validateClubCreatePayload({
  name = '',
  slug = '',
  description = '',
  logoUrl = '',
  status = 'ACTIVE',
} = {}) {
  const errors = [];
  const cleanedName = String(name || '').trim();
  const cleanedSlug = String(slug || '').trim().toLowerCase();
  const cleanedDesc = String(description || '').trim();
  const cleanedLogo = String(logoUrl || '').trim();
  const cleanedStatus = CLUB_STATUS_VALUES.includes(status) ? status : '';

  if (cleanedName.length < 2) {
    errors.push('Club name must be at least 2 characters.');
  } else if (cleanedName.length > 150) {
    errors.push('Club name must be at most 150 characters.');
  }

  if (cleanedSlug.length < 2) {
    errors.push('Club slug must be at least 2 characters.');
  } else if (cleanedSlug.length > 150) {
    errors.push('Club slug must be at most 150 characters.');
  } else if (!SLUG_RE.test(cleanedSlug)) {
    errors.push('Slug must contain lowercase letters, digits, and single hyphens only.');
  }

  if (cleanedDesc.length < 5) {
    errors.push('Description must be at least 5 characters.');
  } else if (cleanedDesc.length > 5000) {
    errors.push('Description must be at most 5000 characters.');
  }

  if (cleanedLogo.length > 500) {
    errors.push('Logo URL must be at most 500 characters.');
  }

  if (!cleanedStatus) {
    errors.push('Select a valid club status (ACTIVE, PENDING, or SUSPENDED).');
  }

  if (errors.length > 0) {
    return { valid: false, payload: null, errors };
  }

  return {
    valid: true,
    payload: {
      name: cleanedName,
      slug: cleanedSlug,
      description: cleanedDesc,
      logo_url: cleanedLogo || null,
      status: cleanedStatus,
    },
    errors: [],
  };
}

/**
 * Validate and build a ClubUpdateRequest payload matching backend/app/schemas/club.py.
 */
export function validateClubUpdatePayload({
  name = '',
  description = '',
  logoUrl = '',
} = {}) {
  const errors = [];
  const cleanedName = String(name || '').trim();
  const cleanedDesc = String(description || '').trim();
  const cleanedLogo = String(logoUrl || '').trim();

  if (cleanedName.length < 2) {
    errors.push('Club name must be at least 2 characters.');
  } else if (cleanedName.length > 150) {
    errors.push('Club name must be at most 150 characters.');
  }

  if (cleanedDesc.length < 5) {
    errors.push('Description must be at least 5 characters.');
  } else if (cleanedDesc.length > 5000) {
    errors.push('Description must be at most 5000 characters.');
  }

  if (cleanedLogo.length > 500) {
    errors.push('Logo URL must be at most 500 characters.');
  }

  if (errors.length > 0) {
    return { valid: false, payload: null, errors };
  }

  return {
    valid: true,
    payload: {
      name: cleanedName,
      description: cleanedDesc,
      logo_url: cleanedLogo || null,
    },
    errors: [],
  };
}
