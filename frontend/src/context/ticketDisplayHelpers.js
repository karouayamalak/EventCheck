/**
 * Pure display helpers for the M12 EventCheck digital ticket experience.
 * Never generates, modifies, signs, or logs QR tokens.
 */

export const TICKET_STATUS_META = {
  VALID: { label: 'VALID', bg: '#eaedff', color: '#10164f' },
  USED: { label: 'USED · CHECKED IN', bg: '#e6f6ec', color: '#135c31' },
  CANCELLED: { label: 'CANCELLED', bg: '#fdecea', color: '#9c231b' },
  EXPIRED: { label: 'EXPIRED', bg: '#f1f3f5', color: '#495057' },
};

export function getTicketStatusMeta(status) {
  const key = String(status || '').trim().toUpperCase();
  return TICKET_STATUS_META[key] || { label: key || 'UNKNOWN', bg: '#f1f3f5', color: '#495057' };
}

/**
 * Build a safe HTTPS Google Maps search URL from the event's real venue name.
 * Returns null if no venue/location is available.
 */
export function buildDirectionsUrl(venueName) {
  if (typeof venueName !== 'string') return null;
  const cleaned = venueName.trim();
  if (!cleaned) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cleaned)}`;
}

/**
 * Choose the featured ticket index: prefer the first VALID ticket,
 * otherwise fall back to the first ticket, or -1 if the list is empty.
 */
export function getPrimaryTicketIndex(tickets = []) {
  if (!Array.isArray(tickets) || tickets.length === 0) return -1;
  const validIdx = tickets.findIndex((t) => t && t.status === 'VALID');
  return validIdx >= 0 ? validIdx : 0;
}

/**
 * Resolve participant identity fields for display on the ticket card.
 */
export function getTicketParticipantIdentity(ticket, user = null) {
  const fullName = String(user?.full_name || '').trim() || 'Ticket Holder';
  const email = String(ticket?.holder_email || user?.email || '').trim();
  return { fullName, email };
}

/**
 * Verify a ticket has a non-empty backend-issued QR token before rendering QRCodeSVG.
 */
export function hasRenderableQrToken(ticket) {
  return Boolean(ticket && typeof ticket.qr_token === 'string' && ticket.qr_token.trim().length > 0);
}
