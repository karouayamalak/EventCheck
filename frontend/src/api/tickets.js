import { apiGet, apiPost } from './client.js';

/**
 * Reserve a free individual ticket for a published INDIVIDUAL event.
 * POST /api/v1/events/{event_id}/tickets
 */
export function reserveTicket(token, eventId, categoryId) {
  return apiPost(`/events/${encodeURIComponent(eventId)}/tickets`, { category_id: categoryId }, { token });
}

/**
 * List all tickets belonging to the authenticated participant.
 * GET /api/v1/tickets/me
 */
export function listMyTickets(token) {
  return apiGet('/tickets/me', { token });
}

/**
 * Retrieve a single ticket owned by the authenticated participant.
 * GET /api/v1/tickets/{ticket_id}
 */
export function getTicket(token, ticketId) {
  return apiGet(`/tickets/${encodeURIComponent(ticketId)}`, { token });
}

/**
 * Cancel a VALID ticket owned by the authenticated participant before event start.
 * POST /api/v1/tickets/{ticket_id}/cancel
 */
export function cancelTicket(token, ticketId) {
  return apiPost(`/tickets/${encodeURIComponent(ticketId)}/cancel`, undefined, { token });
}

/**
 * UI helper to check whether a ticket appears eligible for cancellation.
 * The backend remains authoritative for all cancellation rules.
 */
export function canCancelTicket(ticket, nowMs = Date.now()) {
  if (!ticket || ticket.status !== 'VALID') {
    return false;
  }
  const startsAt = ticket.event?.starts_at;
  if (!startsAt) {
    return true;
  }
  const startMs = Date.parse(startsAt);
  if (Number.isNaN(startMs)) {
    return true;
  }
  return nowMs < startMs;
}
