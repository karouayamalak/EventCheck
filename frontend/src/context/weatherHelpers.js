const DATE_TIME_FMT = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export const WEATHER_STATUSES = [
  'AVAILABLE',
  'STALE',
  'NOT_OUTDOOR',
  'MISSING_COORDINATES',
  'OUT_OF_RANGE',
  'PAST_EVENT',
  'UNAVAILABLE',
];

export function formatWeatherTimestamp(isoString) {
  if (!isoString) return null;
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return null;
  return DATE_TIME_FMT.format(dt);
}

export function formatWeatherHeadline(weather) {
  if (!weather) return null;
  if (weather.status !== 'AVAILABLE' && weather.status !== 'STALE') {
    return null;
  }
  const parts = [];
  if (typeof weather.temperature_c === 'number' && Number.isFinite(weather.temperature_c)) {
    parts.push(`${Math.round(weather.temperature_c)}°C`);
  }
  if (weather.condition) {
    parts.push(weather.condition);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function getWeatherUnavailableMessage(weather) {
  if (!weather) return 'Weather forecast is currently unavailable.';
  if (weather.message) return weather.message;
  switch (weather.status) {
    case 'NOT_OUTDOOR':
      return 'Indoor event — weather forecast not applicable.';
    case 'MISSING_COORDINATES':
      return 'Weather forecast unavailable (missing venue coordinates).';
    case 'OUT_OF_RANGE':
      return 'Forecast available within 7 days of the event start.';
    case 'PAST_EVENT':
      return 'Forecast unavailable because this event has already ended.';
    default:
      return 'Weather forecast is temporarily unavailable.';
  }
}
