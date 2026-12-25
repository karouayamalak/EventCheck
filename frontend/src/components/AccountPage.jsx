import React from 'react';
import {
  ArrowUpRight,
  Bell,
  Building2,
  CalendarCheck2,
  ClipboardCheck,
  ClipboardList,
  LogOut,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Ticket,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationsContext';
import { useTickets } from '../context/TicketsContext';
import { formatNotificationBadgeCount } from '../context/notificationsHelpers';
import { canAccessAttendance, canAccessScanner } from '../context/attendanceHelpers';
import { canReviewTeamApplications } from '../context/teamHelpers';
import { canManageForms, canViewFormResponses } from '../context/formHelpers';
import { canAccessClubManagement } from '../context/clubManagementHelpers';
import { canAccessEventManagement } from '../context/eventManagementHelpers';
import { canAccessOrganizerPage } from '../context/organizerManagementHelpers';
import { EventCheckSymbol } from './EventCheckBrand';
import { WorkspaceHeader } from './WorkspaceHeader';

export function AccountPage({ onBackHome, onOpenClub, onOpenPasses, onNavigateHash }) {
  const { tickets } = useTickets();
  const { unreadCount } = useNotifications();
  const unreadBadge = formatNotificationBadgeCount(unreadCount);
  const {
    user,
    managedClubs,
    organizerAssignments,
    isUniversityAdmin,
    isClubManager,
    isOrganizer,
    loading,
    refreshSession,
    logout,
  } = useAuth();

  const handleLogout = () => {
    logout();
    onBackHome?.();
  };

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

  return (
    <div className="account-shell">
      <WorkspaceHeader onBackHome={onBackHome} onNavigate={onNavigateHash}>
        <button
          type="button"
          onClick={refreshSession}
          disabled={loading}
          className="account-action-btn"
        >
          <RefreshCw size={14} /> Refresh
        </button>
        <button type="button" onClick={handleLogout} className="account-action-btn">
          <LogOut size={14} /> Sign Out
        </button>
      </WorkspaceHeader>

      <main className="account-container">
        <section style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <EventCheckSymbol size={28} arcColor="#10164f" barColor="#304ffe" />
            <span className="account-badge account-badge--primary">
              {user?.platform_role?.name || 'Standard User'} ({user?.platform_role?.code || 'USER'})
            </span>
            {isClubManager && (
              <span className="account-badge">
                Club Manager ({managedClubs.length})
              </span>
            )}
            {isOrganizer && (
              <span className="account-badge">
                Event Organizer ({organizerAssignments.length})
              </span>
            )}
          </div>

          <h1 className="title" style={{ fontSize: 'clamp(40px, 5vw, 72px)' }}>
            {user?.full_name}
          </h1>

          <p style={{ fontSize: 16, opacity: 0.8 }}>
            {user?.email}
            {user?.student_id ? ` · Student ID: ${user.student_id}` : ''}
          </p>
        </section>

        <section className="account-grid" aria-label="Verified Account Scopes">
          <article className="account-panel account-panel--accent">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <UserCheck size={20} color="#304ffe" />
              <h2 className="title" style={{ fontSize: 26 }}>
                Account Identity
              </h2>
            </div>
            <p style={{ fontSize: 14, lineHeight: 1.5, opacity: 0.88 }}>
              Verified from <code>/api/v1/auth/me</code>. General accounts can browse published
              campus events, reserve individual tickets, join hackathon teams, and submit event
              forms.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ fontFamily: 'var(--font-tech)', fontSize: 13 }}>
                Status: <strong>{user?.is_active ? 'ACTIVE' : 'INACTIVE'}</strong>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button type="button" onClick={onOpenPasses} className="account-action-btn">
                  <Ticket size={14} /> My Passes ({tickets.length})
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateHash?.('#notifications')}
                  className="account-action-btn"
                >
                  <Bell size={14} /> Notifications
                  {unreadBadge && (
                    <span
                      className="account-badge account-badge--primary"
                      style={{ padding: '2px 7px', fontSize: 10 }}
                    >
                      {unreadBadge}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateHash?.('#teams')}
                  className="account-action-btn"
                >
                  <Users size={14} /> My Teams
                </button>
                {allowClubManagement && (
                  <>
                    <button
                      type="button"
                      onClick={() => onNavigateHash?.('#clubs-manage')}
                      className="account-action-btn"
                    >
                      <Building2 size={14} /> Manage Clubs
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigateHash?.('#club-studio')}
                      className="account-action-btn"
                    >
                      <Building2 size={14} /> Club Studio
                    </button>
                  </>
                )}
                {allowEventManagement && (
                  <button
                    type="button"
                    onClick={() => onNavigateHash?.('#events-manage')}
                    className="account-action-btn"
                  >
                    <CalendarCheck2 size={14} /> Manage Events
                  </button>
                )}
                {allowOrganizerPage && (
                  <button
                    type="button"
                    onClick={() => onNavigateHash?.('#organizers-manage')}
                    className="account-action-btn"
                  >
                    <Users size={14} /> {isUniversityAdmin || isClubManager ? 'Manage Organizers' : 'My Assignments'}
                  </button>
                )}
                {allowApplications && (
                  <button
                    type="button"
                    onClick={() => onNavigateHash?.('#applications')}
                    className="account-action-btn"
                  >
                    <ClipboardCheck size={14} /> Team Applications
                  </button>
                )}
                {allowForms && (
                  <button
                    type="button"
                    onClick={() => onNavigateHash?.('#forms')}
                    className="account-action-btn"
                  >
                    <ClipboardList size={14} /> Manage Forms
                  </button>
                )}
                {allowFormResponses && (
                  <button
                    type="button"
                    onClick={() => onNavigateHash?.('#form-responses')}
                    className="account-action-btn"
                  >
                    <ClipboardList size={14} /> Form Responses
                  </button>
                )}
                {allowScanner && (
                  <button
                    type="button"
                    onClick={() => onNavigateHash?.('#scanner')}
                    className="account-action-btn"
                  >
                    <ScanLine size={14} /> QR Scanner
                  </button>
                )}
                {allowAttendance && (
                  <button
                    type="button"
                    onClick={() => onNavigateHash?.('#attendance')}
                    className="account-action-btn"
                  >
                    <ClipboardList size={14} /> Attendance
                  </button>
                )}
              </div>
            </div>
          </article>

          {isUniversityAdmin && (
            <article className="account-panel">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <ShieldCheck size={20} color="#304ffe" />
                <h2 className="title" style={{ fontSize: 26 }}>
                  University Administration
                </h2>
              </div>
              <p style={{ fontSize: 14, lineHeight: 1.5, opacity: 0.88 }}>
                Verified <code>UNIVERSITY_ADMIN</code> platform role. Authorized for global club
                creation, club status oversight, manager assignments, and cross-club administration.
              </p>
            </article>
          )}

          <article className="account-panel">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Building2 size={20} color="#304ffe" />
              <h2 className="title" style={{ fontSize: 26 }}>
                Managed Clubs ({managedClubs.length})
              </h2>
            </div>

            {managedClubs.length === 0 ? (
              <p style={{ fontSize: 14, opacity: 0.78, lineHeight: 1.5 }}>
                You do not hold an active <code>MANAGER</code> membership for any club.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: 10 }}>
                {managedClubs.map((club) => (
                  <div
                    key={club.id}
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      border: '1px solid var(--c9)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700 }}>{club.name}</div>
                      <div style={{ fontSize: 12, opacity: 0.75 }}>
                        /{club.slug} · {club.status}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenClub?.(club.slug)}
                      className="account-action-btn"
                      style={{ padding: '7px 12px', fontSize: 11 }}
                    >
                      Open <ArrowUpRight size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </article>

          <article className="account-panel">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <CalendarCheck2 size={20} color="#304ffe" />
              <h2 className="title" style={{ fontSize: 26 }}>
                Organizer Assignments ({organizerAssignments.length})
              </h2>
            </div>

            {organizerAssignments.length === 0 ? (
              <p style={{ fontSize: 14, opacity: 0.78, lineHeight: 1.5 }}>
                No active event organizer assignments were returned by{' '}
                <code>/api/v1/organizers/me</code>.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: 10 }}>
                {organizerAssignments.map((assignment) => (
                  <div
                    key={assignment.id}
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      border: '1px solid var(--c9)',
                      display: 'grid',
                      gap: 8,
                    }}
                  >
                    <div style={{ fontWeight: 700 }}>{assignment.event?.title}</div>
                    <div style={{ fontSize: 12, opacity: 0.75 }}>
                      Event Status: {assignment.event?.status}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {(assignment.permissions || []).map((perm) => (
                        <span key={perm} className="account-badge">
                          {perm}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </article>
        </section>
      </main>
    </div>
  );
}
