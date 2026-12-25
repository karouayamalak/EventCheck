import React, { useState } from 'react';
import { ChevronDown, LogOut, ScanLine, Ticket, User, Users, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { canAccessScanner } from '../context/attendanceHelpers';
import { NAV_LEFT, NAV_RIGHT } from '../data/eventCheckData';
import { ScrlText } from './ScrlText';
import {
  EventCheckHeroMaskDef,
  EventCheckKineticCanvas,
  EventCheckLogo,
} from './EventCheckBrand';

export function Header({ logoZoomRef, headerRef, clipped, hidden, inverted, onNavigate }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { isAuthenticated, loading, user, isUniversityAdmin, isClubManager, organizerAssignments, logout } =
    useAuth();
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

            {/* Animated Hamburger Button */}
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Toggle Menu"
              aria-expanded={mobileOpen}
            >
              <span>{mobileOpen ? 'Close' : 'Menu'}</span>
              <span className={`hamburger-box ${mobileOpen ? 'is-open' : ''}`}>
                <span className="hamburger-line" />
                <span className="hamburger-line" />
                <span className="hamburger-line" />
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Art-Directed Mobile Navigation Drawer */}
      {mobileOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 200,
            backgroundColor: '#10164f',
            color: '#ffffff',
            padding: '24px 20px 32px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 24,
            overflowY: 'auto',
            WebkitOverflowScrolling: 'touch',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <EventCheckLogo variant="light" height={28} />
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontWeight: 700,
                fontSize: 13,
                minHeight: 44,
              }}
            >
              CLOSE <X size={20} />
            </button>
          </div>

          <div style={{ display: 'grid', gap: 14 }}>
            {[...NAV_LEFT, ...NAV_RIGHT].map((item, idx) => (
              <a
                key={item.label}
                href={item.href}
                onClick={(e) => handleLink(e, item.href)}
                className="title"
                style={{
                  fontSize: 'clamp(36px, 9vw, 52px)',
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: 14,
                }}
              >
                <span style={{ fontSize: 14, color: '#304ffe', fontFamily: 'Space Grotesk' }}>
                  0{idx + 1}
                </span>
                <span>{item.label}</span>
              </a>
            ))}
          </div>

          <div
            style={{
              borderTop: '1px solid rgba(255,255,255,0.18)',
              paddingTop: 18,
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              fontSize: 13,
            }}
          >
            {isAuthenticated ? (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: '4px 16px',
                  width: '100%',
                }}
              >
                {showScannerLink && (
                  <a
                    href="#scanner"
                    onClick={(e) => handleLink(e, '#scanner')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      minHeight: 44,
                      fontWeight: 700,
                      color: '#ffffff',
                      textDecoration: 'underline',
                    }}
                  >
                    Scanner
                  </a>
                )}
                <a
                  href="#teams"
                  onClick={(e) => handleLink(e, '#teams')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    minHeight: 44,
                    fontWeight: 700,
                    color: '#ffffff',
                    textDecoration: 'underline',
                  }}
                >
                  Teams
                </a>
                <a
                  href="#passes"
                  onClick={(e) => handleLink(e, '#passes')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    minHeight: 44,
                    fontWeight: 700,
                    color: '#ffffff',
                    textDecoration: 'underline',
                  }}
                >
                  My Passes
                </a>
                <a
                  href="#account"
                  onClick={(e) => handleLink(e, '#account')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    minHeight: 44,
                    fontWeight: 700,
                    color: '#eaedff',
                    textDecoration: 'underline',
                  }}
                >
                  {user?.full_name || 'Account'}
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    logout();
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    minHeight: 44,
                    fontWeight: 700,
                    color: '#ffd7d4',
                  }}
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 16px' }}>
                <a
                  href="#login"
                  onClick={(e) => handleLink(e, '#login')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    minHeight: 44,
                    fontWeight: 700,
                    color: '#eaedff',
                    textDecoration: 'underline',
                  }}
                >
                  Sign In
                </a>
                <a
                  href="#register"
                  onClick={(e) => handleLink(e, '#register')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    minHeight: 44,
                    fontWeight: 700,
                    color: '#ffffff',
                  }}
                >
                  Register
                </a>
              </div>
            )}
            <span style={{ color: '#eaedff', fontWeight: 700, fontSize: 12 }}>FREE CAMPUS QR</span>
          </div>
        </div>
      )}
    </>
  );
}
