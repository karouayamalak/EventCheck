export const EVENT_SCOPES = ['SCHOOL', 'CLUB'];
export const EVENT_STATUS_VALUES = ['DRAFT', 'PUBLISHED', 'CANCELLED', 'COMPLETED'];
export const EVENT_MANAGEABLE_STATUS_FILTERS = ['DRAFT', 'PUBLISHED', 'CANCELLED'];
export const REGISTRATION_TYPES = ['INDIVIDUAL', 'TEAM'];
export const CAPACITY_TYPES = ['LIMITED', 'UNLIMITED'];
export const REGISTRATION_STATUS_VALUES = ['OPEN', 'CLOSED'];

/**
 * Only University Admins and active Club Managers can access event lifecycle management.
 */
export function canAccessEventManagement({ isUniversityAdmin = false, isClubManager = false } = {}) {
  return Boolean(isUniversityAdmin) || Boolean(isClubManager);
}

/**
 * Convert an ISO-8601 timestamp into a local `datetime-local` input value (YYYY-MM-DDTHH:mm).
 */
export function toDateTimeLocalValue(isoString) {
  if (!isoString) return '';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

/**
 * Convert a `datetime-local` input value into a UTC ISO-8601 string, or null if invalid/empty.
 */
export function fromDateTimeLocalValue(localValue) {
  if (!localValue || typeof localValue !== 'string' || !localValue.trim()) return null;
  const dt = new Date(localValue.trim());
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString();
}

/**
 * Validate and build EventCreateRequest payload matching backend/app/schemas/event.py.
 */
export function validateEventCreatePayload({
  scope = 'CLUB',
  clubId = '',
  title = '',
  description = '',
  venueName = '',
  isOutdoor = false,
  startsAt = '',
  endsAt = '',
  registrationDeadline = '',
  registrationType = 'INDIVIDUAL',
  capacityType = 'LIMITED',
  capacity = '',
  minimumTeamSize = '',
  maximumTeamSize = '',
} = {}) {
  const errors = [];
  const normalizedScope = scope === 'SCHOOL' ? 'SCHOOL' : 'CLUB';
  if (normalizedScope === 'CLUB' && !String(clubId || '').trim()) {
    errors.push('Select an active club to create the event under.');
  }

  const cleanedTitle = String(title || '').trim();
  const cleanedDesc = String(description || '').trim();
  const cleanedVenue = String(venueName || '').trim();

  if (cleanedTitle.length < 2) errors.push('Event title must be at least 2 characters.');
  if (cleanedDesc.length < 5) errors.push('Event description must be at least 5 characters.');
  if (cleanedVenue.length < 2) errors.push('Venue name must be at least 2 characters.');

  const startsIso = fromDateTimeLocalValue(startsAt);
  const endsIso = fromDateTimeLocalValue(endsAt);
  const deadlineIso = fromDateTimeLocalValue(registrationDeadline);

  if (!startsIso) errors.push('Start date and time are required.');
  if (!endsIso) errors.push('End date and time are required.');
  if (startsIso && endsIso && new Date(endsIso) <= new Date(startsIso)) {
    errors.push('End date/time must be later than start date/time.');
  }
  if (deadlineIso && startsIso && new Date(deadlineIso) > new Date(startsIso)) {
    errors.push('Registration deadline must be on or before start date/time.');
  }

  if (!REGISTRATION_TYPES.includes(registrationType)) {
    errors.push('Select a valid registration type (INDIVIDUAL or TEAM).');
  }
  if (!CAPACITY_TYPES.includes(capacityType)) {
    errors.push('Select a valid capacity type (LIMITED or UNLIMITED).');
  }

  let parsedCap = null;
  if (capacityType === 'LIMITED') {
    const num = Number(capacity);
    if (String(capacity ?? '').trim() === '' || !Number.isInteger(num) || num <= 0) {
      errors.push('Capacity must be a positive whole number for LIMITED events.');
    } else {
      parsedCap = num;
    }
  }

  let parsedMinTeam = null;
  let parsedMaxTeam = null;
  if (registrationType === 'TEAM') {
    const minN = Number(minimumTeamSize);
    const maxN = Number(maximumTeamSize);
    if (String(minimumTeamSize ?? '').trim() === '' || !Number.isInteger(minN) || minN < 1) {
      errors.push('Minimum team size must be a whole number >= 1.');
    } else {
      parsedMinTeam = minN;
    }
    if (String(maximumTeamSize ?? '').trim() === '' || !Number.isInteger(maxN) || maxN < 1) {
      errors.push('Maximum team size must be a whole number >= 1.');
    } else {
      parsedMaxTeam = maxN;
    }
    if (parsedMinTeam !== null && parsedMaxTeam !== null && parsedMaxTeam < parsedMinTeam) {
      errors.push('Maximum team size must be greater than or equal to minimum team size.');
    }
  }

  if (errors.length > 0) {
    return { valid: false, payload: null, errors };
  }

  return {
    valid: true,
    payload: {
      title: cleanedTitle,
      description: cleanedDesc,
      venue_name: cleanedVenue,
      is_outdoor: Boolean(isOutdoor),
      starts_at: startsIso,
      ends_at: endsIso,
      registration_deadline: deadlineIso,
      registration_type: registrationType,
      capacity_type: capacityType,
      capacity: parsedCap,
      minimum_team_size: parsedMinTeam,
      maximum_team_size: parsedMaxTeam,
    },
    errors: [],
  };
}

/**
 * Validate and build EventUpdateRequest payload (`registration_type` is immutable).
 */
export function validateEventUpdatePayload({
  registrationType = 'INDIVIDUAL',
  title = '',
  description = '',
  venueName = '',
  isOutdoor = false,
  startsAt = '',
  endsAt = '',
  registrationDeadline = '',
  capacityType = 'LIMITED',
  capacity = '',
  minimumTeamSize = '',
  maximumTeamSize = '',
  registrationStatus = 'CLOSED',
} = {}) {
  const base = validateEventCreatePayload({
    clubId: 'existing',
    title,
    description,
    venueName,
    isOutdoor,
    startsAt,
    endsAt,
    registrationDeadline,
    registrationType,
    capacityType,
    capacity,
    minimumTeamSize,
    maximumTeamSize,
  });

  const errors = [...base.errors];
  if (!REGISTRATION_STATUS_VALUES.includes(registrationStatus)) {
    errors.push('Select a valid registration status (OPEN or CLOSED).');
  }

  if (errors.length > 0) {
    return { valid: false, payload: null, errors };
  }

  const { registration_type: _ignored, ...rest } = base.payload;
  return {
    valid: true,
    payload: {
      ...rest,
      registration_status: registrationStatus,
    },
    errors: [],
  };
}

/**
 * Validate and build TicketCategoryCreateRequest / TicketCategoryUpdateRequest payload.
 */
export function validateCategoryPayload({ name = '', quota = '', isActive = true } = {}) {
  const errors = [];
  const cleanedName = String(name || '').trim();
  if (!cleanedName) {
    errors.push('Category name is required.');
  } else if (cleanedName.length > 100) {
    errors.push('Category name must be at most 100 characters.');
  }

  let parsedQuota = null;
  if (String(quota ?? '').trim() !== '') {
    const q = Number(quota);
    if (!Number.isInteger(q) || q <= 0) {
      errors.push('Quota must be a positive whole number or left blank for open quota.');
    } else {
      parsedQuota = q;
    }
  }

  if (errors.length > 0) {
    return { valid: false, payload: null, errors };
  }

  return {
    valid: true,
    payload: {
      name: cleanedName,
      quota: parsedQuota,
      is_active: Boolean(isActive),
    },
    errors: [],
  };
}

export function canPublishEvent(event) {
  if (!event || event.status !== 'DRAFT') return false;
  const cats = Array.isArray(event.categories) ? event.categories : [];
  return cats.some((c) => c && c.is_active);
}

export function canUnpublishEvent(event) {
  return Boolean(event) && event.status === 'PUBLISHED';
}

export function canCancelEvent(event) {
  return Boolean(event) && (event.status === 'DRAFT' || event.status === 'PUBLISHED');
}

export function getEventScope(event) {
  if (!event) return 'CLUB';
  if (event.scope === 'SCHOOL' || event.club_id == null) return 'SCHOOL';
  return 'CLUB';
}

export function getEventOrganizerLabel(event, clubMap = null) {
  if (getEventScope(event) === 'SCHOOL') {
    return 'ESTIN Official';
  }
  if (clubMap && event?.club_id && clubMap.get) {
    return clubMap.get(event.club_id)?.name || 'Club';
  }
  return 'Club';
}

export function getPublishNoticeMessage(eventTitle, openRegistration = true) {
  const title = String(eventTitle || 'Event').trim();
  return openRegistration
    ? `Event "${title}" published and open for registration.`
    : `Event "${title}" published with registration closed.`;
}

export function getPublishConfirmText(eventTitle, openRegistration = true) {
  const title = String(eventTitle || 'this event').trim();
  return openRegistration
    ? `Publish "${title}" and open registration immediately?`
    : `Publish "${title}" with registration closed? You can open registration later by editing the event.`;
}
