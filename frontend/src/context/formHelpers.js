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
