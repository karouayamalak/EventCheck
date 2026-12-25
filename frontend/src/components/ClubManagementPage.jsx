import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  Edit3,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { searchUsersByEmail } from '../api/auth';
import {
  assignClubManager,
  createClub,
  deactivateClubManager,
  listClubManagers,
  listClubs,
  listMyManagedClubs,
  updateClubProfile,
  updateClubStatus,
} from '../api/clubs';
import { useAuth } from '../context/AuthContext';
import {
  CLUB_STATUS_VALUES,
  canAccessClubManagement,
  canManageClubAdministration,
  getLogoPreviewState,
  normalizeClubSlug,
  validateClubCreatePayload,
  validateClubUpdatePayload,
} from '../context/clubManagementHelpers';
import { createRequestGuard } from '../context/formHelpers';
import {
  getEmptyManagerSearchMessage,
  getManagerDeactivateBusyLabel,
} from '../context/managementUxHelpers';
import { EventCheckSymbol } from './EventCheckBrand';
import { WorkspaceHeader } from './WorkspaceHeader';

const STATUS_BADGE_STYLES = {
  ACTIVE: { bg: '#e6f6ec', color: '#135c31' },
  PENDING: { bg: '#fff7d6', color: '#735100' },
  SUSPENDED: { bg: '#fdecea', color: '#9c231b' },
};

function ClubLogoPreview({ logoUrl, clubName = 'Club' }) {
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    setLoadFailed(false);
  }, [logoUrl]);

  const preview = getLogoPreviewState({ logoUrl, loadFailed });

  if (preview.status === 'empty') {
    return (
      <div style={{ fontSize: 12, opacity: 0.72 }}>
        {preview.message}
      </div>
    );
  }

  if (preview.status === 'invalid') {
    return (
      <div className="ec-banner ec-banner--error" role="alert" style={{ padding: '8px 10px', fontSize: 12 }}>
        {preview.message}
      </div>
    );
  }

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 10,
        padding: 8,
        borderRadius: 8,
        border: '1px solid var(--c9)',
        backgroundColor: '#ffffff',
      }}
      aria-label={`${clubName} logo preview`}
    >
      {preview.status === 'error' ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#735100' }} role="status">
          <Building2 size={18} aria-hidden="true" />
          <span>{preview.message}</span>
        </div>
      ) : (
        <>
          <img
            src={preview.url}
            alt={`${clubName} logo preview`}
            referrerPolicy="no-referrer"
            onError={() => setLoadFailed(true)}
            style={{
              width: 52,
              height: 52,
              objectFit: 'contain',
              borderRadius: 8,
              border: '1px solid rgba(16, 22, 79, 0.1)',
              backgroundColor: '#f8f9ff',
            }}
          />
          <span style={{ fontSize: 12, opacity: 0.78 }}>Preview loaded from URL</span>
        </>
      )}
    </div>
  );
}

export function ClubManagementPage({ onBackHome, onOpenClub, onNavigateHash }) {
  const {
    token,
    isUniversityAdmin,
    isClubManager,
    refreshSession,
    logout,
  } = useAuth();

  const authorized = canAccessClubManagement({ isUniversityAdmin, isClubManager });
  const isAdmin = canManageClubAdministration({ isUniversityAdmin });

  const [statusFilter, setStatusFilter] = useState('');
  const [clubs, setClubs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busyKey, setBusyKey] = useState(null);
  const [retryCount, setRetryCount] = useState(0);

  // Create club form (admin only)
  const [createOpen, setCreateOpen] = useState(false);
  const [createDraft, setCreateDraft] = useState({
    name: '',
    slug: '',
    slugTouched: false,
    description: '',
    logoUrl: '',
    status: 'ACTIVE',
  });
  const [createErrors, setCreateErrors] = useState([]);

  // Edit club form (admin or owning club manager)
  const [editingClubId, setEditingClubId] = useState(null);
  const [editDraft, setEditDraft] = useState({ name: '', description: '', logoUrl: '' });
  const [editErrors, setEditErrors] = useState([]);

  // Inline status change confirmation (admin only)
  const [confirmStatus, setConfirmStatus] = useState(null); // { clubId, clubName, nextStatus }

  // Club managers panel state
  const [managersClubId, setManagersClubId] = useState(null);
  const [managers, setManagers] = useState([]);
  const [managersLoading, setManagersLoading] = useState(false);
  const [managersError, setManagersError] = useState(null);
  const [confirmRemoveMgr, setConfirmRemoveMgr] = useState(null); // { clubId, userId }

  // User lookup for assigning manager (admin only)
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [searchCompleted, setSearchCompleted] = useState(false);

  const listGuardRef = useRef(createRequestGuard());
  const mgrGuardRef = useRef(createRequestGuard());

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

  const loadClubs = useCallback(async () => {
    const guard = listGuardRef.current;
    const reqId = guard.next();

    if (!authorized || !token) {
      setClubs([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = isAdmin
        ? await listClubs(token, { status: statusFilter || undefined })
        : await listMyManagedClubs(token);
      if (!guard.isLatest(reqId)) return;
      setClubs(Array.isArray(data) ? data : []);
    } catch (err) {
      if (!guard.isLatest(reqId)) return;
      handleApiError(err, 'Unable to load clubs.');
    } finally {
      if (guard.isLatest(reqId)) {
        setLoading(false);
      }
    }
  }, [authorized, token, isAdmin, statusFilter, handleApiError]);

  useEffect(() => {
    const guard = listGuardRef.current;
    loadClubs();
    return () => {
      guard.invalidate();
    };
  }, [loadClubs, retryCount]);

  const loadManagersForClub = useCallback(
    async (clubId) => {
      const guard = mgrGuardRef.current;
      const reqId = guard.next();
      if (!token || !clubId) {
        setManagers([]);
        setManagersLoading(false);
        return;
      }
      setManagersLoading(true);
      setManagersError(null);
      try {
        const data = await listClubManagers(token, clubId);
        if (!guard.isLatest(reqId)) return;
        setManagers(Array.isArray(data) ? data : []);
      } catch (err) {
        if (!guard.isLatest(reqId)) return;
        if (err?.isUnauthorized || err?.status === 401) {
          logout();
          return;
        }
        setManagersError(err?.message || 'Unable to load club managers.');
      } finally {
        if (guard.isLatest(reqId)) {
          setManagersLoading(false);
        }
      }
    },
    [token, logout]
  );

  const toggleManagersPanel = (clubId) => {
    setConfirmRemoveMgr(null);
    setSearchQuery('');
    setSearchResults([]);
    setSearchError(null);
    setSearchCompleted(false);
    if (managersClubId === clubId) {
      setManagersClubId(null);
      setManagers([]);
      setManagersError(null);
      return;
    }
    setManagersClubId(clubId);
    loadManagersForClub(clubId);
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (!isAdmin || !token || busyKey) return;
    setError(null);
    setNotice(null);

    const result = validateClubCreatePayload(createDraft);
    if (!result.valid) {
      setCreateErrors(result.errors);
      return;
    }
    setCreateErrors([]);
    setBusyKey('create-club');
    try {
      const created = await createClub(token, result.payload);
      setNotice(`Club "${created.name}" created with status ${created.status}.`);
      setCreateOpen(false);
      setCreateDraft({
        name: '',
        slug: '',
        slugTouched: false,
        description: '',
        logoUrl: '',
        status: 'ACTIVE',
      });
      await loadClubs();
      refreshSession?.();
    } catch (err) {
      handleApiError(err, 'Unable to create club.');
    } finally {
      setBusyKey(null);
    }
  };

  const openEditClub = (club) => {
    setError(null);
    setNotice(null);
    setEditErrors([]);
    setEditingClubId(club.id);
    setEditDraft({
      name: club.name || '',
      description: club.description || '',
      logoUrl: club.logo_url || '',
    });
  };

  const handleEditSubmit = async (e, clubId) => {
    e.preventDefault();
    if (!token || busyKey) return;
    setError(null);
    setNotice(null);

    const result = validateClubUpdatePayload(editDraft);
    if (!result.valid) {
      setEditErrors(result.errors);
      return;
    }
    setEditErrors([]);
    setBusyKey(`edit-${clubId}`);
    try {
      const updated = await updateClubProfile(token, clubId, result.payload);
      setNotice(`Updated club "${updated.name}".`);
      setEditingClubId(null);
      await loadClubs();
      refreshSession?.();
    } catch (err) {
      handleApiError(err, 'Unable to update club profile.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmStatusChange = async () => {
    if (!isAdmin || !token || !confirmStatus || busyKey) return;
    const { clubId, clubName, nextStatus } = confirmStatus;
    setError(null);
    setNotice(null);
    setBusyKey(`status-${clubId}`);
    try {
      const updated = await updateClubStatus(token, clubId, nextStatus);
      setNotice(`Club "${clubName}" status updated to ${updated.status}.`);
      setConfirmStatus(null);
      await loadClubs();
      refreshSession?.();
    } catch (err) {
      handleApiError(err, 'Unable to update club status.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSearchUsers = async (e) => {
    e.preventDefault();
    if (!isAdmin || !token || searching) return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 3) {
      setSearchError('Enter at least 3 characters of an email address to search.');
      return;
    }
    setSearchError(null);
    setSearchCompleted(false);
    setSearching(true);
    try {
      const data = await searchUsersByEmail(token, trimmed);
      setSearchResults(Array.isArray(data) ? data : []);
      setSearchCompleted(true);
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

  const handleAssignManager = async (clubId, user) => {
    if (!isAdmin || !token || busyKey) return;
    setError(null);
    setNotice(null);
    setBusyKey(`assign-${user.id}`);
    try {
      await assignClubManager(token, clubId, user.id);
      setNotice(`Assigned ${user.full_name} (${user.email}) as club manager.`);
      await loadManagersForClub(clubId);
      setSearchResults([]);
      setSearchQuery('');
    } catch (err) {
      handleApiError(err, 'Unable to assign club manager.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeactivateManager = async () => {
    if (!isAdmin || !token || !confirmRemoveMgr || busyKey) return;
    const { clubId, userId } = confirmRemoveMgr;
    setError(null);
    setNotice(null);
    setBusyKey(`remove-mgr-${userId}`);
    try {
      await deactivateClubManager(token, clubId, userId);
      setNotice('Manager membership deactivated.');
      setConfirmRemoveMgr(null);
      await loadManagersForClub(clubId);
      refreshSession?.();
    } catch (err) {
      handleApiError(err, 'Unable to deactivate club manager.');
    } finally {
      setBusyKey(null);
    }
  };

  if (!authorized) {
    return (
      <div className="account-shell">
        <WorkspaceHeader onBackHome={onBackHome} onNavigate={onNavigateHash}>
          <button
            type="button"
            onClick={() => onNavigateHash?.('#account')}
            className="account-action-btn"
          >
            Account
          </button>
        </WorkspaceHeader>

        <main className="account-container">
          <section className="account-panel" role="alert">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <ShieldAlert size={22} color="#9c231b" />
              <h1 className="title" style={{ fontSize: 32 }}>
                Access Restricted
              </h1>
            </div>
            <p style={{ fontSize: 14, lineHeight: 1.55, opacity: 0.85 }}>
              Club management is restricted to verified <strong>University Administrators</strong>{' '}
              and active <strong>Club Managers</strong>.
            </p>
            <div>
              <button
                type="button"
                onClick={() => onNavigateHash?.('#account')}
                className="account-action-btn"
              >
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
        <button
          type="button"
          onClick={() => setRetryCount((c) => c + 1)}
          disabled={loading}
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
      </WorkspaceHeader>

      <main className="account-container">
        <section style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <EventCheckSymbol size={28} arcColor="#10164f" barColor="#304ffe" />
            <span className="account-badge account-badge--primary">
              {isAdmin ? 'UNIVERSITY_ADMIN' : 'CLUB_MANAGER'} · Clubs ({clubs.length})
            </span>
          </div>
          <h1 className="title" style={{ fontSize: 'clamp(40px, 5vw, 72px)' }}>
            CLUB MANAGEMENT
          </h1>
          <p style={{ fontSize: 15, opacity: 0.82, maxWidth: 680 }}>
            {isAdmin
              ? 'Create university clubs, manage ACTIVE/PENDING/SUSPENDED statuses, edit profiles, and assign club managers.'
              : 'Manage your assigned club profiles and view active club manager memberships.'}
          </p>
        </section>

        <section className="account-panel account-panel--accent">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
              gap: 14,
            }}
          >
            {isAdmin ? (
              <label style={{ flex: '1 1 220px', maxWidth: 320, display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                <span>Filter by Status</span>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  disabled={loading}
                  className="ec-select"
                >
                  <option value="">All Statuses</option>
                  {CLUB_STATUS_VALUES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <div style={{ fontSize: 13, opacity: 0.85 }}>
                Showing clubs where you hold an active <strong>MANAGER</strong> membership.
              </div>
            )}

            {isAdmin && (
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
                <span
                  className="button-text"
                  style={{ fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 8 }}
                >
                  <Plus size={15} />
                  <span>{createOpen ? 'Close Form' : 'Create Club'}</span>
                </span>
              </button>
            )}
          </div>
        </section>

        {notice && (
          <div className="ec-banner ec-banner--success" role="status">
            {notice}
          </div>
        )}

        {error && (
          <div
            className="ec-banner ec-banner--error"
            role="alert"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setRetryCount((c) => c + 1)}
              className="ec-btn-sm"
              style={{ borderColor: '#9c231b', color: '#9c231b' }}
            >
              <RefreshCw size={14} /> Retry
            </button>
          </div>
        )}

        {isAdmin && createOpen && (
          <section className="account-panel" aria-label="Create New Club">
            <h2 className="title" style={{ fontSize: 28 }}>
              Create New Club
            </h2>
            <form onSubmit={handleCreateSubmit} noValidate style={{ display: 'grid', gap: 12 }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: 12,
                }}
              >
                <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 700 }}>
                  <span>Club Name *</span>
                  <input
                    type="text"
                    value={createDraft.name}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setCreateDraft((prev) => ({
                        ...prev,
                        name: nextName,
                        slug: prev.slugTouched ? prev.slug : normalizeClubSlug(nextName),
                      }));
                    }}
                    placeholder="e.g. Robotics Club"
                    className="ec-input"
                  />
                </label>

                <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 700 }}>
                  <span>URL Slug *</span>
                  <input
                    type="text"
                    value={createDraft.slug}
                    onChange={(e) =>
                      setCreateDraft((prev) => ({
                        ...prev,
                        slug: e.target.value.toLowerCase(),
                        slugTouched: true,
                      }))
                    }
                    placeholder="robotics-club"
                    className="ec-input"
                  />
                </label>
              </div>

              <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 700 }}>
                <span>Description *</span>
                <textarea
                  rows={3}
                  value={createDraft.description}
                  onChange={(e) =>
                    setCreateDraft((prev) => ({ ...prev, description: e.target.value }))
                  }
                  placeholder="Describe the club's mission and campus activities."
                  className="ec-textarea"
                />
              </label>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: 12,
                }}
              >
                <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 700 }}>
                  <span>Logo URL (Optional)</span>
                  <input
                    type="url"
                    value={createDraft.logoUrl}
                    onChange={(e) =>
                      setCreateDraft((prev) => ({ ...prev, logoUrl: e.target.value }))
                    }
                    placeholder="https://..."
                    className="ec-input"
                  />
                  <ClubLogoPreview logoUrl={createDraft.logoUrl} clubName={createDraft.name || 'New club'} />
                </label>

                <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 700 }}>
                  <span>Initial Status</span>
                  <select
                    value={createDraft.status}
                    onChange={(e) =>
                      setCreateDraft((prev) => ({ ...prev, status: e.target.value }))
                    }
                    className="ec-select"
                  >
                    {CLUB_STATUS_VALUES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {createErrors.length > 0 && (
                <div className="ec-banner ec-banner--error" role="alert">
                  <ul style={{ paddingLeft: 18, listStyle: 'disc' }}>
                    {createErrors.map((msg) => (
                      <li key={msg}>{msg}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <button
                  type="submit"
                  disabled={Boolean(busyKey)}
                  className="button button__main"
                  style={{ height: 44, padding: '0 22px' }}
                >
                  <span className="button-text" style={{ fontSize: 13 }}>
                    {busyKey === 'create-club' ? 'Creating...' : 'Create Club'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="account-action-btn"
                >
                  Cancel
                </button>
              </div>
            </form>
          </section>
        )}

        <section style={{ display: 'grid', gap: 14 }} aria-label="Clubs List">
          {loading ? (
            <div className="account-panel">
              <p style={{ opacity: 0.78 }}>Loading clubs...</p>
            </div>
          ) : clubs.length === 0 ? (
            <div className="account-panel">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Building2 size={20} color="#304ffe" />
                <h2 className="title" style={{ fontSize: 24 }}>
                  No Clubs Found
                </h2>
              </div>
              <p style={{ fontSize: 14, opacity: 0.8 }}>
                {isAdmin
                  ? statusFilter
                    ? `No clubs match status ${statusFilter}.`
                    : 'No clubs have been created yet. Use "Create Club" above to add one.'
                  : 'You are not currently assigned as a manager of any club.'}
              </p>
            </div>
          ) : (
            clubs.map((club) => {
              const badge = STATUS_BADGE_STYLES[club.status] || STATUS_BADGE_STYLES.PENDING;
              const isEditing = editingClubId === club.id;
              const showManagers = managersClubId === club.id;
              const pendingStatus = confirmStatus?.clubId === club.id ? confirmStatus : null;

              return (
                <article key={club.id} className="account-panel">
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <div style={{ display: 'grid', gap: 6, flex: '1 1 240px' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                        <h2 className="title" style={{ fontSize: 28 }}>
                          {club.name}
                        </h2>
                        <span
                          className="account-badge"
                          style={{ backgroundColor: badge.bg, color: badge.color }}
                        >
                          {club.status}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, opacity: 0.72, fontFamily: 'var(--font-tech)' }}>
                        /{club.slug}
                      </div>
                      <p style={{ fontSize: 14, lineHeight: 1.5, opacity: 0.86 }}>
                        {club.description}
                      </p>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      <button
                        type="button"
                        onClick={() => openEditClub(club)}
                        disabled={Boolean(busyKey)}
                        className="ec-btn-sm"
                      >
                        <Edit3 size={14} /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleManagersPanel(club.id)}
                        disabled={Boolean(busyKey)}
                        className="ec-btn-sm"
                      >
                        <Users size={14} /> {showManagers ? 'Hide Managers' : 'Managers'}
                      </button>
                      {club.status === 'ACTIVE' && (
                        <button
                          type="button"
                          onClick={() => onOpenClub?.(club.slug)}
                          className="ec-btn-sm"
                        >
                          View <ArrowUpRight size={13} />
                        </button>
                      )}
                    </div>
                  </div>

                  {isAdmin && (
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: 8,
                        paddingTop: 10,
                        borderTop: '1px solid rgba(16, 22, 79, 0.08)',
                      }}
                    >
                      <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', opacity: 0.75 }}>
                        Set Status:
                      </span>
                      {CLUB_STATUS_VALUES.filter((st) => st !== club.status).map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={() =>
                            setConfirmStatus({ clubId: club.id, clubName: club.name, nextStatus: st })
                          }
                          className="ec-btn-sm"
                        >
                          Mark {st}
                        </button>
                      ))}
                    </div>
                  )}

                  {pendingStatus && (
                    <div
                      className="ec-banner ec-banner--warning"
                      role="alertdialog"
                      aria-label={`Confirm status change for ${club.name}`}
                      style={{ display: 'grid', gap: 10 }}
                    >
                      <div>
                        Change status of <strong>{club.name}</strong> from{' '}
                        <strong>{club.status}</strong> to <strong>{pendingStatus.nextStatus}</strong>?
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        <button
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={handleConfirmStatusChange}
                          className="ec-btn-sm"
                          style={{ backgroundColor: '#735100', borderColor: '#735100', color: '#ffffff' }}
                        >
                          {busyKey === `status-${club.id}` ? 'Updating...' : 'Confirm Change'}
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={() => setConfirmStatus(null)}
                          className="ec-btn-sm"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {isEditing && (
                    <form
                      onSubmit={(e) => handleEditSubmit(e, club.id)}
                      noValidate
                      style={{
                        display: 'grid',
                        gap: 12,
                        padding: 14,
                        borderRadius: 10,
                        backgroundColor: '#f8f9ff',
                        border: '1px solid var(--c9)',
                      }}
                    >
                      <div style={{ fontWeight: 800, fontSize: 13 }}>Edit Club Profile</div>
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                          gap: 10,
                        }}
                      >
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                          <span>Name *</span>
                          <input
                            type="text"
                            value={editDraft.name}
                            onChange={(e) => setEditDraft((prev) => ({ ...prev, name: e.target.value }))}
                            className="ec-input"
                          />
                        </label>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                          <span>Logo URL (Optional)</span>
                          <input
                            type="url"
                            value={editDraft.logoUrl}
                            onChange={(e) => setEditDraft((prev) => ({ ...prev, logoUrl: e.target.value }))}
                            className="ec-input"
                          />
                          <ClubLogoPreview logoUrl={editDraft.logoUrl} clubName={editDraft.name || club.name} />
                        </label>
                      </div>
                      <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                        <span>Description *</span>
                        <textarea
                          rows={3}
                          value={editDraft.description}
                          onChange={(e) =>
                            setEditDraft((prev) => ({ ...prev, description: e.target.value }))
                          }
                          className="ec-textarea"
                        />
                      </label>
                      {editErrors.length > 0 && (
                        <div className="ec-banner ec-banner--error" role="alert">
                          <ul style={{ paddingLeft: 18, listStyle: 'disc' }}>
                            {editErrors.map((msg) => (
                              <li key={msg}>{msg}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        <button
                          type="submit"
                          disabled={Boolean(busyKey)}
                          className="ec-btn-sm"
                          style={{ backgroundColor: '#304ffe', borderColor: '#304ffe', color: '#ffffff' }}
                        >
                          {busyKey === `edit-${club.id}` ? 'Saving...' : 'Save Changes'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingClubId(null)}
                          className="ec-btn-sm"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}

                  {showManagers && (
                    <section
                      aria-label={`Managers for ${club.name}`}
                      style={{
                        display: 'grid',
                        gap: 12,
                        padding: 14,
                        borderRadius: 10,
                        backgroundColor: '#f8f9ff',
                        border: '1px solid var(--c9)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 13 }}>Active Managers ({managers.length})</strong>
                        <button
                          type="button"
                          disabled={managersLoading}
                          onClick={() => loadManagersForClub(club.id)}
                          className="ec-btn-sm"
                        >
                          <RefreshCw size={12} /> Refresh
                        </button>
                      </div>

                      {managersError && (
                        <div className="ec-banner ec-banner--error" role="alert">
                          {managersError}
                        </div>
                      )}

                      {managersLoading ? (
                        <p style={{ fontSize: 13, opacity: 0.78 }}>Loading managers...</p>
                      ) : managers.length === 0 ? (
                        <p style={{ fontSize: 13, opacity: 0.78 }}>
                          No active manager memberships are assigned to this club.
                        </p>
                      ) : (
                        <div style={{ display: 'grid', gap: 8 }}>
                          {managers.map((m) => (
                            <div
                              key={m.id}
                              style={{
                                padding: 10,
                                borderRadius: 8,
                                border: '1px solid var(--c9)',
                                backgroundColor: '#ffffff',
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                                fontSize: 13,
                              }}
                            >
                              <div>
                                <div style={{ fontWeight: 700 }}>User ID: {m.user_id}</div>
                                <div style={{ fontSize: 11, opacity: 0.72 }}>
                                  Role: {m.role} · Joined{' '}
                                  {m.joined_at ? new Date(m.joined_at).toLocaleDateString() : '—'}
                                </div>
                              </div>
                              {isAdmin && (
                                <button
                                  type="button"
                                  disabled={Boolean(busyKey)}
                                  onClick={() =>
                                    setConfirmRemoveMgr({ clubId: club.id, userId: m.user_id })
                                  }
                                  className="ec-btn-sm"
                                  style={{ borderColor: '#9c231b', color: '#9c231b' }}
                                >
                                  <UserMinus size={13} /> Deactivate
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {confirmRemoveMgr?.clubId === club.id && (
                        <div
                          className="ec-banner ec-banner--warning"
                          role="alertdialog"
                          aria-label="Confirm manager deactivation"
                          style={{ display: 'grid', gap: 8 }}
                        >
                          <span>
                            Deactivate manager membership for user{' '}
                            <code>{confirmRemoveMgr.userId}</code>?
                          </span>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                            <button
                              type="button"
                              disabled={Boolean(busyKey)}
                              onClick={handleDeactivateManager}
                              className="ec-btn-sm"
                              style={{ backgroundColor: '#9c231b', borderColor: '#9c231b', color: '#ffffff' }}
                            >
                              {getManagerDeactivateBusyLabel(busyKey, confirmRemoveMgr.userId)}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveMgr(null)}
                              className="ec-btn-sm"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {isAdmin && (
                        <div style={{ display: 'grid', gap: 8, paddingTop: 8, borderTop: '1px solid rgba(16,22,79,0.08)' }}>
                          <form
                            onSubmit={handleSearchUsers}
                            style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}
                          >
                            <input
                              type="text"
                              value={searchQuery}
                              onChange={(e) => {
                                setSearchQuery(e.target.value);
                                setSearchCompleted(false);
                              }}
                              placeholder="Search active users by email prefix (min 3 chars)"
                              className="ec-input"
                              style={{ flex: '1 1 220px' }}
                            />
                            <button type="submit" disabled={searching} className="ec-btn-sm">
                              <Search size={13} /> {searching ? 'Searching...' : 'Search Users'}
                            </button>
                          </form>
                          {searchError && (
                            <div className="ec-banner ec-banner--error" role="alert">
                              {searchError}
                            </div>
                          )}
                          {!searchError && !searching && searchCompleted && searchResults.length === 0 && (
                            <div className="ec-banner" role="status" style={{ backgroundColor: '#f5f7ff', borderColor: 'var(--c9)', color: 'var(--c1)' }}>
                              {getEmptyManagerSearchMessage(searchQuery)}
                            </div>
                          )}
                          {searchResults.length > 0 && (
                            <div style={{ display: 'grid', gap: 6 }}>
                              {searchResults.map((u) => (
                                <div
                                  key={u.id}
                                  style={{
                                    padding: 10,
                                    borderRadius: 8,
                                    backgroundColor: '#ffffff',
                                    border: '1px solid var(--c9)',
                                    display: 'flex',
                                    flexWrap: 'wrap',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: 8,
                                    fontSize: 13,
                                  }}
                                >
                                  <div>
                                    <div style={{ fontWeight: 700 }}>{u.full_name}</div>
                                    <div style={{ fontSize: 12, opacity: 0.75 }}>{u.email}</div>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={Boolean(busyKey)}
                                    onClick={() => handleAssignManager(club.id, u)}
                                    className="ec-btn-sm"
                                    style={{ borderColor: '#135c31', color: '#135c31' }}
                                  >
                                    <UserPlus size={13} />
                                    {busyKey === `assign-${u.id}` ? 'Assigning...' : 'Assign Manager'}
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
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
