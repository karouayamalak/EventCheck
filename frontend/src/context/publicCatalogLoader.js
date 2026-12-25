import {
  buildFallbackClub,
  listPublicClubs,
  listPublicEvents,
  mapApiEventToClubEvent,
  mapApiEventToScheduleItem,
  mergeClubWithVisualMetadata,
} from '../api/public.js';
import { CAMPUS_EVENTS, CLUBS } from '../data/eventCheckData.js';

export async function loadPublicCatalog(deps = {}) {
  const fetchClubs = deps.listPublicClubs || listPublicClubs;
  const fetchEvents = deps.listPublicEvents || listPublicEvents;
  const staticClubs = deps.staticClubs || CLUBS;
  const staticEvents = deps.staticEvents || CAMPUS_EVENTS;
  const nowMs = deps.nowMs ?? Date.now();

  try {
    const [apiClubsRaw, apiEventsRaw] = await Promise.all([fetchClubs(), fetchEvents()]);
    const apiClubs = Array.isArray(apiClubsRaw) ? apiClubsRaw : [];
    const apiEvents = Array.isArray(apiEventsRaw) ? apiEventsRaw : [];

    const clubSlugById = new Map(
      apiClubs.map((c) => [c.id, String(c.slug || '').toLowerCase()])
    );

    const eventsByClubId = new Map();
    for (const ev of apiEvents) {
      const isSchool = ev.scope === 'SCHOOL' || ev.club_id == null;
      if (isSchool) continue;
      const mapped = mapApiEventToClubEvent(ev, nowMs);
      const list = eventsByClubId.get(ev.club_id) || [];
      list.push(mapped);
      eventsByClubId.set(ev.club_id, list);
    }

    const isFallbackClubs = apiClubs.length === 0;
    const clubs = isFallbackClubs
      ? staticClubs
      : apiClubs.map((apiClub) =>
          mergeClubWithVisualMetadata(
            apiClub,
            eventsByClubId.get(apiClub.id) || [],
            staticClubs
          )
        );

    const isFallbackEvents = apiEvents.length === 0;
    const scheduleEvents = isFallbackEvents
      ? staticEvents
      : apiEvents.map((ev) => {
          const isSchool = ev.scope === 'SCHOOL' || ev.club_id == null;
          return mapApiEventToScheduleItem(
            ev,
            isSchool ? 'estin' : clubSlugById.get(ev.club_id) || 'unknown',
            nowMs
          );
        });

    return {
      status: 'ready',
      clubs,
      scheduleEvents,
      isFallbackClubs,
      isFallbackEvents,
      error: null,
    };
  } catch (err) {
    return {
      status: 'error',
      clubs: [],
      scheduleEvents: [],
      isFallbackClubs: false,
      isFallbackEvents: false,
      error: err?.message || 'Unable to load public clubs and events from the API.',
    };
  }
}

export function resolveClubFromCatalog(clubs, clubSlug) {
  const normalized = String(clubSlug || '').toLowerCase();
  const alias = normalized === 'origo' ? 'toucan' : normalized === 'rasa' ? 'flame' : normalized;
  const match = (clubs || []).find((c) => {
    const s = String(c.slug || '').toLowerCase();
    return s === normalized || s === alias;
  });
  return match || buildFallbackClub(normalized);
}
