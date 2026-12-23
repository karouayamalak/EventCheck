const CLUB_HASH_RE = /^#club\/([a-z0-9-]+)$/i;
const PROTECTED_VIEWS = new Set(['account', 'passes', 'scanner', 'attendance']);
const AUTH_VIEWS = new Set(['login', 'register']);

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
    CLUB_HASH_RE.test(base) ||
    /^#section-[a-z0-9-]+$/i.test(base)
  ) {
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

  if (
    lowerBase === '#account' ||
    lowerBase === '#passes' ||
    lowerBase === '#scanner' ||
    lowerBase === '#attendance'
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
