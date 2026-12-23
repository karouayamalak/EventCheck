import {
  getMe,
  getMyManagedClubs,
  getMyOrganizerAssignments,
  login as apiLogin,
  register as apiRegister,
} from '../api/auth.js';
import { clearStoredToken, getStoredToken, setStoredToken } from './tokenStorage.js';

export const EMPTY_AUTH_STATE = Object.freeze({
  user: null,
  token: null,
  managedClubs: [],
  organizerAssignments: [],
  loading: false,
  error: null,
});

/**
 * Derive verified role flags strictly from backend responses.
 * Never invents permissions or confuses club managers with event organizers.
 */
export function deriveAuthRoles(user, managedClubs = [], organizerAssignments = []) {
  const isUniversityAdmin = user?.platform_role?.code === 'UNIVERSITY_ADMIN';
  const isClubManager = Array.isArray(managedClubs) && managedClubs.length > 0;
  const isOrganizer = Array.isArray(organizerAssignments) && organizerAssignments.length > 0;

  return {
    isUniversityAdmin,
    isClubManager,
    isOrganizer,
  };
}

/**
 * Hydrate `/auth/me`, `/clubs/me`, and `/organizers/me` for a given Bearer token.
 * Clears stored token only on 401 Unauthorized; preserves token on temporary network errors.
 */
export async function hydrateSession(token, deps = {}) {
  const fetchMe = deps.getMe || getMe;
  const fetchClubs = deps.getMyManagedClubs || getMyManagedClubs;
  const fetchAssignments = deps.getMyOrganizerAssignments || getMyOrganizerAssignments;
  const storage = deps.storage;

  if (!token) {
    return {
      ...EMPTY_AUTH_STATE,
    };
  }

  try {
    const [user, managedClubs, organizerAssignments] = await Promise.all([
      fetchMe(token),
      fetchClubs(token),
      fetchAssignments(token),
    ]);

    return {
      user,
      token,
      managedClubs: Array.isArray(managedClubs) ? managedClubs : [],
      organizerAssignments: Array.isArray(organizerAssignments) ? organizerAssignments : [],
      loading: false,
      error: null,
    };
  } catch (err) {
    if (err?.isUnauthorized || err?.status === 401) {
      clearStoredToken(storage);
      return {
        ...EMPTY_AUTH_STATE,
        error: err.message || 'Session expired. Please sign in again.',
      };
    }

    // Preserve the stored token on temporary network or server errors.
    return {
      user: null,
      token,
      managedClubs: [],
      organizerAssignments: [],
      loading: false,
      error: err?.message || 'Unable to verify session right now.',
      preservedTokenOnFailure: true,
    };
  }
}

/**
 * Restore any persisted session on application startup.
 */
export async function restoreSession(deps = {}) {
  const token = getStoredToken(deps.storage);
  if (!token) {
    return { ...EMPTY_AUTH_STATE };
  }
  return hydrateSession(token, deps);
}

/**
 * Authenticate with credentials, persist token, and hydrate user + scopes.
 */
export async function performLogin(email, password, deps = {}) {
  const loginFn = deps.login || apiLogin;
  const storage = deps.storage;

  const tokenPayload = await loginFn(email, password);
  const accessToken = tokenPayload?.access_token;
  if (!accessToken) {
    throw new Error('Authentication succeeded without an access token.');
  }

  setStoredToken(accessToken, storage);
  const hydrated = await hydrateSession(accessToken, deps);
  if (!hydrated.user) {
    if (!hydrated.preservedTokenOnFailure) {
      clearStoredToken(storage);
    }
    throw new Error(hydrated.error || 'Unable to load user profile after sign in.');
  }
  return hydrated;
}

/**
 * Register a new participant account without storing a token or logging in.
 */
export async function performRegister(email, password, full_name, student_id, deps = {}) {
  const registerFn = deps.register || apiRegister;
  return registerFn(email, password, full_name, student_id);
}

/**
 * Clear stored token and reset session state.
 */
export function performLogout(deps = {}) {
  clearStoredToken(deps.storage);
  return { ...EMPTY_AUTH_STATE };
}
