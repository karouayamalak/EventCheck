import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  CloudSun,
  Compass,
  Droplets,
  MapPin,
  QrCode,
  Wind,
} from 'lucide-react';
import { listEventLocations } from '../api/clubPlatform';
import { getEventWeather } from '../api/weather';
import { formatEventDate, formatEventTimeRange } from '../api/public';
import {
  buildDirectionsUrl,
  getTicketParticipantIdentity,
  getTicketStatusMeta,
  hasRenderableQrToken,
} from '../context/ticketDisplayHelpers';
import {
  computeEventCountdown,
  formatDailyCardDate,
  formatWeatherTimestamp,
  getWeatherUnavailableMessage,
} from '../context/weatherHelpers';
import { TicketQrCode } from './TicketQrCode';
import { WeatherGlyph } from './WeatherGlyph';

function pad2(n) {
  return String(Math.max(0, n)).padStart(2, '0');
}

export function DigitalTicketCard({ ticket, user, token = null }) {
  const [view, setView] = useState('qr'); // 'qr' | 'companion'
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [weatherState, setWeatherState] = useState({ status: 'idle', data: null, error: null });
  const [locations, setLocations] = useState([]);

  const eventId = ticket?.event?.id || ticket?.event_id || null;
  const eventTitle = ticket?.event?.title || 'Event Pass';
  const eventVenue = ticket?.event?.venue_name || '';
  const eventStartsAt = ticket?.event?.starts_at || null;
  const eventEndsAt = ticket?.event?.ends_at || null;
  const isSchoolEvent = ticket?.event?.scope === 'SCHOOL';
  const directionsUrl = buildDirectionsUrl(eventVenue);

  const statusMeta = getTicketStatusMeta(ticket?.status);
  const dateLabel = eventStartsAt ? formatEventDate(eventStartsAt) : null;
  const timeLabel = eventStartsAt ? formatEventTimeRange(eventStartsAt, eventEndsAt) : null;
  const holder = getTicketParticipantIdentity(ticket, user);
  const qrReady = hasRenderableQrToken(ticket);

  // Reset to QR Pass when switching to a different ticket.
  useEffect(() => {
    setView('qr');
    setWeatherState({ status: 'idle', data: null, error: null });
    setLocations([]);
  }, [ticket?.id]);

  // Escape returns smoothly to the QR Pass when Event Companion is open.
  useEffect(() => {
    if (view !== 'companion') return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setView('qr');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view]);

  // Live countdown ticker only while viewing the Event Companion.
  useEffect(() => {
    if (view !== 'companion' || !eventStartsAt) return undefined;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [view, eventStartsAt]);

  // Lazy-load live weather and event locations only when Event Companion is opened.
  useEffect(() => {
    if (view !== 'companion' || !eventId) return undefined;
    let cancelled = false;

    if (weatherState.status === 'idle') {
      setWeatherState({ status: 'loading', data: null, error: null });
      getEventWeather(eventId, { token })
        .then((data) => {
          if (!cancelled) setWeatherState({ status: 'ready', data, error: null });
        })
        .catch((err) => {
          if (!cancelled) {
            setWeatherState({
              status: 'error',
              data: null,
              error: err?.message || 'Weather forecast is temporarily unavailable.',
            });
          }
        });
    }

    if (locations.length === 0) {
      listEventLocations(eventId, { token })
        .then((rows) => {
          if (!cancelled && Array.isArray(rows)) setLocations(rows);
        })
        .catch(() => {
          // Optional extra locations; never block ticket companion.
        });
    }

    return () => {
      cancelled = true;
    };
  }, [view, eventId, token]); // eslint-disable-line react-hooks/exhaustive-deps

  const countdown = computeEventCountdown(eventStartsAt, eventEndsAt, nowMs);
  const weather = weatherState.data;
  const dailyCards = Array.isArray(weather?.daily) ? weather.daily : [];
  const heroAvailable =
    weather &&
    (weather.status === 'AVAILABLE' || weather.status === 'STALE') &&
    typeof weather.temperature_c === 'number';
  const lastUpdatedLabel = formatWeatherTimestamp(weather?.last_updated_at);

  return (
    <article className="ec-ticket-card ec-ticket-card--notched" aria-label={`Ticket for ${eventTitle}`}>
      {/* Subtle accessible segmented toggle */}
      <div className="ec-ticket-toggle" role="tablist" aria-label="Ticket view">
        <button
          type="button"
          role="tab"
          aria-selected={view === 'qr'}
          onClick={() => setView('qr')}
          className={`ec-ticket-toggle__btn ${view === 'qr' ? 'is-active' : ''}`}
        >
          <QrCode size={14} aria-hidden="true" />
          <span>QR Pass</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'companion'}
          onClick={() => setView('companion')}
          className={`ec-ticket-toggle__btn ${view === 'companion' ? 'is-active' : ''}`}
        >
          <CloudSun size={14} aria-hidden="true" />
          <span>Event Companion</span>
        </button>
      </div>

      {view === 'qr' ? (
        <div className="ec-ticket-face" key="face-qr">
          <div className="ec-ticket-card__meta-row">
            <span
              className="ec-ticket-card__chip"
              style={{ backgroundColor: statusMeta.bg, color: statusMeta.color }}
            >
              {statusMeta.label}
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {isSchoolEvent && (
                <span className="ec-ticket-card__chip ec-ticket-card__chip--ghost">
                  ESTIN Official
                </span>
              )}
              {ticket?.category?.name && (
                <span className="ec-ticket-card__chip ec-ticket-card__chip--ghost">
                  {ticket.category.name}
                </span>
              )}
            </div>
          </div>

          <div style={{ display: 'grid', gap: 10 }}>
            <h2 className="ec-ticket-card__title">{eventTitle}</h2>
            {(dateLabel || timeLabel) && (
              <div className="ec-ticket-card__schedule">
                <span>{dateLabel || ''}</span>
                <span>{timeLabel || ''}</span>
              </div>
            )}
          </div>

          <div className="ec-ticket-card__qr-wrap">
            {qrReady ? (
              <TicketQrCode
                qrToken={ticket.qr_token}
                size={212}
                padding={14}
                borderRadius={18}
                border="none"
                includeMargin
                className="ec-ticket-card__qr-frame"
                label={`QR pass for ${eventTitle}`}
              />
            ) : (
              <div className="ec-ticket-card__qr-missing" role="alert">
                QR token is unavailable for this ticket. Refresh your passes or contact the event
                organizer.
              </div>
            )}
          </div>

          <div className="ec-ticket-perforation" aria-hidden="true" />

          <div className="ec-ticket-card__holder">
            <div className="ec-ticket-card__holder-name">{holder.fullName}</div>
            {holder.email && <div className="ec-ticket-card__holder-email">{holder.email}</div>}
            {eventVenue && (
              <div className="ec-ticket-card__venue">
                <MapPin size={13} aria-hidden="true" />
                <span>{eventVenue}</span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setView('companion')}
            className="ec-ticket-companion-cta"
          >
            <CloudSun size={16} aria-hidden="true" />
            <span>View Event Companion</span>
          </button>
        </div>
      ) : (
        <div className="ec-ticket-face" key="face-companion">
          <div className="ec-ticket-card__meta-row">
            <button
              type="button"
              onClick={() => setView('qr')}
              className="ec-ticket-back-btn"
              aria-label="Back to QR Ticket"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <span>Back to QR</span>
            </button>
            {isSchoolEvent && (
              <span className="ec-ticket-card__chip ec-ticket-card__chip--ghost">
                ESTIN Official
              </span>
            )}
          </div>

          {/* Live Countdown */}
          <div className="ec-companion-block" aria-live="off">
            <div className="ec-companion-label">
              <Clock size={12} aria-hidden="true" />
              <span>
                {countdown.phase === 'ended'
                  ? 'Event Status'
                  : countdown.phase === 'in_progress'
                    ? 'Happening Now'
                    : 'Starts In'}
              </span>
            </div>
            {countdown.phase === 'upcoming' ? (
              <div className="ec-countdown-grid">
                <div className="ec-countdown-cell">
                  <strong>{pad2(countdown.days)}</strong>
                  <span>Days</span>
                </div>
                <div className="ec-countdown-cell">
                  <strong>{pad2(countdown.hours)}</strong>
                  <span>Hrs</span>
                </div>
                <div className="ec-countdown-cell">
                  <strong>{pad2(countdown.minutes)}</strong>
                  <span>Min</span>
                </div>
                <div className="ec-countdown-cell">
                  <strong>{pad2(countdown.seconds)}</strong>
                  <span>Sec</span>
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 15, fontWeight: 700 }}>
                {countdown.phase === 'in_progress'
                  ? 'This event is currently in progress.'
                  : countdown.phase === 'ended'
                    ? 'This event has ended.'
                    : 'Start time to be announced.'}
              </div>
            )}
          </div>

          <div className="ec-ticket-perforation" aria-hidden="true" />

          {/* Weather Section (strictly scoped to scheduled event days) */}
          <div className="ec-companion-block">
            <div className="ec-companion-label" style={{ justifyContent: 'space-between', width: '100%' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <CloudSun size={12} aria-hidden="true" />
                <span>Event Weather</span>
              </span>
              {weather?.stale && (
                <span className="ec-weather-stale-pill">Cached (stale)</span>
              )}
            </div>

            {weatherState.status === 'loading' || weatherState.status === 'idle' ? (
              <p className="ec-companion-muted" role="status">Loading forecast for event dates...</p>
            ) : weatherState.status === 'error' ? (
              <p className="ec-companion-muted" role="status">{weatherState.error}</p>
            ) : weather?.status === 'NOT_OUTDOOR' ||
              weather?.status === 'MISSING_COORDINATES' ||
              weather?.status === 'PAST_EVENT' ? (
              <p className="ec-companion-muted" role="status">
                {getWeatherUnavailableMessage(weather)}
              </p>
            ) : (
              <div style={{ display: 'grid', gap: 12 }}>
                {heroAvailable && (
                  <div className="ec-weather-hero">
                    <div className="ec-weather-hero__temp-wrap">
                      <span className="ec-weather-hero__temp">
                        {Math.round(weather.temperature_c)}°
                      </span>
                      <div className="ec-weather-hero__glyph">
                        <WeatherGlyph code={weather.weather_code} size={52} label={weather.condition || ''} />
                      </div>
                    </div>
                    <div style={{ display: 'grid', gap: 2 }}>
                      <div style={{ fontSize: 14, fontWeight: 700 }}>{weather.condition || 'Forecast'}</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, fontSize: 11, opacity: 0.86 }}>
                        {typeof weather.wind_speed_kmh === 'number' && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <Wind size={11} aria-hidden="true" /> {Math.round(weather.wind_speed_kmh)} km/h
                          </span>
                        )}
                        {typeof weather.precipitation_probability === 'number' && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <Droplets size={11} aria-hidden="true" /> {weather.precipitation_probability}%
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {dailyCards.length > 0 ? (
                  <div className="ec-weather-daily-strip" aria-label="Forecast by scheduled event day">
                    {dailyCards.map((day) => {
                      const d = formatDailyCardDate(day.date);
                      return (
                        <div
                          key={day.date}
                          className={`ec-weather-day-card ${day.available ? '' : 'is-unavailable'}`}
                        >
                          <div className="ec-weather-day-card__date">
                            <span>{d.weekday}</span>
                            <strong>{d.label}</strong>
                          </div>
                          {day.available ? (
                            <>
                              <WeatherGlyph code={day.weather_code} size={34} label={day.condition || ''} />
                              <div className="ec-weather-day-card__temps">
                                <strong>
                                  {day.temperature_max_c != null ? `${Math.round(day.temperature_max_c)}°` : '—'}
                                </strong>
                                <span>
                                  {day.temperature_min_c != null ? `${Math.round(day.temperature_min_c)}°` : '—'}
                                </span>
                              </div>
                              <div className="ec-weather-day-card__meta">
                                {typeof day.precipitation_probability_max === 'number' && (
                                  <span>{day.precipitation_probability_max}% rain</span>
                                )}
                                {typeof day.wind_speed_max_kmh === 'number' && (
                                  <span>{Math.round(day.wind_speed_max_kmh)} km/h</span>
                                )}
                              </div>
                            </>
                          ) : (
                            <div className="ec-weather-day-card__missing">
                              {day.message || 'Forecast not yet available'}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="ec-companion-muted">{getWeatherUnavailableMessage(weather)}</p>
                )}

                {(lastUpdatedLabel || weather?.message) && (
                  <div style={{ fontSize: 11, opacity: 0.78 }}>
                    {lastUpdatedLabel ? `Updated: ${lastUpdatedLabel}` : ''}
                    {lastUpdatedLabel && weather?.message ? ' · ' : ''}
                    {weather?.message || ''}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="ec-ticket-perforation" aria-hidden="true" />

          {/* Location & Directions */}
          <div className="ec-companion-block">
            <div className="ec-companion-label">
              <MapPin size={12} aria-hidden="true" />
              <span>Location</span>
            </div>
            <div style={{ display: 'grid', gap: 6 }}>
              <div style={{ fontSize: 14, fontWeight: 700 }}>{eventVenue || 'ESTIN Campus'}</div>
              {locations.length > 0 && (
                <div style={{ display: 'grid', gap: 4, fontSize: 12, opacity: 0.88 }}>
                  {locations.slice(0, 3).map((loc) => (
                    <div key={loc.id || loc.name}>
                      <strong>{loc.name}</strong>
                      {loc.address ? ` — ${loc.address}` : ''}
                    </div>
                  ))}
                </div>
              )}
              {directionsUrl && (
                <div>
                  <a
                    href={directionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ec-ticket-back-btn"
                  >
                    <Compass size={13} aria-hidden="true" />
                    <span>Open Directions</span>
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </article>
  );
}
