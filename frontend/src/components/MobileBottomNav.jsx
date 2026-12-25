import React, { useMemo } from 'react';
import {
  Calendar,
  ClipboardCheck,
  ClipboardList,
  Home,
  LogIn,
  QrCode,
  ScanLine,
  Sparkles,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTickets } from '../context/TicketsContext';
import { getMobileBottomNavItems, isBottomNavItemActive } from '../context/mobileNav';

const ICONS = {
  home: Home,
  events: Calendar,
  clubs: Sparkles,
  signin: LogIn,
  passes: QrCode,
  profile: User,
  scanner: ScanLine,
  attendance: ClipboardList,
  responses: ClipboardList,
  applications: ClipboardCheck,
  forms: ClipboardList,
};

/**
 * Floating translucent bottom navigation bar shown exclusively on mobile screens (<= 767.98px).
 * Displays 4 role-aware, fully implemented destinations with safe-area padding and badges.
 */
export function MobileBottomNav({ currentView, onNavigate }) {
  const {
    isAuthenticated,
    isUniversityAdmin,
    isClubManager,
    organizerAssignments,
  } = useAuth();
  const { tickets } = useTickets();

  const activeTicketsCount = useMemo(
    () => (Array.isArray(tickets) ? tickets.filter((t) => t && t.status === 'VALID').length : 0),
    [tickets]
  );

  const items = useMemo(
    () =>
      getMobileBottomNavItems({
        isAuthenticated,
        isUniversityAdmin,
        isClubManager,
        organizerAssignments,
        activeTicketsCount,
      }),
    [
      isAuthenticated,
      isUniversityAdmin,
      isClubManager,
      organizerAssignments,
      activeTicketsCount,
    ]
  );

  if (currentView === 'login' || currentView === 'register') {
    return null;
  }

  return (
    <nav className="ec-bottom-nav" aria-label="Mobile quick navigation">
      <div className="ec-bottom-nav__pill">
        {items.map((item) => {
          const Icon = ICONS[item.id] || Home;
          const active = isBottomNavItemActive(item, currentView);
          return (
            <button
              key={item.id}
              type="button"
              className={`ec-bottom-nav__item ${active ? 'is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => onNavigate?.(item.href)}
            >
              <span className="ec-bottom-nav__icon-wrap">
                <Icon size={20} strokeWidth={active ? 2.5 : 2} />
                {item.badge > 0 && (
                  <span className="ec-bottom-nav__badge" aria-label={`${item.badge} valid passes`}>
                    {item.badge > 9 ? '9+' : item.badge}
                  </span>
                )}
              </span>
              <span className="ec-bottom-nav__label">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
