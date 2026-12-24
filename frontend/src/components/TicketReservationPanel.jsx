import React, { useEffect, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Lock, Ticket, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTickets } from '../context/TicketsContext';
import { TicketQrCode } from './TicketQrCode';
import { EventRegistrationFormPanel } from './EventRegistrationFormPanel';

export function TicketReservationPanel({
  event,
  returnHash = '#section-schedule',
  onOpenLogin,
  onOpenPasses,
  onOpenTeams,
}) {
  const { isAuthenticated, logout } = useAuth();
  const { reserve, getActiveTicketForEvent } = useTickets();

  const activeCategories = (event?.categories || []).filter((c) => c.is_active);
  const [selectedCategoryId, setSelectedCategoryId] = useState(
    () => activeCategories[0]?.id || ''
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [justReserved, setJustReserved] = useState(null);

  useEffect(() => {
    setError(null);
    setJustReserved(null);
    setSelectedCategoryId(activeCategories[0]?.id || '');
  }, [event?.id]);

  if (!event || !event.isLiveApi) {
    return null;
  }

  const isTeamEvent =
    event.mode === 'TEAM' ||
    event.registrationType === 'TEAM' ||
    event.registration_type === 'TEAM' ||
    event.tier === 'hackathon';

  if (isTeamEvent) {
    const handleOpenTeams = () => {
      const targetHash = `#teams?event=${encodeURIComponent(event.id)}`;
      if (onOpenTeams) {
        onOpenTeams(event.id);
      } else {
        window.location.hash = targetHash;
      }
    };

    return (
      <div
        style={{
          marginTop: 16,
          padding: 14,
          borderRadius: 10,
          backgroundColor: 'rgba(48, 79, 254, 0.16)',
          borderLeft: '3px solid #304ffe',
          fontSize: 13,
          lineHeight: 1.5,
          display: 'grid',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
          <Users size={16} /> Team Registration Event
        </div>
        <div>
          Hackathon participants register as teams. Pending applications consume{' '}
          <strong>0 seats</strong> and QR tickets are issued individually only after club review
          and acceptance.
        </div>
        <div>
          <button
            type="button"
            onClick={handleOpenTeams}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: '10px 14px',
              borderRadius: 8,
              backgroundColor: '#304ffe',
              color: '#ffffff',
              fontWeight: 800,
              fontSize: 12,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            <span>Open Team Workspace</span>
            <ArrowUpRight size={14} />
          </button>
        </div>

        {displayTicket.status === 'VALID' && displayTicket.id && (
          <EventRegistrationFormPanel
            eventId={event.id}
            eventTitle={event.title}
            ticketId={displayTicket.id}
            compact
            onUnauthorized={logout}
          />
        )}
      </div>
    );
  }

  const existingTicket = isAuthenticated ? getActiveTicketForEvent(event.id) : null;
  const displayTicket = justReserved || existingTicket;

  if (!isAuthenticated) {
    return (
      <div
        style={{
          marginTop: 16,
          padding: 14,
          borderRadius: 10,
          backgroundColor: 'rgba(255, 255, 255, 0.94)',
          color: '#10164f',
          display: 'grid',
          gap: 10,
        }}
      >
        <div style={{ fontSize: 13, fontWeight: 700 }}>
          Sign in to reserve your free personal QR ticket for this event.
        </div>
        <button
          type="button"
          onClick={() => onOpenLogin?.(returnHash)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            padding: '11px 14px',
            borderRadius: 8,
            backgroundColor: '#304ffe',
            color: '#ffffff',
            fontWeight: 800,
            fontSize: 12,
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
          }}
        >
          <Lock size={14} /> Sign In to Reserve Pass
        </button>
      </div>
    );
  }

  if (displayTicket) {
    return (
      <div
        style={{
          marginTop: 16,
          padding: 16,
          borderRadius: 12,
          backgroundColor: '#ffffff',
          color: '#10164f',
          display: 'grid',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 13 }}>
          <CheckCircle2 size={17} color="#135c31" />
          <span>
            {displayTicket.status === 'USED' ? 'Checked In Pass' : 'Confirmed Digital QR Pass'}
          </span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16 }}>
          <TicketQrCode
            qrToken={displayTicket.qr_token}
            size={128}
            label={`QR pass for ${event.title}`}
          />
          <div style={{ display: 'grid', gap: 4, fontSize: 12 }}>
            <div>
              Category: <strong>{displayTicket.category?.name || 'Standard'}</strong>
            </div>
            <div>
              Status: <strong>{displayTicket.status}</strong>
            </div>
            <button
              type="button"
              onClick={() => onOpenPasses?.()}
              style={{
                marginTop: 6,
                padding: '8px 12px',
                borderRadius: 8,
                backgroundColor: '#10164f',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: 11,
                textTransform: 'uppercase',
                justifySelf: 'start',
              }}
            >
              Open My Passes
            </button>
          </div>
        </div>

        {displayTicket.status === 'VALID' && displayTicket.id && (
          <EventRegistrationFormPanel
            eventId={event.id}
            eventTitle={event.title}
            ticketId={displayTicket.id}
            compact
            onUnauthorized={logout}
          />
        )}
      </div>
    );
  }

  const handleReserve = async (e) => {
    e.preventDefault();
    if (!selectedCategoryId || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const created = await reserve(event.id, selectedCategoryId);
      setJustReserved(created);
    } catch (err) {
      setError(err?.message || 'Unable to reserve a ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleReserve}
      style={{
        marginTop: 16,
        padding: 16,
        borderRadius: 12,
        backgroundColor: '#ffffff',
        color: '#10164f',
        display: 'grid',
        gap: 12,
      }}
    >
      <div style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        Reserve Free Individual Pass
      </div>

      {activeCategories.length === 0 ? (
        <div style={{ fontSize: 13, color: '#9c231b', fontWeight: 600 }}>
          No active ticket categories are configured for this event.
        </div>
      ) : (
        <>
          <label style={{ display: 'grid', gap: 6, fontSize: 12, fontWeight: 700 }}>
            <span>Ticket Category</span>
            <select
              value={selectedCategoryId}
              onChange={(e) => setSelectedCategoryId(e.target.value)}
              disabled={submitting}
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                border: '1px solid rgba(16, 22, 79, 0.25)',
                backgroundColor: '#f6f8ff',
                color: '#10164f',
                fontFamily: 'inherit',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              {activeCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                  {cat.quota != null ? ` (Quota: ${cat.reserved_count}/${cat.quota})` : ' (Open)'}
                </option>
              ))}
            </select>
          </label>

          {error && (
            <div
              role="alert"
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                backgroundColor: '#fdecea',
                color: '#9c231b',
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !selectedCategoryId}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              padding: '12px 14px',
              borderRadius: 8,
              backgroundColor: '#304ffe',
              color: '#ffffff',
              fontWeight: 800,
              fontSize: 12,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              opacity: submitting ? 0.7 : 1,
            }}
          >
            <Ticket size={15} />
            <span>{submitting ? 'Reserving Pass...' : 'Confirm Free Reservation'}</span>
          </button>
        </>
      )}
    </form>
  );
}
