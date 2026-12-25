import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CalendarCheck2,
  Edit3,
  RefreshCw,
  Search,
  ShieldAlert,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { searchUsersByEmail } from '../api/auth';
import { listMyManagedClubs } from '../api/clubs';
import { listEvents } from '../api/events';
import {
  assignEventOrganizer,
  listEventOrganizers,
  revokeEventOrganizer,
  updateEventOrganizerPermissions,
} from '../api/organizers';
import { useAuth } from '../context/AuthContext';
import { createRequestGuard } from '../context/formHelpers';
import {
  getOrganizerAssignmentShortcuts,
  getOrganizerRevokeDialogLabel,
} from '../context/managementUxHelpers';
import {
  ORGANIZER_PERMISSION_CODES,
  canAccessOrganizerPage,
  canManageOrganizers,
  getPermissionMeta,
  validateOrganizerAssignPayload,
  validateOrganizerPermissionsPayload,
  validateUserSearchQuery,
} from '../context/organizerManagementHelpers';
import { EventCheckSymbol } from './EventCheckBrand';
import { WorkspaceHeader } from './WorkspaceHeader';

export function OrganizerManagementPage({ onBackHome, onNavigateHash }) {
  const {
    token,
    isUniversityAdmin,
    isClubManager,
    organizerAssignments,
    refreshSession,
    logout,
  } = useAuth();

  const canManage = canManageOrganizers({ isUniversityAdmin, isClubManager });
  const canAccess = canAccessOrganizerPage({
    isUniversityAdmin,
    isClubManager,
    organizerAssignments,
  });

  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [organizers, setOrganizers] = useState([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [loadingOrgs, setLoadingOrgs] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busyKey, setBusyKey] = useState(null);
  const [retryCount, setRetryCount] = useState(0);

  // Assign organizer flow
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [selectedUser, setSelectedUser] = useState(null);
  const [assignPerms, setAssignPerms] = useState(['SCAN_TICKETS']);
  const [assignErrors, setAssignErrors] = useState([]);

  // Edit permissions state
  const [editingOrg, setEditingOrg] = useState(null);
  const [editPerms, setEditPerms] = useState([]);
  const [editErrors, setEditErrors] = useState([]);

  // Inline revoke confirmation
  const [confirmRevoke, setConfirmRevoke] = useState(null);

  const eventGuardRef = useRef(createRequestGuard());
  const orgGuardRef = useRef(createRequestGuard());

  const handleApiError = useCallback(
    (err, fallback) => {
      if (err?.isUnauthorized || err?.status === 401) {
        logout();
        return;
      }
      setError(err?.message || fallback);
    },
    [logout]
  );

  const loadAuthorizedEvents = useCallback(async () => {
    const guard = eventGuardRef.current;
    const reqId = guard.next();

    if (!canManage || !token) {
      setEvents([]);
      setLoadingEvents(false);
      return;
    }

    setLoadingEvents(true);
    setError(null);
    try {
      let loaded = [];
      if (isUniversityAdmin) {
        loaded = await listEvents(token);
      } else {
        const myClubs = await listMyManagedClubs(token);
        if (!guard.isLatest(reqId)) return;
        const results = await Promise.all(
          (Array.isArray(myClubs) ? myClubs : []).map((c) =>
            listEvents(token, { clubId: c.id })
          )
        );
        loaded = results.flat();
      }
      if (!guard.isLatest(reqId)) return;
      const safe = Array.isArray(loaded) ? loaded : [];
      setEvents(safe);
      setSelectedEventId((prev) =>
        prev && safe.some((ev) => ev.id === prev) ? prev : safe[0]?.id || ''
      );
    } catch (err) {
      if (!guard.isLatest(reqId)) return;
      handleApiError(err, 'Unable to load authorized events.');
    } finally {
      if (guard.isLatest(reqId)) {
        setLoadingEvents(false);
      }
    }
  }, [canManage, token, isUniversityAdmin, handleApiError]);

  useEffect(() => {
    const guard = eventGuardRef.current;
    loadAuthorizedEvents();
    return () => {
      guard.invalidate();
    };
  }, [loadAuthorizedEvents, retryCount]);

  const loadOrganizers = useCallback(async () => {
    const guard = orgGuardRef.current;
    const reqId = guard.next();

    if (!canManage || !token || !selectedEventId) {
      setOrganizers([]);
      setLoadingOrgs(false);
      return;
    }

    setLoadingOrgs(true);
    setError(null);
    try {
      const data = await listEventOrganizers(token, selectedEventId);
      if (!guard.isLatest(reqId)) return;
      setOrganizers(Array.isArray(data) ? data : []);
    } catch (err) {
      if (!guard.isLatest(reqId)) return;
      handleApiError(err, 'Unable to load event organizers.');
    } finally {
      if (guard.isLatest(reqId)) {
        setLoadingOrgs(false);
      }
    }
  }, [canManage, token, selectedEventId, handleApiError]);

  useEffect(() => {
    const guard = orgGuardRef.current;
    loadOrganizers();
    return () => {
      guard.invalidate();
    };
  }, [loadOrganizers, retryCount]);

  const handleEventChange = (nextEventId) => {
    setSelectedEventId(nextEventId);
    setEditingOrg(null);
    setConfirmRevoke(null);
    setSelectedUser(null);
    setSearchQuery('');
    setSearchError(null);
    setSearchResults([]);
    setAssignErrors([]);
    setEditErrors([]);
    setNotice(null);
  };

  const togglePermission = (list, setList, code) => {
    setList((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleSearchUsers = async (e) => {
    e.preventDefault();
    if (!canManage || !token || searching) return;
    const check = validateUserSearchQuery(searchQuery);
    if (!check.valid) {
      setSearchError(check.error);
      return;
    }
    setSearchError(null);
    setSearching(true);
    setSelectedUser(null);
    try {
      const data = await searchUsersByEmail(token, check.query);
      const list = Array.isArray(data) ? data : [];
      setSearchResults(list);
      if (list.length === 0) {
        setSearchError(
          isUniversityAdmin
            ? 'No active users matched that email prefix.'
            : 'No active user matched that exact email address.'
        );
      }
    } catch (err) {
      if (err?.isUnauthorized || err?.status === 401) {
        logout();
        return;
      }
      setSearchError(err?.message || 'Unable to search users.');
    } finally {
      setSearching(false);
    }
  };

  const handleAssignSubmit = async (e) => {
    e.preventDefault();
    if (!canManage || !token || !selectedEventId || busyKey) return;
    setError(null);
    setNotice(null);

    const check = validateOrganizerAssignPayload({
      userId: selectedUser?.id || '',
      permissions: assignPerms,
    });
    if (!check.valid) {
      setAssignErrors(check.errors);
      return;
    }
    setAssignErrors([]);
    setBusyKey('assign-org');
    try {
      await assignEventOrganizer(token, selectedEventId, check.payload);
      setNotice(`Assigned ${selectedUser.full_name} (${selectedUser.email}) to this event.`);
      setSelectedUser(null);
      setSearchResults([]);
      setSearchQuery('');
      setAssignPerms(['SCAN_TICKETS']);
      await loadOrganizers();
    } catch (err) {
      handleApiError(err, 'Unable to assign organizer.');
    } finally {
      setBusyKey(null);
    }
  };

  const openEditPermissions = (org) => {
    setError(null);
    setNotice(null);
    setEditErrors([]);
    setEditingOrg(org);
    setEditPerms(Array.isArray(org.permissions) ? [...org.permissions] : []);
  };

  const handleSavePermissions = async (e) => {
    e.preventDefault();
    if (!canManage || !token || !selectedEventId || !editingOrg || busyKey) return;
    setError(null);
    setNotice(null);

    const check = validateOrganizerPermissionsPayload(editPerms);
    if (!check.valid) {
      setEditErrors(check.errors);
      return;
    }
    setEditErrors([]);
    setBusyKey(`edit-${editingOrg.id}`);
    try {
      await updateEventOrganizerPermissions(
        token,
        selectedEventId,
        editingOrg.id,
        check.permissions
      );
      setNotice('Organizer permissions updated.');
      setEditingOrg(null);
      await loadOrganizers();
    } catch (err) {
      handleApiError(err, 'Unable to update organizer permissions.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!canManage || !token || !selectedEventId || !confirmRevoke || busyKey) return;
    setError(null);
    setNotice(null);
    setBusyKey(`revoke-${confirmRevoke.id}`);
    try {
      await revokeEventOrganizer(token, selectedEventId, confirmRevoke.id);
      setNotice('Organizer access revoked for this event.');
      setConfirmRevoke(null);
      await loadOrganizers();
    } catch (err) {
      handleApiError(err, 'Unable to revoke organizer access.');
    } finally {
      setBusyKey(null);
    }
  };

  if (!canAccess) {
    return (
      <div className="account-shell">
        <WorkspaceHeader onBackHome={onBackHome} onNavigate={onNavigateHash}>
          <button type="button" onClick={() => onNavigateHash?.('#account')} className="account-action-btn">
            Account
          </button>
        </WorkspaceHeader>
        <main className="account-container">
          <section className="account-panel" role="alert">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <ShieldAlert size={22} color="#9c231b" />
              <h1 className="title" style={{ fontSize: 32 }}>Access Restricted</h1>
            </div>
            <p style={{ fontSize: 14, lineHeight: 1.55, opacity: 0.85 }}>
              Organizer management is restricted to verified <strong>University Administrators</strong>{' '}
              and active <strong>Club Managers</strong>. Assigned organizers can view their own
              assignments here.
            </p>
            <div>
              <button type="button" onClick={() => onNavigateHash?.('#account')} className="account-action-btn">
                Return to Account
              </button>
            </div>
          </section>
        </main>
      </div>
    );
  }

  // Read-only view for ordinary organizers (no management controls)
  if (!canManage) {
    return (
      <div className="account-shell">
        <WorkspaceHeader onBackHome={onBackHome} onNavigate={onNavigateHash}>
          <button type="button" onClick={() => refreshSession?.()} className="account-action-btn">
            <RefreshCw size={14} /> Refresh
          </button>
          <button type="button" onClick={() => onNavigateHash?.('#account')} className="account-action-btn">
            Account
          </button>
        </WorkspaceHeader>
        <main className="account-container">
          <section style={{ display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <EventCheckSymbol size={28} arcColor="#10164f" barColor="#304ffe" />
              <span className="account-badge account-badge--primary">Organizer · Read-Only</span>
            </div>
            <h1 className="title" style={{ fontSize: 'clamp(38px, 5vw, 68px)' }}>MY ASSIGNMENTS</h1>
            <p style={{ fontSize: 15, opacity: 0.82, maxWidth: 640 }}>
              These are your active event organizer assignments and exact granted permissions.
            </p>
          </section>

          <section style={{ display: 'grid', gap: 12 }}>
            {(organizerAssignments || []).map((a) => {
              const shortcuts = onNavigateHash
                ? getOrganizerAssignmentShortcuts(a.permissions, a.event?.id || a.event_id)
                : [];
              return (
                <article key={a.id} className="account-panel">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <CalendarCheck2 size={18} color="#304ffe" />
                    <h2 className="title" style={{ fontSize: 24 }}>{a.event?.title || 'Assigned Event'}</h2>
                  </div>
                  <div style={{ fontSize: 12, opacity: 0.75 }}>Status: {a.event?.status || '—'}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {(a.permissions || []).map((code) => (
                      <span key={code} className="account-badge" title={getPermissionMeta(code).description}>
                        {code}
                      </span>
                    ))}
                  </div>
                  {shortcuts.length > 0 && (
                    <div
                      aria-label={`Authorized tools for ${a.event?.title || 'assigned event'}`}
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: 8,
                        paddingTop: 10,
                        borderTop: '1px solid rgba(16, 22, 79, 0.08)',
                      }}
                    >
                      <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', opacity: 0.72 }}>
                        Open:
                      </span>
                      {shortcuts.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => onNavigateHash?.(s.href)}
                          className="ec-btn-sm"
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        </main>
      </div>
    );
  }

  const selectedEvent = events.find((ev) => ev.id === selectedEventId) || null;

  return (
    <div className="account-shell">
      <WorkspaceHeader onBackHome={onBackHome} onNavigate={onNavigateHash}>
        <button type="button" onClick={() => setRetryCount((c) => c + 1)} disabled={loadingEvents || loadingOrgs} className="account-action-btn">
          <RefreshCw size={14} /> Refresh
        </button>
        <button type="button" onClick={() => onNavigateHash?.('#account')} className="account-action-btn">
          Account
        </button>
      </WorkspaceHeader>

      <main className="account-container">
        <section style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <EventCheckSymbol size={28} arcColor="#10164f" barColor="#304ffe" />
            <span className="account-badge account-badge--primary">
              {isUniversityAdmin ? 'UNIVERSITY_ADMIN' : 'CLUB_MANAGER'} · Organizers
            </span>
          </div>
          <h1 className="title" style={{ fontSize: 'clamp(40px, 5vw, 72px)' }}>
            ORGANIZER MANAGEMENT
          </h1>
          <p style={{ fontSize: 15, opacity: 0.82, maxWidth: 680 }}>
            Assign event-specific organizers with explicit permissions, update their granted
            permission set, or revoke access when no longer needed.
          </p>
        </section>

        <section className="account-panel account-panel--accent">
          <label style={{ display: 'grid', gap: 6, maxWidth: 520, fontSize: 12, fontWeight: 700 }}>
            <span>Authorized Event</span>
            {loadingEvents && events.length === 0 ? (
              <div style={{ fontSize: 13, fontWeight: 500, opacity: 0.78 }}>Loading events...</div>
            ) : events.length === 0 ? (
              <div style={{ fontSize: 13, fontWeight: 500, opacity: 0.78 }}>
                No authorized events found. Create an event first in Manage Events.
              </div>
            ) : (
              <select value={selectedEventId} onChange={(e) => handleEventChange(e.target.value)} className="ec-select">
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title} ({ev.status})
                  </option>
                ))}
              </select>
            )}
          </label>
          {selectedEvent && (
            <div style={{ fontSize: 12, opacity: 0.78 }}>
              Managing organizers for <strong>{selectedEvent.title}</strong> · {selectedEvent.status}
            </div>
          )}
        </section>

        {notice && <div className="ec-banner ec-banner--success" role="status">{notice}</div>}
        {error && (
          <div className="ec-banner ec-banner--error" role="alert" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <span>{error}</span>
            <button type="button" onClick={() => setRetryCount((c) => c + 1)} className="ec-btn-sm" style={{ borderColor: '#9c231b', color: '#9c231b' }}>
              <RefreshCw size={14} /> Retry
            </button>
          </div>
        )}

        {selectedEventId && (
          <>
            <section className="account-panel" aria-label="Assign Event Organizer">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <UserPlus size={19} color="#304ffe" />
                <h2 className="title" style={{ fontSize: 26 }}>Assign Organizer</h2>
              </div>

              <p style={{ fontSize: 13, opacity: 0.8 }}>
                {isUniversityAdmin
                  ? 'Search active users by email prefix (at least 3 characters).'
                  : 'Enter the exact university email address of an active user (at least 3 characters).'}
              </p>

              <form onSubmit={handleSearchUsers} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isUniversityAdmin ? 'user@estin.dz or prefix' : 'exact-user@estin.dz'}
                  className="ec-input"
                  style={{ flex: '1 1 240px' }}
                />
                <button type="submit" disabled={searching} className="ec-btn-sm">
                  <Search size={14} /> {searching ? 'Searching...' : 'Search Users'}
                </button>
              </form>

              {searchError && <div className="ec-banner ec-banner--error" role="alert">{searchError}</div>}

              {searchResults.length > 0 && (
                <div style={{ display: 'grid', gap: 8 }}>
                  {searchResults.map((u) => {
                    const isPicked = selectedUser?.id === u.id;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => {
                          setSelectedUser(u);
                          setAssignErrors([]);
                        }}
                        style={{
                          textAlign: 'left',
                          padding: 12,
                          borderRadius: 10,
                          border: isPicked ? '2px solid #304ffe' : '1px solid var(--c9)',
                          backgroundColor: isPicked ? '#f5f7ff' : '#ffffff',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>{u.full_name}</div>
                          <div style={{ fontSize: 12, opacity: 0.78 }}>{u.email}</div>
                        </div>
                        <span className={`account-badge ${isPicked ? 'account-badge--primary' : ''}`}>
                          {isPicked ? 'Selected' : 'Select'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedUser && (
                <form onSubmit={handleAssignSubmit} style={{ display: 'grid', gap: 12, paddingTop: 10, borderTop: '1px solid rgba(16,22,79,0.08)' }}>
                  <div style={{ fontSize: 13 }}>
                    Assigning <strong>{selectedUser.full_name}</strong> ({selectedUser.email}). Select at least one permission:
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
                    {ORGANIZER_PERMISSION_CODES.map((code) => {
                      const meta = getPermissionMeta(code);
                      return (
                        <label key={code} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: 10, borderRadius: 8, border: '1px solid var(--c9)', backgroundColor: '#f8f9ff', cursor: 'pointer', fontSize: 12 }}>
                          <input
                            type="checkbox"
                            checked={assignPerms.includes(code)}
                            onChange={() => togglePermission(assignPerms, setAssignPerms, code)}
                            style={{ marginTop: 2, accentColor: '#304ffe' }}
                          />
                          <span>
                            <strong>{meta.label}</strong> (<code>{code}</code>)
                            <div style={{ opacity: 0.78, marginTop: 2 }}>{meta.description}</div>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  {assignErrors.length > 0 && (
                    <div className="ec-banner ec-banner--error" role="alert">
                      <ul style={{ paddingLeft: 18, listStyle: 'disc' }}>
                        {assignErrors.map((m) => <li key={m}>{m}</li>)}
                      </ul>
                    </div>
                  )}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <button type="submit" disabled={Boolean(busyKey)} className="button button__main" style={{ height: 44, padding: '0 20px' }}>
                      <span className="button-text" style={{ fontSize: 13 }}>
                        {busyKey === 'assign-org' ? 'Assigning...' : 'Confirm Assignment'}
                      </span>
                    </button>
                    <button type="button" onClick={() => setSelectedUser(null)} className="account-action-btn">Cancel</button>
                  </div>
                </form>
              )}
            </section>

            <section style={{ display: 'grid', gap: 12 }} aria-label="Assigned Event Organizers">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Users size={19} color="#304ffe" />
                <h2 className="title" style={{ fontSize: 28 }}>Assigned Organizers ({organizers.length})</h2>
              </div>

              {loadingOrgs ? (
                <div className="account-panel"><p style={{ opacity: 0.78 }}>Loading organizers...</p></div>
              ) : organizers.length === 0 ? (
                <div className="account-panel">
                  <p style={{ fontSize: 14, opacity: 0.8 }}>
                    No organizers are currently assigned to this event. Search for a user above to assign one.
                  </p>
                </div>
              ) : (
                organizers.map((org) => {
                  const isEditing = editingOrg?.id === org.id;
                  const isRevoking = confirmRevoke?.id === org.id;
                  return (
                    <article key={org.id} className="account-panel">
                      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                        <div style={{ display: 'grid', gap: 6 }}>
                          <div style={{ fontWeight: 800, fontSize: 16 }}>
                            {org.user?.full_name || 'Assigned Organizer'}
                          </div>
                          <div style={{ fontSize: 13, opacity: 0.78 }}>
                            {org.user?.email || org.user_id}
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {(org.permissions || []).map((code) => (
                              <span key={code} className="account-badge" title={getPermissionMeta(code).description}>
                                {code}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                          <button type="button" disabled={Boolean(busyKey)} onClick={() => openEditPermissions(org)} className="ec-btn-sm">
                            <Edit3 size={13} /> Edit Permissions
                          </button>
                          <button type="button" disabled={Boolean(busyKey)} onClick={() => setConfirmRevoke(org)} className="ec-btn-sm" style={{ borderColor: '#9c231b', color: '#9c231b' }}>
                            <UserMinus size={13} /> Revoke
                          </button>
                        </div>
                      </div>

                      {isEditing && (
                        <form onSubmit={handleSavePermissions} style={{ display: 'grid', gap: 10, padding: 14, borderRadius: 10, backgroundColor: '#f8f9ff', border: '1px solid var(--c9)' }}>
                          <div style={{ fontSize: 12, fontWeight: 700 }}>
                            Saving replaces this organizer&apos;s entire permission set for this event.
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
                            {ORGANIZER_PERMISSION_CODES.map((code) => {
                              const meta = getPermissionMeta(code);
                              return (
                                <label key={code} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12, cursor: 'pointer' }}>
                                  <input
                                    type="checkbox"
                                    checked={editPerms.includes(code)}
                                    onChange={() => togglePermission(editPerms, setEditPerms, code)}
                                    style={{ marginTop: 2, accentColor: '#304ffe' }}
                                  />
                                  <span>
                                    <strong>{meta.label}</strong> (<code>{code}</code>)
                                    <div style={{ opacity: 0.78 }}>{meta.description}</div>
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                          {editErrors.length > 0 && (
                            <div className="ec-banner ec-banner--error" role="alert">
                              {editErrors.join(' ')}
                            </div>
                          )}
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                            <button type="submit" disabled={Boolean(busyKey)} className="ec-btn-sm" style={{ backgroundColor: '#304ffe', borderColor: '#304ffe', color: '#ffffff' }}>
                              {busyKey === `edit-${org.id}` ? 'Saving...' : 'Save Permissions'}
                            </button>
                            <button type="button" onClick={() => setEditingOrg(null)} className="ec-btn-sm">Cancel</button>
                          </div>
                        </form>
                      )}

                      {isRevoking && (
                        <div
                          className="ec-banner ec-banner--warning"
                          role="alertdialog"
                          aria-label={getOrganizerRevokeDialogLabel(org.user?.full_name || org.user_id)}
                          style={{ display: 'grid', gap: 8 }}
                        >
                          <span>
                            Revoke organizer access for <strong>{org.user?.full_name || org.user_id}</strong>? They will immediately lose all assigned capabilities for this event.
                          </span>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                            <button type="button" disabled={Boolean(busyKey)} onClick={handleConfirmRevoke} className="ec-btn-sm" style={{ backgroundColor: '#9c231b', borderColor: '#9c231b', color: '#ffffff' }}>
                              {busyKey === `revoke-${org.id}` ? 'Revoking...' : 'Confirm Revoke'}
                            </button>
                            <button type="button" onClick={() => setConfirmRevoke(null)} className="ec-btn-sm">Keep Access</button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
