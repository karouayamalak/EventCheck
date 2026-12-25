import { apiGet } from './client.js';

/**
 * Retrieve Open-Meteo weather forecast for an outdoor event.
 * GET /api/v1/events/{event_id}/weather
 */
export function getEventWeather(eventId, { token = null } = {}) {
  return apiGet(`/events/${encodeURIComponent(eventId)}/weather`, { token });
}
