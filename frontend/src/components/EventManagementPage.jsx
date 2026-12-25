import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Ban,
  Calendar,
  Edit3,
  MapPin,
  Plus,
  RefreshCw,
  Rocket,
  ShieldAlert,
  Ticket,
  Trash2,
} from 'lucide-react';
import { listClubs, listMyManagedClubs } from '../api/clubs';
import { listEventLocations, replaceEventLocations } from '../api/clubPlatform';
import {
  reorderItems,
  validateEventLocationsPayload,
} from '../context/clubPlatformHelpers';
import {
  cancelEvent,
  createEvent,
  createEventCategory,
  createSchoolEvent,
  listEvents,
  publishEvent,
  unpublishEvent,
  updateEvent,
  updateEventCategory,
} from '../api/events';
import { useAuth } from '../context/AuthContext';
import {
  CAPACITY_TYPES,
  EVENT_MANAGEABLE_STATUS_FILTERS,
  REGISTRATION_STATUS_VALUES,
  REGISTRATION_TYPES,
  canAccessEventManagement,
  canCancelEvent,
  canPublishEvent,
  canUnpublishEvent,
  getEventOrganizerLabel,
  getEventScope,
  getPublishConfirmText,
  getPublishNoticeMessage,
  toDateTimeLocalValue,
  validateCategoryPayload,
  validateEventCreatePayload,
  validateEventUpdatePayload,
} from '../context/eventManagementHelpers';
import { createRequestGuard } from '../context/formHelpers';
import {
  createApiErrorHandler,
  loadAuthorizedEventsForScope,
} from '../context/managementShared';
import {
  getEventConfirmDialogLabel,
  getEventLifecycleBusyLabel,
  getEventWorkspaceShortcuts,
} from '../context/managementUxHelpers';
import { EventCheckSymbol } from './EventCheckBrand';
import { StatusBadge } from './StatusBadge';
import { WorkspaceHeader } from './WorkspaceHeader';

const EMPTY_CREATE_DRAFT = {
  scope: 'CLUB',
  clubId: '',
  title: '',
  description: '',
  venueName: '',
  isOutdoor: false,
  startsAt: '',
  endsAt: '',
  registrationDeadline: '',
  registrationType: 'INDIVIDUAL',
  capacityType: 'LIMITED',
  capacity: '50',
  minimumTeamSize: '2',
  maximumTeamSize: '4',
};

export function EventManagementPage({ onBackHome, onNavigateHash }) {
  const { token, isUniversityAdmin, isClubManager, logout } = useAuth();
  const authorized = canAccessEventManagement({ isUniversityAdmin, isClubManager });

  const [clubs, setClubs] = useState([]);
  const [scopeFilter, setScopeFilter] = useState('');
  const [clubFilter, setClubFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busyKey, setBusyKey] = useState(null);
  const [retryCount, setRetryCount] = useState(0);

  // Create event form
  const [createOpen, setCreateOpen] = useState(false);
  const [createDraft, setCreateDraft] = useState(EMPTY_CREATE_DRAFT);
  const [createErrors, setCreateErrors] = useState([]);

  // Edit event form
  const [editingEvent, setEditingEvent] = useState(null);
  const [editDraft, setEditDraft] = useState(null);
  const [editErrors, setEditErrors] = useState([]);

  // Lifecycle confirmations
  const [confirmAction, setConfirmAction] = useState(null); // { type: 'publish'|'cancel', event }

  // Categories panel
  const [categoriesEventId, setCategoriesEventId] = useState(null);
  const [newCatDraft, setNewCatDraft] = useState({ name: '', quota: '', isActive: true });
  const [catErrors, setCatErrors] = useState([]);
  const [editingCat, setEditingCat] = useState(null); // { eventId, catId, name, quota, isActive }
  const [editCatErrors, setEditCatErrors] = useState([]);

  // Multiple ordered locations panel (M15-C)
  const [locationsEventId, setLocationsEventId] = useState(null);
  const [locationsDraft, setLocationsDraft] = useState([]);
  const [locationsLoading, setLocationsLoading] = useState(false);
  const [locationsErrors, setLocationsErrors] = useState([]);

  const guardRef = useRef(createRequestGuard());

  const activeClubs = useMemo(
    () => clubs.filter((c) => c && c.status === 'ACTIVE'),
    [clubs]
  );

  const clubById = useMemo(() => {
    const map = new Map();
    for (const c of clubs) {
      if (c?.id) map.set(c.id, c);
    }
    return map;
  }, [clubs]);

  const handleApiError = useMemo(
    () => createApiErrorHandler({ logout, setError }),
    [logout]
  );

  const loadData = useCallback(async () => {
    const guard = guardRef.current;
    const reqId = guard.next();

    if (!authorized || !token) {
      setClubs([]);
      setEvents([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      if (isUniversityAdmin) {
        const clubList = await listClubs(token);
        if (!guard.isLatest(reqId)) return;
        setClubs(Array.isArray(clubList) ? clubList : []);
      }

      const { clubs: scopedClubs, events: loadedEvents } = await loadAuthorizedEventsForScope({
        token,
        isUniversityAdmin,
        clubFilter,
        scopeFilter,
        statusFilter,
        listEventsFn: listEvents,
        listMyManagedClubsFn: listMyManagedClubs,
      });

      if (!guard.isLatest(reqId)) return;
      if (scopedClubs) {
        setClubs(scopedClubs);
      }
      setEvents(loadedEvents);
    } catch (err) {
      if (!guard.isLatest(reqId)) return;
      handleApiError(err, 'Unable to load events for management.');
    } finally {
      if (guard.isLatest(reqId)) {
        setLoading(false);
      }
    }
  }, [authorized, token, isUniversityAdmin, clubFilter, scopeFilter, statusFilter, handleApiError]);

  useEffect(() => {
    const guard = guardRef.current;
    loadData();
    return () => {
      guard.invalidate();
    };
  }, [loadData, retryCount]);

  useEffect(() => {
    if (!createDraft.clubId && activeClubs.length > 0) {
      setCreateDraft((prev) => ({ ...prev, clubId: activeClubs[0].id }));
    }
  }, [activeClubs, createDraft.clubId]);

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (!token || busyKey) return;
    setError(null);
    setNotice(null);

    const effectiveScope = isUniversityAdmin && createDraft.scope === 'SCHOOL' ? 'SCHOOL' : 'CLUB';
    const res = validateEventCreatePayload({ ...createDraft, scope: effectiveScope });
    if (!res.valid) {
      setCreateErrors(res.errors);
      return;
    }
    setCreateErrors([]);
    setBusyKey('create-event');
    try {
      const created =
        effectiveScope === 'SCHOOL'
          ? await createSchoolEvent(token, res.payload)
          : await createEvent(token, createDraft.clubId, res.payload);
      setNotice(
        effectiveScope === 'SCHOOL'
          ? `Official ESTIN event "${created.title}" created as DRAFT.`
          : `Event "${created.title}" created as DRAFT.`
      );
      setCreateOpen(false);
      setCreateDraft({
        ...EMPTY_CREATE_DRAFT,
        scope: isUniversityAdmin ? effectiveScope : 'CLUB',
        clubId: activeClubs[0]?.id || '',
      });
      await loadData();
    } catch (err) {
      handleApiError(err, 'Unable to create event.');
    } finally {
      setBusyKey(null);
    }
  };

  const openEditEvent = (ev) => {
    setError(null);
    setNotice(null);
    setEditErrors([]);
    setEditingEvent(ev);
    setEditDraft({
      registrationType: ev.registration_type,
      title: ev.title || '',
      description: ev.description || '',
      venueName: ev.venue_name || '',
      isOutdoor: Boolean(ev.is_outdoor),
      startsAt: toDateTimeLocalValue(ev.starts_at),
      endsAt: toDateTimeLocalValue(ev.ends_at),
      registrationDeadline: toDateTimeLocalValue(ev.registration_deadline),
      capacityType: ev.capacity_type || 'LIMITED',
      capacity: ev.capacity != null ? String(ev.capacity) : '',
      minimumTeamSize: ev.minimum_team_size != null ? String(ev.minimum_team_size) : '2',
      maximumTeamSize: ev.maximum_team_size != null ? String(ev.maximum_team_size) : '4',
      registrationStatus: ev.registration_status || 'CLOSED',
    });
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!token || !editingEvent || !editDraft || busyKey) return;
    setError(null);
    setNotice(null);

    const res = validateEventUpdatePayload(editDraft);
    if (!res.valid) {
      setEditErrors(res.errors);
      return;
    }
    setEditErrors([]);
    setBusyKey(`edit-${editingEvent.id}`);
    try {
      const updated = await updateEvent(token, editingEvent.id, res.payload);
      setNotice(`Updated event "${updated.title}".`);
      setEditingEvent(null);
      setEditDraft(null);
      await loadData();
    } catch (err) {
      handleApiError(err, 'Unable to update event.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmLifecycle = async () => {
    if (!token || !confirmAction || busyKey) return;
    const { type, event, openRegistration = true } = confirmAction;
    setError(null);
    setNotice(null);
    setBusyKey(`${type}-${event.id}`);
    try {
      if (type === 'publish') {
        const pub = await publishEvent(token, event.id, {
          openRegistration: Boolean(openRegistration),
        });
        setNotice(getPublishNoticeMessage(pub.title, Boolean(openRegistration)));
      } else if (type === 'unpublish') {
        const unpub = await unpublishEvent(token, event.id);
        setNotice(
          `Event "${unpub.title}" unpublished back to DRAFT. New registrations are closed and existing QR tickets remain preserved.`
        );
      } else {
        const cancelled = await cancelEvent(token, event.id);
        setNotice(`Event "${cancelled.title}" cancelled and registration closed.`);
      }
      setConfirmAction(null);
      await loadData();
    } catch (err) {
      handleApiError(err, `Unable to ${type} event.`);
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddCategory = async (e, eventId) => {
    e.preventDefault();
    if (!token || busyKey) return;
    setError(null);
    setNotice(null);

    const res = validateCategoryPayload(newCatDraft);
    if (!res.valid) {
      setCatErrors(res.errors);
      return;
    }
    setCatErrors([]);
    setBusyKey(`add-cat-${eventId}`);
    try {
      const created = await createEventCategory(token, eventId, res.payload);
      setNotice(`Added ticket category "${created.name}".`);
      setNewCatDraft({ name: '', quota: '', isActive: true });
      await loadData();
    } catch (err) {
      handleApiError(err, 'Unable to create ticket category.');
    } finally {
      setBusyKey(null);
    }
  };

  const openEditCategory = (eventId, cat) => {
    setError(null);
    setNotice(null);
    setEditCatErrors([]);
    setEditingCat({
      eventId,
      catId: cat.id,
      name: cat.name || '',
      quota: cat.quota != null ? String(cat.quota) : '',
      isActive: Boolean(cat.is_active),
    });
  };

  const handleSaveCategory = async (e) => {
    e.preventDefault();
    if (!token || !editingCat || busyKey) return;
    setError(null);
    setNotice(null);

    const res = validateCategoryPayload({
      name: editingCat.name,
      quota: editingCat.quota,
      isActive: editingCat.isActive,
    });
    if (!res.valid) {
      setEditCatErrors(res.errors);
      return;
    }
    setEditCatErrors([]);
    setBusyKey(`edit-cat-${editingCat.catId}`);
    try {
      const updated = await updateEventCategory(token, editingCat.eventId, editingCat.catId, {
        name: res.payload.name,
        quota: res.payload.quota,
      });
      setNotice(`Updated ticket category "${updated.name}".`);
      setEditingCat(null);
      await loadData();
    } catch (err) {
      handleApiError(err, 'Unable to update ticket category.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleLocations = async (eventId) => {
    setLocationsErrors([]);
    if (locationsEventId === eventId) {
      setLocationsEventId(null);
      setLocationsDraft([]);
      return;
    }
    setLocationsEventId(eventId);
    setLocationsLoading(true);
    try {
      const rows = await listEventLocations(eventId, { token });
      setLocationsDraft(Array.isArray(rows) ? rows : []);
    } catch (err) {
      handleApiError(err, 'Unable to load event locations.');
    } finally {
      setLocationsLoading(false);
    }
  };

  const handleSaveLocations = async (eventId) => {
    if (!token || busyKey) return;
    setError(null);
    setNotice(null);
    const check = validateEventLocationsPayload(locationsDraft);
    if (!check.valid) {
      setLocationsErrors(check.errors);
      return;
    }
    setLocationsErrors([]);
    setBusyKey(`save-locs-${eventId}`);
    try {
      const saved = await replaceEventLocations(token, eventId, check.locations);
      setLocationsDraft(Array.isArray(saved) ? saved : []);
      setNotice(`Saved ${check.locations.length} event location${check.locations.length === 1 ? '' : 's'}.`);
    } catch (err) {
      handleApiError(err, 'Unable to save event locations.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleCategory = async (eventId, cat) => {
    if (!token || busyKey) return;
    setError(null);
    setNotice(null);
    setBusyKey(`toggle-cat-${cat.id}`);
    try {
      const updated = await updateEventCategory(token, eventId, cat.id, {
        is_active: !cat.is_active,
      });
      setNotice(
        `Category "${updated.name}" is now ${updated.is_active ? 'active' : 'inactive'}.`
      );
      await loadData();
    } catch (err) {
      handleApiError(err, 'Unable to update ticket category.');
    } finally {
      setBusyKey(null);
    }
  };

  if (!authorized) {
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
              Event lifecycle management is restricted to verified <strong>University Administrators</strong> and active <strong>Club Managers</strong>.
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

  return (
    <div className="account-shell">
      <WorkspaceHeader onBackHome={onBackHome} onNavigate={onNavigateHash}>
        <button type="button" onClick={() => setRetryCount((c) => c + 1)} disabled={loading} className="account-action-btn">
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
              {isUniversityAdmin ? 'UNIVERSITY_ADMIN' : 'CLUB_MANAGER'} · Events ({events.length})
            </span>
          </div>
          <h1 className="title" style={{ fontSize: 'clamp(40px, 5vw, 72px)' }}>
            EVENT MANAGEMENT
          </h1>
          <p style={{ fontSize: 15, opacity: 0.82, maxWidth: 680 }}>
            Create draft events, manage ticket categories, publish events for campus registration,
            or cancel events when needed.
          </p>
        </section>

        <section className="account-panel account-panel--accent">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 14 }}>
            <div style={{ flex: '1 1 320px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
              <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                <span>Filter by Club</span>
                <select value={clubFilter} onChange={(e) => setClubFilter(e.target.value)} disabled={loading} className="ec-select">
                  <option value="">All Authorized Clubs</option>
                  {clubs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.status})
                    </option>
                  ))}
                </select>
              </label>

              {isUniversityAdmin && (
                <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                  <span>Filter by Scope</span>
                  <select
                    value={scopeFilter}
                    onChange={(e) => {
                      const next = e.target.value;
                      setScopeFilter(next);
                      if (next === 'SCHOOL') setClubFilter('');
                    }}
                    disabled={loading}
                    className="ec-select"
                  >
                    <option value="">All Scopes</option>
                    <option value="SCHOOL">School (ESTIN Official)</option>
                    <option value="CLUB">Club Events</option>
                  </select>
                </label>
              )}

              <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                <span>Filter by Status</span>
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} disabled={loading} className="ec-select">
                  <option value="">All Statuses</option>
                  {EVENT_MANAGEABLE_STATUS_FILTERS.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </label>
            </div>

            {(isUniversityAdmin || activeClubs.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  setCreateErrors([]);
                  setCreateOpen((v) => !v);
                }}
                disabled={Boolean(busyKey)}
                className="button button__main"
                style={{ height: 44, padding: '0 20px' }}
              >
                <span className="button-text" style={{ fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <Plus size={15} />
                  <span>{createOpen ? 'Close Form' : 'Create Event'}</span>
                </span>
              </button>
            )}
          </div>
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

        {createOpen && (
          <section className="account-panel" aria-label="Create New Event">
            <h2 className="title" style={{ fontSize: 28 }}>Create Draft Event</h2>
            <form onSubmit={handleCreateSubmit} noValidate style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                {isUniversityAdmin && (
                  <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                    <span>Event Ownership *</span>
                    <select
                      value={createDraft.scope}
                      onChange={(e) =>
                        setCreateDraft((p) => ({
                          ...p,
                          scope: e.target.value,
                          clubId: e.target.value === 'SCHOOL' ? '' : p.clubId || activeClubs[0]?.id || '',
                        }))
                      }
                      className="ec-select"
                    >
                      <option value="CLUB">Club Event</option>
                      <option value="SCHOOL">Official ESTIN School Event</option>
                    </select>
                  </label>
                )}
                {(!isUniversityAdmin || createDraft.scope !== 'SCHOOL') && (
                  <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                    <span>Active Club *</span>
                    <select value={createDraft.clubId} onChange={(e) => setCreateDraft((p) => ({ ...p, clubId: e.target.value }))} className="ec-select">
                      {activeClubs.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </label>
                )}
                <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                  <span>Title *</span>
                  <input type="text" value={createDraft.title} onChange={(e) => setCreateDraft((p) => ({ ...p, title: e.target.value }))} className="ec-input" />
                </label>
                <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                  <span>Venue *</span>
                  <input type="text" value={createDraft.venueName} onChange={(e) => setCreateDraft((p) => ({ ...p, venueName: e.target.value }))} className="ec-input" />
                </label>
              </div>
              <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                <span>Description *</span>
                <textarea rows={3} value={createDraft.description} onChange={(e) => setCreateDraft((p) => ({ ...p, description: e.target.value }))} className="ec-textarea" />
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                  <span>Starts At *</span>
                  <input type="datetime-local" value={createDraft.startsAt} onChange={(e) => setCreateDraft((p) => ({ ...p, startsAt: e.target.value }))} className="ec-input" />
                </label>
                <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                  <span>Ends At *</span>
                  <input type="datetime-local" value={createDraft.endsAt} onChange={(e) => setCreateDraft((p) => ({ ...p, endsAt: e.target.value }))} className="ec-input" />
                </label>
                <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                  <span>Registration Deadline</span>
                  <input type="datetime-local" value={createDraft.registrationDeadline} onChange={(e) => setCreateDraft((p) => ({ ...p, registrationDeadline: e.target.value }))} className="ec-input" />
                </label>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
                <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                  <span>Registration Type</span>
                  <select value={createDraft.registrationType} onChange={(e) => setCreateDraft((p) => ({ ...p, registrationType: e.target.value }))} className="ec-select">
                    {REGISTRATION_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
                <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                  <span>Capacity Type</span>
                  <select value={createDraft.capacityType} onChange={(e) => setCreateDraft((p) => ({ ...p, capacityType: e.target.value }))} className="ec-select">
                    {CAPACITY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
                {createDraft.capacityType === 'LIMITED' && (
                  <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                    <span>Capacity *</span>
                    <input type="number" min={1} value={createDraft.capacity} onChange={(e) => setCreateDraft((p) => ({ ...p, capacity: e.target.value }))} className="ec-input" />
                  </label>
                )}
                {createDraft.registrationType === 'TEAM' && (
                  <>
                    <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                      <span>Min Team Size *</span>
                      <input type="number" min={1} value={createDraft.minimumTeamSize} onChange={(e) => setCreateDraft((p) => ({ ...p, minimumTeamSize: e.target.value }))} className="ec-input" />
                    </label>
                    <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                      <span>Max Team Size *</span>
                      <input type="number" min={1} value={createDraft.maximumTeamSize} onChange={(e) => setCreateDraft((p) => ({ ...p, maximumTeamSize: e.target.value }))} className="ec-input" />
                    </label>
                  </>
                )}
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
                <input type="checkbox" checked={createDraft.isOutdoor} onChange={(e) => setCreateDraft((p) => ({ ...p, isOutdoor: e.target.checked }))} />
                <span>Outdoor event</span>
              </label>
              {createErrors.length > 0 && (
                <div className="ec-banner ec-banner--error" role="alert">
                  <ul style={{ paddingLeft: 18, listStyle: 'disc' }}>
                    {createErrors.map((m) => <li key={m}>{m}</li>)}
                  </ul>
                </div>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <button type="submit" disabled={Boolean(busyKey)} className="button button__main" style={{ height: 44, padding: '0 22px' }}>
                  <span className="button-text" style={{ fontSize: 13 }}>{busyKey === 'create-event' ? 'Creating...' : 'Create Draft'}</span>
                </button>
                <button type="button" onClick={() => setCreateOpen(false)} className="account-action-btn">Cancel</button>
              </div>
            </form>
          </section>
        )}

        <section style={{ display: 'grid', gap: 14 }} aria-label="Managed Events">
          {loading ? (
            <div className="account-panel"><p style={{ opacity: 0.78 }}>Loading events...</p></div>
          ) : events.length === 0 ? (
            <div className="account-panel">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Calendar size={20} color="#304ffe" />
                <h2 className="title" style={{ fontSize: 24 }}>No Events Found</h2>
              </div>
              <p style={{ fontSize: 14, opacity: 0.8 }}>No events match the selected club and status filters.</p>
            </div>
          ) : (
            events.map((ev) => {
              const isSchoolEvent = getEventScope(ev) === 'SCHOOL';
              const organizerLabel = getEventOrganizerLabel(ev, clubById);
              const cats = Array.isArray(ev.categories) ? ev.categories : [];
              const showCats = categoriesEventId === ev.id;
              const isEditing = editingEvent?.id === ev.id;
              const pending = confirmAction?.event?.id === ev.id ? confirmAction : null;
              const shortcuts = onNavigateHash
                ? getEventWorkspaceShortcuts(ev, { isUniversityAdmin, isClubManager })
                : [];

              return (
                <article key={ev.id} className="account-panel">
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                    <div style={{ display: 'grid', gap: 6, flex: '1 1 240px' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                        <h2 className="title" style={{ fontSize: 26 }}>{ev.title}</h2>
                        <StatusBadge status={ev.status} />
                        {isSchoolEvent && (
                          <span className="account-badge account-badge--primary">ESTIN Official</span>
                        )}
                        <span className="account-badge">{ev.registration_type}</span>
                        <span className="account-badge">{ev.registration_status}</span>
                      </div>
                      <div style={{ fontSize: 12, opacity: 0.76 }}>
                        {organizerLabel} · {ev.venue_name} · {ev.starts_at ? new Date(ev.starts_at).toLocaleString() : '—'}
                      </div>
                      <div style={{ fontSize: 12, opacity: 0.76 }}>
                        Capacity: {ev.capacity_type === 'UNLIMITED' ? 'Unlimited' : `${ev.reserved_seats}/${ev.capacity}`} · Categories: {cats.length}
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      <button type="button" onClick={() => openEditEvent(ev)} className="ec-btn-sm">
                        <Edit3 size={13} /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleLocations(ev.id)}
                        className="ec-btn-sm"
                      >
                        <MapPin size={13} /> {locationsEventId === ev.id ? 'Hide Locations' : 'Locations'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCatErrors([]);
                          setEditCatErrors([]);
                          setEditingCat(null);
                          setCategoriesEventId(showCats ? null : ev.id);
                        }}
                        className="ec-btn-sm"
                      >
                        <Ticket size={13} /> {showCats ? 'Hide Categories' : `Categories (${cats.length})`}
                      </button>
                      {ev.status === 'DRAFT' && (
                        <button
                          type="button"
                          disabled={!canPublishEvent(ev) || Boolean(busyKey)}
                          title={canPublishEvent(ev) ? 'Publish event' : 'Add at least one active category first'}
                          onClick={() => setConfirmAction({ type: 'publish', event: ev, openRegistration: true })}
                          className="ec-btn-sm"
                          style={{ borderColor: '#135c31', color: '#135c31' }}
                        >
                          <Rocket size={13} /> Publish
                        </button>
                      )}
                      {canUnpublishEvent(ev) && (
                        <button
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={() => setConfirmAction({ type: 'unpublish', event: ev })}
                          className="ec-btn-sm"
                          style={{ borderColor: '#735100', color: '#735100' }}
                        >
                          Unpublish
                        </button>
                      )}
                      {canCancelEvent(ev) && (
                        <button
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={() => setConfirmAction({ type: 'cancel', event: ev })}
                          className="ec-btn-sm"
                          style={{ borderColor: '#9c231b', color: '#9c231b' }}
                        >
                          <Ban size={13} /> Cancel Event
                        </button>
                      )}
                    </div>
                  </div>

                  {shortcuts.length > 0 && (
                    <div
                      aria-label={`Quick links for ${ev.title}`}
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
                        Tools:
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

                  {pending && (
                    <div
                      className="ec-banner ec-banner--warning"
                      role="alertdialog"
                      aria-label={getEventConfirmDialogLabel(pending.type, ev.title)}
                      style={{ display: 'grid', gap: 10 }}
                    >
                      <span>
                        {pending.type === 'publish'
                          ? getPublishConfirmText(ev.title, Boolean(pending.openRegistration))
                          : pending.type === 'unpublish'
                            ? `Unpublish "${ev.title}" back to DRAFT and close new registrations? Existing reservations, QR tickets, and attendance records will remain intact.`
                            : `Cancel "${ev.title}" and close registration? This cannot be undone.`}
                      </span>
                      {pending.type === 'publish' && (
                        <div
                          role="radiogroup"
                          aria-label="Registration status after publishing"
                          style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}
                        >
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                            <input
                              type="radio"
                              name={`publish-reg-${ev.id}`}
                              checked={Boolean(pending.openRegistration)}
                              disabled={Boolean(busyKey)}
                              onChange={() =>
                                setConfirmAction((prev) =>
                                  prev ? { ...prev, openRegistration: true } : prev
                                )
                              }
                            />
                            <span>Publish with registration OPEN</span>
                          </label>
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                            <input
                              type="radio"
                              name={`publish-reg-${ev.id}`}
                              checked={!pending.openRegistration}
                              disabled={Boolean(busyKey)}
                              onChange={() =>
                                setConfirmAction((prev) =>
                                  prev ? { ...prev, openRegistration: false } : prev
                                )
                              }
                            />
                            <span>Publish with registration CLOSED</span>
                          </label>
                        </div>
                      )}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        <button
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={handleConfirmLifecycle}
                          className="ec-btn-sm"
                          style={{
                            backgroundColor: pending.type === 'publish' ? '#135c31' : '#9c231b',
                            borderColor: pending.type === 'publish' ? '#135c31' : '#9c231b',
                            color: '#ffffff',
                          }}
                        >
                          {getEventLifecycleBusyLabel(busyKey, pending.type, ev.id)}
                        </button>
                        <button type="button" disabled={Boolean(busyKey)} onClick={() => setConfirmAction(null)} className="ec-btn-sm">Keep As Is</button>
                      </div>
                    </div>
                  )}

                  {isEditing && editDraft && (
                    <form onSubmit={handleEditSubmit} noValidate style={{ display: 'grid', gap: 10, padding: 14, borderRadius: 10, backgroundColor: '#f8f9ff', border: '1px solid var(--c9)' }}>
                      <div style={{ fontWeight: 800, fontSize: 13 }}>Edit Event (Registration type is immutable: {ev.registration_type})</div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                          <span>Title *</span>
                          <input type="text" value={editDraft.title} onChange={(e) => setEditDraft((p) => ({ ...p, title: e.target.value }))} className="ec-input" />
                        </label>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                          <span>Venue *</span>
                          <input type="text" value={editDraft.venueName} onChange={(e) => setEditDraft((p) => ({ ...p, venueName: e.target.value }))} className="ec-input" />
                        </label>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                          <span>Registration Status</span>
                          <select value={editDraft.registrationStatus} onChange={(e) => setEditDraft((p) => ({ ...p, registrationStatus: e.target.value }))} className="ec-select">
                            {REGISTRATION_STATUS_VALUES.map((s) => <option key={s} value={s}>{s}</option>)}
                          </select>
                        </label>
                      </div>
                      <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                        <span>Description *</span>
                        <textarea rows={2} value={editDraft.description} onChange={(e) => setEditDraft((p) => ({ ...p, description: e.target.value }))} className="ec-textarea" />
                      </label>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                          <span>Starts At *</span>
                          <input type="datetime-local" value={editDraft.startsAt} onChange={(e) => setEditDraft((p) => ({ ...p, startsAt: e.target.value }))} className="ec-input" />
                        </label>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                          <span>Ends At *</span>
                          <input type="datetime-local" value={editDraft.endsAt} onChange={(e) => setEditDraft((p) => ({ ...p, endsAt: e.target.value }))} className="ec-input" />
                        </label>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                          <span>Registration Deadline</span>
                          <input type="datetime-local" value={editDraft.registrationDeadline} onChange={(e) => setEditDraft((p) => ({ ...p, registrationDeadline: e.target.value }))} className="ec-input" />
                        </label>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                          <span>Capacity Type</span>
                          <select value={editDraft.capacityType} onChange={(e) => setEditDraft((p) => ({ ...p, capacityType: e.target.value }))} className="ec-select">
                            {CAPACITY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </label>
                        {editDraft.capacityType === 'LIMITED' && (
                          <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                            <span>Capacity *</span>
                            <input type="number" min={1} value={editDraft.capacity} onChange={(e) => setEditDraft((p) => ({ ...p, capacity: e.target.value }))} className="ec-input" />
                          </label>
                        )}
                        {editDraft.registrationType === 'TEAM' && (
                          <>
                            <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                              <span>Min Team Size *</span>
                              <input type="number" min={1} value={editDraft.minimumTeamSize} onChange={(e) => setEditDraft((p) => ({ ...p, minimumTeamSize: e.target.value }))} className="ec-input" />
                            </label>
                            <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                              <span>Max Team Size *</span>
                              <input type="number" min={1} value={editDraft.maximumTeamSize} onChange={(e) => setEditDraft((p) => ({ ...p, maximumTeamSize: e.target.value }))} className="ec-input" />
                            </label>
                          </>
                        )}
                      </div>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
                        <input type="checkbox" checked={editDraft.isOutdoor} onChange={(e) => setEditDraft((p) => ({ ...p, isOutdoor: e.target.checked }))} />
                        <span>Outdoor event</span>
                      </label>
                      {editErrors.length > 0 && (
                        <div className="ec-banner ec-banner--error" role="alert">
                          <ul style={{ paddingLeft: 18, listStyle: 'disc' }}>{editErrors.map((m) => <li key={m}>{m}</li>)}</ul>
                        </div>
                      )}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        <button type="submit" disabled={Boolean(busyKey)} className="ec-btn-sm" style={{ backgroundColor: '#304ffe', borderColor: '#304ffe', color: '#ffffff' }}>
                          {busyKey === `edit-${ev.id}` ? 'Saving...' : 'Save Event'}
                        </button>
                        <button type="button" onClick={() => { setEditingEvent(null); setEditDraft(null); }} className="ec-btn-sm">Cancel</button>
                      </div>
                    </form>
                  )}

                  {locationsEventId === ev.id && (
                    <section aria-label={`Locations for ${ev.title}`} style={{ display: 'grid', gap: 10, padding: 14, borderRadius: 10, backgroundColor: '#f8f9ff', border: '1px solid var(--c9)' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 13 }}>Event Locations ({locationsDraft.length})</strong>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          <button
                            type="button"
                            onClick={() =>
                              setLocationsDraft((prev) => [
                                ...prev,
                                { name: '', address: '', map_url: '', latitude: '', longitude: '', display_order: prev.length },
                              ])
                            }
                            className="ec-btn-sm"
                          >
                            <Plus size={13} /> Add Location
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(busyKey) || locationsLoading}
                            onClick={() => handleSaveLocations(ev.id)}
                            className="ec-btn-sm"
                            style={{ backgroundColor: '#304ffe', borderColor: '#304ffe', color: '#ffffff' }}
                          >
                            {busyKey === `save-locs-${ev.id}` ? 'Saving...' : 'Save Locations'}
                          </button>
                        </div>
                      </div>
                      {locationsLoading ? (
                        <p style={{ fontSize: 13, opacity: 0.78 }}>Loading locations...</p>
                      ) : locationsDraft.length === 0 ? (
                        <p style={{ fontSize: 13, opacity: 0.78 }}>
                          No extra locations configured. Add physical rooms or online meeting links here.
                        </p>
                      ) : (
                        <div style={{ display: 'grid', gap: 8 }}>
                          {locationsDraft.map((loc, idx) => (
                            <div key={loc.id || idx} style={{ padding: 10, borderRadius: 8, backgroundColor: '#ffffff', border: '1px solid var(--c9)', display: 'grid', gap: 8 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                                <span style={{ fontSize: 12, fontWeight: 700 }}>Location #{idx + 1}</span>
                                <div style={{ display: 'flex', gap: 4 }}>
                                  <button type="button" aria-label="Move location up" disabled={idx === 0} onClick={() => setLocationsDraft((p) => reorderItems(p, idx, idx - 1))} className="ec-btn-sm"><ArrowUp size={12} /></button>
                                  <button type="button" aria-label="Move location down" disabled={idx === locationsDraft.length - 1} onClick={() => setLocationsDraft((p) => reorderItems(p, idx, idx + 1))} className="ec-btn-sm"><ArrowDown size={12} /></button>
                                  <button type="button" aria-label="Remove location" onClick={() => setLocationsDraft((p) => p.filter((_, i) => i !== idx))} className="ec-btn-sm" style={{ borderColor: '#9c231b', color: '#9c231b' }}><Trash2 size={12} /></button>
                                </div>
                              </div>
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 8 }}>
                                <input type="text" placeholder="Location name *" value={loc.name || ''} onChange={(e) => setLocationsDraft((p) => p.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item)))} className="ec-input" />
                                <input type="text" placeholder="Address / room / description" value={loc.address || ''} onChange={(e) => setLocationsDraft((p) => p.map((item, i) => (i === idx ? { ...item, address: e.target.value } : item)))} className="ec-input" />
                                <input type="url" placeholder="Map or online URL (optional)" value={loc.map_url || ''} onChange={(e) => setLocationsDraft((p) => p.map((item, i) => (i === idx ? { ...item, map_url: e.target.value } : item)))} className="ec-input" />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      {locationsErrors.length > 0 && (
                        <div className="ec-banner ec-banner--error" role="alert">
                          <ul style={{ paddingLeft: 18, listStyle: 'disc' }}>{locationsErrors.map((m) => <li key={m}>{m}</li>)}</ul>
                        </div>
                      )}
                    </section>
                  )}

                  {showCats && (
                    <section aria-label={`Ticket categories for ${ev.title}`} style={{ display: 'grid', gap: 10, padding: 14, borderRadius: 10, backgroundColor: '#f8f9ff', border: '1px solid var(--c9)' }}>
                      <strong style={{ fontSize: 13 }}>Ticket Categories ({cats.length})</strong>
                      {cats.length === 0 ? (
                        <p style={{ fontSize: 13, opacity: 0.78 }}>No ticket categories configured yet. Add at least one active category to publish.</p>
                      ) : (
                        <div style={{ display: 'grid', gap: 8 }}>
                          {cats.map((c) => {
                            const isEditingThisCat = editingCat?.eventId === ev.id && editingCat?.catId === c.id;
                            return (
                              <div key={c.id} style={{ padding: 10, borderRadius: 8, backgroundColor: '#ffffff', border: '1px solid var(--c9)', display: 'grid', gap: 8, fontSize: 13 }}>
                                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                                  <div>
                                    <strong>{c.name}</strong> · {c.quota != null ? `${c.reserved_count}/${c.quota}` : `${c.reserved_count} reserved (Open)`}
                                  </div>
                                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                    <button type="button" disabled={Boolean(busyKey)} onClick={() => openEditCategory(ev.id, c)} className="ec-btn-sm">
                                      <Edit3 size={12} /> Edit
                                    </button>
                                    <button type="button" disabled={Boolean(busyKey)} onClick={() => handleToggleCategory(ev.id, c)} className="ec-btn-sm">
                                      {busyKey === `toggle-cat-${c.id}` ? 'Updating...' : c.is_active ? 'Deactivate' : 'Activate'}
                                    </button>
                                  </div>
                                </div>
                                {isEditingThisCat && (
                                  <form onSubmit={handleSaveCategory} noValidate style={{ display: 'grid', gap: 8, paddingTop: 8, borderTop: '1px solid rgba(16,22,79,0.08)' }}>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                      <input
                                        type="text"
                                        aria-label="Category name"
                                        placeholder="Category name"
                                        value={editingCat.name}
                                        onChange={(e) => setEditingCat((p) => ({ ...p, name: e.target.value }))}
                                        className="ec-input"
                                        style={{ flex: '1 1 160px' }}
                                      />
                                      <input
                                        type="number"
                                        min={1}
                                        aria-label="Category quota"
                                        placeholder="Quota (blank = open)"
                                        value={editingCat.quota}
                                        onChange={(e) => setEditingCat((p) => ({ ...p, quota: e.target.value }))}
                                        className="ec-input"
                                        style={{ flex: '0 1 160px' }}
                                      />
                                      <button type="submit" disabled={Boolean(busyKey)} className="ec-btn-sm" style={{ backgroundColor: '#304ffe', borderColor: '#304ffe', color: '#ffffff' }}>
                                        {busyKey === `edit-cat-${c.id}` ? 'Saving...' : 'Save'}
                                      </button>
                                      <button type="button" disabled={Boolean(busyKey)} onClick={() => { setEditingCat(null); setEditCatErrors([]); }} className="ec-btn-sm">
                                        Cancel
                                      </button>
                                    </div>
                                    {editCatErrors.length > 0 && (
                                      <div className="ec-banner ec-banner--error" role="alert">
                                        <ul style={{ paddingLeft: 18, listStyle: 'disc' }}>
                                          {editCatErrors.map((m) => <li key={m}>{m}</li>)}
                                        </ul>
                                      </div>
                                    )}
                                  </form>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <form onSubmit={(e) => handleAddCategory(e, ev.id)} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 8, borderTop: '1px solid rgba(16,22,79,0.08)' }}>
                        <input type="text" placeholder="Category name (e.g. VIP)" value={newCatDraft.name} onChange={(e) => setNewCatDraft((p) => ({ ...p, name: e.target.value }))} className="ec-input" style={{ flex: '1 1 160px' }} />
                        <input type="number" min={1} placeholder="Quota (blank = open)" value={newCatDraft.quota} onChange={(e) => setNewCatDraft((p) => ({ ...p, quota: e.target.value }))} className="ec-input" style={{ flex: '0 1 160px' }} />
                        <button type="submit" disabled={Boolean(busyKey)} className="ec-btn-sm" style={{ backgroundColor: '#304ffe', borderColor: '#304ffe', color: '#ffffff' }}>
                          <Plus size={13} /> Add Category
                        </button>
                      </form>
                      {catErrors.length > 0 && (
                        <div className="ec-banner ec-banner--error" role="alert">
                          <ul style={{ paddingLeft: 18, listStyle: 'disc' }}>{catErrors.map((m) => <li key={m}>{m}</li>)}</ul>
                        </div>
                      )}
                    </section>
                  )}
                </article>
              );
            })
          )}
        </section>
      </main>
    </div>
  );
}
