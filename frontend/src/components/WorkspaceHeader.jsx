import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { EventCheckLogo } from './EventCheckBrand';
import { ScrlText } from './ScrlText';

/**
 * Shared responsive header bar for authenticated workspace pages.
 * Keeps the back link, EventCheck wordmark, and page-specific actions
 * cleanly aligned on desktop and safely wrapped on narrow mobile screens.
 */
export function WorkspaceHeader({
  onBackHome,
  backLabel = 'Back to EventCheck',
  children,
}) {
  return (
    <header className="auth-topbar workspace-topbar">
      <button type="button" onClick={onBackHome} className="auth-back-btn">
        <ArrowLeft size={16} />
        <ScrlText>{backLabel}</ScrlText>
      </button>

      <div className="workspace-topbar-logo">
        <EventCheckLogo variant="dark" height={28} />
      </div>

      {children ? (
        <div className="workspace-topbar-actions">{children}</div>
      ) : (
        <div className="workspace-topbar-spacer" aria-hidden="true" />
      )}
    </header>
  );
}
