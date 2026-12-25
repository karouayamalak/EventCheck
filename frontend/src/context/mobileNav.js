import { canAccessAttendance, canAccessScanner } from './attendanceHelpers.js';
import { canManageForms, canViewFormResponses } from './formHelpers.js';

/**
 * Resolve exactly 4 role-appropriate, fully implemented mobile bottom navigation
 * destinations matching EventCheck's verified routes and backend permissions.
 * Never returns unimplemented or unauthorized tabs.
 */
export function getMobileBottomNavItems({
  isAuthenticated = false,
  isUniversityAdmin = false,
  isClubManager = false,
  organizerAssignments = [],
  activeTicketsCount = 0,
} = {}) {
  if (!isAuthenticated) {
    return [
      { id: 'home', label: 'Home', href: '#top', view: 'landing', badge: 0 },
      { id: 'events', label: 'Events', href: '#section-schedule', view: 'events', badge: 0 },
      { id: 'clubs', label: 'Clubs', href: '#section-partners', view: 'clubs', badge: 0 },
      { id: 'signin', label: 'Sign In', href: '#login', view: 'login', badge: 0 },
    ];
  }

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
  const allowForms = canManageForms({ isUniversityAdmin, isClubManager });
  const allowResponses = canViewFormResponses({
    isUniversityAdmin,
    isClubManager,
    organizerAssignments,
  });

  if (isUniversityAdmin || (isClubManager && allowForms)) {
    return [
      { id: 'home', label: 'Home', href: '#top', view: 'landing', badge: 0 },
      { id: 'applications', label: 'Apps', href: '#applications', view: 'applications', badge: 0 },
      { id: 'forms', label: 'Forms', href: '#forms', view: 'forms', badge: 0 },
      { id: 'profile', label: 'Profile', href: '#account', view: 'account', badge: 0 },
    ];
  }

  if (allowScanner || allowAttendance || allowResponses) {
    const slot2 = allowScanner
      ? { id: 'scanner', label: 'Scanner', href: '#scanner', view: 'scanner', badge: 0 }
      : { id: 'responses', label: 'Responses', href: '#form-responses', view: 'form-responses', badge: 0 };

    const slot3 = allowAttendance
      ? { id: 'attendance', label: 'Logs', href: '#attendance', view: 'attendance', badge: 0 }
      : {
          id: 'passes',
          label: 'QR Codes',
          href: '#passes',
          view: 'passes',
          badge: Number(activeTicketsCount) > 0 ? Number(activeTicketsCount) : 0,
        };

    return [
      { id: 'home', label: 'Home', href: '#top', view: 'landing', badge: 0 },
      slot2,
      slot3,
      { id: 'profile', label: 'Profile', href: '#account', view: 'account', badge: 0 },
    ];
  }

  return [
    { id: 'home', label: 'Home', href: '#top', view: 'landing', badge: 0 },
    { id: 'events', label: 'Events', href: '#section-schedule', view: 'events', badge: 0 },
    {
      id: 'passes',
      label: 'QR Codes',
      href: '#passes',
      view: 'passes',
      badge: Number(activeTicketsCount) > 0 ? Number(activeTicketsCount) : 0,
    },
    { id: 'profile', label: 'Profile', href: '#account', view: 'account', badge: 0 },
  ];
}

/**
 * Determine whether a bottom-nav tab should appear highlighted as active.
 */
export function isBottomNavItemActive(item, currentView) {
  if (!item) return false;
  if (item.id === 'home') {
    return currentView === 'landing';
  }
  if (item.id === 'clubs') {
    return currentView === 'club';
  }
  if (item.id === 'forms') {
    return currentView === 'forms' || currentView === 'form-responses';
  }
  return item.view === currentView;
}
