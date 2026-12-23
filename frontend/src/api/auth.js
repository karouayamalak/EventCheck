import { apiGet, apiPost } from './client.js';

/**
 * Authenticate with email and password.
 * Returns `{ access_token, token_type }`.
 */
export function login(email, password) {
  return apiPost('/auth/login', { email, password });
}

/**
 * Register a new participant account.
 * Returns the created UserResponse (does not return an access token or log the user in).
 */
export function register(email, password, full_name, student_id) {
  const payload = {
    email,
    password,
    full_name,
  };
  if (student_id !== undefined && student_id !== null && String(student_id).trim() !== '') {
    payload.student_id = String(student_id).trim();
  }
  return apiPost('/auth/register', payload);
}

/**
 * Fetch the currently authenticated user's profile (`UserResponse`).
 */
export function getMe(token) {
  return apiGet('/auth/me', { token });
}

/**
 * Fetch clubs the authenticated user is authorized to manage (`list[ClubResponse]`).
 */
export function getMyManagedClubs(token) {
  return apiGet('/clubs/me', { token });
}

/**
 * Fetch active event organizer assignments and exact permissions (`list[MyOrganizerAssignmentResponse]`).
 */
export function getMyOrganizerAssignments(token) {
  return apiGet('/organizers/me', { token });
}

/**
 * Search active users by email (admin prefix or manager exact normalized email).
 */
export function searchUsersByEmail(token, email) {
  const encoded = encodeURIComponent(email);
  return apiGet(`/users/search?email=${encoded}`, { token });
}
