/**
 * Shared management helpers extracted from Club, Event, and Organizer pages.
 */

export const STATUS_BADGE_STYLES = {
  ACTIVE: { bg: '#e6f6ec', color: '#135c31' },
  PUBLISHED: { bg: '#e6f6ec', color: '#135c31' },
  PENDING: { bg: '#fff7d6', color: '#735100' },
  DRAFT: { bg: '#fff7d6', color: '#735100' },
  SUSPENDED: { bg: '#fdecea', color: '#9c231b' },
  CANCELLED: { bg: '#fdecea', color: '#9c231b' },
  COMPLETED: { bg: '#f1f3f5', color: '#495057' },
};

const DEFAULT_BADGE_STYLE = { bg: '#f1f3f5', color: '#495057' };

export function getStatusBadgeStyle(status) {
  const key = String(status || '').trim().toUpperCase();
  return STATUS_BADGE_STYLES[key] || DEFAULT_BADGE_STYLE;
}

/**
 * Create a standardized API error handler that logs out on 401 and forwards
 * a readable error message otherwise.
 */
export function createApiErrorHandler({ logout, setError }) {
  return (err, fallback = 'Request failed. Please try again.') => {
    if (err?.isUnauthorized || err?.status === 401) {
      logout?.();
      return true;
    }
    setError?.(err?.message || fallback);
    return false;
  };
}

/**
 * Load events authorized for the current management user:
 * - University Admins fetch all events via `listEventsFn(token, { clubId, status })`.
 * - Club Managers load their managed clubs via `listMyManagedClubsFn(token)` and
 *   fetch events scoped to those clubs.
 */
export async function loadAuthorizedEventsForScope({
  token,
  isUniversityAdmin = false,
  clubFilter = '',
  scopeFilter = '',
  statusFilter = '',
  listEventsFn,
  listMyManagedClubsFn,
}) {
  if (!token) {
    return { clubs: [], events: [] };
  }

  if (isUniversityAdmin) {
    const filters = {
      clubId: scopeFilter === 'SCHOOL' ? undefined : clubFilter || undefined,
      status: statusFilter || undefined,
    };
    if (scopeFilter) {
      filters.scope = scopeFilter;
    }
    const events = await listEventsFn(token, filters);
    return {
      clubs: null,
      events: Array.isArray(events) ? events : [],
    };
  }

  if (scopeFilter === 'SCHOOL') {
    return { clubs: [], events: [] };
  }

  const managed = await listMyManagedClubsFn(token);
  const safeClubs = Array.isArray(managed) ? managed : [];
  const effectiveClubId = clubFilter || (safeClubs.length === 1 ? safeClubs[0].id : '');
  const targetClubs = effectiveClubId
    ? safeClubs.filter((c) => c.id === effectiveClubId)
    : safeClubs;

  const batches = await Promise.all(
    targetClubs.map((c) =>
      listEventsFn(token, {
        clubId: c.id,
        status: statusFilter || undefined,
      })
    )
  );

  return {
    clubs: safeClubs,
    events: batches.flat().filter(Boolean),
  };
}
