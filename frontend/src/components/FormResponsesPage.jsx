import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Inbox,
  RefreshCw,
  ShieldAlert,
  Ticket,
  Users,
} from 'lucide-react';
import {
  getActiveEventForm,
  listEventFormResponses,
  listEventForms,
} from '../api/forms';
import { useAuth } from '../context/AuthContext';
import { usePublicCatalog } from '../context/PublicCatalogContext';
import {
  buildFieldMetaMap,
  canManageForms,
  canViewFormResponses,
  computeResponsePagination,
  createRequestGuard,
  getAuthorizedFormEvents,
  normalizeFormResponseForDisplay,
  resolveSelectedResponseEvent,
} from '../context/formHelpers';
import { EventCheckLogo, EventCheckSymbol } from './EventCheckBrand';
import { ScrlText } from './ScrlText';

const PAGE_LIMIT = 20;

const INPUT_STYLE = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: 8,
  border: '1px solid var(--c9)',
  backgroundColor: '#ffffff',
  color: 'var(--c1)',
  fontFamily: 'inherit',
  fontSize: 13,
};

export function FormResponsesPage({
  initialEventId = null,
  initialFormId = null,
  onBackHome,
  onNavigateHash,
}) {
  const {
    token,
    isUniversityAdmin,
    isClubManager,
    managedClubs,
    organizerAssignments,
    logout,
  } = useAuth();
  const { scheduleEvents, loading: catalogLoading } = usePublicCatalog();

  const canManage = canManageForms({ isUniversityAdmin, isClubManager });
  const authorized = canViewFormResponses({
    isUniversityAdmin,
    isClubManager,
    organizerAssignments,
  });

  const authorizedEvents = useMemo(
    () =>
      getAuthorizedFormEvents({
        mode: 'responses',
        isUniversityAdmin,
        isClubManager,
        managedClubs,
        organizerAssignments,
        events: scheduleEvents,
      }),
    [isUniversityAdmin, isClubManager, managedClubs, organizerAssignments, scheduleEvents]
  );

  const [selectedEventId, setSelectedEventId] = useState('');
  const [selectedFormId, setSelectedFormId] = useState(initialFormId || '');
  const [forms, setForms] = useState([]);
  const [schemaError, setSchemaError] = useState(null);
  const [responsesData, setResponsesData] = useState({
    total: 0,
    limit: PAGE_LIMIT,
    offset: 0,
    items: [],
  });
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [retryCount, setRetryCount] = useState(0);

  const hasAppliedInitialRef = useRef(false);
  const lastInitialKeyRef = useRef(`${initialEventId || ''}|${initialFormId || ''}`);
  const schemaGuardRef = useRef(createRequestGuard());
  const responseGuardRef = useRef(createRequestGuard());

  // Reset initial-selection tracking only when URL initial params actually change
  useEffect(() => {
    const nextKey = `${initialEventId || ''}|${initialFormId || ''}`;
    if (lastInitialKeyRef.current !== nextKey) {
      lastInitialKeyRef.current = nextKey;
      hasAppliedInitialRef.current = false;
      setSelectedFormId(initialFormId || '');
      setOffset(0);
    }
  }, [initialEventId, initialFormId]);

  useEffect(() => {
    const { nextEventId, appliedInitial } = resolveSelectedResponseEvent({
      authorizedEvents,
      initialEventId,
      currentEventId: selectedEventId,
      hasAppliedInitial: hasAppliedInitialRef.current,
    });
    hasAppliedInitialRef.current = appliedInitial;
    if (nextEventId !== selectedEventId) {
      if (selectedEventId && nextEventId !== selectedEventId) {
        setSelectedFormId('');
        setOffset(0);
      }
      setSelectedEventId(nextEventId);
    }
  }, [authorizedEvents, initialEventId, selectedEventId]);

  const handleEventChange = (nextEventId) => {
    if (nextEventId === selectedEventId) return;
    hasAppliedInitialRef.current = true;
    setSelectedEventId(nextEventId);
    setSelectedFormId('');
    setOffset(0);
    setForms([]);
    setSchemaError(null);
    setError(null);
    setResponsesData({
      total: 0,
      limit: PAGE_LIMIT,
      offset: 0,
      items: [],
    });
  };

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

  // Load form schema metadata for field labels/types without triggering unauthorized calls
  useEffect(() => {
    const guard = schemaGuardRef.current;
    const requestId = guard.next();

    if (!authorized || !token || !selectedEventId) {
      setForms([]);
      setSchemaError(null);
      return () => {
        guard.invalidate();
      };
    }

    setSchemaError(null);

    const loadSchemas = async () => {
      try {
        if (canManage) {
          const allForms = await listEventForms(token, selectedEventId);
          if (!guard.isLatest(requestId)) return;
          setForms(Array.isArray(allForms) ? allForms : []);
          setSchemaError(null);
        } else {
          try {
            const activeForm = await getActiveEventForm(selectedEventId, { token });
            if (!guard.isLatest(requestId)) return;
            setForms(activeForm ? [activeForm] : []);
            setSchemaError(null);
          } catch (err) {
            if (!guard.isLatest(requestId)) return;
            if (err?.status === 404) {
              setForms([]);
              setSchemaError(null);
              return;
            }
            if (err?.isUnauthorized || err?.status === 401) {
              logout();
              return;
            }
            setForms([]);
            setSchemaError(
              err?.message ||
                'Unable to load form field labels right now. Showing submitted answers with fallback labels.'
            );
          }
        }
      } catch (err) {
        if (!guard.isLatest(requestId)) return;
        if (err?.isUnauthorized || err?.status === 401) {
          logout();
          return;
        }
        setForms([]);
        setSchemaError(
          err?.message ||
            'Unable to load form versions and field labels right now. Showing submitted answers with fallback labels.'
        );
      }
    };

    loadSchemas();
    return () => {
      guard.invalidate();
    };
  }, [authorized, canManage, token, selectedEventId, retryCount, logout]);

  // Load paginated submissions from GET /api/v1/events/{event_id}/form/responses
  const loadResponses = useCallback(async () => {
    const guard = responseGuardRef.current;
    const requestId = guard.next();

    if (!authorized || !token || !selectedEventId) {
      setResponsesData({ total: 0, limit: PAGE_LIMIT, offset: 0, items: [] });
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const data = await listEventFormResponses(token, selectedEventId, {
        formId: selectedFormId || undefined,
        limit: PAGE_LIMIT,
        offset,
      });
      if (!guard.isLatest(requestId)) return;
      setResponsesData({
        total: data?.total ?? 0,
        limit: data?.limit ?? PAGE_LIMIT,
        offset: data?.offset ?? offset,
        items: Array.isArray(data?.items) ? data.items : [],
      });
    } catch (err) {
      if (!guard.isLatest(requestId)) return;
      handleApiError(err, 'Unable to load form responses for this event.');
    } finally {
      if (guard.isLatest(requestId)) {
        setLoading(false);
      }
    }
  }, [authorized, token, selectedEventId, selectedFormId, offset, handleApiError]);

  useEffect(() => {
    const guard = responseGuardRef.current;
    loadResponses();
    return () => {
      guard.invalidate();
    };
  }, [loadResponses, retryCount]);

  const fieldMetaMap = useMemo(() => buildFieldMetaMap(forms), [forms]);
  const formById = useMemo(() => {
    const map = new Map();
    for (const form of forms) {
      if (form?.id) map.set(form.id, form);
    }
    return map;
  }, [forms]);

  const displayItems = useMemo(
    () =>
      responsesData.items.map((item) =>
        normalizeFormResponseForDisplay(item, fieldMetaMap)
      ),
    [responsesData.items, fieldMetaMap]
  );

  const pagination = useMemo(
    () =>
      computeResponsePagination({
        total: responsesData.total,
        limit: responsesData.limit,
        offset: responsesData.offset,
      }),
    [responsesData.total, responsesData.limit, responsesData.offset]
  );

  if (!authorized) {
    return (
      <div className="account-shell">
        <header className="auth-topbar">
          <button type="button" onClick={onBackHome} className="auth-back-btn">
            <ArrowLeft size={16} />
            <ScrlText>Back to EventCheck</ScrlText>
          </button>
          <EventCheckLogo variant="dark" height={28} />
          <button
            type="button"
            onClick={() => onNavigateHash?.('#account')}
            className="account-action-btn"
          >
            Account
          </button>
        </header>

        <main className="account-container">
          <section className="account-panel" role="alert">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <ShieldAlert size={22} color="#9c231b" />
              <h1 className="title" style={{ fontSize: 32 }}>
                Access Restricted
              </h1>
            </div>
            <p style={{ fontSize: 14, lineHeight: 1.55, opacity: 0.85 }}>
              Viewing event form responses requires verified <strong>University Admin</strong>,
              owning <strong>Club Manager</strong>, or active <strong>Event Organizer</strong>{' '}
              access with the explicit <code>VIEW_FORM_RESPONSES</code> permission.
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
      <header className="auth-topbar">
        <button type="button" onClick={onBackHome} className="auth-back-btn">
          <ArrowLeft size={16} />
          <ScrlText>Back to EventCheck</ScrlText>
        </button>

        <EventCheckLogo variant="dark" height={28} />

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          {canManage && (
            <button
              type="button"
              onClick={() => onNavigateHash?.('#forms')}
              className="account-action-btn"
            >
              <ClipboardList size={14} /> Manage Forms
            </button>
          )}
          <button
            type="button"
            onClick={() => setRetryCount((c) => c + 1)}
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
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <EventCheckSymbol size={28} arcColor="#10164f" barColor="#304ffe" />
            <span className="account-badge account-badge--primary">
              {isUniversityAdmin
                ? 'UNIVERSITY_ADMIN'
                : isClubManager
                  ? 'CLUB_MANAGER'
                  : 'VIEW_FORM_RESPONSES'}{' '}
              · Submissions ({pagination.total})
            </span>
          </div>
          <h1 className="title" style={{ fontSize: 'clamp(40px, 5vw, 72px)' }}>
            FORM RESPONSES
          </h1>
          <p style={{ fontSize: 15, opacity: 0.82, maxWidth: 680 }}>
            Inspect submitted registration answers for your authorized events. Responses are
            paginated directly from the backend and matched to their field labels and types.
          </p>
        </section>

        <section className="account-panel account-panel--accent">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 14,
            }}
          >
            <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
              <span>Authorized Event</span>
              {catalogLoading && authorizedEvents.length === 0 ? (
                <div style={{ fontSize: 13, fontWeight: 500, opacity: 0.78 }}>
                  Loading authorized events...
                </div>
              ) : authorizedEvents.length === 0 ? (
                <div style={{ fontSize: 13, fontWeight: 500, opacity: 0.78 }}>
                  No authorized live events are currently available.
                </div>
              ) : (
                <select
                  value={selectedEventId}
                  onChange={(e) => handleEventChange(e.target.value)}
                  disabled={loading}
                  style={INPUT_STYLE}
                >
                  {authorizedEvents.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title} ({ev.status})
                    </option>
                  ))}
                </select>
              )}
            </label>

            {canManage && forms.length > 0 && (
              <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                <span>Filter by Form Version</span>
                <select
                  value={selectedFormId}
                  onChange={(e) => {
                    setSelectedFormId(e.target.value);
                    setOffset(0);
                  }}
                  disabled={loading}
                  style={INPUT_STYLE}
                >
                  <option value="">All Form Versions</option>
                  {forms.map((form) => (
                    <option key={form.id} value={form.id}>
                      v{form.version_number} — {form.title}
                      {form.is_active ? ' (Active)' : ' (Inactive)'}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </section>

        {schemaError && (
          <div
            className="auth-banner"
            role="status"
            style={{
              backgroundColor: '#fff7d6',
              borderColor: '#e6c656',
              color: '#735100',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <span>{schemaError}</span>
            <button
              type="button"
              onClick={() => setRetryCount((c) => c + 1)}
              className="account-action-btn"
              style={{ borderColor: '#735100', color: '#735100' }}
            >
              <RefreshCw size={14} /> Retry Labels
            </button>
          </div>
        )}

        {error && (
          <div
            className="auth-banner auth-banner--error"
            role="alert"
            style={{
              color: '#9c231b',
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
              className="account-action-btn"
              style={{ borderColor: '#9c231b', color: '#9c231b' }}
            >
              <RefreshCw size={14} /> Retry
            </button>
          </div>
        )}

        <section style={{ display: 'grid', gap: 14 }} aria-label="Submitted Form Responses">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <h2 className="title" style={{ fontSize: 28 }}>
              Submissions ({pagination.total})
            </h2>
            {pagination.total > 0 && (
              <div style={{ fontSize: 13, opacity: 0.78 }}>
                Showing {pagination.start}–{pagination.end} of {pagination.total} (Page{' '}
                {pagination.currentPage} of {pagination.pageCount})
              </div>
            )}
          </div>

          {loading ? (
            <div className="account-panel">
              <p style={{ opacity: 0.78 }}>Loading submitted form responses...</p>
            </div>
          ) : !selectedEventId ? (
            <div className="account-panel">
              <p style={{ opacity: 0.78 }}>Select an authorized event to view its responses.</p>
            </div>
          ) : error && displayItems.length === 0 ? null : displayItems.length === 0 ? (
            <div className="account-panel">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Inbox size={20} color="#304ffe" />
                <h3 className="title" style={{ fontSize: 24 }}>
                  No Responses Yet
                </h3>
              </div>
              <p style={{ fontSize: 14, opacity: 0.8 }}>
                No participant submissions match the selected event and form filter.
              </p>
            </div>
          ) : (
            displayItems.map((item, idx) => {
              const formMeta = formById.get(item.formId);
              const isTeam = item.registrationType === 'Team Application';
              const submissionNumber = responsesData.offset + idx + 1;

              return (
                <article key={item.id} className="account-panel">
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                      <span className="account-badge account-badge--primary">
                        #{submissionNumber}
                      </span>
                      <span
                        className="account-badge"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                      >
                        {isTeam ? <Users size={12} /> : <Ticket size={12} />}
                        {item.registrationType}
                      </span>
                      {formMeta && (
                        <span className="account-badge">
                          v{formMeta.version_number} · {formMeta.title}
                        </span>
                      )}
                    </div>

                    <div style={{ fontSize: 12, opacity: 0.75 }}>
                      Submitted:{' '}
                      {item.submittedAt
                        ? new Date(item.submittedAt).toLocaleString()
                        : 'N/A'}
                    </div>
                  </div>

                  {item.answers.length === 0 ? (
                    <p style={{ fontSize: 13, opacity: 0.75 }}>
                      No answers were included in this submission.
                    </p>
                  ) : (
                    <dl
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                        gap: 12,
                        paddingTop: 10,
                        borderTop: '1px solid rgba(16, 22, 79, 0.08)',
                      }}
                    >
                      {item.answers.map((ans) => (
                        <div
                          key={ans.key}
                          style={{
                            padding: 10,
                            borderRadius: 8,
                            backgroundColor: '#f8f9ff',
                            border: '1px solid rgba(16, 22, 79, 0.1)',
                            display: 'grid',
                            gap: 4,
                          }}
                        >
                          <dt
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              textTransform: 'uppercase',
                              letterSpacing: '0.03em',
                              color: '#495057',
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 6,
                            }}
                          >
                            <span>{ans.label}</span>
                            {ans.fieldType && (
                              <span
                                style={{
                                  fontSize: 10,
                                  fontWeight: 600,
                                  color: '#304ffe',
                                }}
                              >
                                {ans.fieldType}
                              </span>
                            )}
                          </dt>
                          <dd
                            style={{
                              fontSize: 13,
                              fontWeight: 600,
                              color: '#10164f',
                              wordBreak: 'break-word',
                              whiteSpace: 'pre-wrap',
                            }}
                          >
                            {ans.displayValue}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </article>
              );
            })
          )}

          {pagination.total > responsesData.limit && (
            <nav
              aria-label="Responses pagination"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <button
                type="button"
                disabled={!pagination.hasPrev || loading}
                onClick={() => setOffset(pagination.prevOffset)}
                className="account-action-btn"
              >
                <ChevronLeft size={14} /> Previous
              </button>
              <span style={{ fontSize: 13, fontWeight: 600 }}>
                Page {pagination.currentPage} of {pagination.pageCount}
              </span>
              <button
                type="button"
                disabled={!pagination.hasNext || loading}
                onClick={() => setOffset(pagination.nextOffset)}
                className="account-action-btn"
              >
                Next <ChevronRight size={14} />
              </button>
            </nav>
          )}
        </section>
      </main>
    </div>
  );
}
