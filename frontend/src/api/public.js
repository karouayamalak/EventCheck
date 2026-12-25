import { apiGet } from './client.js';
import { CLUBS } from '../data/eventCheckData.js';

export const DEFAULT_CLUB_THEME = Object.freeze({
  bg: '#0D1326',
  surface: '#141D38',
  surfaceLight: '#1A2444',
  accent: '#304FFE',
  secondary: '#10164F',
  text: '#F5F7FF',
  accentText: '#FFFFFF',
  cardBorder: 'rgba(48, 79, 254, 0.35)',
  heroGradient: 'linear-gradient(135deg, #0D1326 0%, #16224A 100%)',
  badgeBg: 'rgba(48, 79, 254, 0.22)',
  isLight: false,
});

const MONTH_DATE_FMT = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: '2-digit',
  year: 'numeric',
});

const TIME_FMT = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
});

/**
 * Fetch active public clubs (`GET /api/v1/clubs`).
 */
export function listPublicClubs() {
  return apiGet('/clubs');
}

/**
 * Fetch a single public club by UUID (`GET /api/v1/clubs/{club_id}`).
 */
export function getPublicClub(clubId) {
  return apiGet(`/clubs/${encodeURIComponent(clubId)}`);
}

/**
 * Fetch published public events (`GET /api/v1/events`) with optional filters.
 */
export function listPublicEvents({ clubId, registrationType } = {}) {
  const params = new URLSearchParams();
  if (clubId) params.set('club_id', clubId);
  if (registrationType) params.set('registration_type', registrationType);
  const query = params.toString();
  return apiGet(query ? `/events?${query}` : '/events');
}

/**
 * Fetch a single published event by UUID (`GET /api/v1/events/{event_id}`).
 */
export function getPublicEvent(eventId) {
  return apiGet(`/events/${encodeURIComponent(eventId)}`);
}

export function formatEventDate(isoString) {
  if (!isoString) return 'Date TBA';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Date TBA';
  return MONTH_DATE_FMT.format(date);
}

export function formatEventTimeRange(startsAt, endsAt) {
  if (!startsAt) return 'Time TBA';
  const start = new Date(startsAt);
  if (Number.isNaN(start.getTime())) return 'Time TBA';
  const startText = TIME_FMT.format(start);

  if (!endsAt) return startText;
  const end = new Date(endsAt);
  if (Number.isNaN(end.getTime())) return startText;
  if (start.toDateString() !== end.toDateString()) {
    return `${startText} → ${MONTH_DATE_FMT.format(end)}`;
  }
  return `${startText} – ${TIME_FMT.format(end)}`;
}

/**
 * Derive 'upcoming' vs 'past' display state from backend status and ends_at timestamp.
 */
export function deriveEventDisplayStatus(apiEvent, nowMs = Date.now()) {
  if (!apiEvent) return 'upcoming';
  if (apiEvent.status === 'COMPLETED' || apiEvent.status === 'CANCELLED') {
    return 'past';
  }
  const endMs = apiEvent.ends_at ? Date.parse(apiEvent.ends_at) : NaN;
  if (!Number.isNaN(endMs) && endMs <= nowMs) {
    return 'past';
  }
  return 'upcoming';
}

function formatCapacityLabel(apiEvent) {
  if (apiEvent.capacity_type === 'UNLIMITED' || apiEvent.capacity == null) {
    return 'UNLIMITED';
  }
  const remaining = Math.max(0, apiEvent.capacity - (apiEvent.reserved_seats ?? 0));
  const unit = apiEvent.registration_type === 'TEAM' ? 'TEAM SLOTS' : 'SEATS LEFT';
  return `LIMITED · ${remaining} ${unit}`;
}

/**
 * Map a backend EventResponse into the shape consumed by ClubPage & bespoke club pages.
 */
export function mapApiEventToClubEvent(apiEvent, nowMs = Date.now()) {
  const isUnlimited = apiEvent.capacity_type === 'UNLIMITED' || apiEvent.capacity == null;
  const reserved = apiEvent.reserved_seats ?? 0;

  return {
    id: apiEvent.id,
    scope: apiEvent.scope || (apiEvent.club_id ? 'CLUB' : 'SCHOOL'),
    clubId: apiEvent.club_id ?? null,
    isSchoolEvent: (apiEvent.scope || (apiEvent.club_id ? 'CLUB' : 'SCHOOL')) === 'SCHOOL',
    status: deriveEventDisplayStatus(apiEvent, nowMs),
    backendStatus: apiEvent.status,
    title: apiEvent.title,
    date: formatEventDate(apiEvent.starts_at),
    time: formatEventTimeRange(apiEvent.starts_at, apiEvent.ends_at),
    venue: apiEvent.venue_name || 'ESTIN Campus',
    mode: apiEvent.registration_type || 'INDIVIDUAL',
    capacityType: apiEvent.capacity_type || 'UNLIMITED',
    seatsTotal: isUnlimited ? Math.max(reserved + 25, 50) : apiEvent.capacity,
    seatsTaken: reserved,
    outdoor: Boolean(apiEvent.is_outdoor),
    description: apiEvent.description || '',
    categories: Array.isArray(apiEvent.categories) ? apiEvent.categories : [],
    registrationStatus: apiEvent.registration_status || 'OPEN',
    registrationDeadline: apiEvent.registration_deadline || null,
    registrationType: apiEvent.registration_type || 'INDIVIDUAL',
    minimumTeamSize: apiEvent.minimum_team_size ?? null,
    maximumTeamSize: apiEvent.maximum_team_size ?? null,
    startsAt: apiEvent.starts_at,
    endsAt: apiEvent.ends_at,
    isLiveApi: true,
  };
}

/**
 * Map a backend EventResponse into the shape consumed by landing-page ScheduleSection.
 */
export function mapApiEventToScheduleItem(apiEvent, clubSlug, nowMs = Date.now()) {
  const isTeam = apiEvent.registration_type === 'TEAM';
  const isSchoolEvent = (apiEvent.scope || (apiEvent.club_id ? 'CLUB' : 'SCHOOL')) === 'SCHOOL';
  const modeParts = [
    isSchoolEvent ? 'ESTIN OFFICIAL' : null,
    isTeam ? (isSchoolEvent ? 'TEAM · ADMIN APPROVAL' : 'TEAM · CLUB APPROVAL') : 'INDIVIDUAL · FREE PASS',
  ].filter(Boolean);
  if (apiEvent.is_outdoor) {
    modeParts.push('OUTDOOR');
  }

  return {
    id: apiEvent.id,
    scope: isSchoolEvent ? 'SCHOOL' : 'CLUB',
    isSchoolEvent,
    clubId: apiEvent.club_id ?? null,
    clubSlug: isSchoolEvent ? 'estin' : clubSlug || 'unknown',
    organizerLabel: isSchoolEvent ? 'ESTIN Official' : undefined,
    date: formatEventDate(apiEvent.starts_at),
    time: apiEvent.starts_at ? TIME_FMT.format(new Date(apiEvent.starts_at)) : 'TBA',
    title: apiEvent.title,
    cta: isTeam ? 'View Team Event' : 'View Event Details',
    venue: apiEvent.venue_name || 'ESTIN Campus',
    mode: modeParts.join(' · '),
    capacity: formatCapacityLabel(apiEvent),
    outdoor: Boolean(apiEvent.is_outdoor),
    tier: isTeam ? 'hackathon' : 'conference',
    status: deriveEventDisplayStatus(apiEvent, nowMs),
    backendStatus: apiEvent.status,
    description: apiEvent.description || '',
    categories: Array.isArray(apiEvent.categories) ? apiEvent.categories : [],
    registrationStatus: apiEvent.registration_status || 'OPEN',
    registrationDeadline: apiEvent.registration_deadline || null,
    registrationType: apiEvent.registration_type || 'INDIVIDUAL',
    minimumTeamSize: apiEvent.minimum_team_size ?? null,
    maximumTeamSize: apiEvent.maximum_team_size ?? null,
    startsAt: apiEvent.starts_at,
    endsAt: apiEvent.ends_at,
    isLiveApi: true,
  };
}

function deriveShortName(name = '', slug = '') {
  const source = slug || name;
  const cleaned = source.replace(/[^a-z0-9]/gi, '').toUpperCase();
  return (cleaned || 'CLUB').slice(0, 8);
}

const CLUB_SLUG_ALIASES = Object.freeze({
  origo: 'toucan',
  rasa: 'flame',
});

/**
 * Resolve verified route/backend slug aliases to their canonical visual metadata slug.
 */
export function resolveCanonicalClubVisualSlug(slug) {
  const normalized = String(slug || '').toLowerCase();
  return CLUB_SLUG_ALIASES[normalized] || normalized;
}

/**
 * Merge a backend ClubResponse with local visual metadata (theme, assets, bespoke tagline) by slug.
 */
export function mergeClubWithVisualMetadata(apiClub, clubEvents = [], staticCatalog = CLUBS) {
  const normalizedSlug = String(apiClub.slug || '').toLowerCase();
  const visualSlug = resolveCanonicalClubVisualSlug(normalizedSlug);
  const visual = staticCatalog.find((c) => c.slug.toLowerCase() === visualSlug);

  return {
    id: apiClub.id,
    slug: normalizedSlug,
    name: apiClub.name,
    shortName: visual?.shortName || deriveShortName(apiClub.name, normalizedSlug),
    logo: apiClub.logo_url || visual?.logo || '/assets/eventcheck-logo-dark.png',
    tagline: visual?.tagline || 'ESTIN Student Club · Verified on EventCheck',
    description: apiClub.description || visual?.description || '',
    manager: visual?.manager || 'Club Management',
    membersCount: visual?.membersCount || 'Active Club',
    heroPhoto: visual?.heroPhoto || '/assets/photos/gallery-conference.jpg',
    campusBase: visual?.campusBase || 'ESTIN Campus',
    motto: visual?.motto || 'DISCOVER · PARTICIPATE · CONNECT',
    status: apiClub.status,
    theme: visual?.theme || DEFAULT_CLUB_THEME,
    events: clubEvents,
    isLiveApi: true,
  };
}

/**
 * Safe default club object when a requested slug does not match any active or fallback club.
 */
export function buildFallbackClub(slug) {
  const safeSlug = String(slug || 'club').toLowerCase();
  return {
    id: null,
    slug: safeSlug,
    name: safeSlug.toUpperCase(),
    shortName: deriveShortName(safeSlug, safeSlug),
    logo: '/assets/eventcheck-logo-dark.png',
    tagline: 'Club Directory Entry',
    description: 'No active club was found for this link in the EventCheck directory.',
    manager: 'EventCheck Directory',
    membersCount: '—',
    heroPhoto: '/assets/photos/gallery-conference.jpg',
    campusBase: 'ESTIN Campus',
    motto: 'EVERY EVENT · ONE CHECK',
    status: 'UNKNOWN',
    theme: DEFAULT_CLUB_THEME,
    events: [],
    isUnknownClub: true,
  };
}
