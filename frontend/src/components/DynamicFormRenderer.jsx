import React, { useEffect, useMemo, useState } from 'react';
import { Send } from 'lucide-react';
import {
  buildFormAnswersPayload,
  getInitialFormValues,
  sortFormFields,
} from '../context/formHelpers';

const INPUT_STYLE = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: 8,
  border: '1px solid var(--c9, rgba(16, 22, 79, 0.22))',
  backgroundColor: '#ffffff',
  color: 'var(--c1, #10164f)',
  fontFamily: 'inherit',
  fontSize: 13,
};

function getFieldHint(field) {
  const rules = field?.validation_rules_json || {};
  const parts = [];

  if (field?.field_type === 'TEXT') {
    if (rules.min_length != null && rules.max_length != null) {
      parts.push(`${rules.min_length}–${rules.max_length} characters`);
    } else if (rules.min_length != null) {
      parts.push(`At least ${rules.min_length} characters`);
    } else if (rules.max_length != null) {
      parts.push(`Up to ${rules.max_length} characters`);
    }
  }

  if (field?.field_type === 'NUMBER') {
    const minVal = rules.min_value ?? rules.min;
    const maxVal = rules.max_value ?? rules.max;
    if (minVal != null && maxVal != null) {
      parts.push(`Between ${minVal} and ${maxVal}`);
    } else if (minVal != null) {
      parts.push(`Minimum ${minVal}`);
    } else if (maxVal != null) {
      parts.push(`Maximum ${maxVal}`);
    }
  }

  if (field?.field_type === 'DATE') {
    parts.push('Format: YYYY-MM-DD');
  }

  if (field?.field_type === 'MULTIPLE_CHOICE' && field?.is_required) {
    parts.push('Select at least one option');
  }

  return parts.join(' · ');
}

export function DynamicFormRenderer({
  form,
  onSubmit,
  submitting = false,
  disabled = false,
  submitError = null,
  submitLabel = 'Submit Registration Form',
  fieldIdPrefix = 'dyn-form',
}) {
  const orderedFields = useMemo(() => sortFormFields(form?.fields), [form?.fields]);
  const [values, setValues] = useState(() => getInitialFormValues(orderedFields));
  const [fieldErrors, setFieldErrors] = useState({});
  const [localError, setLocalError] = useState(null);

  useEffect(() => {
    setValues(getInitialFormValues(orderedFields));
    setFieldErrors({});
    setLocalError(null);
  }, [form?.id, orderedFields]);

  const isLocked = submitting || disabled;

  const setFieldValue = (fieldId, nextValue) => {
    setValues((prev) => ({ ...prev, [fieldId]: nextValue }));
    setFieldErrors((prev) => {
      if (!prev[fieldId]) return prev;
      const copy = { ...prev };
      delete copy[fieldId];
      return copy;
    });
    if (localError) {
      setLocalError(null);
    }
  };

  const toggleMultipleChoice = (fieldId, option) => {
    const current = Array.isArray(values[fieldId]) ? values[fieldId] : [];
    const exists = current.includes(option);
    const next = exists ? current.filter((item) => item !== option) : [...current, option];
    setFieldValue(fieldId, next);
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (isLocked || !onSubmit) return;

    const validation = buildFormAnswersPayload(orderedFields, values);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      setLocalError('Please fix the highlighted fields before submitting.');
      return;
    }

    setFieldErrors({});
    setLocalError(null);
    await onSubmit(validation.answers, values);
  };

  const bannerError = submitError || localError;

  return (
    <form
      noValidate
      onSubmit={handleFormSubmit}
      aria-label={form?.title || 'Event registration form'}
      style={{ display: 'grid', gap: 14 }}
    >
      {orderedFields.map((field) => {
        const inputId = `${fieldIdPrefix}-${field.id}`;
        const hintId = `${inputId}-hint`;
        const errorId = `${inputId}-error`;
        const rules = field.validation_rules_json || {};
        const options = Array.isArray(field.options_json) ? field.options_json : [];
        const hint = getFieldHint(field);
        const errorMsg = fieldErrors[field.id] || null;
        const describedBy = [hint ? hintId : null, errorMsg ? errorId : null]
          .filter(Boolean)
          .join(' ') || undefined;
        const currentValue = values[field.id];
        const borderStyle = errorMsg ? { borderColor: '#9c231b' } : {};

        return (
          <div key={field.id} className="auth-field" style={{ gap: 6 }}>
            {field.field_type === 'CHECKBOX' ? (
              <label
                htmlFor={inputId}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  fontSize: 13,
                  fontWeight: 600,
                  color: 'var(--c1, #10164f)',
                  cursor: isLocked ? 'not-allowed' : 'pointer',
                }}
              >
                <input
                  id={inputId}
                  type="checkbox"
                  checked={Boolean(currentValue)}
                  disabled={isLocked}
                  aria-required={field.is_required || undefined}
                  aria-invalid={Boolean(errorMsg) || undefined}
                  aria-describedby={describedBy}
                  onChange={(e) => setFieldValue(field.id, e.target.checked)}
                  style={{ marginTop: 2, width: 16, height: 16, accentColor: '#304ffe' }}
                />
                <span>
                  {field.label}
                  {field.is_required && (
                    <span style={{ color: '#9c231b', marginLeft: 4 }} aria-label="required">
                      *
                    </span>
                  )}
                </span>
              </label>
            ) : field.field_type === 'MULTIPLE_CHOICE' ? (
              <fieldset
                aria-required={field.is_required || undefined}
                aria-invalid={Boolean(errorMsg) || undefined}
                aria-describedby={describedBy}
                disabled={isLocked}
                style={{
                  border: errorMsg
                    ? '1px solid #9c231b'
                    : '1px solid var(--c9, rgba(16, 22, 79, 0.18))',
                  borderRadius: 8,
                  padding: '10px 12px',
                  display: 'grid',
                  gap: 8,
                }}
              >
                <legend
                  className="auth-label"
                  style={{ padding: '0 4px', fontSize: 12, fontWeight: 700 }}
                >
                  {field.label}
                  {field.is_required && (
                    <span style={{ color: '#9c231b', marginLeft: 4 }} aria-label="required">
                      *
                    </span>
                  )}
                </legend>
                {options.map((option, idx) => {
                  const optId = `${inputId}-opt-${idx}`;
                  const checked = Array.isArray(currentValue) && currentValue.includes(option);
                  return (
                    <label
                      key={option}
                      htmlFor={optId}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 13,
                        cursor: isLocked ? 'not-allowed' : 'pointer',
                      }}
                    >
                      <input
                        id={optId}
                        type="checkbox"
                        checked={checked}
                        disabled={isLocked}
                        onChange={() => toggleMultipleChoice(field.id, option)}
                        style={{ width: 15, height: 15, accentColor: '#304ffe' }}
                      />
                      <span>{option}</span>
                    </label>
                  );
                })}
              </fieldset>
            ) : (
              <>
                <label
                  htmlFor={inputId}
                  className="auth-label"
                  style={{ fontSize: 12, fontWeight: 700, color: 'var(--c1, #10164f)' }}
                >
                  {field.label}
                  {field.is_required && (
                    <span style={{ color: '#9c231b', marginLeft: 4 }} aria-label="required">
                      *
                    </span>
                  )}
                </label>

                {field.field_type === 'TEXT' && rules.multiline && (
                  <textarea
                    id={inputId}
                    rows={3}
                    value={currentValue ?? ''}
                    disabled={isLocked}
                    required={field.is_required}
                    minLength={rules.min_length ?? undefined}
                    maxLength={rules.max_length ?? undefined}
                    aria-required={field.is_required || undefined}
                    aria-invalid={Boolean(errorMsg) || undefined}
                    aria-describedby={describedBy}
                    onChange={(e) => setFieldValue(field.id, e.target.value)}
                    style={{ ...INPUT_STYLE, ...borderStyle, resize: 'vertical' }}
                  />
                )}

                {field.field_type === 'TEXT' && !rules.multiline && (
                  <input
                    id={inputId}
                    type="text"
                    value={currentValue ?? ''}
                    disabled={isLocked}
                    required={field.is_required}
                    minLength={rules.min_length ?? undefined}
                    maxLength={rules.max_length ?? undefined}
                    aria-required={field.is_required || undefined}
                    aria-invalid={Boolean(errorMsg) || undefined}
                    aria-describedby={describedBy}
                    onChange={(e) => setFieldValue(field.id, e.target.value)}
                    style={{ ...INPUT_STYLE, ...borderStyle }}
                  />
                )}

                {field.field_type === 'EMAIL' && (
                  <input
                    id={inputId}
                    type="email"
                    autoComplete="email"
                    value={currentValue ?? ''}
                    disabled={isLocked}
                    required={field.is_required}
                    aria-required={field.is_required || undefined}
                    aria-invalid={Boolean(errorMsg) || undefined}
                    aria-describedby={describedBy}
                    onChange={(e) => setFieldValue(field.id, e.target.value)}
                    style={{ ...INPUT_STYLE, ...borderStyle }}
                  />
                )}

                {field.field_type === 'NUMBER' && (
                  <input
                    id={inputId}
                    type="number"
                    step="any"
                    value={currentValue ?? ''}
                    disabled={isLocked}
                    required={field.is_required}
                    min={rules.min_value ?? rules.min ?? undefined}
                    max={rules.max_value ?? rules.max ?? undefined}
                    aria-required={field.is_required || undefined}
                    aria-invalid={Boolean(errorMsg) || undefined}
                    aria-describedby={describedBy}
                    onChange={(e) => setFieldValue(field.id, e.target.value)}
                    style={{ ...INPUT_STYLE, ...borderStyle }}
                  />
                )}

                {field.field_type === 'DROPDOWN' && (
                  <select
                    id={inputId}
                    value={currentValue ?? ''}
                    disabled={isLocked}
                    required={field.is_required}
                    aria-required={field.is_required || undefined}
                    aria-invalid={Boolean(errorMsg) || undefined}
                    aria-describedby={describedBy}
                    onChange={(e) => setFieldValue(field.id, e.target.value)}
                    style={{ ...INPUT_STYLE, ...borderStyle, backgroundColor: '#f6f8ff' }}
                  >
                    <option value="">Select an option...</option>
                    {options.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                )}

                {field.field_type === 'DATE' && (
                  <input
                    id={inputId}
                    type="date"
                    value={currentValue ?? ''}
                    disabled={isLocked}
                    required={field.is_required}
                    aria-required={field.is_required || undefined}
                    aria-invalid={Boolean(errorMsg) || undefined}
                    aria-describedby={describedBy}
                    onChange={(e) => setFieldValue(field.id, e.target.value)}
                    style={{ ...INPUT_STYLE, ...borderStyle }}
                  />
                )}
              </>
            )}

            {hint && (
              <div id={hintId} style={{ fontSize: 11, color: '#495057' }}>
                {hint}
              </div>
            )}

            {errorMsg && (
              <div
                id={errorId}
                role="alert"
                style={{ fontSize: 12, color: '#9c231b', fontWeight: 600 }}
              >
                {errorMsg}
              </div>
            )}
          </div>
        );
      })}

      {bannerError && (
        <div
          role="alert"
          style={{
            padding: '10px 12px',
            borderRadius: 8,
            backgroundColor: '#fdecea',
            border: '1px solid #f2b8b5',
            color: '#9c231b',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {bannerError}
        </div>
      )}

      <div>
        <button
          type="submit"
          disabled={isLocked}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            padding: '11px 16px',
            borderRadius: 8,
            backgroundColor: '#304ffe',
            color: '#ffffff',
            fontWeight: 800,
            fontSize: 12,
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            opacity: isLocked ? 0.65 : 1,
            cursor: isLocked ? 'not-allowed' : 'pointer',
          }}
        >
          <Send size={14} />
          <span>{submitting ? 'Submitting Form...' : submitLabel}</span>
        </button>
      </div>
    </form>
  );
}
