import React, { useEffect, useState } from 'react';
import { AlertCircle, CloudSun, Droplets, Wind } from 'lucide-react';
import { getEventWeather } from '../api/weather';
import {
  formatWeatherHeadline,
  formatWeatherTimestamp,
  getWeatherUnavailableMessage,
} from '../context/weatherHelpers';

/**
 * Displays live/cached Open-Meteo weather for an outdoor API-backed event.
 * Never fabricates weather data when loading, out-of-range, or unavailable.
 */
export function EventWeatherBadge({
  eventId,
  isOutdoor = false,
  token = null,
  accentColor = '#304FFE',
  backgroundColor = 'rgba(48, 79, 254, 0.14)',
  textColor = 'inherit',
  compact = false,
}) {
  const [state, setState] = useState({ status: 'idle', data: null, error: null });

  useEffect(() => {
    if (!eventId || !isOutdoor) {
      setState({ status: 'idle', data: null, error: null });
      return undefined;
    }

    let cancelled = false;
    setState({ status: 'loading', data: null, error: null });

    getEventWeather(eventId, { token })
      .then((data) => {
        if (!cancelled) {
          setState({ status: 'ready', data, error: null });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setState({
            status: 'error',
            data: null,
            error: err?.message || 'Unable to load weather forecast.',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [eventId, isOutdoor, token]);

  if (!eventId || !isOutdoor) {
    return null;
  }

  const baseStyle = {
    marginTop: compact ? 8 : 12,
    display: 'grid',
    gap: 4,
    padding: compact ? '8px 12px' : '10px 14px',
    borderRadius: 10,
    background: backgroundColor,
    color: textColor,
    fontSize: 12,
    lineHeight: 1.45,
  };

  if (state.status === 'loading' || state.status === 'idle') {
    return (
      <div style={baseStyle} role="status" aria-live="polite">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
          <CloudSun size={14} color={accentColor} />
          Loading Open-Meteo forecast...
        </span>
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div style={baseStyle} role="status">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
          <AlertCircle size={14} color={accentColor} />
          {state.error}
        </span>
      </div>
    );
  }

  const weather = state.data;
  const headline = formatWeatherHeadline(weather);

  if (!headline) {
    return (
      <div style={baseStyle} role="status">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, opacity: 0.9 }}>
          <CloudSun size={14} color={accentColor} />
          {getWeatherUnavailableMessage(weather)}
        </span>
      </div>
    );
  }

  const forecastTimeLabel = formatWeatherTimestamp(weather.forecast_time);
  const lastUpdatedLabel = formatWeatherTimestamp(weather.last_updated_at);

  return (
    <div style={baseStyle} aria-label="Event weather forecast">
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, fontWeight: 700 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <CloudSun size={15} color={accentColor} />
          Open-Meteo: {headline}
        </span>
        {weather.stale && (
          <span
            style={{
              fontSize: 10,
              fontWeight: 800,
              textTransform: 'uppercase',
              padding: '2px 6px',
              borderRadius: 4,
              background: 'rgba(180, 83, 9, 0.2)',
            }}
          >
            Cached (stale)
          </span>
        )}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, opacity: 0.85 }}>
        {forecastTimeLabel && <span>Forecast: {forecastTimeLabel}</span>}
        {typeof weather.wind_speed_kmh === 'number' && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Wind size={12} /> {Math.round(weather.wind_speed_kmh)} km/h
          </span>
        )}
        {typeof weather.precipitation_probability === 'number' && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Droplets size={12} /> {weather.precipitation_probability}% rain
          </span>
        )}
      </div>

      {(lastUpdatedLabel || weather.message) && (
        <div style={{ fontSize: 11, opacity: 0.72 }}>
          {lastUpdatedLabel ? `Updated: ${lastUpdatedLabel}` : ''}
          {lastUpdatedLabel && weather.message ? ' · ' : ''}
          {weather.message || ''}
        </div>
      )}
    </div>
  );
}
