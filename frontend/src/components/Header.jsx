import React, { useRef, useState } from 'react';
import { Bell, ChevronDown, LogOut, ScanLine, Ticket, User, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationsContext';
import { canAccessScanner } from '../context/attendanceHelpers';
import { getNotificationHeaderLabel } from '../context/managementUxHelpers';
import { formatNotificationBadgeCount } from '../context/notificationsHelpers';
import { NAV_LEFT, NAV_RIGHT } from '../data/eventCheckData';
import { ScrlText } from './ScrlText';
import {
  EventCheckHeroMaskDef,
  EventCheckKineticCanvas,
  EventCheckLogo,
} from './EventCheckBrand';
import { MobileNavDrawer } from './MobileNavDrawer';

export function Header({ logoZoomRef, headerRef, clipped, hidden, inverted, onNavigate }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuBtnRef = useRef(null);
  const { isAuthenticated, loading, user, isUniversityAdmin, isClubManager, organizerAssignments, logout } =
    useAuth();
  const { unreadCount } = useNotifications();
  const unreadBadge = formatNotificationBadgeCount(unreadCount);
  const showScannerLink = canAccessScanner({
    isUniversityAdmin,
    isClubManager,
    organizerAssignments,
  });

  const handleLink = (e, href) => {
    if (href.startsWith('#')) {
      e.preventDefault();
      setMobileOpen(false);
      onNavigate?.(href);
    }
  };

  return (
    <>
      <header
        ref={headerRef}
        className={`header ${clipped ? 'clip-header' : ''} ${hidden ? 'hide-header' : ''}`}
      >
        <div className="wrapper">
          <div className="topbar">
            <nav className="topbar-nav topbar-nav__left" aria-label="Primary Left">
              {NAV_LEFT.map((item) => (
                <div key={item.label} className="nav-item">
                  <a href={item.href} onClick={(e) => handleLink(e, item.href)}>
                    <ScrlText>{item.label}</ScrlText>
                  </a>
                  {item.children && <ChevronDown size={14} strokeWidth={2.4} />}
                  {item.children && (
                    <div className="nav-dropdown">
                      {item.children.map((sub) => (
                        <a
                          key={sub.label}
                          href={sub.href}
                          onClick={(e) => handleLink(e, sub.href)}
                        >
                          {sub.label}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </nav>

            {/* Giant EventCheck ClipPath Zooming Logo -> Horizontal Navbar Lockup */}
            <div className="topbar-logo">
              <a
                href="#top"
                onClick={(e) => handleLink(e, '#top')}
                aria-label="EventCheck Home"
                style={{ position: 'absolute', inset: 0, zIndex: 3 }}
              >
                <EventCheckHeroMaskDef />
              </a>

              <div ref={logoZoomRef} className="topbar-logo-inner">
                <div className="topbar-logo-back">
                  <EventCheckLogo variant={inverted ? 'light' : 'dark'} height={30} />
                </div>

                <div
                  className="topbar-logo-front"
                  style={{ clipPath: 'url(#eventcheck-hero-mask)' }}
                >
                  <EventCheckKineticCanvas />
                </div>
              </div>
            </div>

            <nav className="topbar-nav topbar-nav__right" aria-label="Primary Right">
              {NAV_RIGHT.map((item) => (
                <div key={item.label} className="nav-item">
                  <a href={item.href} onClick={(e) => handleLink(e, item.href)}>
                    <ScrlText>{item.label}</ScrlText>
                  </a>
                </div>
              ))}
              {isAuthenticated ? (
                <>
                  {showScannerLink && (
                    <div className="nav-item">
                      <a href="#scanner" onClick={(e) => handleLink(e, '#scanner')}>
                        <ScanLine size={14} strokeWidth={2.4} />
                        <ScrlText>Scanner</ScrlText>
                      </a>
                    </div>
                  )}
                  <div className="nav-item">
                    <a href="#teams" onClick={(e) => handleLink(e, '#teams')}>
                      <Users size={14} strokeWidth={2.4} />
                      <ScrlText>Teams</ScrlText>
                    </a>
                  </div>
                  <div className="nav-item">
                    <a
                      href="#notifications"
                      onClick={(e) => handleLink(e, '#notifications')}
                      aria-label={getNotificationHeaderLabel(unreadBadge)}
                    >
                      <Bell size={14} strokeWidth={2.4} />
                      <ScrlText>Alerts</ScrlText>
                      {unreadBadge && (
                        <span
                          className="account-badge account-badge--primary"
                          style={{ padding: '1px 6px', fontSize: 10, lineHeight: 1.3 }}
                          aria-hidden="true"
                        >
                          {unreadBadge}
                        </span>
                      )}
                    </a>
                  </div>
                  <div className="nav-item">
                    <a href="#passes" onClick={(e) => handleLink(e, '#passes')}>
                      <Ticket size={14} strokeWidth={2.4} />
                      <ScrlText>My Passes</ScrlText>
                    </a>
                  </div>
                  <div className="nav-item">
                    <a href="#account" onClick={(e) => handleLink(e, '#account')}>
                      <User size={14} strokeWidth={2.4} />
                      <ScrlText>{user?.full_name?.split(' ')[0] || 'Account'}</ScrlText>
                    </a>
                  </div>
                  <div className="nav-item">
                    <button
                      type="button"
                      onClick={() => logout()}
                      aria-label="Sign Out"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                    >
                      <LogOut size={14} strokeWidth={2.4} />
                      <ScrlText>Sign Out</ScrlText>
                    </button>
                  </div>
                </>
              ) : (
                !loading && (
                  <div className="nav-item">
                    <a href="#login" onClick={(e) => handleLink(e, '#login')}>
                      <ScrlText>Sign In</ScrlText>
                    </a>
                  </div>
                )
              )}
            </nav>

            {/* High-Contrast Mobile Hamburger Button */}
            <button
              ref={menuBtnRef}
              type="button"
              className="mobile-menu-btn"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileOpen}
              aria-controls="ec-mobile-nav"
            >
              <span>{mobileOpen ? 'Close' : 'Menu'}</span>
              <span className={`hamburger-box ${mobileOpen ? 'is-open' : ''}`} aria-hidden="true">
                <span className="hamburger-line" />
                <span className="hamburger-line" />
                <span className="hamburger-line" />
              </span>
            </button>
          </div>
        </div>
      </header>

      <MobileNavDrawer
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        onNavigate={(href) => onNavigate?.(href)}
        returnFocusRef={menuBtnRef}
      />
    </>
  );
}
