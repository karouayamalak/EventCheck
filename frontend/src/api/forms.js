import { apiGet, apiPost, apiPut } from './client.js';

/**
 * Create a new versioned registration form for an event.
 * POST /api/v1/events/{event_id}/forms
 */
export function createEventForm(token, eventId, payload) {
  return apiPost(`/events/${encodeURIComponent(eventId)}/forms`, payload, { token });
}

/**
 * List all form versions for an event (owning club manager or admin).
 * GET /api/v1/events/{event_id}/forms
 */
export function listEventForms(token, eventId) {
  return apiGet(`/events/${encodeURIComponent(eventId)}/forms`, { token });
}

/**
 * Update a form or create a new version if responses already exist.
 * PUT /api/v1/events/{event_id}/forms/{form_id}
 */
export function updateEventForm(token, eventId, formId, payload) {
  return apiPut(
    `/events/${encodeURIComponent(eventId)}/forms/${encodeURIComponent(formId)}`,
    payload,
    { token }
  );
}

/**
 * Activate a specific event form version.
 * POST /api/v1/events/{event_id}/forms/{form_id}/activate
 */
export function activateEventForm(token, eventId, formId) {
  return apiPost(
    `/events/${encodeURIComponent(eventId)}/forms/${encodeURIComponent(formId)}/activate`,
    undefined,
    { token }
  );
}

/**
 * Deactivate a specific event form version.
 * POST /api/v1/events/{event_id}/forms/{form_id}/deactivate
 */
export function deactivateEventForm(token, eventId, formId) {
  return apiPost(
    `/events/${encodeURIComponent(eventId)}/forms/${encodeURIComponent(formId)}/deactivate`,
    undefined,
    { token }
  );
}

/**
 * Retrieve the active registration form for an event (public for PUBLISHED events).
 * GET /api/v1/events/{event_id}/form
 */
export function getActiveEventForm(eventId, { token = null } = {}) {
  return apiGet(`/events/${encodeURIComponent(eventId)}/form`, { token });
}

/**
 * Submit answers to an event's active registration form.
 * POST /api/v1/events/{event_id}/form/responses
 * Payload must include exactly one of `ticket_id` or `team_application_id`.
 */
export function submitEventFormResponse(token, eventId, payload) {
  return apiPost(`/events/${encodeURIComponent(eventId)}/form/responses`, payload, { token });
}

/**
 * List paginated form responses for an event (requires VIEW_FORM_RESPONSES).
 * GET /api/v1/events/{event_id}/form/responses
 */
export function listEventFormResponses(token, eventId, { formId, limit = 50, offset = 0 } = {}) {
  const params = new URLSearchParams();
  if (formId) {
    params.set('form_id', formId);
  }
  params.set('limit', String(limit));
  params.set('offset', String(offset));
  const query = params.toString();
  return apiGet(`/events/${encodeURIComponent(eventId)}/form/responses?${query}`, { token });
}
