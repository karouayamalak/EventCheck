import React, { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardList, Info, RefreshCw } from 'lucide-react';
import { getActiveEventForm, submitEventFormResponse } from '../api/forms';
import { useAuth } from '../context/AuthContext';
import { mapFormSubmitError } from '../context/formHelpers';
import { DynamicFormRenderer } from './DynamicFormRenderer';

export function EventRegistrationFormPanel({
  eventId,
  eventTitle = 'this event',
  ticketId = null,
  teamApplicationId = null,
  compact = false,
  showEmptyState = false,
  onSubmitted,
  onUnauthorized,
}) {
  const { token } = useAuth();
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [status, setStatus] = useState('idle'); // 'idle' | 'submitted' | 'already_submitted'
  const [retryCount, setRetryCount] = useState(0);

  const hasValidTarget = Boolean(ticketId) !== Boolean(teamApplicationId);

  useEffect(() => {
    let cancelled = false;
    if (!eventId || !hasValidTarget) {
      setForm(null);
      setNotFound(false);
      setLoadError(null);
      return undefined;
    }

    setLoading(true);
    setLoadError(null);
    setNotFound(false);
    setSubmitError(null);
    setStatus('idle');

    getActiveEventForm(eventId, { token })
      .then((data) => {
        if (cancelled) return;
        setForm(data || null);
        setNotFound(!data);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err?.status === 404) {
          setForm(null);
          setNotFound(true);
          return;
        }
        if (err?.isUnauthorized || err?.status === 401) {
          onUnauthorized?.();
          return;
        }
        setLoadError(err?.message || 'Unable to load the registration form.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [eventId, ticketId, teamApplicationId, token, hasValidTarget, retryCount, onUnauthorized]);

  if (!hasValidTarget) {
    return null;
  }

  if (loading) {
    return (
      <div
        style={{
          marginTop: compact ? 8 : 12,
          padding: compact ? 10 : 14,
          borderRadius: 10,
          backgroundColor: '#f6f8ff',
          border: '1px solid var(--c9, rgba(16, 22, 79, 0.16))',
          fontSize: 12,
          color: '#10164f',
        }}
      >
        Checking for additional registration form...
      </div>
    );
  }

  if (notFound) {
    if (!showEmptyState) return null;
    return (
      <div
        style={{
          marginTop: compact ? 8 : 12,
          padding: compact ? 10 : 12,
          borderRadius: 10,
          backgroundColor: '#f6f8ff',
          border: '1px solid var(--c9, rgba(16, 22, 79, 0.16))',
          fontSize: 12,
          color: '#10164f',
        }}
      >
        No additional registration form is required for {eventTitle}.
      </div>
    );
  }

  if (loadError) {
    return (
      <div
        role="alert"
        style={{
          marginTop: compact ? 8 : 12,
          padding: compact ? 10 : 12,
          borderRadius: 10,
          backgroundColor: '#fdecea',
          color: '#9c231b',
          fontSize: 12,
          display: 'grid',
          gap: 8,
        }}
      >
        <span>{loadError}</span>
        <div>
          <button
            type="button"
            onClick={() => setRetryCount((c) => c + 1)}
            className="account-action-btn"
            style={{ padding: '6px 10px', fontSize: 11, borderColor: '#9c231b', color: '#9c231b' }}
          >
            <RefreshCw size={12} /> Retry
          </button>
        </div>
      </div>
    );
  }

  if (!form) {
    return null;
  }

  const handleSubmit = async (answers) => {
    if (submitting || !token) return;
    setSubmitting(true);
    setSubmitError(null);

    const payload = {
      answers,
      ...(ticketId ? { ticket_id: ticketId } : { team_application_id: teamApplicationId }),
    };

    try {
      const response = await submitEventFormResponse(token, eventId, payload);
      setStatus('submitted');
      onSubmitted?.(response);
    } catch (err) {
      const normalized = mapFormSubmitError(err);
      if (normalized.isUnauthorized) {
        onUnauthorized?.();
        return;
      }
      if (normalized.isAlreadySubmitted) {
        setStatus('already_submitted');
        return;
      }
      setSubmitError(normalized.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label={`Registration form: ${form.title}`}
      style={{
        marginTop: compact ? 8 : 12,
        padding: compact ? 12 : 16,
        borderRadius: 10,
        backgroundColor: '#f6f8ff',
        border: '1px solid var(--c9, rgba(16, 22, 79, 0.2))',
        color: '#10164f',
        display: 'grid',
        gap: 12,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <ClipboardList size={16} color="#304ffe" />
        <strong style={{ fontSize: 13 }}>{form.title}</strong>
        <span
          className="account-badge"
          style={{ fontSize: 10, padding: '2px 7px', backgroundColor: '#eaedff' }}
        >
          v{form.version_number}
        </span>
      </div>

      {status === 'submitted' ? (
        <div
          role="status"
          style={{
            padding: 12,
            borderRadius: 8,
            backgroundColor: '#e6f6ec',
            border: '1px solid #86cfa2',
            color: '#135c31',
            fontSize: 13,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontWeight: 600,
          }}
        >
          <CheckCircle2 size={16} />
          <span>Your registration form response has been submitted and confirmed.</span>
        </div>
      ) : status === 'already_submitted' ? (
        <div
          role="status"
          style={{
            padding: 12,
            borderRadius: 8,
            backgroundColor: '#eaedff',
            border: '1px solid rgba(48, 79, 254, 0.3)',
            color: '#10164f',
            fontSize: 13,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontWeight: 600,
          }}
        >
          <Info size={16} color="#304ffe" />
          <span>A form response has already been submitted for this registration.</span>
        </div>
      ) : (
        <>
          <div style={{ fontSize: 12, opacity: 0.78, lineHeight: 1.45 }}>
            Complete these event-specific questions for {eventTitle}. If you already submitted
            this form before refreshing the page, submitting again will be safely declined by the
            server.
          </div>
          <DynamicFormRenderer
            form={form}
            onSubmit={handleSubmit}
            submitting={submitting}
            submitError={submitError}
            fieldIdPrefix={`evt-${eventId}-${ticketId || teamApplicationId}`}
          />
        </>
      )}
    </section>
  );
}
