import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { usePublicCatalog } from '../context/PublicCatalogContext';
import { EventCheckLogo, FooterRunnerSvg } from './EventCheckBrand';
import { ScrlText } from './ScrlText';

export function FooterSection({ footerRef, onNavigate, onOpenClub }) {
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);
  const { clubs, loading, error, isFallbackClubs, reload } = usePublicCatalog();

  const handleSubscribe = (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubscribed(true);
  };

  const handleAnchor = (e, href) => {
    if (href.startsWith('#')) {
      e.preventDefault();
      onNavigate?.(href);
    }
  };

  return (
    <div ref={footerRef} className="footer-section" id="footer">
      {/* Exact World Cup .s20 Showcase: Desktop Row + Mobile Continuous Marquee */}
      <section className="s20-1" id="section-partners">
        <div className="s20-2">
          <EventCheckLogo variant="dark" height={44} />
          <p className="s20-sub">
            Click any campus club logo to open its dedicated page &amp; explore events
            {isFallbackClubs && !error && !loading ? ' (Showcase Preview)' : ''}
          </p>
        </div>

        {error ? (
          <div style={{ textAlign: 'center', padding: '16px 0' }}>
            <p style={{ fontSize: 14, opacity: 0.85, marginBottom: 10 }}>{error}</p>
            <button type="button" onClick={reload} className="account-action-btn">
              <RefreshCw size={14} /> Retry Clubs
            </button>
          </div>
        ) : (
          <>
            {/* Desktop Clubs Row */}
            <div className="s20-3 s20-desktop">
              {clubs.map((club) => (
                <button
                  key={club.slug}
                  type="button"
                  onClick={() => onOpenClub?.(club.slug)}
                  className="s20-4-club"
                  title={`Visit ${club.name}`}
                  aria-label={`Open ${club.name} Club Page`}
                >
                  <img src={club.logo} alt={club.name} />
                </button>
              ))}
            </div>

            {/* Mobile Auto-Scrolling Club Marquee (exact nynjfwc26.com .s20-marquee behavior) */}
            <div className="s20-3 s20-mobile">
              <div className="s20-marquee">
                <div className="s20-marquee-track">
                  {[0, 1, 2].map((dup) =>
                    clubs.map((club) => (
                      <button
                        key={`${dup}-${club.slug}`}
                        type="button"
                        onClick={() => onOpenClub?.(club.slug)}
                        className="s20-marquee-item"
                        aria-label={`Open ${club.name} Club Page`}
                      >
                        <img src={club.logo} alt={club.name} />
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Main Electric Blue Footer */}
      <footer className="footer">
        <div className="wrapper">
          <div className="footer-grid">
            <div>
              <h2
                className="altfont"
                style={{ fontSize: 'clamp(36px, 4.2vw, 80px)', marginBottom: 24 }}
              >
                Subscribe to Our Newsletter
              </h2>

              {subscribed ? (
                <div style={{ fontSize: 18, fontWeight: 700 }}>Thank you!</div>
              ) : (
                <form
                  onSubmit={handleSubscribe}
                  style={{ display: 'flex', flexWrap: 'wrap', gap: 12, maxWidth: 550 }}
                >
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="University E-mail"
                    className="field-input"
                    style={{
                      flex: '1 1 240px',
                      background: 'rgba(255, 255, 255, 0.16)',
                      borderColor: 'rgba(255, 255, 255, 0.48)',
                    }}
                  />
                  <button
                    type="submit"
                    className="button"
                    style={{
                      background: '#ffffff',
                      color: '#10164f',
                      padding: '0 30px',
                      height: 55,
                      borderRadius: 10,
                      fontWeight: 700,
                    }}
                  >
                    <ScrlText>Subscribe</ScrlText>
                  </button>
                </form>
              )}
            </div>

            <div className="footer-nav">
              <div>
                <div className="footer-nav-title">Navigation</div>
                <ul>
                  <li>
                    <a href="#section-schedule" onClick={(e) => handleAnchor(e, '#section-schedule')}>
                      <ScrlText>Events</ScrlText>
                    </a>
                  </li>
                  <li>
                    <a href="#section-map" onClick={(e) => handleAnchor(e, '#section-map')}>
                      <ScrlText>Venues</ScrlText>
                    </a>
                  </li>
                  <li>
                    <a href="#section-about" onClick={(e) => handleAnchor(e, '#section-about')}>
                      <ScrlText>About</ScrlText>
                    </a>
                  </li>
                  <li>
                    <a href="#section-partners" onClick={(e) => handleAnchor(e, '#section-partners')}>
                      <ScrlText>Clubs</ScrlText>
                    </a>
                  </li>
                  <li>
                    <a href="#section-news" onClick={(e) => handleAnchor(e, '#section-news')}>
                      <ScrlText>Highlights</ScrlText>
                    </a>
                  </li>
                </ul>
              </div>

              <div>
                <div className="footer-nav-title">Clubs</div>
                <ul>
                  {loading && clubs.length === 0 ? (
                    <li style={{ opacity: 0.75 }}>Loading clubs...</li>
                  ) : error ? (
                    <li style={{ opacity: 0.75 }}>Clubs unavailable</li>
                  ) : clubs.length === 0 ? (
                    <li style={{ opacity: 0.75 }}>No clubs available</li>
                  ) : (
                    clubs.map((club) => (
                      <li key={club.slug}>
                        <button
                          type="button"
                          onClick={() => onOpenClub?.(club.slug)}
                          style={{ textAlign: 'left' }}
                        >
                          <ScrlText>{club.shortName || club.name}</ScrlText>
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              </div>

              <div>
                <div className="footer-nav-title">Platform</div>
                <ul>
                  {['Signed QR Passes', 'Team Approvals', 'Per-Event RBAC', 'Weather Sync'].map(
                    (policy) => (
                      <li key={policy}>
                        <a href="#section-form" onClick={(e) => handleAnchor(e, '#section-form')}>
                          <ScrlText>{policy}</ScrlText>
                        </a>
                      </li>
                    )
                  )}
                </ul>
              </div>
            </div>
          </div>

          <div
            style={{
              marginTop: 56,
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              gap: 12,
              fontSize: 13,
              opacity: 0.85,
            }}
          >
            <span>© {new Date().getFullYear()} EventCheck · University Event Management &amp; Ticketing</span>
            <span>EVERY EVENT. ONE CHECK.</span>
          </div>

          <div className="footer-runner" aria-hidden="true">
            <div className="marquee">
              <div className="runner-track">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="marquee-container">
                    <FooterRunnerSvg />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
