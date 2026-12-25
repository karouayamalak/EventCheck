import React, { useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { EventCheckLogo } from './EventCheckBrand';
import { MobileNavDrawer } from './MobileNavDrawer';
import { ScrlText } from './ScrlText';

/**
 * Shared responsive header bar for authenticated workspace pages.
 * Includes a clearly visible mobile navigation menu trigger below 768px so
 * users can navigate between workspace and public sections on any screen size.
 */
export function WorkspaceHeader({
  onBackHome,
  onNavigate,
  backLabel = 'Back to EventCheck',
  children,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuBtnRef = useRef(null);

  const handleDrawerNavigate = (href) => {
    if (onNavigate) {
      onNavigate(href);
      return;
    }
    if (href === '#top') {
      onBackHome?.();
      return;
    }
    if (href.startsWith('#section-')) {
      onBackHome?.();
      window.setTimeout(() => {
        const el = document.querySelector(href);
        el?.scrollIntoView({ behavior: 'smooth' });
      }, 120);
      return;
    }
    window.location.hash = href;
  };

  return (
    <>
      <header className="auth-topbar workspace-topbar">
        <button type="button" onClick={onBackHome} className="auth-back-btn">
          <ArrowLeft size={16} />
          <ScrlText>{backLabel}</ScrlText>
        </button>

        <div className="workspace-topbar-logo">
          <EventCheckLogo variant="dark" height={28} />
        </div>

        <button
          ref={menuBtnRef}
          type="button"
          className="mobile-menu-btn workspace-mobile-menu-btn"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileOpen}
        >
          <span>{mobileOpen ? 'Close' : 'Menu'}</span>
          <span className={`hamburger-box ${mobileOpen ? 'is-open' : ''}`} aria-hidden="true">
            <span className="hamburger-line" />
            <span className="hamburger-line" />
            <span className="hamburger-line" />
          </span>
        </button>

        {children ? (
          <div className="workspace-topbar-actions">{children}</div>
        ) : (
          <div className="workspace-topbar-spacer" aria-hidden="true" />
        )}
      </header>

      <MobileNavDrawer
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        onNavigate={handleDrawerNavigate}
        returnFocusRef={menuBtnRef}
      />
    </>
  );
}
