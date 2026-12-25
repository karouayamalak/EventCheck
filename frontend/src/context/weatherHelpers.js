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

/**
 * Format a YYYY-MM-DD event date without UTC-shift surprises.
 */
export function formatDailyCardDate(isoDate) {
  if (typeof isoDate !== 'string') return { weekday: '', label: '' };
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return { weekday: '', label: isoDate };
  }
  const [y, m, d] = parts;
  const local = new Date(y, m - 1, d, 12, 0, 0);
  if (Number.isNaN(local.getTime())) return { weekday: '', label: isoDate };
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(local);
  const label = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(local);
  return { weekday, label };
}

/**
 * Compute live countdown phase and parts against event starts_at / ends_at.
 */
export function computeEventCountdown(startsAt, endsAt = null, nowMs = Date.now()) {
  const startMs = startsAt ? Date.parse(startsAt) : NaN;
  const endMs = endsAt ? Date.parse(endsAt) : NaN;
  if (Number.isNaN(startMs)) {
    return { phase: 'unknown', days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  if (!Number.isNaN(endMs) && nowMs >= endMs) {
    return { phase: 'ended', days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  if (nowMs >= startMs) {
    return { phase: 'in_progress', days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  const diffSec = Math.floor((startMs - nowMs) / 1000);
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const minutes = Math.floor((diffSec % 3600) / 60);
  const seconds = diffSec % 60;
  return { phase: 'upcoming', days, hours, minutes, seconds };
}

/**
 * Classify a WMO weather code into a compact glyph category.
 */
export function getWeatherGlyphType(code) {
  if (code == null || !Number.isFinite(Number(code))) return 'cloudy';
  const c = Number(code);
  if (c === 0 || c === 1) return 'sunny';
  if (c === 2) return 'partly-cloudy';
  if (c === 3 || c === 45 || c === 48) return 'cloudy';
  if (c >= 95) return 'storm';
  if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return 'rain';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow';
  return 'cloudy';
}
