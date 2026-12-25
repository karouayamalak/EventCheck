import React, { useEffect, useState } from 'react';
import { ArrowUpRight, CloudSun, QrCode, RefreshCw, Users, X } from 'lucide-react';
import { usePublicCatalog } from '../context/PublicCatalogContext';
import { EventCheckSymbol } from './EventCheckBrand';
import { EventWeatherBadge } from './EventWeatherBadge';
import { TicketReservationPanel } from './TicketReservationPanel';

const ROW_IDENTITY_STYLES = {
  estin: {
    rowBg: 'linear-gradient(105deg, #0E1542 0%, #162270 65%, #304FFE 100%)',
    rowText: '#FFFFFF',
    rowBorder: 'rgba(130, 155, 255, 0.5)',
    accent: '#304FFE',
    accentText: '#FFFFFF',
    metaColor: '#B8C8FF',
    logoBg: '#FFFFFF',
    logoBorder: 'rgba(184, 200, 255, 0.5)',
    chipBg: 'rgba(48, 79, 254, 0.25)',
  },
  soai: {
    rowBg: 'linear-gradient(105deg, #070B18 0%, #0E173B 65%, #162B75 100%)',
    rowText: '#F5F7FF',
    rowBorder: 'rgba(39, 84, 242, 0.45)',
    accent: '#2754F2',
    accentText: '#FFFFFF',
    metaColor: '#7EA2FF',
    logoBg: '#06080F',
    logoBorder: 'rgba(96, 133, 255, 0.5)',
    chipBg: 'rgba(39, 84, 242, 0.22)',
  },
  toucan: {
    rowBg: 'linear-gradient(105deg, #FFFBF2 0%, #FFF1D6 65%, #E7F5FE 100%)',
    rowText: '#111216',
    rowBorder: 'rgba(249, 168, 24, 0.55)',
    accent: '#F9A818',
    accentText: '#111216',
    metaColor: '#1582C6',
    logoBg: '#FFFFFF',
    logoBorder: 'rgba(17, 18, 22, 0.12)',
    chipBg: 'rgba(249, 168, 24, 0.2)',
  },
  nexus: {
    rowBg: 'linear-gradient(105deg, #161816 0%, #1E241F 68%, #213426 100%)',
    rowText: '#F2F6F3',
    rowBorder: 'rgba(105, 226, 140, 0.4)',
    accent: '#69E28C',
    accentText: '#141915',
    metaColor: '#8CF0AA',
    logoBg: '#181A18',
    logoBorder: 'rgba(105, 226, 140, 0.48)',
    chipBg: 'rgba(105, 226, 140, 0.16)',
  },
  ldc: {
    rowBg: 'linear-gradient(105deg, #102B3A 0%, #174157 68%, #1F556D 100%)',
    rowText: '#F7FBFD',
    rowBorder: 'rgba(146, 196, 238, 0.35)',
    accent: '#F2CA27',
    accentText: '#133243',
    metaColor: '#92C4EE',
    logoBg: '#FFFFFF',
    logoBorder: 'rgba(146, 196, 238, 0.5)',
    chipBg: 'rgba(242, 202, 39, 0.2)',
  },
  flame: {
    rowBg: 'linear-gradient(105deg, #7D200A 0%, #651806 68%, #4F1204 100%)',
    rowText: '#F9F0C6',
    rowBorder: '#160C08',
    accent: '#E8631B',
    accentText: '#FFFFFF',
    metaColor: '#8EB1E6',
    logoBg: '#F9F0C6',
    logoBorder: '#160C08',
    chipBg: 'rgba(249, 240, 198, 0.16)',
    fontFamily: "'Anton', 'Antonio', Impact, sans-serif",
    titleColor: '#F9F0C6',
    extraClass: 's4-4--rasa',
  },
  bytecraft: {
    rowBg: 'linear-gradient(105deg, #EEF6FF 0%, #E4EFFF 64%, #EAE8FF 100%)',
    rowText: '#10182E',
    rowBorder: 'rgba(73, 69, 236, 0.32)',
    accent: 'linear-gradient(135deg, #00A6F5 0%, #4945EC 100%)',
    accentText: '#FFFFFF',
    metaColor: '#4945EC',
    logoBg: '#FFFFFF',
    logoBorder: 'rgba(73, 69, 236, 0.22)',
    chipBg: 'rgba(0, 166, 245, 0.16)',
  },
  'bytecraft-flagship': {
    rowBg: 'linear-gradient(105deg, #0B122E 0%, #151E54 58%, #0E3E78 100%)',
    rowText: '#F4F8FF',
    rowBorder: 'rgba(0, 166, 245, 0.5)',
    accent: 'linear-gradient(135deg, #00A6F5 0%, #4945EC 100%)',
    accentText: '#FFFFFF',
    metaColor: '#56C8FF',
    logoBg: '#FFFFFF',
    logoBorder: 'rgba(0, 166, 245, 0.5)',
    chipBg: 'rgba(0, 166, 245, 0.2)',
  },
};

export function ScheduleSection({ sectionRef, onOpenClub, onOpenLogin, onOpenPasses, onOpenTeams }) {
  const [activeEvent, setActiveEvent] = useState(null);
  const [selectedClub, setSelectedClub] = useState('all');
  const { clubs, scheduleEvents, loading, error, isFallbackEvents, reload } = usePublicCatalog();

  useEffect(() => {
    if (!activeEvent) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setActiveEvent(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [activeEvent]);

  const visibleEvents =
    selectedClub === 'all'
      ? scheduleEvents
      : scheduleEvents.filter((ev) => ev.clubSlug === selectedClub);

  const activeClub = activeEvent
    ? clubs.find((c) => c.slug === activeEvent.clubSlug)
    : null;

  return (
    <section ref={sectionRef} className="s4" id="section-schedule">
      <div className="wrapper">
        <div className="s4-2">
          <h2 className="s4-title">UPCOMING CAMPUS EVENTS</h2>
          <div className="s4-2-2">
            <div className="s4-2-2_block">
              <p>
                Each Event Styled By Its Hosting Club ·{' '}
                <a href="#section-partners">Explore All Clubs</a>
                {isFallbackEvents && !error && !loading ? ' · Showcase Preview' : ''}
              </p>
            </div>
          </div>

          {/* Club & Official School Filter Pills */}
          <div className="s4-club-filters" role="tablist" aria-label="Filter events by organizer">
            <button
              type="button"
              onClick={() => setSelectedClub('all')}
              className={`s4-filter-pill ${selectedClub === 'all' ? 'is-active' : ''}`}
            >
              All ({scheduleEvents.length})
            </button>
            {scheduleEvents.some((ev) => ev.isSchoolEvent || ev.clubSlug === 'estin') && (
              <button
                type="button"
                onClick={() => setSelectedClub('estin')}
                className={`s4-filter-pill ${selectedClub === 'estin' ? 'is-active' : ''}`}
                style={
                  selectedClub === 'estin'
                    ? {
                        background: ROW_IDENTITY_STYLES.estin.accent,
                        color: ROW_IDENTITY_STYLES.estin.accentText,
                        borderColor: 'transparent',
                      }
                    : undefined
                }
              >
                ESTIN Official
              </button>
            )}
            {clubs.map((club) => {
              const idStyle = ROW_IDENTITY_STYLES[club.slug] || ROW_IDENTITY_STYLES.bytecraft;
              const isSelected = selectedClub === club.slug;
              return (
                <button
                  key={club.slug}
                  type="button"
                  onClick={() => setSelectedClub(club.slug)}
                  className={`s4-filter-pill ${isSelected ? 'is-active' : ''}`}
                  style={
                    isSelected
                      ? {
                          background: idStyle.accent,
                          color: idStyle.accentText,
                          borderColor: 'transparent',
                        }
                      : undefined
                  }
                >
                  <span
                    className="s4-filter-logo"
                    style={{
                      background: idStyle.logoBg,
                      borderColor: idStyle.logoBorder,
                    }}
                  >
                    <img src={club.logo} alt="" />
                  </span>
                  <span>{club.shortName}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Exact 3-column World Cup .s4-4 row structure themed per hosting club */}
        {loading && scheduleEvents.length === 0 ? (
          <div style={{ padding: '32px 0', opacity: 0.78, fontSize: 15 }}>
            Loading published campus events...
          </div>
        ) : error ? (
          <div
            role="alert"
            style={{
              padding: 24,
              borderRadius: 14,
              border: '1px solid rgba(228, 74, 66, 0.45)',
              backgroundColor: 'rgba(228, 74, 66, 0.08)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
              marginTop: 16,
            }}
          >
            <div>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>
                Unable to load campus events
              </div>
              <div style={{ fontSize: 14, opacity: 0.85 }}>{error}</div>
            </div>
            <button type="button" onClick={reload} className="account-action-btn">
              <RefreshCw size={14} /> Retry
            </button>
          </div>
        ) : (
        <div className={`s4-3 ${selectedClub !== 'all' ? 'is-filtered' : ''}`}>
          {visibleEvents.map((ev) => {
            const club = clubs.find((c) => c.slug === ev.clubSlug);
            const styleKey =
              ev.tier === 'flagship' && ev.clubSlug === 'bytecraft'
                ? 'bytecraft-flagship'
                : ev.clubSlug;
            const themeStyle = ROW_IDENTITY_STYLES[styleKey] || ROW_IDENTITY_STYLES.bytecraft;

            return (
              <div
                key={ev.id}
                className="s4-4 s4-4--club"
                style={{
                  '--schedule-row-bg': themeStyle.rowBg,
                  '--club-accent': themeStyle.accent,
                  '--club-accent-text': themeStyle.accentText,
                  '--club-meta': themeStyle.metaColor,
                  '--club-border': themeStyle.rowBorder,
                  '--club-chip-bg': themeStyle.chipBg,
                  color: themeStyle.rowText,
                }}
              >
                <div className="s4-5">
                  {ev.isSchoolEvent || ev.clubSlug === 'estin' ? (
                    <div
                      className="s4-club-badge"
                      aria-label="Official ESTIN school event"
                    >
                      <span
                        className="s4-club-logo-box"
                        style={{
                          background: themeStyle.logoBg,
                          borderColor: themeStyle.logoBorder,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <EventCheckSymbol size={20} arcColor="#10164f" barColor="#304ffe" />
                      </span>
                      <span className="s4-club-name">ESTIN Official</span>
                    </div>
                  ) : (
                    club && (
                      <button
                        type="button"
                        onClick={() => onOpenClub?.(club.slug)}
                        className="s4-club-badge"
                        title={`Open ${club.name} Club Page`}
                        aria-label={`Visit ${club.name} page`}
                      >
                        <span
                          className="s4-club-logo-box"
                          style={{
                            background: themeStyle.logoBg,
                            borderColor: themeStyle.logoBorder,
                          }}
                        >
                          <img src={club.logo} alt={club.name} />
                        </span>
                        <span className="s4-club-name">{club.shortName}</span>
                      </button>
                    )
                  )}
                  <div className="s4-datetime">
                    <span>{ev.date}</span>
                    <span className="s4-time">{ev.time}</span>
                  </div>
                </div>

                <div className="s4-6">
                  <div className="s4-event-title altfont">{ev.title}</div>
                  <div className="s4-event-meta">
                    {ev.venue} · {ev.mode}
                  </div>
                </div>

                <div className="s4-7">
                  <button
                    type="button"
                    onClick={() => setActiveEvent(ev)}
                    className="button button__main s4-club-btn"
                  >
                    <span className="button-text altfont">{ev.cta}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        )}
      </div>

      {/* Club-Themed Interactive Pass / Team Application Preview Modal */}
      {activeEvent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="event-modal-title"
          onClick={() => setActiveEvent(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 300,
            backgroundColor: 'rgba(10, 14, 34, 0.82)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            overflowY: 'auto',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 460,
              maxHeight: '90dvh',
              overflowY: 'auto',
              WebkitOverflowScrolling: 'touch',
              borderRadius: 18,
              background: activeClub ? activeClub.theme.heroGradient : '#10164f',
              backgroundColor: activeClub ? activeClub.theme.bg : '#10164f',
              color: activeClub ? activeClub.theme.text : '#ffffff',
              border: `1px solid ${activeClub ? activeClub.theme.cardBorder : 'rgba(255,255,255,0.25)'}`,
              padding: 22,
              boxShadow: '0 32px 72px rgba(0, 0, 0, 0.55)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 18,
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                {activeClub ? (
                  <span
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 9,
                      background: ROW_IDENTITY_STYLES[activeClub.slug]?.logoBg || '#ffffff',
                      border: `1px solid ${ROW_IDENTITY_STYLES[activeClub.slug]?.logoBorder || 'transparent'}`,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 4,
                    }}
                  >
                    <img
                      src={activeClub.logo}
                      alt={activeClub.name}
                      style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                    />
                  </span>
                ) : (
                  <EventCheckSymbol size={28} arcColor="#ffffff" barColor="#304ffe" />
                )}
                <div>
                  <div style={{ fontFamily: 'Space Grotesk', fontWeight: 700, fontSize: 13 }}>
                    {activeClub ? activeClub.name : 'EVENTCHECK PASS'}
                  </div>
                  {activeClub && (
                    <div style={{ fontSize: 11, opacity: 0.72 }}>{activeClub.motto}</div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveEvent(null)}
                aria-label="Close"
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 999,
                }}
              >
                <X size={20} />
              </button>
            </div>

            <div
              style={{
                padding: 20,
                borderRadius: 14,
                backgroundColor: activeClub ? activeClub.theme.surface : '#161e68',
                border: `1px dashed ${activeClub ? activeClub.theme.cardBorder : 'rgba(255,255,255,0.28)'}`,
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: activeClub ? activeClub.theme.accent : '#9bb0ff',
                  letterSpacing: '0.08em',
                }}
              >
                {activeEvent.mode}
              </div>
              <h3 id="event-modal-title" className="title" style={{ fontSize: 30, marginTop: 6 }}>
                {activeEvent.title}
              </h3>
              <p style={{ fontSize: 13, opacity: 0.8, marginTop: 6 }}>
                {activeEvent.date} · {activeEvent.time} · {activeEvent.venue}
              </p>

              {activeEvent.outdoor && (
                activeEvent.isLiveApi ? (
                  <EventWeatherBadge
                    eventId={activeEvent.id}
                    isOutdoor={Boolean(activeEvent.outdoor)}
                    accentColor={activeClub?.theme.accent || '#9bb0ff'}
                    backgroundColor={activeClub?.theme.badgeBg || 'rgba(48, 79, 254, 0.28)'}
                  />
                ) : (
                  <div
                    style={{
                      marginTop: 12,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '5px 10px',
                      borderRadius: 6,
                      background: activeClub?.theme.badgeBg || 'rgba(48, 79, 254, 0.28)',
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    <CloudSun size={14} color={activeClub?.theme.accent || '#9bb0ff'} />{' '}
                    Outdoor Campus Event · Live forecast available for published API events
                  </div>
                )
              )}

              {activeEvent.isLiveApi ? (
                <TicketReservationPanel
                  event={activeEvent}
                  returnHash="#section-schedule"
                  onOpenLogin={(nextHash) => {
                    setActiveEvent(null);
                    onOpenLogin?.(nextHash);
                  }}
                  onOpenPasses={() => {
                    setActiveEvent(null);
                    onOpenPasses?.();
                  }}
                  onOpenTeams={(eventId) => {
                    setActiveEvent(null);
                    onOpenTeams?.(eventId);
                  }}
                />
              ) : activeEvent.tier === 'hackathon' ? (
                <div
                  style={{
                    marginTop: 16,
                    padding: 14,
                    borderRadius: 10,
                    background: activeClub?.theme.badgeBg || 'rgba(48, 79, 254, 0.22)',
                    borderLeft: `3px solid ${activeClub?.theme.accent || '#304ffe'}`,
                    fontSize: 13,
                    lineHeight: 1.5,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      fontWeight: 700,
                      marginBottom: 4,
                    }}
                  >
                    <Users size={16} color={activeClub?.theme.accent || '#9bb0ff'} /> Team Approval
                    Required
                  </div>
                  Pending applications consume <strong>0 seats</strong> until the club manager accepts
                  and issues 1 personal QR per teammate.
                </div>
              ) : (
                <div
                  style={{
                    marginTop: 16,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 16,
                    padding: 14,
                    borderRadius: 10,
                    backgroundColor: activeClub?.theme.isLight ? '#FFFFFF' : 'rgba(255,255,255,0.96)',
                    color: '#10164f',
                  }}
                >
                  <div>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        color: activeClub?.slug === 'toucan' ? '#1582C6' : '#304ffe',
                      }}
                    >
                      FREE · HMAC-SHA256 QR
                    </div>
                    <div style={{ fontSize: 12, marginTop: 4 }}>{activeEvent.capacity}</div>
                  </div>
                  <QrCode size={48} strokeWidth={1.6} color="#10164f" />
                </div>
              )}

              {activeClub && (
                <button
                  type="button"
                  onClick={() => {
                    const slug = activeClub.slug;
                    setActiveEvent(null);
                    onOpenClub?.(slug);
                  }}
                  style={{
                    marginTop: 16,
                    width: '100%',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    padding: '13px 16px',
                    borderRadius: 10,
                    background: ROW_IDENTITY_STYLES[activeClub.slug]?.accent || activeClub.theme.accent,
                    color: activeClub.theme.accentText,
                    fontWeight: 800,
                    fontSize: 13,
                    textTransform: 'uppercase',
                  }}
                >
                  <span>Open {activeClub.shortName} Page</span>
                  <ArrowUpRight size={16} />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
