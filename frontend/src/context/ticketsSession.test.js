import test from 'node:test';
import assert from 'node:assert/strict';

import { ApiError } from '../api/client.js';
import {
  fetchMyTicketsState,
  performCancelTicket,
  performReserveTicket,
} from './ticketsSession.js';

test('fetchMyTicketsState loads tickets and triggers onUnauthorized on 401', async () => {
  const loaded = await fetchMyTicketsState('tok-1', {
    listMyTickets: async () => [{ id: 't-1', status: 'VALID', qr_token: 'v1.a.b.c' }],
  });
  assert.equal(loaded.tickets.length, 1);

  let unauthorizedCalled = false;
  await assert.rejects(
    () =>
      fetchMyTicketsState('expired', {
        listMyTickets: async () => {
          throw new ApiError('Expired', { status: 401 });
        },
        onUnauthorized: () => {
          unauthorizedCalled = true;
        },
      }),
    (err) => err.status === 401
  );
  assert.equal(unauthorizedCalled, true);
});

test('performReserveTicket returns created ticket or propagates duplicate/capacity conflicts', async () => {
  const created = await performReserveTicket('tok-1', 'evt-1', 'cat-1', {
    reserveTicket: async () => ({
      id: 't-new',
      event_id: 'evt-1',
      category_id: 'cat-1',
      status: 'VALID',
      qr_token: 'v1.t-new.evt-1.sig',
    }),
  });
  assert.equal(created.qr_token, 'v1.t-new.evt-1.sig');

  await assert.rejects(
    () =>
      performReserveTicket('tok-1', 'evt-1', 'cat-1', {
        reserveTicket: async () => {
          throw new ApiError('You already have an active ticket for this event.', { status: 409 });
        },
      }),
    (err) => err.status === 409 && /already have an active ticket/i.test(err.message)
  );
});

test('performCancelTicket refreshes list from backend on success and does not mutate on failure', async () => {
  let listCalls = 0;
  const result = await performCancelTicket('tok-1', 't-1', {
    cancelTicket: async () => ({ id: 't-1', status: 'CANCELLED' }),
    listMyTickets: async () => {
      listCalls += 1;
      return [{ id: 't-1', status: 'CANCELLED', qr_token: 'v1.t-1.e-1.sig' }];
    },
  });
  assert.equal(listCalls, 1);
  assert.equal(result.cancelled.status, 'CANCELLED');
  assert.equal(result.tickets[0].status, 'CANCELLED');

  let refreshedOnFailure = false;
  await assert.rejects(
    () =>
      performCancelTicket('tok-1', 't-1', {
        cancelTicket: async () => {
          throw new ApiError('Tickets cannot be cancelled after the event has started.', {
            status: 409,
          });
        },
        listMyTickets: async () => {
          refreshedOnFailure = true;
          return [];
        },
      }),
    (err) => err.status === 409
  );
  assert.equal(refreshedOnFailure, false);
});
