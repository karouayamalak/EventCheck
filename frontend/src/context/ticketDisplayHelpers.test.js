import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildDirectionsUrl,
  getPrimaryTicketIndex,
  getTicketParticipantIdentity,
  getTicketStatusMeta,
  hasRenderableQrToken,
  TICKET_STATUS_META,
} from './ticketDisplayHelpers.js';

test('getTicketStatusMeta maps all backend ticket statuses and unknown fallback', () => {
  assert.deepEqual(getTicketStatusMeta('VALID'), TICKET_STATUS_META.VALID);
  assert.deepEqual(getTicketStatusMeta('used'), TICKET_STATUS_META.USED);
  assert.deepEqual(getTicketStatusMeta('CANCELLED'), TICKET_STATUS_META.CANCELLED);
  assert.deepEqual(getTicketStatusMeta('EXPIRED'), TICKET_STATUS_META.EXPIRED);
  assert.equal(getTicketStatusMeta('OTHER').label, 'OTHER');
  assert.equal(getTicketStatusMeta('').label, 'UNKNOWN');
});

test('buildDirectionsUrl builds safe Google Maps URL only when venue is available', () => {
  assert.equal(buildDirectionsUrl(''), null);
  assert.equal(buildDirectionsUrl('   '), null);
  assert.equal(buildDirectionsUrl(null), null);
  assert.equal(
    buildDirectionsUrl('ESTIN Auditorium & Lab'),
    'https://www.google.com/maps/search/?api=1&query=ESTIN%20Auditorium%20%26%20Lab'
  );
});

test('getPrimaryTicketIndex prefers the first VALID ticket', () => {
  assert.equal(getPrimaryTicketIndex([]), -1);
  assert.equal(
    getPrimaryTicketIndex([{ id: '1', status: 'CANCELLED' }, { id: '2', status: 'VALID' }]),
    1
  );
  assert.equal(
    getPrimaryTicketIndex([{ id: '1', status: 'USED' }, { id: '2', status: 'EXPIRED' }]),
    0
  );
});

test('getTicketParticipantIdentity uses auth full_name and ticket holder_email safely', () => {
  assert.deepEqual(
    getTicketParticipantIdentity({ holder_email: 'anna@estin.dz' }, { full_name: 'Anna Jordan' }),
    { fullName: 'Anna Jordan', email: 'anna@estin.dz' }
  );
  assert.deepEqual(
    getTicketParticipantIdentity({}, { full_name: '  ', email: 'fallback@estin.dz' }),
    { fullName: 'Ticket Holder', email: 'fallback@estin.dz' }
  );
});

test('hasRenderableQrToken requires a non-empty backend-issued token', () => {
  assert.equal(hasRenderableQrToken({ qr_token: 'v1.abc123.sig' }), true);
  assert.equal(hasRenderableQrToken({ qr_token: '' }), false);
  assert.equal(hasRenderableQrToken({ qr_token: '   ' }), false);
  assert.equal(hasRenderableQrToken({}), false);
  assert.equal(hasRenderableQrToken(null), false);
});
