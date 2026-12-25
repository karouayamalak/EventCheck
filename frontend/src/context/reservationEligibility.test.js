import test from 'node:test';
import assert from 'node:assert/strict';

import {
  evaluateReservationEligibility,
  getFirstAvailableCategoryId,
  isCategorySoldOut,
} from './reservationEligibility.js';

const FUTURE = '2027-06-10T10:00:00.000Z';
const FUTURE_END = '2027-06-10T12:00:00.000Z';
const FUTURE_DEADLINE = '2027-06-09T23:59:00.000Z';
const PAST = '2025-01-01T10:00:00.000Z';
const NOW = Date.parse('2026-12-25T05:00:00.000Z');

function baseEvent(overrides = {}) {
  return {
    id: 'ev-1',
    status: 'upcoming',
    backendStatus: 'PUBLISHED',
    registrationStatus: 'OPEN',
    registrationDeadline: FUTURE_DEADLINE,
    startsAt: FUTURE,
    endsAt: FUTURE_END,
    capacityType: 'LIMITED',
    seatsTotal: 100,
    seatsTaken: 20,
    categories: [
      { id: 'cat-full', name: 'VIP', is_active: true, quota: 10, reserved_count: 10 },
      { id: 'cat-open', name: 'General', is_active: true, quota: 90, reserved_count: 10 },
    ],
    ...overrides,
  };
}

test('isCategorySoldOut and getFirstAvailableCategoryId skip sold-out and inactive categories', () => {
  assert.equal(isCategorySoldOut({ is_active: false, quota: null, reserved_count: 0 }), true);
  assert.equal(isCategorySoldOut({ is_active: true, quota: null, reserved_count: 50 }), false);
  assert.equal(isCategorySoldOut({ is_active: true, quota: 10, reserved_count: 10 }), true);
  assert.equal(isCategorySoldOut({ is_active: true, quota: 10, reserved_count: 9 }), false);

  assert.equal(
    getFirstAvailableCategoryId([
      { id: 'c1', is_active: false, quota: null, reserved_count: 0 },
      { id: 'c2', is_active: true, quota: 5, reserved_count: 5 },
      { id: 'c3', is_active: true, quota: 20, reserved_count: 1 },
    ]),
    'c3'
  );
  assert.equal(getFirstAvailableCategoryId([]), '');
});

test('evaluateReservationEligibility detects open, closed, deadline, ended, capacity, and category states', () => {
  assert.deepEqual(evaluateReservationEligibility(baseEvent(), NOW), {
    eligible: true,
    reason: null,
  });

  // Closed registration
  assert.equal(
    evaluateReservationEligibility(baseEvent({ registrationStatus: 'CLOSED' }), NOW).eligible,
    false
  );
  assert.match(
    evaluateReservationEligibility(baseEvent({ registrationStatus: 'CLOSED' }), NOW).reason,
    /closed/i
  );

  // Expired deadline
  assert.equal(
    evaluateReservationEligibility(baseEvent({ registrationDeadline: PAST }), NOW).eligible,
    false
  );
  assert.match(
    evaluateReservationEligibility(baseEvent({ registrationDeadline: PAST }), NOW).reason,
    /deadline/i
  );

  // Ended event
  assert.equal(
    evaluateReservationEligibility(baseEvent({ status: 'past', endsAt: PAST }), NOW).eligible,
    false
  );
  assert.match(
    evaluateReservationEligibility(baseEvent({ status: 'past', endsAt: PAST }), NOW).reason,
    /ended/i
  );

  // Full event capacity
  assert.equal(
    evaluateReservationEligibility(baseEvent({ seatsTotal: 20, seatsTaken: 20 }), NOW).eligible,
    false
  );
  assert.match(
    evaluateReservationEligibility(baseEvent({ seatsTotal: 20, seatsTaken: 20 }), NOW).reason,
    /capacity/i
  );

  // All categories sold out
  assert.equal(
    evaluateReservationEligibility(
      baseEvent({
        categories: [{ id: 'c1', is_active: true, quota: 5, reserved_count: 5 }],
      }),
      NOW
    ).eligible,
    false
  );
  assert.match(
    evaluateReservationEligibility(
      baseEvent({
        categories: [{ id: 'c1', is_active: true, quota: 5, reserved_count: 5 }],
      }),
      NOW
    ).reason,
    /sold out/i
  );

  // No active categories
  assert.equal(
    evaluateReservationEligibility(baseEvent({ categories: [] }), NOW).eligible,
    false
  );
});
