import React, { useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  ClipboardList,
  MapPin,
  RefreshCw,
  Ticket,
  XCircle,
} from 'lucide-react';
import { canCancelTicket } from '../api/tickets';
import { formatEventDate, formatEventTimeRange } from '../api/public';
import { useAuth } from '../context/AuthContext';
import { useTickets } from '../context/TicketsContext';
import { EventCheckLogo, EventCheckSymbol } from './EventCheckBrand';
import { EventRegistrationFormPanel } from './EventRegistrationFormPanel';
import { ScrlText } from './ScrlText';
import { TicketQrCode } from './TicketQrCode';

const STATUS_LABELS = {
  VALID: { label: 'VALID', bg: '#eaedff', color: '#10164f' },
  USED: { label: 'USED (CHECKED IN)', bg: '#e6f6ec', color: '#135c31' },
  CANCELLED: { label: 'CANCELLED', bg: '#fdecea', color: '#9c231b' },
  EXPIRED: { label: 'EXPIRED', bg: '#f1f3f5', color: '#495057' },
};

export function MyPassesPage({ onBackHome, onOpenSchedule }) {
  const { logout } = useAuth();
  const { tickets, loading, error, reloadTickets, cancel } = useTickets();
  const [confirmingId, setConfirmingId] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);
  const [expandedFormTicketId, setExpandedFormTicketId] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [actionNotice, setActionNotice] = useState(null);

  const handleConfirmCancel = async (ticketId) => {
    setActionError(null);
    setActionNotice(null);
    setCancellingId(ticketId);
    try {
      await cancel(ticketId);
      setConfirmingId(null);
      setActionNotice('Your ticket reservation has been cancelled.');
    } catch (err) {
      setActionError(err?.message || 'Unable to cancel this ticket.');
    } finally {
      setCancellingId(null);
    }
  };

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
            onClick={reloadTickets}
            disabled={loading}
            className="account-action-btn"
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </header>

      <main className="account-container">
        <section style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <EventCheckSymbol size={28} arcColor="#10164f" barColor="#304ffe" />
            <span className="account-badge account-badge--primary">
              Digital QR Passes ({tickets.length})
            </span>
          </div>
          <h1 className="title" style={{ fontSize: 'clamp(40px, 5vw, 72px)' }}>
            MY PASSES
          </h1>
          <p style={{ fontSize: 15, opacity: 0.82, maxWidth: 640 }}>
            Every pass below renders the cryptographic QR token issued by EventCheck. Present your
            QR code at event entry for single-use verification.
          </p>
        </section>

        {actionNotice && (
          <div className="auth-banner auth-banner--success" role="status">
            {actionNotice}
          </div>
        )}

        {(error || actionError) && (
          <div className="auth-banner auth-banner--error" role="alert">
            {actionError || error}
          </div>
        )}

        {loading && tickets.length === 0 ? (
          <div className="account-panel">
            <p style={{ opacity: 0.8 }}>Loading your ticket reservations...</p>
          </div>
        ) : tickets.length === 0 ? (
          <div className="account-panel account-panel--accent">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Ticket size={20} color="#304ffe" />
              <h2 className="title" style={{ fontSize: 26 }}>
                No Passes Yet
              </h2>
            </div>
            <p style={{ fontSize: 14, lineHeight: 1.5, opacity: 0.88 }}>
              You have not reserved any tickets yet. Browse published campus events to reserve a
              free pass.
            </p>
            <div>
              <button type="button" onClick={onOpenSchedule} className="account-action-btn">
                Browse Upcoming Events
              </button>
            </div>
          </div>
        ) : (
          <section className="account-grid" aria-label="My Ticket Passes">
            {tickets.map((ticket) => {
              const badge = STATUS_LABELS[ticket.status] || STATUS_LABELS.VALID;
              const cancellable = canCancelTicket(ticket);
              const isConfirming = confirmingId === ticket.id;
              const isCancelling = cancellingId === ticket.id;
              const eventTitle = ticket.event?.title || 'Event Pass';
              const eventVenue = ticket.event?.venue_name || 'ESTIN Campus';
              const eventDate = ticket.event?.starts_at
                ? `${formatEventDate(ticket.event.starts_at)} · ${formatEventTimeRange(
                    ticket.event.starts_at,
                    ticket.event.ends_at
                  )}`
                : null;

              return (
                <article key={ticket.id} className="account-panel">
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <span
                      className="account-badge"
                      style={{ backgroundColor: badge.bg, color: badge.color }}
                    >
                      {badge.label}
                    </span>
                    {ticket.category?.name && (
                      <span className="account-badge">{ticket.category.name}</span>
                    )}
                  </div>

                  <h2 className="title" style={{ fontSize: 28, lineHeight: 1 }}>
                    {eventTitle}
                  </h2>

                  <div style={{ display: 'grid', gap: 6, fontSize: 13, opacity: 0.84 }}>
                    {eventDate && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Calendar size={14} /> {eventDate}
                      </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <MapPin size={14} /> {eventVenue}
                    </div>
                    <div>Reserved: {formatEventDate(ticket.reserved_at)}</div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'center',
                      padding: '12px 0',
                    }}
                  >
                    <TicketQrCode
                      qrToken={ticket.qr_token}
                      size={164}
                      label={`QR pass for ${eventTitle}`}
                    />
                  </div>

                  {ticket.status === 'VALID' && (ticket.event?.id || ticket.event_id) && (
                    <div style={{ display: 'grid', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedFormTicketId((prev) =>
                            prev === ticket.id ? null : ticket.id
                          )
                        }
                        className="account-action-btn"
                      >
                        <ClipboardList size={14} />
                        <span>
                          {expandedFormTicketId === ticket.id
                            ? 'Hide Registration Form'
                            : 'Registration Form'}
                        </span>
                      </button>

                      {expandedFormTicketId === ticket.id && (
                        <EventRegistrationFormPanel
                          eventId={ticket.event?.id || ticket.event_id}
                          eventTitle={eventTitle}
                          ticketId={ticket.id}
                          compact
                          showEmptyState
                          onUnauthorized={logout}
                        />
                      )}
                    </div>
                  )}

                  {cancellable && (
                    <div style={{ display: 'grid', gap: 10 }}>
                      {isConfirming ? (
                        <div
                          style={{
                            padding: 12,
                            borderRadius: 10,
                            backgroundColor: '#fdecea',
                            color: '#9c231b',
                            display: 'grid',
                            gap: 10,
                            fontSize: 13,
                          }}
                        >
                          <div style={{ fontWeight: 700 }}>
                            Cancel this ticket? Your seat will be released immediately.
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                            <button
                              type="button"
                              disabled={isCancelling}
                              onClick={() => handleConfirmCancel(ticket.id)}
                              className="account-action-btn"
                              style={{ borderColor: '#9c231b', color: '#9c231b' }}
                            >
                              {isCancelling ? 'Cancelling...' : 'Confirm Cancellation'}
                            </button>
                            <button
                              type="button"
                              disabled={isCancelling}
                              onClick={() => setConfirmingId(null)}
                              className="account-action-btn"
                            >
                              Keep Ticket
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setActionError(null);
                            setConfirmingId(ticket.id);
                          }}
                          className="account-action-btn"
                        >
                          <XCircle size={14} /> Cancel Reservation
                        </button>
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
