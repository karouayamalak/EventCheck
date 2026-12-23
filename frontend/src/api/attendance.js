import { apiGet, apiPost } from './client.js';

/**
 * Submit a QR token for atomic event check-in.
 * POST /api/v1/events/{event_id}/check-in
 */
export function checkInTicket(token, eventId, qrToken) {
  const cleaned = typeof qrToken === 'string' ? qrToken.trim() : '';
  return apiPost(
    `/events/${encodeURIComponent(eventId)}/check-in`,
    { qr_token: cleaned },
    { token }
  );
}

/**
 * List paginated attendance scan logs for an event.
 * GET /api/v1/events/{event_id}/attendance
 */
export function listEventAttendance(token, eventId, { scanResult, limit = 50, offset = 0 } = {}) {
  const params = new URLSearchParams();
  if (scanResult) {
    params.set('scan_result', scanResult);
  }
  params.set('limit', String(limit));
  params.set('offset', String(offset));
  const query = params.toString();
  return apiGet(`/events/${encodeURIComponent(eventId)}/attendance?${query}`, { token });
}

/**
 * Retrieve database-aggregated attendance statistics for an event.
 * GET /api/v1/events/{event_id}/attendance/statistics
 */
export function getEventAttendanceStatistics(token, eventId) {
  return apiGet(`/events/${encodeURIComponent(eventId)}/attendance/statistics`, { token });
}
