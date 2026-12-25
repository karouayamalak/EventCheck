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

let draftKeySeq = 0;
function nextDraftKey() {
  draftKeySeq += 1;
  return `field-draft-${draftKeySeq}`;
}

/**
 * Create a new blank field draft for the Form Builder UI.
 */
export function createEmptyFormFieldDraft() {
  return {
    key: nextDraftKey(),
    label: '',
    field_type: 'TEXT',
    is_required: false,
    multiline: false,
    min_length: '',
    max_length: '',
    min_value: '',
    max_value: '',
    optionsText: '',
  };
}

/**
 * Convert a backend FormFieldResponse into an editable builder draft.
 */
export function formFieldToDraft(field) {
  const rules = field?.validation_rules_json || {};
  const options = Array.isArray(field?.options_json) ? field.options_json : [];
  const minVal = rules.min_value ?? rules.min;
  const maxVal = rules.max_value ?? rules.max;

  return {
    key: field?.id || nextDraftKey(),
    label: field?.label || '',
    field_type: FORM_FIELD_TYPES.includes(field?.field_type) ? field.field_type : 'TEXT',
    is_required: Boolean(field?.is_required),
    multiline: Boolean(rules.multiline),
    min_length: rules.min_length != null ? String(rules.min_length) : '',
    max_length: rules.max_length != null ? String(rules.max_length) : '',
    min_value: minVal != null ? String(minVal) : '',
    max_value: maxVal != null ? String(maxVal) : '',
    optionsText: options.join('\n'),
  };
}

/**
 * Reorder a list of field drafts immutably.
 */
export function moveFormFieldDraft(fields = [], fromIndex, toIndex) {
  const list = Array.isArray(fields) ? [...fields] : [];
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length ||
    fromIndex === toIndex
  ) {
    return list;
  }
  const [moved] = list.splice(fromIndex, 1);
  list.splice(toIndex, 0, moved);
  return list;
}

/**
 * Validate builder inputs and construct an exact backend EventFormCreateRequest /
 * EventFormUpdateRequest payload (matching backend/app/schemas/form.py).
 */
export function validateAndBuildFormPayload({ title = '', isActive = true, fields = [] } = {}) {
  const errors = [];
  const cleanedTitle = String(title || '').trim();

  if (cleanedTitle.length < 2) {
    errors.push('Form title must be at least 2 characters.');
  } else if (cleanedTitle.length > 200) {
    errors.push('Form title must be at most 200 characters.');
  }

  if (!Array.isArray(fields) || fields.length === 0) {
    errors.push('Add at least one field to the form.');
  }

  const builtFields = [];

  (Array.isArray(fields) ? fields : []).forEach((draft, idx) => {
    const position = idx + 1;
    const label = String(draft?.label || '').trim();
    const fieldType = draft?.field_type;

    if (!label) {
      errors.push(`Field #${position}: label is required.`);
    } else if (label.length > 200) {
      errors.push(`Field #${position}: label must be at most 200 characters.`);
    }

    if (!FORM_FIELD_TYPES.includes(fieldType)) {
      errors.push(`Field #${position}: unsupported field type.`);
      return;
    }

    let optionsJson = null;
    if (fieldType === 'DROPDOWN' || fieldType === 'MULTIPLE_CHOICE') {
      const rawLines = String(draft?.optionsText || '').split(/\r?\n/);
      const cleaned = rawLines.map((line) => line.trim()).filter((line) => line.length > 0);
      if (cleaned.length === 0) {
        errors.push(`Field #${position} (${label || fieldType}): add at least one option.`);
      } else if (new Set(cleaned).size !== cleaned.length) {
        errors.push(`Field #${position} (${label || fieldType}): options must be unique.`);
      } else {
        optionsJson = cleaned;
      }
    }

    const rules = {};
    if (fieldType === 'TEXT') {
      if (draft?.multiline) {
        rules.multiline = true;
      }
      const hasMin = String(draft?.min_length ?? '').trim() !== '';
      const hasMax = String(draft?.max_length ?? '').trim() !== '';
      const minLen = hasMin ? Number(draft.min_length) : null;
      const maxLen = hasMax ? Number(draft.max_length) : null;

      if (hasMin && (!Number.isInteger(minLen) || minLen < 0)) {
        errors.push(`Field #${position}: minimum length must be a non-negative integer.`);
      }
      if (hasMax && (!Number.isInteger(maxLen) || maxLen < 0)) {
        errors.push(`Field #${position}: maximum length must be a non-negative integer.`);
      }
      if (
        hasMin &&
        hasMax &&
        Number.isInteger(minLen) &&
        Number.isInteger(maxLen) &&
        minLen > maxLen
      ) {
        errors.push(`Field #${position}: minimum length cannot exceed maximum length.`);
      }
      if (hasMin && Number.isInteger(minLen) && minLen >= 0) {
        rules.min_length = minLen;
      }
      if (hasMax && Number.isInteger(maxLen) && maxLen >= 0) {
        rules.max_length = maxLen;
      }
    }

    if (fieldType === 'NUMBER') {
      const hasMin = String(draft?.min_value ?? '').trim() !== '';
      const hasMax = String(draft?.max_value ?? '').trim() !== '';
      const minVal = hasMin ? Number(draft.min_value) : null;
      const maxVal = hasMax ? Number(draft.max_value) : null;

      if (hasMin && !Number.isFinite(minVal)) {
        errors.push(`Field #${position}: minimum value must be a valid number.`);
      }
      if (hasMax && !Number.isFinite(maxVal)) {
        errors.push(`Field #${position}: maximum value must be a valid number.`);
      }
      if (
        hasMin &&
        hasMax &&
        Number.isFinite(minVal) &&
        Number.isFinite(maxVal) &&
        minVal > maxVal
      ) {
        errors.push(`Field #${position}: minimum value cannot exceed maximum value.`);
      }
      if (hasMin && Number.isFinite(minVal)) {
        rules.min_value = minVal;
      }
      if (hasMax && Number.isFinite(maxVal)) {
        rules.max_value = maxVal;
      }
    }

    builtFields.push({
      label,
      field_type: fieldType,
      is_required: Boolean(draft?.is_required),
      validation_rules_json: Object.keys(rules).length > 0 ? rules : null,
      options_json: optionsJson,
      display_order: idx,
    });
  });

  if (errors.length > 0) {
    return { valid: false, payload: null, errors };
  }

  return {
    valid: true,
    payload: {
      title: cleanedTitle,
      is_active: Boolean(isActive),
      fields: builtFields,
    },
    errors: [],
  };
}

/**
 * Determine whether saving an update requires a versioning confirmation warning.
 * The backend creates a new version automatically when responses already exist.
 */
export function shouldConfirmVersionedUpdate(editingForm) {
  return Boolean(editingForm?.id);
}

/**
 * Build a lookup map from field_id -> field metadata across one or more EventForm objects.
 */
export function buildFieldMetaMap(forms = []) {
  const map = new Map();
  for (const form of Array.isArray(forms) ? forms : []) {
    if (!form) continue;
    for (const field of sortFormFields(form.fields)) {
      if (!field?.id) continue;
      map.set(field.id, {
        ...field,
        formId: form.id,
        formTitle: form.title || 'Registration Form',
        formVersion: form.version_number ?? null,
      });
    }
  }
  return map;
}

/**
 * Format a persisted answer_value_json according to its field_type for display.
 * Handles dates, multiple-choice lists, checkboxes, numbers, text, and empty optional answers.
 */
export function formatFormAnswerDisplay(value, fieldType) {
  if (value === undefined || value === null) {
    return '— (Not answered)';
  }

  if (fieldType === 'CHECKBOX') {
    return value === true ? 'Yes (Checked)' : 'No (Unchecked)';
  }

  if (fieldType === 'MULTIPLE_CHOICE') {
    if (Array.isArray(value)) {
      return value.length > 0 ? value.join(', ') : '— (No selection)';
    }
    return String(value);
  }

  if (fieldType === 'DATE') {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [y, m, d] = value.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d));
      if (!Number.isNaN(dt.getTime())) {
        return dt.toLocaleDateString(undefined, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          timeZone: 'UTC',
        });
      }
    }
    return String(value);
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : '— (Not answered)';
  }

  if (Array.isArray(value)) {
    return value.length > 0 ? value.join(', ') : '— (Not answered)';
  }

  return String(value);
}

/**
 * Map a backend FormResponseDetail into display-ready rows without exposing raw internal IDs unnecessarily.
 */
export function normalizeFormResponseForDisplay(response, fieldMetaMap = new Map()) {
  const answers = Array.isArray(response?.answers) ? response.answers : [];
  const mappedAnswers = answers.map((ans, idx) => {
    const meta = fieldMetaMap instanceof Map ? fieldMetaMap.get(ans.field_id) : null;
    const fieldType = meta?.field_type || null;
    const label = meta?.label || `Archived Field #${idx + 1}`;
    return {
      key: ans.id || ans.field_id || `ans-${idx}`,
      fieldId: ans.field_id,
      label,
      fieldType,
      displayOrder: Number.isFinite(Number(meta?.display_order)) ? Number(meta.display_order) : 9999 + idx,
      displayValue: formatFormAnswerDisplay(ans.answer_value_json, fieldType),
    };
  });

  mappedAnswers.sort((a, b) => a.displayOrder - b.displayOrder);

  const registrationType = response?.team_application_id
    ? 'Team Application'
    : response?.ticket_id
      ? 'Individual Ticket'
      : 'Registration';

  return {
    id: response?.id,
    formId: response?.form_id,
    submittedAt: response?.submitted_at || null,
    registrationType,
    answers: mappedAnswers,
  };
}

/**
 * Compute pagination metadata from backend FormResponseListResponse.
 */
export function computeResponsePagination({ total = 0, limit = 50, offset = 0 } = {}) {
  const safeLimit = Math.max(1, Number(limit) || 50);
  const safeTotal = Math.max(0, Number(total) || 0);
  const safeOffset = Math.max(0, Number(offset) || 0);
  const pageCount = Math.max(1, Math.ceil(safeTotal / safeLimit));
  const currentPage = Math.min(pageCount, Math.floor(safeOffset / safeLimit) + 1);
  const start = safeTotal === 0 ? 0 : Math.min(safeTotal, safeOffset + 1);
  const end = safeTotal === 0 ? 0 : Math.min(safeTotal, safeOffset + safeLimit);
  return {
    currentPage,
    pageCount,
    hasPrev: safeOffset > 0,
    hasNext: safeOffset + safeLimit < safeTotal,
    prevOffset: Math.max(0, safeOffset - safeLimit),
    nextOffset: safeOffset + safeLimit,
    start,
    end,
    total: safeTotal,
  };
}

/**
 * Extract only safe UUID query params (`event`, `form`) from `#form-responses?event=...&form=...`.
 */
export function parseFormResponsesQuery(hash = '') {
  const raw = typeof hash === 'string' ? hash : '';
  const idx = raw.indexOf('?');
  if (idx === -1) return { eventId: null, formId: null };
  const params = new URLSearchParams(raw.slice(idx + 1));
  const uuidRe = /^[0-9a-f-]{36}$/i;
  const rawEvent = params.get('event');
  const rawForm = params.get('form');
  return {
    eventId: rawEvent && uuidRe.test(rawEvent.trim()) ? rawEvent.trim() : null,
    formId: rawForm && uuidRe.test(rawForm.trim()) ? rawForm.trim() : null,
  };
}

/**
 * Determine which authorized event should be selected in FormResponsesPage.
 * Applies `initialEventId` only once when authorized events load; subsequent manual
 * selections by the user are preserved as long as they remain authorized.
 */
export function resolveSelectedResponseEvent({
  authorizedEvents = [],
  initialEventId = null,
  currentEventId = '',
  hasAppliedInitial = false,
} = {}) {
  if (!Array.isArray(authorizedEvents) || authorizedEvents.length === 0) {
    return { nextEventId: '', appliedInitial: hasAppliedInitial };
  }

  const isAuthorized = (id) => Boolean(id) && authorizedEvents.some((ev) => ev && ev.id === id);

  if (!hasAppliedInitial && isAuthorized(initialEventId)) {
    return { nextEventId: initialEventId, appliedInitial: true };
  }

  if (isAuthorized(currentEventId)) {
    return { nextEventId: currentEventId, appliedInitial: true };
  }

  return { nextEventId: authorizedEvents[0].id, appliedInitial: true };
}

/**
 * Lightweight request-generation guard preventing stale overlapping responses
 * or post-unmount callbacks from overwriting current UI state.
 */
export function createRequestGuard() {
  let latestId = 0;
  return {
    next() {
      latestId += 1;
      return latestId;
    },
    isLatest(requestId) {
      return requestId === latestId;
    },
    invalidate() {
      latestId += 1;
    },
  };
}
