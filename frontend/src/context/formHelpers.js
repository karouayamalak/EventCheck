import { submitEventFormResponse } from '../api/forms.js';
import { hasOrganizerPermission } from './attendanceHelpers.js';

export const FORM_FIELD_TYPES = [
  'TEXT',
  'EMAIL',
  'NUMBER',
  'DROPDOWN',
  'MULTIPLE_CHOICE',
  'CHECKBOX',
  'DATE',
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Form creation, versioning, and activation are restricted to University Admins
 * and active Club Managers (never granted to event-only organizers).
 */
export function canManageForms({ isUniversityAdmin = false, isClubManager = false } = {}) {
  return Boolean(isUniversityAdmin) || Boolean(isClubManager);
}

/**
 * Viewing form responses is allowed for University Admins, owning Club Managers,
 * and active Event Organizers holding explicit VIEW_FORM_RESPONSES permission.
 */
export function canViewFormResponses({
  isUniversityAdmin = false,
  isClubManager = false,
  organizerAssignments = [],
} = {}) {
  return (
    Boolean(isUniversityAdmin) ||
    Boolean(isClubManager) ||
    hasOrganizerPermission(organizerAssignments, 'VIEW_FORM_RESPONSES')
  );
}

/**
 * Resolve authorized events for either form management ('manage') or response viewing ('responses').
 */
export function getAuthorizedFormEvents({
  mode = 'manage',
  isUniversityAdmin = false,
  isClubManager = false,
  managedClubs = [],
  organizerAssignments = [],
  events = [],
} = {}) {
  const byId = new Map();
  const managedClubIds = new Set((managedClubs || []).map((c) => c.id));
  const liveEvents = (events || []).filter((ev) => ev && ev.isLiveApi);

  if (isUniversityAdmin) {
    for (const ev of liveEvents) {
      byId.set(ev.id, {
        id: ev.id,
        clubId: ev.clubId || ev.club_id,
        title: ev.title,
        status: ev.backendStatus || ev.status || 'PUBLISHED',
      });
    }
  } else if (isClubManager) {
    for (const ev of liveEvents) {
      const clubId = ev.clubId || ev.club_id;
      if (managedClubIds.has(clubId)) {
        byId.set(ev.id, {
          id: ev.id,
          clubId,
          title: ev.title,
          status: ev.backendStatus || ev.status || 'PUBLISHED',
        });
      }
    }
  }

  if (mode === 'responses') {
    for (const assignment of organizerAssignments || []) {
      if (
        !assignment ||
        assignment.is_active === false ||
        !Array.isArray(assignment.permissions) ||
        !assignment.permissions.includes('VIEW_FORM_RESPONSES') ||
        !assignment.event
      ) {
        continue;
      }
      if (!byId.has(assignment.event.id)) {
        byId.set(assignment.event.id, {
          id: assignment.event.id,
          clubId: assignment.event.club_id,
          title: assignment.event.title,
          status: assignment.event.status,
        });
      }
    }
  }

  return Array.from(byId.values());
}

/**
 * Format a date input (YYYY-MM-DD string or Date instance) into an ISO-8601 YYYY-MM-DD string.
 */
export function formatDateAnswer(value) {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const year = value.getUTCFullYear();
    const month = String(value.getUTCMonth() + 1).padStart(2, '0');
    const day = String(value.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!ISO_DATE_RE.test(trimmed)) return null;
  const [y, m, d] = trimmed.split('-').map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  if (
    parsed.getUTCFullYear() !== y ||
    parsed.getUTCMonth() !== m - 1 ||
    parsed.getUTCDate() !== d
  ) {
    return null;
  }
  return trimmed;
}

/**
 * Client-side pre-validation and normalization matching FormService rules.
 * The backend remains authoritative for all validation.
 *
 * Returns `{ valid: boolean, answers: Array<{field_id, value}>, errors: Record<string, string> }`.
 */
export function buildFormAnswersPayload(fields = [], rawValues = {}) {
  const answers = [];
  const errors = {};

  for (const field of fields || []) {
    const fieldId = field.id;
    const label = field.label || 'Field';
    const type = field.field_type;
    const required = Boolean(field.is_required);
    const rules = field.validation_rules_json || {};
    const options = Array.isArray(field.options_json) ? field.options_json : [];
    const raw = rawValues ? rawValues[fieldId] : undefined;

    if (type === 'CHECKBOX') {
      if (raw === undefined || raw === null || raw === '') {
        if (required) {
          errors[fieldId] = `Field '${label}' must be checked.`;
        }
        continue;
      }
      if (typeof raw !== 'boolean') {
        errors[fieldId] = `Field '${label}' must be a boolean.`;
        continue;
      }
      if (required && raw !== true) {
        errors[fieldId] = `Field '${label}' must be checked.`;
        continue;
      }
      answers.push({ field_id: fieldId, value: raw });
      continue;
    }

    if (type === 'MULTIPLE_CHOICE') {
      if (raw === undefined || raw === null || (Array.isArray(raw) && raw.length === 0)) {
        if (required) {
          errors[fieldId] = `Field '${label}' requires at least one selection.`;
        }
        continue;
      }
      if (!Array.isArray(raw) || !raw.every((item) => typeof item === 'string')) {
        errors[fieldId] = `Field '${label}' must be a list of selected options.`;
        continue;
      }
      const allowed = new Set(options);
      if (raw.some((item) => !allowed.has(item))) {
        errors[fieldId] = `Field '${label}' contains an invalid option selection.`;
        continue;
      }
      answers.push({ field_id: fieldId, value: [...raw] });
      continue;
    }

    if (type === 'NUMBER') {
      if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) {
        if (required) {
          errors[fieldId] = `Field '${label}' is required.`;
        }
        continue;
      }
      if (typeof raw === 'boolean') {
        errors[fieldId] = `Field '${label}' must be a number.`;
        continue;
      }
      const num = typeof raw === 'number' ? raw : Number(String(raw).trim());
      if (!Number.isFinite(num)) {
        errors[fieldId] = `Field '${label}' must be a valid number.`;
        continue;
      }
      const minVal = rules.min_value ?? rules.min;
      const maxVal = rules.max_value ?? rules.max;
      if (minVal !== undefined && minVal !== null && num < Number(minVal)) {
        errors[fieldId] = `Field '${label}' must be >= ${minVal}.`;
        continue;
      }
      if (maxVal !== undefined && maxVal !== null && num > Number(maxVal)) {
        errors[fieldId] = `Field '${label}' must be <= ${maxVal}.`;
        continue;
      }
      answers.push({ field_id: fieldId, value: num });
      continue;
    }

    if (type === 'DATE') {
      if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) {
        if (required) {
          errors[fieldId] = `Field '${label}' is required.`;
        }
        continue;
      }
      const formatted = formatDateAnswer(raw);
      if (!formatted) {
        errors[fieldId] = `Field '${label}' must be a valid YYYY-MM-DD date.`;
        continue;
      }
      answers.push({ field_id: fieldId, value: formatted });
      continue;
    }

    if (type === 'EMAIL') {
      if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) {
        if (required) {
          errors[fieldId] = `Field '${label}' is required.`;
        }
        continue;
      }
      if (typeof raw !== 'string') {
        errors[fieldId] = `Field '${label}' must be an email address.`;
        continue;
      }
      const normalized = raw.trim().toLowerCase();
      if (!EMAIL_RE.test(normalized)) {
        errors[fieldId] = `Field '${label}' must be a valid email address.`;
        continue;
      }
      answers.push({ field_id: fieldId, value: normalized });
      continue;
    }

    if (type === 'DROPDOWN') {
      if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) {
        if (required) {
          errors[fieldId] = `Field '${label}' is required.`;
        }
        continue;
      }
      if (typeof raw !== 'string' || !options.includes(raw)) {
        errors[fieldId] = `Field '${label}' must be one of the configured options.`;
        continue;
      }
      answers.push({ field_id: fieldId, value: raw });
      continue;
    }

    if (type === 'TEXT') {
      if (raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '')) {
        if (required) {
          errors[fieldId] = `Field '${label}' is required.`;
        }
        continue;
      }
      if (typeof raw !== 'string') {
        errors[fieldId] = `Field '${label}' must be a text string.`;
        continue;
      }
      const cleaned = raw.trim();
      if (rules.min_length !== undefined && rules.min_length !== null && cleaned.length < Number(rules.min_length)) {
        errors[fieldId] = `Field '${label}' must be at least ${rules.min_length} characters.`;
        continue;
      }
      if (rules.max_length !== undefined && rules.max_length !== null && cleaned.length > Number(rules.max_length)) {
        errors[fieldId] = `Field '${label}' must be at most ${rules.max_length} characters.`;
        continue;
      }
      answers.push({ field_id: fieldId, value: cleaned });
      continue;
    }

    errors[fieldId] = `Unsupported field type for '${label}'.`;
  }

  return {
    valid: Object.keys(errors).length === 0,
    answers,
    errors,
  };
}

/**
 * Sort form fields by backend-provided display_order ascending, keeping original order for ties.
 */
export function sortFormFields(fields = []) {
  return [...(Array.isArray(fields) ? fields : [])]
    .map((field, index) => ({ field, index }))
    .sort((a, b) => {
      const orderA = Number.isFinite(Number(a.field?.display_order))
        ? Number(a.field.display_order)
        : 0;
      const orderB = Number.isFinite(Number(b.field?.display_order))
        ? Number(b.field.display_order)
        : 0;
      if (orderA !== orderB) return orderA - orderB;
      return a.index - b.index;
    })
    .map((entry) => entry.field);
}

/**
 * Build initial controlled state values for a form's fields.
 */
export function getInitialFormValues(fields = []) {
  const values = {};
  for (const field of fields || []) {
    if (!field?.id) continue;
    if (field.field_type === 'CHECKBOX') {
      values[field.id] = false;
    } else if (field.field_type === 'MULTIPLE_CHOICE') {
      values[field.id] = [];
    } else {
      values[field.id] = '';
    }
  }
  return values;
}

/**
 * Normalize backend errors returned by form fetch/submit endpoints.
 */
export function mapFormSubmitError(err) {
  const status = err?.status ?? null;
  const isUnauthorized = Boolean(err?.isUnauthorized) || status === 401;
  const isForbidden = status === 403;
  const isNotFound = status === 404;
  const isAlreadySubmitted = status === 409;
  const isValidationError = status === 422;

  let message = err?.message || 'Unable to submit the registration form. Please try again.';
  if (isAlreadySubmitted) {
    message =
      err?.message ||
      'A form response has already been submitted for this registration.';
  } else if (isUnauthorized) {
    message = 'Your session has expired. Please sign in again to submit this form.';
  } else if (isForbidden) {
    message =
      err?.message || 'You are not authorized to submit a form response for this registration.';
  } else if (isNotFound) {
    message = err?.message || 'No active registration form is currently available for this event.';
  }

  return {
    status,
    message,
    isUnauthorized,
    isForbidden,
    isNotFound,
    isAlreadySubmitted,
    isValidationError,
  };
}

/**
 * Check whether the current user can submit a form response for a team application.
 * Matches backend authorization: team leader OR linked member with ACCEPTED invitation status.
 */
export function canSubmitTeamFormResponse(team, user) {
  if (!team || !team.application?.id || !user?.id) {
    return false;
  }
  if (team.leader_user_id === user.id) {
    return true;
  }
  const members = Array.isArray(team.members) ? team.members : [];
  return members.some(
    (member) =>
      member &&
      member.user_id === user.id &&
      member.invitation_status === 'ACCEPTED'
  );
}

/**
 * Validate answers and submit a linked form response using exactly one of
 * `ticketId` or `teamApplicationId`.
 */
export async function submitLinkedFormResponse({
  token,
  eventId,
  form,
  rawValues = {},
  ticketId = null,
  teamApplicationId = null,
  submitFn = submitEventFormResponse,
}) {
  const hasTicket = Boolean(ticketId);
  const hasTeamApp = Boolean(teamApplicationId);

  if (hasTicket === hasTeamApp) {
    return {
      ok: false,
      fieldErrors: {},
      status: null,
      message: 'Provide exactly one valid ticket or team application to submit this form.',
      isUnauthorized: false,
      isForbidden: false,
      isNotFound: false,
      isAlreadySubmitted: false,
      isValidationError: false,
    };
  }

  if (!eventId || !form?.id) {
    return {
      ok: false,
      fieldErrors: {},
      status: null,
      message: 'Active registration form information is missing.',
      isUnauthorized: false,
      isForbidden: false,
      isNotFound: true,
      isAlreadySubmitted: false,
      isValidationError: false,
    };
  }

  if (!token) {
    return {
      ok: false,
      fieldErrors: {},
      status: 401,
      message: 'Please sign in before submitting this registration form.',
      isUnauthorized: true,
      isForbidden: false,
      isNotFound: false,
      isAlreadySubmitted: false,
      isValidationError: false,
    };
  }

  const orderedFields = sortFormFields(form.fields);
  const validation = buildFormAnswersPayload(orderedFields, rawValues);
  if (!validation.valid) {
    return {
      ok: false,
      fieldErrors: validation.errors,
      status: null,
      message: 'Please fix the highlighted fields before submitting.',
      isUnauthorized: false,
      isForbidden: false,
      isNotFound: false,
      isAlreadySubmitted: false,
      isValidationError: true,
    };
  }

  const payload = {
    answers: validation.answers,
    ...(hasTicket ? { ticket_id: ticketId } : { team_application_id: teamApplicationId }),
  };

  try {
    const response = await submitFn(token, eventId, payload);
    return {
      ok: true,
      response,
      fieldErrors: {},
    };
  } catch (err) {
    return {
      ok: false,
      fieldErrors: {},
      ...mapFormSubmitError(err),
    };
  }
}
