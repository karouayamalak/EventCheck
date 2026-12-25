import { apiDelete, apiGet, apiPost, apiPut } from './client.js';

/**
 * List organizer assignments and granted permissions for an event (owning Club Manager or Admin).
 * GET /api/v1/events/{event_id}/organizers
 */
export function listEventOrganizers(token, eventId) {
  return apiGet(`/events/${encodeURIComponent(eventId)}/organizers`, { token });
}

/**
 * Assign a user as an event organizer with explicit permission codes.
 * POST /api/v1/events/{event_id}/organizers
 */
export function assignEventOrganizer(token, eventId, { userId, permissions }) {
  return apiPost(
    `/events/${encodeURIComponent(eventId)}/organizers`,
    { user_id: userId, permissions },
    { token }
  );
}

/**
 * Replace an active organizer's permissions for an event.
 * PUT /api/v1/events/{event_id}/organizers/{organizer_id}/permissions
 */
export function updateEventOrganizerPermissions(token, eventId, organizerId, permissions) {
  return apiPut(
    `/events/${encodeURIComponent(eventId)}/organizers/${encodeURIComponent(organizerId)}/permissions`,
    { permissions },
    { token }
  );
}

/**
 * Revoke an event organizer assignment (returns 204 No Content).
 * DELETE /api/v1/events/{event_id}/organizers/{organizer_id}
 */
export function revokeEventOrganizer(token, eventId, organizerId) {
  return apiDelete(
    `/events/${encodeURIComponent(eventId)}/organizers/${encodeURIComponent(organizerId)}`,
    { token }
  );
}
