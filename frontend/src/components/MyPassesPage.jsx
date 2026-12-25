import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardList,
  Compass,
  RefreshCw,
  ScanLine,
  Ticket,
  XCircle,
} from 'lucide-react';
import { canCancelTicket } from '../api/tickets';
import { formatEventDate } from '../api/public';
import { useAuth } from '../context/AuthContext';
import { useTickets } from '../context/TicketsContext';
import {
  buildDirectionsUrl,
  getPrimaryTicketIndex,
  getTicketStatusMeta,
} from '../context/ticketDisplayHelpers';
import { DigitalTicketCard } from './DigitalTicketCard';
import { EventRegistrationFormPanel } from './EventRegistrationFormPanel';
import { WorkspaceHeader } from './WorkspaceHeader';

export function MyPassesPage({ onBackHome, onOpenSchedule }) {
  const { user, token, logout } = useAuth();
  const { tickets, loading, error, reloadTickets, cancel } = useTickets();
  const [selectedTicketId, setSelectedTicketId] = useState(null);
  const [showAllList, setShowAllList] = useState(false);
  const [confirmingId, setConfirmingId] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);
  const [expandedFormTicketId, setExpandedFormTicketId] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [actionNotice, setActionNotice] = useState(null);
  const listSectionRef = useRef(null);

  const primaryIndex = useMemo(() => getPrimaryTicketIndex(tickets), [tickets]);

  useEffect(() => {
    if (tickets.length === 0) {
      setSelectedTicketId(null);
      return;
    }
    if (!selectedTicketId || !tickets.some((t) => t.id === selectedTicketId)) {
      setSelectedTicketId(tickets[Math.max(0, primaryIndex)]?.id || tickets[0].id);
    }
  }, [tickets, selectedTicketId, primaryIndex]);

  const activeTicket = useMemo(
    () => tickets.find((t) => t.id === selectedTicketId) || tickets[0] || null,
    [tickets, selectedTicketId]
  );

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

  const handleToggleMyTickets = () => {
    if (tickets.length <= 1) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setShowAllList((prev) => {
      const next = !prev;
      if (next) {
        window.setTimeout(() => {
          listSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 50);
      }
      return next;
    });
  };

  const validCount = useMemo(
    () => tickets.filter((t) => t && t.status === 'VALID').length,
    [tickets]
  );

  return (
    <div className="ec-ticket-shell">
      <WorkspaceHeader onBackHome={onBackHome}>
        <button
          type="button"
          onClick={reloadTickets}
          disabled={loading}
          className="account-action-btn"
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </WorkspaceHeader>

      <main className="ec-ticket-main">
        <div className="ec-ticket-topbar-row">
          <h1 className="ec-ticket-heading">Your Tickets</h1>
          <span
            className="ec-ticket-count-pill"
            aria-label={`${tickets.length} total ticket${tickets.length === 1 ? '' : 's'}, ${validCount} valid`}
          >
            {tickets.length}
          </span>
        </div>

        {actionNotice && (
          <div className="ec-banner ec-banner--success" role="status">
            {actionNotice}
          </div>
        )}

        {(error || actionError) && (
          <div className="ec-banner ec-banner--error" role="alert">
            {actionError || error}
          </div>
        )}

        {loading && tickets.length === 0 ? (
          <section className="ec-ticket-secondary-panel" role="status" aria-live="polite">
            <p style={{ fontSize: 14, opacity: 0.88 }}>Loading your ticket reservations...</p>
          </section>
        ) : !activeTicket ? (
          <section className="ec-ticket-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Ticket size={22} aria-hidden="true" />
              <h2 className="ec-ticket-card__title" style={{ fontSize: 32 }}>
                No Passes Yet
              </h2>
            </div>
            <p style={{ fontSize: 14, lineHeight: 1.55, color: 'var(--c4)' }}>
              You have not reserved any tickets yet. Browse published campus events to reserve a
              free digital QR pass.
            </p>
            <div>
              <button
                type="button"
                onClick={onOpenSchedule}
                className="ec-btn-sm"
                style={{ backgroundColor: '#ffffff', borderColor: '#ffffff', color: '#10164f' }}
              >
                Browse Upcoming Events
              </button>
            </div>
          </section>
        ) : (
          <section className="ec-ticket-stage" aria-label="Digital QR Ticket">
            {(() => {
              const cancellable = canCancelTicket(activeTicket);
              const isConfirming = confirmingId === activeTicket.id;
              const isCancelling = cancellingId === activeTicket.id;
              const eventTitle = activeTicket.event?.title || 'Event Pass';
              const eventVenue = activeTicket.event?.venue_name || '';
              const directionsUrl = buildDirectionsUrl(eventVenue);

              return (
                <>
                  <DigitalTicketCard ticket={activeTicket} user={user} token={token} />

                  <div
                    className={`ec-ticket-glass-grid ${
                      directionsUrl ? '' : 'ec-ticket-glass-grid--single'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={handleToggleMyTickets}
                      className="ec-ticket-glass-btn"
                      aria-expanded={tickets.length > 1 ? showAllList : undefined}
                    >
                      <span className="ec-ticket-glass-btn__icon" aria-hidden="true">
                        <ScanLine size={18} />
                      </span>
                      <span>
                        My Tickets{tickets.length > 1 ? ` (${tickets.length})` : ''}
                      </span>
                    </button>

                    {directionsUrl && (
                      <a
                        href={directionsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ec-ticket-glass-btn"
                      >
                        <span className="ec-ticket-glass-btn__icon" aria-hidden="true">
                          <Compass size={18} />
                        </span>
                        <span>Get Directions</span>
                      </a>
                    )}
                  </div>

                  {tickets.length > 1 && showAllList && (
                    <section
                      ref={listSectionRef}
                      className="ec-ticket-secondary-panel"
                      aria-label="All your tickets"
                    >
                      <div style={{ fontFamily: 'var(--font-tech)', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--c4)' }}>
                        Select a Ticket ({tickets.length})
                      </div>
                      <div style={{ display: 'grid', gap: 8 }}>
                        {tickets.map((t) => {
                          const meta = getTicketStatusMeta(t.status);
                          const isSelected = t.id === activeTicket.id;
                          return (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => {
                                setSelectedTicketId(t.id);
                                setConfirmingId(null);
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              className={`ec-ticket-list-item ${isSelected ? 'is-selected' : ''}`}
                              aria-pressed={isSelected}
                            >
                              <div style={{ display: 'grid', gap: 3, minWidth: 0 }}>
                                <strong style={{ fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {t.event?.title || 'Event Pass'}
                                </strong>
                                <span style={{ fontSize: 11, color: 'var(--c4)', opacity: 0.85 }}>
                                  {t.event?.starts_at ? formatEventDate(t.event.starts_at) : '—'}
                                </span>
                              </div>
                              <span
                                className="ec-ticket-card__chip"
                                style={{ backgroundColor: meta.bg, color: meta.color, flexShrink: 0 }}
                              >
                                {meta.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {(activeTicket.status === 'VALID' && (activeTicket.event?.id || activeTicket.event_id)) ||
                  cancellable ? (
                    <section className="ec-ticket-secondary-panel" aria-label="Ticket actions">
                      {activeTicket.status === 'VALID' &&
                        (activeTicket.event?.id || activeTicket.event_id) && (
                          <div style={{ display: 'grid', gap: 8 }}>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedFormTicketId((prev) =>
                                  prev === activeTicket.id ? null : activeTicket.id
                                )
                              }
                              className="ec-btn-sm"
                              style={{ backgroundColor: '#ffffff', borderColor: '#ffffff', color: '#10164f' }}
                            >
                              <ClipboardList size={14} />
                              <span>
                                {expandedFormTicketId === activeTicket.id
                                  ? 'Hide Registration Form'
                                  : 'Registration Form'}
                              </span>
                            </button>

                            {expandedFormTicketId === activeTicket.id && (
                              <div style={{ borderRadius: 12, overflow: 'hidden' }}>
                                <EventRegistrationFormPanel
                                  eventId={activeTicket.event?.id || activeTicket.event_id}
                                  eventTitle={eventTitle}
                                  ticketId={activeTicket.id}
                                  compact
                                  showEmptyState
                                  onUnauthorized={logout}
                                />
                              </div>
                            )}
                          </div>
                        )}

                      {cancellable && (
                        <div>
                          {isConfirming ? (
                            <div
                              className="ec-banner ec-banner--error"
                              role="alertdialog"
                              aria-label={`Confirm cancelling ticket for ${eventTitle}`}
                              style={{ display: 'grid', gap: 10 }}
                            >
                              <div style={{ fontWeight: 700 }}>
                                Cancel this ticket? Your seat will be released immediately.
                              </div>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                <button
                                  type="button"
                                  disabled={isCancelling}
                                  onClick={() => handleConfirmCancel(activeTicket.id)}
                                  className="ec-btn-sm"
                                  style={{ backgroundColor: '#9c231b', borderColor: '#9c231b', color: '#ffffff' }}
                                >
                                  {isCancelling ? 'Cancelling...' : 'Confirm Cancellation'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isCancelling}
                                  onClick={() => setConfirmingId(null)}
                                  className="ec-btn-sm"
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
                                setConfirmingId(activeTicket.id);
                              }}
                              className="ec-btn-sm"
                              style={{
                                backgroundColor: 'transparent',
                                borderColor: 'rgba(255, 255, 255, 0.32)',
                                color: '#ffffff',
                              }}
                            >
                              <XCircle size={14} /> Cancel Reservation
                            </button>
                          )}
                        </div>
                      )}
                    </section>
                  ) : null}
                </>
              );
            })()}
          </section>
        )}
      </main>
    </div>
  );
}
