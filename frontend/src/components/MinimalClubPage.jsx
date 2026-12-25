import React, { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { getClubWebsite, listClubLeadership } from '../api/clubPlatform';
import { validateClubLogoUrl } from '../context/clubManagementHelpers';
import { isValidOptionalHttpUrl, sortLeadershipMembers } from '../context/clubPlatformHelpers';

/**
 * Minimal default public club page (Phase 3 / M15-A / M15-C).
 * - Uncustomized clubs show ONLY a white background, centered logo, and club name.
 * - Once a club publishes website sections or adds leadership members, they render
 *   cleanly below without exposing draft data or allowing raw HTML/JS.
 */
export function MinimalClubPage({ club, onBack }) {
  const [logoFailed, setLogoFailed] = useState(false);
  const [website, setWebsite] = useState(null);
  const [leadership, setLeadership] = useState([]);

  const logoCheck = validateClubLogoUrl(club?.logo_url || club?.logo || '');
  const showLogo = Boolean(logoCheck.valid && logoCheck.normalized && !logoFailed);
  const clubName = String(club?.name || 'University Club').trim();

  useEffect(() => {
    let active = true;
    if (!club?.id) return undefined;

    Promise.all([
      getClubWebsite(club.id).catch(() => null),
      listClubLeadership(club.id).catch(() => []),
    ]).then(([site, leaders]) => {
      if (!active) return;
      setWebsite(site);
      setLeadership(sortLeadershipMembers(Array.isArray(leaders) ? leaders : []));
    });

    return () => {
      active = false;
    };
  }, [club?.id]);

  const visibleSections = (website?.published_sections || []).filter((s) => s && s.visible !== false);
  const hasPublishedContent = visibleSections.length > 0 || leadership.length > 0;

  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: '#ffffff',
        color: '#10164f',
        display: 'grid',
        gridTemplateRows: hasPublishedContent ? 'auto auto 1fr' : 'auto 1fr',
      }}
    >
      <header
        style={{
          padding: '16px clamp(16px, 3vw, 40px)',
          display: 'flex',
          alignItems: 'center',
        }}
      >
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 14px',
              borderRadius: 999,
              border: '1px solid rgba(16, 22, 79, 0.16)',
              backgroundColor: '#ffffff',
              color: '#10164f',
              fontFamily: 'var(--font-tech)',
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Back to EventCheck</span>
          </button>
        )}
      </header>

      <main
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: hasPublishedContent ? 'flex-start' : 'center',
          textAlign: 'center',
          padding: hasPublishedContent ? '28px 24px 36px' : '40px 24px 80px',
          gap: 24,
        }}
      >
        {showLogo && (
          <img
            src={logoCheck.normalized}
            alt={`${clubName} logo`}
            referrerPolicy="no-referrer"
            onError={() => setLogoFailed(true)}
            style={{
              width: 'clamp(96px, 24vw, 180px)',
              height: 'clamp(96px, 24vw, 180px)',
              objectFit: 'contain',
              display: 'block',
            }}
          />
        )}

        <h1
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: 'clamp(36px, 7vw, 72px)',
            fontWeight: 800,
            lineHeight: 0.95,
            textTransform: 'uppercase',
            color: '#10164f',
            maxWidth: 720,
            wordBreak: 'break-word',
          }}
        >
          {clubName}
        </h1>
      </main>

      {hasPublishedContent && (
        <div
          style={{
            width: '100%',
            maxWidth: 960,
            margin: '0 auto',
            padding: '0 24px 72px',
            display: 'grid',
            gap: 28,
          }}
        >
          {visibleSections.length > 0 && (
            <section aria-label="Club sections" style={{ display: 'grid', gap: 16 }}>
              {visibleSections.map((sec) => {
                const safeImg =
                  sec.image_url && isValidOptionalHttpUrl(sec.image_url) ? sec.image_url : null;
                return (
                  <article
                    key={sec.id}
                    style={{
                      padding: 20,
                      borderRadius: 16,
                      border: '1px solid rgba(16, 22, 79, 0.12)',
                      display: 'grid',
                      gap: 10,
                    }}
                  >
                    <h2
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: 28,
                        textTransform: 'uppercase',
                      }}
                    >
                      {sec.title}
                    </h2>
                    {sec.body && (
                      <p style={{ fontSize: 15, lineHeight: 1.6, opacity: 0.85 }}>{sec.body}</p>
                    )}
                    {safeImg && (
                      <img
                        src={safeImg}
                        alt={sec.title}
                        referrerPolicy="no-referrer"
                        style={{ maxWidth: '100%', borderRadius: 12, objectFit: 'cover' }}
                      />
                    )}
                  </article>
                );
              })}
            </section>
          )}

          {leadership.length > 0 && (
            <section aria-label="Club leadership" style={{ display: 'grid', gap: 14 }}>
              <h2
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 30,
                  textTransform: 'uppercase',
                }}
              >
                Leadership &amp; Board
              </h2>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: 14,
                }}
              >
                {leadership.map((m) => (
                  <article
                    key={m.id}
                    style={{
                      padding: 16,
                      borderRadius: 14,
                      border: '1px solid rgba(16, 22, 79, 0.12)',
                      display: 'grid',
                      gap: 6,
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: 16 }}>{m.full_name}</div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#304ffe', textTransform: 'uppercase' }}>
                      {m.role_title} · {m.role_tier}
                    </div>
                    {m.bio && <p style={{ fontSize: 13, lineHeight: 1.5, opacity: 0.8 }}>{m.bio}</p>}
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
