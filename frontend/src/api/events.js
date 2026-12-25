import { apiGet, apiPatch, apiPost } from './client.js';

/**
 * Create a DRAFT event under an ACTIVE club (owning Club Manager or University Admin).
 * POST /api/v1/clubs/{club_id}/events
 */
export function createEvent(token, clubId, payload) {
  return apiPost(`/clubs/${encodeURIComponent(clubId)}/events`, payload, { token });
}

/**
 * List events with optional management filters (`club_id`, `status`, `registration_type`).
 * GET /api/v1/events
 */
export function listEvents(token = null, { clubId, status, registrationType } = {}) {
  const params = new URLSearchParams();
  if (clubId) {
    params.set('club_id', clubId);
  }
  if (status) {
    params.set('status', status);
  }
  if (registrationType) {
    params.set('registration_type', registrationType);
  }
  const query = params.toString();
  return apiGet(query ? `/events?${query}` : '/events', { token });
}

/**
 * Retrieve event details (non-PUBLISHED requires owning Club Manager or University Admin).
 * GET /api/v1/events/{event_id}
 */
export function getEventById(eventId, { token = null } = {}) {
  return apiGet(`/events/${encodeURIComponent(eventId)}`, { token });
}

/**
 * Update an event (owning Club Manager or University Admin).
 * PATCH /api/v1/events/{event_id}
 */
export function updateEvent(token, eventId, payload) {
  return apiPatch(`/events/${encodeURIComponent(eventId)}`, payload, { token });
}

/**
 * Publish a DRAFT event (requires at least one active ticket category).
 * POST /api/v1/events/{event_id}/publish
 */
export function publishEvent(token, eventId, { openRegistration = true } = {}) {
  return apiPost(
    `/events/${encodeURIComponent(eventId)}/publish`,
    { open_registration: openRegistration },
    { token }
  );
}

/**
 * Cancel a DRAFT or PUBLISHED event and close its registration.
 * POST /api/v1/events/{event_id}/cancel
 */
export function cancelEvent(token, eventId) {
  return apiPost(`/events/${encodeURIComponent(eventId)}/cancel`, undefined, { token });
}

/**
 * List ticket categories for an event.
 * GET /api/v1/events/{event_id}/categories
 */
export function listEventCategories(eventId, { token = null } = {}) {
  return apiGet(`/events/${encodeURIComponent(eventId)}/categories`, { token });
}

/**
 * Create a ticket category for an event (owning Club Manager or University Admin).
 * POST /api/v1/events/{event_id}/categories
 */
export function createEventCategory(token, eventId, payload) {
  return apiPost(`/events/${encodeURIComponent(eventId)}/categories`, payload, { token });
}

/**
 * Update a ticket category for an event (owning Club Manager or University Admin).
 * PATCH /api/v1/events/{event_id}/categories/{category_id}
 */
export function updateEventCategory(token, eventId, categoryId, payload) {
  return apiPatch(
    `/events/${encodeURIComponent(eventId)}/categories/${encodeURIComponent(categoryId)}`,
    payload,
    { token }
  );
}
