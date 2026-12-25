import React, { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { validateClubLogoUrl } from '../context/clubManagementHelpers';

/**
 * Minimal default public club page (Phase 3 / M15-A).
 * Shown for newly created clubs before they customize their website or pick a bespoke template.
 * White background, centered administrator-uploaded logo (if valid), and club name.
 */
export function MinimalClubPage({ club, onBack }) {
  const [logoFailed, setLogoFailed] = useState(false);
  const logoCheck = validateClubLogoUrl(club?.logo_url || club?.logo || '');
  const showLogo = Boolean(logoCheck.valid && logoCheck.normalized && !logoFailed);
  const clubName = String(club?.name || 'University Club').trim();

  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: '#ffffff',
        color: '#10164f',
        display: 'grid',
        gridTemplateRows: 'auto 1fr',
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
          justifyContent: 'center',
          textAlign: 'center',
          padding: '40px 24px 80px',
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
    </div>
  );
}
