import { apiDelete, apiGet, apiPatch, apiPost } from './client.js';

/**
 * Create a new club (University Admin only).
 * POST /api/v1/clubs
 */
export function createClub(token, payload) {
  return apiPost('/clubs', payload, { token });
}

/**
 * List clubs with optional administrative status filter (auth optional; non-ACTIVE requires Admin).
 * GET /api/v1/clubs
 */
export function listClubs(token = null, { status } = {}) {
  const params = new URLSearchParams();
  if (status) {
    params.set('status', status);
  }
  const query = params.toString();
  return apiGet(query ? `/clubs?${query}` : '/clubs', { token });
}

/**
 * List clubs managed by the currently authenticated user (or all clubs for Admin).
 * GET /api/v1/clubs/me
 */
export function listMyManagedClubs(token) {
  return apiGet('/clubs/me', { token });
}

/**
 * Retrieve a single club by ID (non-ACTIVE requires Admin or owning Club Manager).
 * GET /api/v1/clubs/{club_id}
 */
export function getClubById(clubId, { token = null } = {}) {
  return apiGet(`/clubs/${encodeURIComponent(clubId)}`, { token });
}

/**
 * Update a club's profile fields (owning Club Manager or University Admin).
 * PATCH /api/v1/clubs/{club_id}
 */
export function updateClubProfile(token, clubId, payload) {
  return apiPatch(`/clubs/${encodeURIComponent(clubId)}`, payload, { token });
}

/**
 * Update a club's administrative status (PENDING | ACTIVE | SUSPENDED; University Admin only).
 * PATCH /api/v1/clubs/{club_id}/status
 */
export function updateClubStatus(token, clubId, status) {
  return apiPatch(`/clubs/${encodeURIComponent(clubId)}/status`, { status }, { token });
}

/**
 * List active manager memberships for a club (owning Club Manager or University Admin).
 * GET /api/v1/clubs/{club_id}/managers
 */
export function listClubManagers(token, clubId) {
  return apiGet(`/clubs/${encodeURIComponent(clubId)}/managers`, { token });
}

/**
 * Assign or reactivate a user as club MANAGER (University Admin only).
 * POST /api/v1/clubs/{club_id}/managers
 */
export function assignClubManager(token, clubId, userId) {
  return apiPost(
    `/clubs/${encodeURIComponent(clubId)}/managers`,
    { user_id: userId },
    { token }
  );
}

/**
 * Deactivate a user's manager membership for a club (University Admin only).
 * DELETE /api/v1/clubs/{club_id}/managers/{user_id}
 */
export function deactivateClubManager(token, clubId, userId) {
  return apiDelete(
    `/clubs/${encodeURIComponent(clubId)}/managers/${encodeURIComponent(userId)}`,
    { token }
  );
}
