import React, { useEffect, useRef } from 'react';
import {
  Bell,
  Building2,
  ClipboardCheck,
  ClipboardList,
  Home,
  LogIn,
  LogOut,
  ScanLine,
  Sparkles,
  Ticket,
  User,
  UserPlus,
  Users,
  X,
  Calendar,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationsContext';
import { formatNotificationBadgeCount } from '../context/notificationsHelpers';
import { canAccessAttendance, canAccessScanner } from '../context/attendanceHelpers';
import { canManageForms, canViewFormResponses } from '../context/formHelpers';
import { canReviewTeamApplications } from '../context/teamHelpers';
import { canAccessClubManagement } from '../context/clubManagementHelpers';
import { canAccessEventManagement } from '../context/eventManagementHelpers';
import { canAccessOrganizerPage } from '../context/organizerManagementHelpers';
import { EventCheckLogo } from './EventCheckBrand';

/**
 * Shared accessible, role-aware mobile navigation drawer used by both
 * the landing Header and authenticated WorkspaceHeader.
 */
export function MobileNavDrawer({ open, onClose, onNavigate, returnFocusRef }) {
  const closeBtnRef = useRef(null);
  const {
    isAuthenticated,
    user,
    isUniversityAdmin,
    isClubManager,
    organizerAssignments,
    logout,
  } = useAuth();
  const { unreadCount } = useNotifications();
  const unreadBadge = formatNotificationBadgeCount(unreadCount);

  const allowScanner = canAccessScanner({
    isUniversityAdmin,
    isClubManager,
    organizerAssignments,
  });
  const allowAttendance = canAccessAttendance({
    isUniversityAdmin,
    isClubManager,
    organizerAssignments,
  });
  const allowApplications = canReviewTeamApplications({
    isUniversityAdmin,
    isClubManager,
  });
  const allowForms = canManageForms({
    isUniversityAdmin,
    isClubManager,
  });
  const allowFormResponses = canViewFormResponses({
    isUniversityAdmin,
    isClubManager,
    organizerAssignments,
  });
  const allowClubManagement = canAccessClubManagement({
    isUniversityAdmin,
    isClubManager,
  });
  const allowEventManagement = canAccessEventManagement({
    isUniversityAdmin,
    isClubManager,
  });
  const allowOrganizerPage = canAccessOrganizerPage({
    isUniversityAdmin,
    isClubManager,
    organizerAssignments,
  });

  // Lock background scroll, handle Escape key, and manage focus while open.
  useEffect(() => {
    if (!open) return undefined;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 0);

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose?.();
      }
    };

    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      returnFocusRef?.current?.focus?.();
    };
  }, [open, onClose, returnFocusRef]);

  if (!open) {
    return null;
  }

  const navigate = (href) => {
    onClose?.();
    if (onNavigate) {
      onNavigate(href);
    } else if (href === '#top') {
      if (window.location.hash) {
        window.history.pushState('', document.title, window.location.pathname + window.location.search);
      }
      window.scrollTo({ top: 0, behavior: 'instant' });
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    } else {
      window.location.hash = href;
    }
  };

  const handleLogout = () => {
    onClose?.();
    logout();
    if (onNavigate) {
      onNavigate('#top');
    } else {
      if (window.location.hash) {
        window.history.pushState('', document.title, window.location.pathname + window.location.search);
      }
      window.scrollTo({ top: 0, behavior: 'instant' });
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
  };

  const publicLinks = [
    { label: 'Home', href: '#top', icon: Home },
    { label: 'Events', href: '#section-schedule', icon: Calendar },
    { label: 'Clubs', href: '#section-partners', icon: Sparkles },
  ];

  const workspaceLinks = isAuthenticated
    ? [
        { label: 'My Passes', href: '#passes', icon: Ticket },
        { label: 'Notifications', href: '#notifications', icon: Bell, badge: unreadBadge },
        { label: 'Teams', href: '#teams', icon: Users },
        ...(allowScanner ? [{ label: 'Scanner', href: '#scanner', icon: ScanLine }] : []),
        ...(allowAttendance ? [{ label: 'Attendance', href: '#attendance', icon: ClipboardList }] : []),
        ...(allowClubManagement
          ? [
              { label: 'Manage Clubs', href: '#clubs-manage', icon: Building2 },
              { label: 'Club Studio', href: '#club-studio', icon: Building2 },
            ]
          : []),
        ...(allowEventManagement
          ? [{ label: 'Manage Events', href: '#events-manage', icon: Calendar }]
          : []),
        ...(allowOrganizerPage
          ? [
              {
                label: isUniversityAdmin || isClubManager ? 'Manage Organizers' : 'My Assignments',
                href: '#organizers-manage',
                icon: Users,
              },
            ]
          : []),
        ...(allowApplications
          ? [{ label: 'Team Applications', href: '#applications', icon: ClipboardCheck }]
          : []),
        ...(allowForms ? [{ label: 'Manage Forms', href: '#forms', icon: ClipboardList }] : []),
        ...(allowFormResponses
          ? [{ label: 'Form Responses', href: '#form-responses', icon: ClipboardList }]
          : []),
        { label: 'Account', href: '#account', icon: User },
      ]
    : [];

  return (
    <div
      className="ec-mobile-drawer-backdrop"
      onClick={() => onClose?.()}
      role="presentation"
    >
      <div
        id="ec-mobile-nav"
        role="dialog"
        aria-modal="true"
        aria-label="Mobile navigation"
        className="ec-mobile-drawer"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ec-mobile-drawer__header">
          <EventCheckLogo variant="light" height={26} />
          <button
            ref={closeBtnRef}
            type="button"
            className="ec-mobile-drawer__close"
            onClick={() => onClose?.()}
            aria-label="Close navigation menu"
          >
            <span>Close</span>
            <X size={20} />
          </button>
        </div>

        <nav aria-label="Mobile primary navigation" className="ec-mobile-drawer__body">
          <div className="ec-mobile-drawer__section">
            <div className="ec-mobile-drawer__section-label">Explore</div>
            {publicLinks.map((item) => {
              const Icon = item.icon;
              return (
                <a
                  key={item.label}
                  href={item.href}
                  className="ec-mobile-drawer__link"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(item.href);
                  }}
                >
                  <Icon size={18} strokeWidth={2.2} />
                  <span>{item.label}</span>
                </a>
              );
            })}
          </div>

          {isAuthenticated ? (
            <div className="ec-mobile-drawer__section">
              <div className="ec-mobile-drawer__section-label">
                {user?.full_name ? `Workspace · ${user.full_name}` : 'Workspace'}
              </div>
              {workspaceLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <a
                    key={item.href}
                    href={item.href}
                    className="ec-mobile-drawer__link"
                    onClick={(e) => {
                      e.preventDefault();
                      navigate(item.href);
                    }}
                  >
                    <Icon size={18} strokeWidth={2.2} />
                    <span>{item.label}</span>
                    {item.badge && (
                      <span
                        className="account-badge account-badge--primary"
                        style={{ marginLeft: 'auto', padding: '2px 8px', fontSize: 10 }}
                      >
                        {item.badge}
                      </span>
                    )}
                  </a>
                );
              })}
            </div>
          ) : (
            <div className="ec-mobile-drawer__section">
              <div className="ec-mobile-drawer__section-label">Account</div>
              <a
                href="#login"
                className="ec-mobile-drawer__link ec-mobile-drawer__link--accent"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('#login');
                }}
              >
                <LogIn size={18} strokeWidth={2.2} />
                <span>Sign In</span>
              </a>
              <a
                href="#register"
                className="ec-mobile-drawer__link"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('#register');
                }}
              >
                <UserPlus size={18} strokeWidth={2.2} />
                <span>Register</span>
              </a>
            </div>
          )}
        </nav>

        <div className="ec-mobile-drawer__footer">
          {isAuthenticated ? (
            <button
              type="button"
              className="ec-mobile-drawer__logout"
              onClick={handleLogout}
            >
              <LogOut size={18} strokeWidth={2.2} />
              <span>Sign Out</span>
            </button>
          ) : (
            <span className="ec-mobile-drawer__tagline">FREE CAMPUS QR TICKETING</span>
          )}
        </div>
      </div>
    </div>
  );
}
