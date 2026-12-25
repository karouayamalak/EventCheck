import { parseFormResponsesQuery } from './formHelpers.js';

const CLUB_HASH_RE = /^#club\/([a-z0-9-]+)$/i;
const PROTECTED_VIEWS = new Set(['account', 'passes', 'scanner', 'attendance', 'teams', 'applications', 'forms', 'form-responses', 'notifications', 'clubs-manage', 'club-studio', 'events-manage', 'organizers-manage']);
const AUTH_VIEWS = new Set(['login', 'register']);
const UUID_RE = /^[0-9a-f-]{36}$/i;

/**
 * Sanitize an optional return-to hash so post-login navigation stays inside the app
 * and never loops back into #login or #register.
 */
export function sanitizeReturnHash(candidate) {
  if (typeof candidate !== 'string') return null;
  const trimmed = candidate.trim();
  if (!trimmed.startsWith('#')) return null;

  const [base] = trimmed.split('?');
  const lowerBase = base.toLowerCase();
  if (lowerBase === '#login' || lowerBase === '#register' || lowerBase === '#') {
    return null;
  }

  if (
    lowerBase === '#account' ||
    lowerBase === '#passes' ||
    lowerBase === '#scanner' ||
    lowerBase === '#attendance' ||
    lowerBase === '#teams' ||
    lowerBase === '#applications' ||
    lowerBase === '#forms' ||
    lowerBase === '#form-responses' ||
    lowerBase === '#notifications' ||
    lowerBase === '#clubs-manage' ||
    lowerBase === '#club-studio' ||
    lowerBase === '#events-manage' ||
    lowerBase === '#organizers-manage' ||
    CLUB_HASH_RE.test(base) ||
    /^#section-[a-z0-9-]+$/i.test(base)
  ) {
    if (lowerBase === '#teams' && trimmed.includes('?')) {
      const q = trimmed.split('?')[1] || '';
      const eventId = new URLSearchParams(q).get('event');
      if (eventId && UUID_RE.test(eventId.trim())) {
        return `#teams?event=${eventId.trim()}`;
      }
      return '#teams';
    }
    if (lowerBase === '#form-responses' && trimmed.includes('?')) {
      const { eventId, formId } = parseFormResponsesQuery(trimmed);
      const safe = new URLSearchParams();
      if (eventId) safe.set('event', eventId);
      if (formId) safe.set('form', formId);
      const qs = safe.toString();
      return qs ? `#form-responses?${qs}` : '#form-responses';
    }
    return trimmed;
  }

  return null;
}

/**
 * Parse window.location.hash into a structured frontend route descriptor.
 */
export function parseHashRoute(hash = '') {
  const raw = typeof hash === 'string' ? hash.trim() : '';
  if (!raw || raw === '#') {
    return { view: 'landing', clubSlug: null, redirectTo: null };
  }

  const [basePart, queryPart = ''] = raw.split('?');
  const lowerBase = basePart.toLowerCase();

  const clubMatch = basePart.match(CLUB_HASH_RE);
  if (clubMatch) {
    return {
      view: 'club',
      clubSlug: clubMatch[1].toLowerCase(),
      redirectTo: null,
    };
  }

  if (lowerBase === '#login' || lowerBase === '#register') {
    const params = new URLSearchParams(queryPart);
    const redirectTo = sanitizeReturnHash(params.get('next'));
    return {
      view: lowerBase.slice(1),
      clubSlug: null,
      redirectTo,
    };
  }

  if (lowerBase === '#teams') {
    const params = new URLSearchParams(queryPart);
    const rawEventId = params.get('event');
    const eventId = rawEventId && UUID_RE.test(rawEventId.trim()) ? rawEventId.trim() : null;
    return {
      view: 'teams',
      clubSlug: null,
      redirectTo: null,
      eventId,
    };
  }

  if (lowerBase === '#form-responses') {
    const { eventId, formId } = parseFormResponsesQuery(raw);
    return {
      view: 'form-responses',
      clubSlug: null,
      redirectTo: null,
      eventId,
      formId,
    };
  }

  if (
    lowerBase === '#account' ||
    lowerBase === '#passes' ||
    lowerBase === '#scanner' ||
    lowerBase === '#attendance' ||
    lowerBase === '#applications' ||
    lowerBase === '#forms' ||
    lowerBase === '#notifications' ||
    lowerBase === '#clubs-manage' ||
    lowerBase === '#club-studio' ||
    lowerBase === '#events-manage' ||
    lowerBase === '#organizers-manage'
  ) {
    return {
      view: lowerBase.slice(1),
      clubSlug: null,
      redirectTo: null,
    };
  }

  return { view: 'landing', clubSlug: null, redirectTo: null };
}

export function buildLoginHash(redirectTo = null) {
  const safe = sanitizeReturnHash(redirectTo);
  return safe ? `#login?next=${encodeURIComponent(safe)}` : '#login';
}

export function isProtectedView(view) {
  return PROTECTED_VIEWS.has(view);
}

export function isAuthView(view) {
  return AUTH_VIEWS.has(view);
}

export function resolvePostAuthHash(redirectTo = null) {
  return sanitizeReturnHash(redirectTo) || '#account';
}
