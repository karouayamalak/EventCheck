/**
 * Centralized browser token storage for EventCheck Bearer JWT sessions.
 *
 * Security trade-off:
 * Storing the JWT in `localStorage` allows session persistence across page reloads
 * without requiring backend cookie changes, but makes the token accessible to any
 * JavaScript running on the same origin if an XSS vulnerability occurs.
 * To mitigate risk:
 * - All token reads/writes are isolated in this module.
 * - Passwords are never stored anywhere in the browser.
 * - Tokens are never logged to the console.
 * - Any HTTP 401 response immediately clears the stored token.
 */

export const AUTH_TOKEN_STORAGE_KEY = 'eventcheck_access_token';

function resolveStorage(storage) {
  if (storage !== undefined) {
    return storage;
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function getStoredToken(storage) {
  const target = resolveStorage(storage);
  if (!target) return null;
  try {
    const value = target.getItem(AUTH_TOKEN_STORAGE_KEY);
    return value && value.trim() ? value : null;
  } catch {
    return null;
  }
}

export function setStoredToken(token, storage) {
  const target = resolveStorage(storage);
  if (!target || !token) return;
  try {
    target.setItem(AUTH_TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota or private-mode access errors.
  }
}

export function clearStoredToken(storage) {
  const target = resolveStorage(storage);
  if (!target) return;
  try {
    target.removeItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage access errors.
  }
}
