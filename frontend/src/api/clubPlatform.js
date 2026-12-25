import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from './client.js';

export const CLUB_TEMPLATE_KEYS = ['minimal', 'default', 'ldc', 'orico', 'nexus', 'rasa'];
export const WEBSITE_SECTION_TYPES = ['ABOUT', 'HIGHLIGHTS', 'ACTIVITIES', 'ACHIEVEMENTS', 'MEDIA', 'CUSTOM'];
export const LEADERSHIP_ROLE_TIERS = ['PRESIDENT', 'MANAGER', 'BOARD'];
export const EVENT_MEDIA_TYPES = ['COVER', 'IMAGE', 'PROMO'];

/**
 * Retrieve a club's website configuration (managers/admins also receive draft_sections).
 * GET /api/v1/clubs/{club_id}/website
 */
export function getClubWebsite(clubId, { token = null } = {}) {
  return apiGet(`/clubs/${encodeURIComponent(clubId)}/website`, { token });
}

/**
 * Save a club's draft website configuration (club manager or admin).
 * PUT /api/v1/clubs/{club_id}/website/draft
 */
export function saveClubWebsiteDraft(token, clubId, payload) {
  return apiPut(`/clubs/${encodeURIComponent(clubId)}/website/draft`, payload, { token });
}

/**
 * Publish a club's saved draft website configuration (club manager or admin).
 * POST /api/v1/clubs/{club_id}/website/publish
 */
export function publishClubWebsite(token, clubId) {
  return apiPost(`/clubs/${encodeURIComponent(clubId)}/website/publish`, undefined, { token });
}

/**
 * List a club's leadership/board members (ordered PRESIDENT -> MANAGER -> BOARD).
 * GET /api/v1/clubs/{club_id}/leadership
 */
export function listClubLeadership(clubId, { token = null, includeInactive = false } = {}) {
  const query = includeInactive ? '?include_inactive=true' : '';
  return apiGet(`/clubs/${encodeURIComponent(clubId)}/leadership${query}`, { token });
}

/**
 * Add a leadership/board member to a club.
 * POST /api/v1/clubs/{club_id}/leadership
 */
export function addClubLeadershipMember(token, clubId, payload) {
  return apiPost(`/clubs/${encodeURIComponent(clubId)}/leadership`, payload, { token });
}

/**
 * Update a leadership/board member.
 * PATCH /api/v1/clubs/{club_id}/leadership/{member_id}
 */
export function updateClubLeadershipMember(token, clubId, memberId, payload) {
  return apiPatch(
    `/clubs/${encodeURIComponent(clubId)}/leadership/${encodeURIComponent(memberId)}`,
    payload,
    { token }
  );
}

/**
 * Delete a leadership/board member (204 No Content).
 * DELETE /api/v1/clubs/{club_id}/leadership/{member_id}
 */
export function deleteClubLeadershipMember(token, clubId, memberId) {
  return apiDelete(
    `/clubs/${encodeURIComponent(clubId)}/leadership/${encodeURIComponent(memberId)}`,
    { token }
  );
}

/**
 * List ordered locations for an event.
 * GET /api/v1/events/{event_id}/locations
 */
export function listEventLocations(eventId, { token = null } = {}) {
  return apiGet(`/events/${encodeURIComponent(eventId)}/locations`, { token });
}

/**
 * Replace an event's ordered list of locations.
 * PUT /api/v1/events/{event_id}/locations
 */
export function replaceEventLocations(token, eventId, locations) {
  return apiPut(`/events/${encodeURIComponent(eventId)}/locations`, { locations }, { token });
}

/**
 * List ordered URL-based media references for an event.
 * GET /api/v1/events/{event_id}/media
 */
export function listEventMedia(eventId, { token = null } = {}) {
  return apiGet(`/events/${encodeURIComponent(eventId)}/media`, { token });
}

/**
 * Replace an event's ordered list of URL-based media references.
 * PUT /api/v1/events/{event_id}/media
 */
export function replaceEventMedia(token, eventId, media) {
  return apiPut(`/events/${encodeURIComponent(eventId)}/media`, { media }, { token });
}
