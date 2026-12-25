import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Plus,
  Power,
  PowerOff,
  RefreshCw,
  Save,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  activateEventForm,
  createEventForm,
  deactivateEventForm,
  listEventForms,
  updateEventForm,
} from '../api/forms';
import { useAuth } from '../context/AuthContext';
import { usePublicCatalog } from '../context/PublicCatalogContext';
import {
  FORM_FIELD_TYPES,
  canManageForms,
  createEmptyFormFieldDraft,
  formFieldToDraft,
  getAuthorizedFormEvents,
  moveFormFieldDraft,
  shouldConfirmVersionedUpdate,
  sortFormFields,
  validateAndBuildFormPayload,
} from '../context/formHelpers';
import { EventCheckLogo, EventCheckSymbol } from './EventCheckBrand';
import { ScrlText } from './ScrlText';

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

export function FormBuilderPage({ onBackHome, onNavigateHash }) {
  const {
    token,
    isUniversityAdmin,
    isClubManager,
    managedClubs,
    organizerAssignments,
    logout,
  } = useAuth();
  const { scheduleEvents, loading: catalogLoading } = usePublicCatalog();

  const authorized = canManageForms({ isUniversityAdmin, isClubManager });

  const authorizedEvents = useMemo(
    () =>
      getAuthorizedFormEvents({
        mode: 'manage',
        isUniversityAdmin,
        isClubManager,
        managedClubs,
        organizerAssignments,
        events: scheduleEvents,
      }),
    [isUniversityAdmin, isClubManager, managedClubs, organizerAssignments, scheduleEvents]
  );

  const [selectedEventId, setSelectedEventId] = useState('');
  const [forms, setForms] = useState([]);
  const [loadingForms, setLoadingForms] = useState(false);
  const [busyKey, setBusyKey] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  // Builder state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingForm, setEditingForm] = useState(null);
  const [formTitle, setFormTitle] = useState('');
  const [formIsActive, setFormIsActive] = useState(true);
  const [fieldDrafts, setFieldDrafts] = useState([createEmptyFormFieldDraft()]);
  const [validationErrors, setValidationErrors] = useState([]);
  const [pendingUpdatePayload, setPendingUpdatePayload] = useState(null);

  useEffect(() => {
    if (authorizedEvents.length === 0) {
      setSelectedEventId('');
      return;
    }
    if (!authorizedEvents.some((ev) => ev.id === selectedEventId)) {
      setSelectedEventId(authorizedEvents[0].id);
    }
  }, [authorizedEvents, selectedEventId]);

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

  const loadForms = useCallback(async () => {
    if (!authorized || !token || !selectedEventId) {
      setForms([]);
      return;
    }
    setLoadingForms(true);
    setError(null);
    try {
      const data = await listEventForms(token, selectedEventId);
      setForms(Array.isArray(data) ? data : []);
    } catch (err) {
      handleApiError(err, 'Unable to load registration forms for this event.');
    } finally {
      setLoadingForms(false);
    }
  }, [authorized, token, selectedEventId, handleApiError]);

  useEffect(() => {
    setEditorOpen(false);
    setEditingForm(null);
    setPendingUpdatePayload(null);
    setValidationErrors([]);
    setNotice(null);
    loadForms();
  }, [selectedEventId, loadForms]);

  const openCreateEditor = () => {
    setError(null);
    setNotice(null);
    setValidationErrors([]);
    setPendingUpdatePayload(null);
    setEditingForm(null);
    setFormTitle('');
    setFormIsActive(true);
    setFieldDrafts([createEmptyFormFieldDraft()]);
    setEditorOpen(true);
  };

  const openEditEditor = (form) => {
    setError(null);
    setNotice(null);
    setValidationErrors([]);
    setPendingUpdatePayload(null);
    setEditingForm(form);
    setFormTitle(form.title || '');
    setFormIsActive(Boolean(form.is_active));
    const sorted = sortFormFields(form.fields);
    setFieldDrafts(
      sorted.length > 0 ? sorted.map(formFieldToDraft) : [createEmptyFormFieldDraft()]
    );
    setEditorOpen(true);
  };

  const closeEditor = () => {
    setEditorOpen(false);
    setEditingForm(null);
    setPendingUpdatePayload(null);
    setValidationErrors([]);
  };

  const updateFieldDraft = (index, patch) => {
    setFieldDrafts((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
    setPendingUpdatePayload(null);
  };

  const addFieldDraft = () => {
    setFieldDrafts((prev) => [...prev, createEmptyFormFieldDraft()]);
    setPendingUpdatePayload(null);
  };

  const removeFieldDraft = (index) => {
    setFieldDrafts((prev) => prev.filter((_, idx) => idx !== index));
    setPendingUpdatePayload(null);
  };

  const moveField = (index, direction) => {
    const target = index + direction;
    setFieldDrafts((prev) => moveFormFieldDraft(prev, index, target));
    setPendingUpdatePayload(null);
  };

  const executeSave = async (payload) => {
    if (!token || !selectedEventId || busyKey) return;
    setError(null);
    setNotice(null);
    setBusyKey(editingForm ? `update-${editingForm.id}` : 'create-form');
    try {
      if (editingForm) {
        const previousVersion = editingForm.version_number;
        const saved = await updateEventForm(token, selectedEventId, editingForm.id, payload);
        if (saved?.version_number && saved.version_number !== previousVersion) {
          setNotice(
            `Saved as new version v${saved.version_number}. Previous version v${previousVersion} and its responses remain preserved.`
          );
        } else {
          setNotice(`Updated form "${saved.title}" (v${saved.version_number}).`);
        }
      } else {
        const created = await createEventForm(token, selectedEventId, payload);
        setNotice(`Created form "${created.title}" (v${created.version_number}).`);
      }
      closeEditor();
      await loadForms();
    } catch (err) {
      handleApiError(err, 'Unable to save the registration form.');
    } finally {
      setBusyKey(null);
      setPendingUpdatePayload(null);
    }
  };

  const handleBuilderSubmit = async (e) => {
    e.preventDefault();
    if (busyKey) return;
    setError(null);
    setNotice(null);

    const result = validateAndBuildFormPayload({
      title: formTitle,
      isActive: formIsActive,
      fields: fieldDrafts,
    });

    if (!result.valid) {
      setValidationErrors(result.errors);
      setPendingUpdatePayload(null);
      return;
    }

    setValidationErrors([]);

    if (shouldConfirmVersionedUpdate(editingForm)) {
      setPendingUpdatePayload(result.payload);
      return;
    }

    await executeSave(result.payload);
  };

  const handleToggleActivation = async (form, activate) => {
    if (!token || !selectedEventId || busyKey) return;
    setError(null);
    setNotice(null);
    setBusyKey(`${activate ? 'activate' : 'deactivate'}-${form.id}`);
    try {
      const updated = activate
        ? await activateEventForm(token, selectedEventId, form.id)
        : await deactivateEventForm(token, selectedEventId, form.id);
      setNotice(
        activate
          ? `Version v${updated.version_number} ("${updated.title}") is now active. Any previously active version for this event was deactivated.`
          : `Version v${updated.version_number} ("${updated.title}") is now inactive.`
      );
      await loadForms();
    } catch (err) {
      handleApiError(
        err,
        `Unable to ${activate ? 'activate' : 'deactivate'} form version v${form.version_number}.`
      );
    } finally {
      setBusyKey(null);
    }
  };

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
              Only verified <strong>University Administrators</strong> and active{' '}
              <strong>Club Managers</strong> can create, edit, or activate event registration
              forms. Event organizers with <code>VIEW_FORM_RESPONSES</code> do not receive form
              management permissions.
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
          <button
            type="button"
            onClick={loadForms}
            disabled={loadingForms || !selectedEventId}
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
              {isUniversityAdmin ? 'UNIVERSITY_ADMIN' : 'CLUB_MANAGER'} · Dynamic Forms
            </span>
          </div>
          <h1 className="title" style={{ fontSize: 'clamp(40px, 5vw, 72px)' }}>
            FORM BUILDER
          </h1>
          <p style={{ fontSize: 15, opacity: 0.82, maxWidth: 680 }}>
            Create and version event-specific registration forms. Only one version may be active
            per event at a time. Updating a form that already has submissions creates a new
            version automatically so historical responses remain intact.
          </p>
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
          <div className="auth-banner auth-banner--error" role="alert" style={{ color: '#9c231b' }}>
            {error}
          </div>
        )}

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
            <label style={{ flex: '1 1 280px', display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
              <span>Authorized Event</span>
              {catalogLoading && authorizedEvents.length === 0 ? (
                <div style={{ fontSize: 13, fontWeight: 500, opacity: 0.78 }}>
                  Loading authorized events...
                </div>
              ) : authorizedEvents.length === 0 ? (
                <div style={{ fontSize: 13, fontWeight: 500, opacity: 0.78 }}>
                  No live published events are currently available for your scope.
                </div>
              ) : (
                <select
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  disabled={Boolean(busyKey)}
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

            {selectedEventId && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <button
                  type="button"
                  onClick={() =>
                    onNavigateHash?.(
                      `#form-responses?event=${encodeURIComponent(selectedEventId)}`
                    )
                  }
                  className="account-action-btn"
                  style={{ height: 44, padding: '0 16px' }}
                >
                  <ClipboardList size={15} />
                  <span>View Responses</span>
                </button>
                <button
                  type="button"
                  onClick={openCreateEditor}
                  disabled={Boolean(busyKey)}
                  className="button button__main"
                  style={{ height: 44, padding: '0 20px' }}
                >
                  <span
                    className="button-text"
                    style={{ fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 8 }}
                  >
                    <Plus size={15} />
                    <span>New Form Version</span>
                  </span>
                </button>
              </div>
            )}
          </div>
        </section>

        {editorOpen && (
          <section className="account-panel" aria-label={editingForm ? 'Edit Form' : 'Create Form'}>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ClipboardList size={19} color="#304ffe" />
                <h2 className="title" style={{ fontSize: 28 }}>
                  {editingForm
                    ? `Edit Form (v${editingForm.version_number})`
                    : 'Create Registration Form'}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeEditor}
                disabled={Boolean(busyKey)}
                className="account-action-btn"
              >
                Cancel
              </button>
            </div>

            {editingForm && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 10,
                  backgroundColor: '#fff7d6',
                  border: '1px solid #f0d77a',
                  color: '#735100',
                  fontSize: 13,
                  lineHeight: 1.45,
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                }}
              >
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  If this version already has participant responses, the backend will
                  automatically create a new version when you save so previous submissions remain
                  intact.
                </span>
              </div>
            )}

            <form onSubmit={handleBuilderSubmit} noValidate style={{ display: 'grid', gap: 16 }}>
              <div style={{ display: 'grid', gap: 12 }}>
                <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
                  <span>Form Title *</span>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={200}
                    value={formTitle}
                    onChange={(e) => {
                      setFormTitle(e.target.value);
                      setPendingUpdatePayload(null);
                    }}
                    placeholder="e.g. Participant Registration Details"
                    style={INPUT_STYLE}
                  />
                </label>

                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={formIsActive}
                    onChange={(e) => {
                      setFormIsActive(e.target.checked);
                      setPendingUpdatePayload(null);
                    }}
                    style={{ width: 16, height: 16, accentColor: '#304ffe' }}
                  />
                  <span>Set as active form for this event</span>
                </label>
              </div>

              <div style={{ display: 'grid', gap: 12 }}>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <h3 className="title" style={{ fontSize: 20 }}>
                    Fields ({fieldDrafts.length})
                  </h3>
                  <button
                    type="button"
                    onClick={addFieldDraft}
                    disabled={Boolean(busyKey)}
                    className="account-action-btn"
                  >
                    <Plus size={14} /> Add Field
                  </button>
                </div>

                {fieldDrafts.length === 0 ? (
                  <p style={{ fontSize: 13, opacity: 0.78 }}>
                    No fields added yet. Click &ldquo;Add Field&rdquo; to start building your form.
                  </p>
                ) : (
                  fieldDrafts.map((field, idx) => {
                    const needsOptions =
                      field.field_type === 'DROPDOWN' || field.field_type === 'MULTIPLE_CHOICE';
                    return (
                      <div
                        key={field.key}
                        style={{
                          padding: 14,
                          borderRadius: 10,
                          border: '1px solid var(--c9)',
                          backgroundColor: '#f8f9ff',
                          display: 'grid',
                          gap: 10,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                          }}
                        >
                          <span className="account-badge">Field #{idx + 1}</span>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            <button
                              type="button"
                              onClick={() => moveField(idx, -1)}
                              disabled={idx === 0 || Boolean(busyKey)}
                              className="account-action-btn"
                              style={{ padding: '5px 8px', fontSize: 11 }}
                              aria-label={`Move field ${idx + 1} up`}
                            >
                              <ArrowUp size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveField(idx, 1)}
                              disabled={idx === fieldDrafts.length - 1 || Boolean(busyKey)}
                              className="account-action-btn"
                              style={{ padding: '5px 8px', fontSize: 11 }}
                              aria-label={`Move field ${idx + 1} down`}
                            >
                              <ArrowDown size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeFieldDraft(idx)}
                              disabled={Boolean(busyKey)}
                              className="account-action-btn"
                              style={{
                                padding: '5px 8px',
                                fontSize: 11,
                                borderColor: '#9c231b',
                                color: '#9c231b',
                              }}
                              aria-label={`Remove field ${idx + 1}`}
                            >
                              <Trash2 size={12} /> Remove
                            </button>
                          </div>
                        </div>

                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                            gap: 10,
                          }}
                        >
                          <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                            <span>Label *</span>
                            <input
                              type="text"
                              value={field.label}
                              onChange={(e) => updateFieldDraft(idx, { label: e.target.value })}
                              placeholder="e.g. T-Shirt Size"
                              style={INPUT_STYLE}
                            />
                          </label>

                          <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                            <span>Field Type</span>
                            <select
                              value={field.field_type}
                              onChange={(e) =>
                                updateFieldDraft(idx, { field_type: e.target.value })
                              }
                              style={INPUT_STYLE}
                            >
                              {FORM_FIELD_TYPES.map((type) => (
                                <option key={type} value={type}>
                                  {type}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
                          <label
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(field.is_required)}
                              onChange={(e) =>
                                updateFieldDraft(idx, { is_required: e.target.checked })
                              }
                              style={{ width: 15, height: 15, accentColor: '#304ffe' }}
                            />
                            <span>Required field</span>
                          </label>

                          {field.field_type === 'TEXT' && (
                            <label
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(field.multiline)}
                                onChange={(e) =>
                                  updateFieldDraft(idx, { multiline: e.target.checked })
                                }
                                style={{ width: 15, height: 15, accentColor: '#304ffe' }}
                              />
                              <span>Multiline textarea</span>
                            </label>
                          )}
                        </div>

                        {field.field_type === 'TEXT' && (
                          <div
                            style={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                              gap: 10,
                            }}
                          >
                            <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 600 }}>
                              <span>Min Length (optional)</span>
                              <input
                                type="number"
                                min={0}
                                step={1}
                                value={field.min_length}
                                onChange={(e) =>
                                  updateFieldDraft(idx, { min_length: e.target.value })
                                }
                                style={INPUT_STYLE}
                              />
                            </label>
                            <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 600 }}>
                              <span>Max Length (optional)</span>
                              <input
                                type="number"
                                min={0}
                                step={1}
                                value={field.max_length}
                                onChange={(e) =>
                                  updateFieldDraft(idx, { max_length: e.target.value })
                                }
                                style={INPUT_STYLE}
                              />
                            </label>
                          </div>
                        )}

                        {field.field_type === 'NUMBER' && (
                          <div
                            style={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                              gap: 10,
                            }}
                          >
                            <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 600 }}>
                              <span>Min Value (optional)</span>
                              <input
                                type="number"
                                step="any"
                                value={field.min_value}
                                onChange={(e) =>
                                  updateFieldDraft(idx, { min_value: e.target.value })
                                }
                                style={INPUT_STYLE}
                              />
                            </label>
                            <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 600 }}>
                              <span>Max Value (optional)</span>
                              <input
                                type="number"
                                step="any"
                                value={field.max_value}
                                onChange={(e) =>
                                  updateFieldDraft(idx, { max_value: e.target.value })
                                }
                                style={INPUT_STYLE}
                              />
                            </label>
                          </div>
                        )}

                        {needsOptions && (
                          <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700 }}>
                            <span>Options (one unique option per line) *</span>
                            <textarea
                              rows={3}
                              value={field.optionsText}
                              onChange={(e) =>
                                updateFieldDraft(idx, { optionsText: e.target.value })
                              }
                              placeholder={'Option A\nOption B\nOption C'}
                              style={{ ...INPUT_STYLE, resize: 'vertical' }}
                            />
                          </label>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {validationErrors.length > 0 && (
                <div
                  role="alert"
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    backgroundColor: '#fdecea',
                    border: '1px solid #f2b8b5',
                    color: '#9c231b',
                    fontSize: 13,
                    display: 'grid',
                    gap: 4,
                  }}
                >
                  <strong>Please fix the following before saving:</strong>
                  <ul style={{ paddingLeft: 18, listStyle: 'disc' }}>
                    {validationErrors.map((msg) => (
                      <li key={msg}>{msg}</li>
                    ))}
                  </ul>
                </div>
              )}

              {pendingUpdatePayload ? (
                <div
                  role="alertdialog"
                  aria-label="Confirm versioned form update"
                  style={{
                    padding: 14,
                    borderRadius: 10,
                    backgroundColor: '#fff7d6',
                    border: '1px solid #e6c656',
                    color: '#735100',
                    display: 'grid',
                    gap: 10,
                    fontSize: 13,
                  }}
                >
                  <div style={{ fontWeight: 700 }}>
                    Confirm Update to Version v{editingForm?.version_number}
                  </div>
                  <p style={{ lineHeight: 1.45 }}>
                    The backend may create a new form version if responses already exist for this
                    event, preserving all previous submissions. Proceed with saving?
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    <button
                      type="button"
                      disabled={Boolean(busyKey)}
                      onClick={() => executeSave(pendingUpdatePayload)}
                      className="button button__main"
                      style={{ height: 42, padding: '0 18px' }}
                    >
                      <span className="button-text" style={{ fontSize: 13 }}>
                        {busyKey ? 'Saving...' : 'Confirm & Save'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyKey)}
                      onClick={() => setPendingUpdatePayload(null)}
                      className="account-action-btn"
                    >
                      Go Back
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <button
                    type="submit"
                    disabled={Boolean(busyKey)}
                    className="button button__main"
                    style={{ height: 44, padding: '0 22px' }}
                  >
                    <span
                      className="button-text"
                      style={{ fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 8 }}
                    >
                      <Save size={14} />
                      <span>
                        {busyKey
                          ? 'Saving...'
                          : editingForm
                            ? 'Save Changes'
                            : 'Create Form'}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={closeEditor}
                    disabled={Boolean(busyKey)}
                    className="account-action-btn"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </form>
          </section>
        )}

        <section style={{ display: 'grid', gap: 14 }} aria-label="Form Versions">
          <h2 className="title" style={{ fontSize: 28 }}>
            Form Versions ({forms.length})
          </h2>

          {loadingForms ? (
            <div className="account-panel">
              <p style={{ opacity: 0.78 }}>Loading form versions...</p>
            </div>
          ) : !selectedEventId ? (
            <div className="account-panel">
              <p style={{ opacity: 0.78 }}>Select an authorized event to manage its forms.</p>
            </div>
          ) : forms.length === 0 ? (
            <div className="account-panel">
              <p style={{ fontSize: 14, opacity: 0.82 }}>
                No registration forms have been created for this event yet. Click{' '}
                <strong>New Form Version</strong> above to create one.
              </p>
            </div>
          ) : (
            forms.map((form) => {
              const sortedFields = sortFormFields(form.fields);
              const isBusyThis =
                busyKey === `activate-${form.id}` || busyKey === `deactivate-${form.id}`;

              return (
                <article key={form.id} className="account-panel">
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
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                        <h3 className="title" style={{ fontSize: 26 }}>
                          {form.title}
                        </h3>
                        <span className="account-badge">v{form.version_number}</span>
                        <span
                          className="account-badge"
                          style={
                            form.is_active
                              ? { backgroundColor: '#e6f6ec', color: '#135c31' }
                              : { backgroundColor: '#f1f3f5', color: '#495057' }
                          }
                        >
                          {form.is_active ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <CheckCircle2 size={12} /> ACTIVE
                            </span>
                          ) : (
                            'INACTIVE'
                          )}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, opacity: 0.75, marginTop: 4 }}>
                        {sortedFields.length} field{sortedFields.length === 1 ? '' : 's'} · Created{' '}
                        {form.created_at ? new Date(form.created_at).toLocaleString() : 'N/A'}
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() =>
                          onNavigateHash?.(
                            `#form-responses?event=${encodeURIComponent(selectedEventId)}&form=${encodeURIComponent(form.id)}`
                          )
                        }
                        className="account-action-btn"
                      >
                        <ClipboardList size={14} /> Responses
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => openEditEditor(form)}
                        className="account-action-btn"
                      >
                        <Edit3 size={14} /> Edit
                      </button>

                      {form.is_active ? (
                        <button
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={() => handleToggleActivation(form, false)}
                          className="account-action-btn"
                        >
                          <PowerOff size={14} />
                          <span>{isBusyThis ? 'Deactivating...' : 'Deactivate'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(busyKey)}
                          onClick={() => handleToggleActivation(form, true)}
                          className="account-action-btn"
                          style={{ borderColor: '#135c31', color: '#135c31' }}
                        >
                          <Power size={14} />
                          <span>{isBusyThis ? 'Activating...' : 'Activate'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {sortedFields.length > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 8,
                        paddingTop: 8,
                        borderTop: '1px solid rgba(16, 22, 79, 0.08)',
                      }}
                    >
                      {sortedFields.map((field) => (
                        <span
                          key={field.id}
                          style={{
                            padding: '5px 10px',
                            borderRadius: 999,
                            backgroundColor: '#f6f8ff',
                            border: '1px solid var(--c9)',
                            fontSize: 12,
                          }}
                        >
                          <strong>{field.label}</strong> · {field.field_type}
                          {field.is_required ? ' *' : ''}
                        </span>
                      ))}
                    </div>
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
