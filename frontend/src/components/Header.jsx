import React, { useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { NAV_LEFT, NAV_RIGHT } from '../data/eventCheckData';
import { ScrlText } from './ScrlText';
import {
  EventCheckHeroMaskDef,
  EventCheckKineticCanvas,
  EventCheckLogo,
} from './EventCheckBrand';

export function Header({ logoZoomRef, headerRef, clipped, hidden, inverted, onNavigate }) {
  const [mobileOpen, setMobileOpen] = useState(false);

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
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: 12,
              opacity: 0.85,
            }}
          >
            <span>EVERY EVENT. ONE CHECK.</span>
            <span style={{ color: '#eaedff', fontWeight: 700 }}>FREE CAMPUS QR</span>
          </div>
        </div>
      )}
    </>
  );
}
