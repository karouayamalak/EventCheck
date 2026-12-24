import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {
  acceptTeamApplication,
  listEventApplications,
  rejectTeamApplication,
} from '../api/teams';
import { useAuth } from '../context/AuthContext';
import { usePublicCatalog } from '../context/PublicCatalogContext';
import { useTickets } from '../context/TicketsContext';
import {
  canReviewTeamApplications,
  getAuthorizedTeamEventsForReviewer,
} from '../context/teamHelpers';
import { EventCheckLogo, EventCheckSymbol } from './EventCheckBrand';
import { ScrlText } from './ScrlText';

const STATUS_BADGES = {
  PENDING: { bg: '#fff7d6', color: '#735100' },
  ACCEPTED: { bg: '#e6f6ec', color: '#135c31' },
  REJECTED: { bg: '#fdecea', color: '#9c231b' },
};

const FILTER_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'PENDING', label: 'PENDING' },
  { value: 'ACCEPTED', label: 'ACCEPTED' },
  { value: 'REJECTED', label: 'REJECTED' },
];

export function ApplicationsReviewPage({ onBackHome, onNavigateHash }) {
  const {
    token,
    isUniversityAdmin,
    isClubManager,
    managedClubs,
    logout,
  } = useAuth();
  const { scheduleEvents, loading: catalogLoading } = usePublicCatalog();
  const { reloadTickets } = useTickets();

  const hasAccess = canReviewTeamApplications({ isUniversityAdmin, isClubManager });

  const authorizedTeamEvents = useMemo(
    () =>
      getAuthorizedTeamEventsForReviewer({
        isUniversityAdmin,
        isClubManager,
        managedClubs,
        events: scheduleEvents,
      }),
    [isUniversityAdmin, isClubManager, managedClubs, scheduleEvents]
  );

  const [selectedEventId, setSelectedEventId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [rejectingId, setRejectingId] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejectionError, setRejectionError] = useState(null);

  useEffect(() => {
    if (authorizedTeamEvents.length === 0) {
      setSelectedEventId('');
      return;
    }
    if (!authorizedTeamEvents.some((ev) => ev.id === selectedEventId)) {
      setSelectedEventId(authorizedTeamEvents[0].id);
    }
  }, [authorizedTeamEvents, selectedEventId]);

  const loadApplications = useCallback(async () => {
    if (!hasAccess || !selectedEventId || !token) {
      setApplications([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await listEventApplications(token, selectedEventId, {
        status: statusFilter || undefined,
      });
      setApplications(Array.isArray(data) ? data : []);
    } catch (err) {
      if (err?.isUnauthorized || err?.status === 401) {
        logout();
        return;
      }
      setError(err?.message || 'Unable to load team applications.');
    } finally {
      setLoading(false);
    }
  }, [hasAccess, selectedEventId, statusFilter, token, logout]);

  useEffect(() => {
    loadApplications();
  }, [loadApplications]);

  const handleAccept = async (app) => {
    if (!token || busyId) return;
    const confirmed = window.confirm(
      `Accept team "${app.team_name}"? One Standard QR ticket will be issued for each of its ${
        (app.members || []).length
      } members.`
    );
    if (!confirmed) return;

    setError(null);
    setNotice(null);
    setBusyId(app.id);
    try {
      const result = await acceptTeamApplication(token, app.id);
      const issuedCount = result?.issued_tickets_count ?? 0;
      setNotice(
        `Team "${app.team_name}" accepted. ${issuedCount} individual Standard ticket${
          issuedCount === 1 ? '' : 's'
        } issued.`
      );
      await loadApplications();
      reloadTickets?.();
    } catch (err) {
      if (err?.isUnauthorized || err?.status === 401) {
        logout();
        return;
      }
      setError(err?.message || 'Unable to accept this application.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async (e, app) => {
    e.preventDefault();
    if (!token || busyId) return;
    const trimmed = rejectionReason.trim();
    if (trimmed.length < 2) {
      setRejectionError('Rejection reason must be at least 2 non-whitespace characters.');
      return;
    }
    if (trimmed.length > 2000) {
      setRejectionError('Rejection reason must be 2000 characters or fewer.');
      return;
    }

    setRejectionError(null);
    setError(null);
    setNotice(null);
    setBusyId(app.id);
    try {
      await rejectTeamApplication(token, app.id, trimmed);
      setRejectingId(null);
      setRejectionReason('');
      setNotice(`Team "${app.team_name}" application rejected.`);
      await loadApplications();
    } catch (err) {
      if (err?.isUnauthorized || err?.status === 401) {
        logout();
        return;
      }
      setRejectionError(err?.message || 'Unable to reject this application.');
    } finally {
      setBusyId(null);
    }
  };

  if (!hasAccess) {
    return (
      <div className="account-shell">
        <header className="auth-topbar">
          <button type="button" onClick={onBackHome} className="auth-back-btn">
            <ArrowLeft size={16} />
            <ScrlText>Back to EventCheck</ScrlText>
          </button>
          <EventCheckLogo variant="dark" height={28} />
        </header>
        <main className="account-container" style={{ maxWidth: 640, margin: '0 auto', width: '100%' }}>
          <div className="account-panel">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#E44A42' }}>
              <ShieldAlert size={22} />
              <span className="account-badge">403 · Forbidden</span>
            </div>
            <h1 className="title" style={{ fontSize: 36 }}>
              Reviewer Access Required
            </h1>
            <p style={{ lineHeight: 1.5, opacity: 0.85 }}>
              Only active Club Managers (for their own clubs) and University Administrators can
              review hackathon team applications.
            </p>
            <div>
              <button
                type="button"
                onClick={() => onNavigateHash?.('#account')}
                className="account-action-btn"
              >
                Return to Account Overview
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="account-shell">
      <header className="auth-topbar">
        <button type="button" onClick={onBackHome} className="auth-back-btn">
          <ArrowLeft size={16} />
          <ScrlText>Back to EventCheck</ScrlText>
        </button>

        <EventCheckLogo variant="dark" height={28} />

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            onClick={loadApplications}
            disabled={loading || !selectedEventId}
            className="account-action-btn"
          >
            <RefreshCw size={14} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => onNavigateHash?.('#account')}
            className="account-action-btn"
          >
            Account
          </button>
        </div>
      </header>

      <main className="account-container">
        <section style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <EventCheckSymbol size={28} arcColor="#10164f" barColor="#304ffe" />
            <span className="account-badge account-badge--primary">
              {isUniversityAdmin ? 'UNIVERSITY_ADMIN' : 'CLUB_MANAGER'}
            </span>
          </div>
          <h1 className="title" style={{ fontSize: 'clamp(38px, 5vw, 68px)' }}>
            TEAM APPLICATIONS REVIEW
          </h1>
          <p style={{ fontSize: 15, opacity: 0.82, maxWidth: 680 }}>
            Review submitted hackathon teams for your authorized TEAM events. Accepting a pending
            team atomically reserves seats and issues one individual Standard ticket per member.
          </p>
        </section>

        <section className="account-panel">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end' }}>
            <label style={{ display: 'grid', gap: 6, flex: '1 1 300px', maxWidth: 480 }}>
              <span
                style={{
                  fontFamily: 'var(--font-tech)',
                  fontSize: 12,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                }}
              >
                Authorized TEAM Event
              </span>
              {catalogLoading && authorizedTeamEvents.length === 0 ? (
                <div style={{ fontSize: 14, opacity: 0.78 }}>Loading authorized events...</div>
              ) : authorizedTeamEvents.length === 0 ? (
                <div style={{ fontSize: 14, opacity: 0.78 }}>
                  No authorized published TEAM events were found for your current scope.
                </div>
              ) : (
                <select
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--c9)',
                    fontFamily: 'inherit',
                    fontSize: 14,
                    fontWeight: 600,
                    color: 'var(--c1)',
                  }}
                >
                  {authorizedTeamEvents.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
                </select>
              )}
            </label>

            <label style={{ display: 'grid', gap: 6, minWidth: 180 }}>
              <span
                style={{
                  fontFamily: 'var(--font-tech)',
                  fontSize: 12,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                }}
              >
                Status Filter
              </span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                disabled={!selectedEventId}
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: '1px solid var(--c9)',
                  fontFamily: 'inherit',
                  fontSize: 14,
                  color: 'var(--c1)',
                }}
              >
                {FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value || 'all'} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>

        {notice && (
          <div
            className="auth-banner auth-banner--success"
            role="status"
            style={{ backgroundColor: '#e6f6ec', borderColor: '#86cfa2', color: '#135c31' }}
          >
            {notice}
          </div>
        )}

        {error && (
          <div
            className="auth-banner auth-banner--error"
            role="alert"
            style={{ color: '#9c231b' }}
          >
            {error}
          </div>
        )}

        {!selectedEventId ? null : loading && applications.length === 0 ? (
          <div className="account-panel">
            <p style={{ opacity: 0.78 }}>Loading team applications...</p>
          </div>
        ) : applications.length === 0 ? (
          <div className="account-panel">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ClipboardCheck size={20} color="#304ffe" />
              <h2 className="title" style={{ fontSize: 26 }}>
                No Applications Found
              </h2>
            </div>
            <p style={{ fontSize: 14, opacity: 0.8 }}>
              No team applications match the selected event and status filter.
            </p>
          </div>
        ) : (
          <section style={{ display: 'grid', gap: 16 }} aria-label="Team Applications List">
            {applications.map((app) => {
              const badge = STATUS_BADGES[app.status] || STATUS_BADGES.PENDING;
              const isRejecting = rejectingId === app.id;
              const isBusy = busyId === app.id;

              return (
                <article key={app.id} className="account-panel">
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div>
                      <h2 className="title" style={{ fontSize: 30 }}>
                        {app.team_name}
                      </h2>
                      <div style={{ fontSize: 12, opacity: 0.75, marginTop: 4 }}>
                        Submitted: {new Date(app.submitted_at).toLocaleString()}
                        {app.reviewed_at
                          ? ` · Reviewed: ${new Date(app.reviewed_at).toLocaleString()}`
                          : ''}
                      </div>
                    </div>
                    <span
                      className="account-badge"
                      style={{ backgroundColor: badge.bg, color: badge.color }}
                    >
                      {app.status}
                    </span>
                  </div>

                  {app.rejection_reason && (
                    <div
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        backgroundColor: '#fdecea',
                        color: '#9c231b',
                        fontSize: 13,
                      }}
                    >
                      <strong>Rejection Reason:</strong> {app.rejection_reason}
                    </div>
                  )}

                  <div style={{ display: 'grid', gap: 6 }}>
                    <div
                      style={{
                        fontFamily: 'var(--font-tech)',
                        fontSize: 12,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                      }}
                    >
                      Members ({(app.members || []).length})
                    </div>
                    <div style={{ display: 'grid', gap: 6 }}>
                      {(app.members || []).map((member) => (
                        <div
                          key={member.id}
                          style={{
                            padding: '8px 12px',
                            borderRadius: 8,
                            border: '1px solid rgba(16,22,79,0.1)',
                            display: 'flex',
                            flexWrap: 'wrap',
                            justifyContent: 'space-between',
                            gap: 8,
                            fontSize: 13,
                          }}
                        >
                          <span>
                            <strong>{member.full_name}</strong> ({member.role}) · {member.email}
                          </span>
                          <span className="account-badge">{member.invitation_status}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {app.status === 'PENDING' && (
                    <div
                      style={{
                        paddingTop: 12,
                        borderTop: '1px solid rgba(16,22,79,0.08)',
                        display: 'grid',
                        gap: 12,
                      }}
                    >
                      {isRejecting ? (
                        <form
                          onSubmit={(e) => handleConfirmReject(e, app)}
                          style={{ display: 'grid', gap: 10 }}
                        >
                          <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                            <span>Rejection Reason (required, 2–2000 characters)</span>
                            <textarea
                              required
                              minLength={2}
                              maxLength={2000}
                              rows={3}
                              value={rejectionReason}
                              onChange={(e) => setRejectionReason(e.target.value)}
                              placeholder="Explain why the application is rejected..."
                              style={{
                                padding: '10px 12px',
                                borderRadius: 8,
                                border: '1px solid var(--c9)',
                                fontFamily: 'inherit',
                                fontSize: 13,
                                color: 'var(--c1)',
                              }}
                            />
                          </label>
                          {rejectionError && (
                            <div style={{ color: '#9c231b', fontSize: 13, fontWeight: 600 }}>
                              {rejectionError}
                            </div>
                          )}
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                            <button
                              type="submit"
                              disabled={isBusy}
                              className="account-action-btn"
                              style={{ borderColor: '#9c231b', color: '#9c231b' }}
                            >
                              <XCircle size={14} />
                              <span>{isBusy ? 'Rejecting...' : 'Confirm Rejection'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setRejectingId(null);
                                setRejectionReason('');
                                setRejectionError(null);
                              }}
                              className="account-action-btn"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                          <button
                            type="button"
                            disabled={Boolean(busyId)}
                            onClick={() => handleAccept(app)}
                            className="button button__main"
                            style={{ height: 42, padding: '0 18px' }}
                          >
                            <span
                              className="button-text"
                              style={{
                                fontSize: 13,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 7,
                              }}
                            >
                              <CheckCircle2 size={14} />
                              <span>
                                {isBusy ? 'Accepting...' : 'Accept & Issue Tickets'}
                              </span>
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(busyId)}
                            onClick={() => {
                              setRejectingId(app.id);
                              setRejectionReason('');
                              setRejectionError(null);
                            }}
                            className="account-action-btn"
                            style={{ borderColor: '#9c231b', color: '#9c231b' }}
                          >
                            <XCircle size={14} /> Reject
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        )}
      </main>
    </div>
  );
}
