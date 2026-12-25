const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8000';
export const API_V1_PREFIX = '/api/v1';

/**
 * Resolve the backend base URL from Vite environment configuration.
 * Falls back to http://127.0.0.1:8000 for local development.
 */
export function getApiBaseUrl() {
  const configured =
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.VITE_API_BASE_URL
      : undefined;
  const raw = typeof configured === 'string' && configured.trim() ? configured.trim() : DEFAULT_API_BASE_URL;
  return raw.replace(/\/+$/, '');
}

/**
 * Build a full /api/v1 URL from a relative endpoint path.
 */
export function buildApiUrl(path) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${getApiBaseUrl()}${API_V1_PREFIX}${normalizedPath}`;
}

/**
 * Extract a human-readable message from FastAPI's error payload (`detail` string or validation list).
 */
export function extractErrorDetail(payload, fallbackMessage) {
  if (!payload || typeof payload !== 'object') {
    return fallbackMessage;
  }

  const { detail } = payload;
  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }

  if (Array.isArray(detail) && detail.length > 0) {
    const messages = detail
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object' && typeof item.msg === 'string') {
          const field = Array.isArray(item.loc) ? item.loc[item.loc.length - 1] : null;
          return field && field !== 'body' ? `${field}: ${item.msg}` : item.msg;
        }
        return null;
      })
      .filter(Boolean);

    if (messages.length > 0) {
      return messages.join('; ');
    }
  }

  return fallbackMessage;
}

/**
 * Normalized API / network error with explicit flags for 401 session expiry and network failures.
 */
export class ApiError extends Error {
  constructor(message, { status = 0, detail = null, isNetworkError = false } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
    this.isUnauthorized = status === 401;
    this.isNetworkError = isNetworkError;
  }
}

/**
 * Execute an HTTP request against the EventCheck FastAPI backend using native fetch.
 * Never logs tokens, passwords, or request bodies.
 */
export async function apiRequest(path, { method = 'GET', token = null, body, headers = {} } = {}) {
  const url = buildApiUrl(path);
  const requestHeaders = {
    Accept: 'application/json',
    ...headers,
  };

  if (token) {
    requestHeaders.Authorization = `Bearer ${token}`;
  }

  const fetchOptions = {
    method,
    headers: requestHeaders,
  };

  if (body !== undefined) {
    requestHeaders['Content-Type'] = 'application/json';
    fetchOptions.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(url, fetchOptions);
  } catch {
    throw new ApiError('Network error: unable to reach the EventCheck API.', {
      status: 0,
      isNetworkError: true,
    });
  }

  if (response.status === 204) {
    return null;
  }

  const contentType = response.headers?.get?.('content-type') || '';
  const isJson = contentType.includes('application/json');
  let payload = null;

  if (isJson) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const fallback = `Request failed with status ${response.status}.`;
    const message = extractErrorDetail(payload, fallback);
    throw new ApiError(message, {
      status: response.status,
      detail: payload?.detail ?? null,
      isNetworkError: false,
    });
  }

  return payload;
}

export function apiGet(path, options = {}) {
  return apiRequest(path, { ...options, method: 'GET' });
}

export function apiPost(path, body, options = {}) {
  return apiRequest(path, { ...options, method: 'POST', body });
}

export function apiPut(path, body, options = {}) {
  return apiRequest(path, { ...options, method: 'PUT', body });
}

export function apiPatch(path, body, options = {}) {
  return apiRequest(path, { ...options, method: 'PATCH', body });
}

export function apiDelete(path, options = {}) {
  return apiRequest(path, { ...options, method: 'DELETE' });
}
