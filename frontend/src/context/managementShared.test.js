import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createApiErrorHandler,
  getStatusBadgeStyle,
  loadAuthorizedEventsForScope,
  STATUS_BADGE_STYLES,
} from './managementShared.js';

test('getStatusBadgeStyle returns consistent palettes for club and event statuses', () => {
  assert.deepEqual(getStatusBadgeStyle('ACTIVE'), STATUS_BADGE_STYLES.ACTIVE);
  assert.deepEqual(getStatusBadgeStyle('published'), STATUS_BADGE_STYLES.PUBLISHED);
  assert.deepEqual(getStatusBadgeStyle('PENDING'), STATUS_BADGE_STYLES.PENDING);
  assert.deepEqual(getStatusBadgeStyle('draft'), STATUS_BADGE_STYLES.DRAFT);
  assert.deepEqual(getStatusBadgeStyle('SUSPENDED'), STATUS_BADGE_STYLES.SUSPENDED);
  assert.deepEqual(getStatusBadgeStyle('CANCELLED'), STATUS_BADGE_STYLES.CANCELLED);
  assert.deepEqual(getStatusBadgeStyle('UNKNOWN'), { bg: '#f1f3f5', color: '#495057' });
});

test('createApiErrorHandler logs out on 401 and sets readable message otherwise', () => {
  let loggedOut = 0;
  let captured = null;
  const handle = createApiErrorHandler({
    logout: () => {
      loggedOut += 1;
    },
    setError: (msg) => {
      captured = msg;
    },
  });

  const was401 = handle({ status: 401, isUnauthorized: true, message: 'Expired' }, 'Fallback');
  assert.equal(was401, true);
  assert.equal(loggedOut, 1);
  assert.equal(captured, null);

  const was500 = handle({ status: 500, message: 'Boom' }, 'Fallback');
  assert.equal(was500, false);
  assert.equal(captured, 'Boom');

  handle({}, 'Fallback');
  assert.equal(captured, 'Fallback');
});

test('loadAuthorizedEventsForScope scopes requests for admin vs club manager', async () => {
  const unauth = await loadAuthorizedEventsForScope({ token: null });
  assert.deepEqual(unauth, { clubs: [], events: [] });

  let adminCall = null;
  const adminRes = await loadAuthorizedEventsForScope({
    token: 'tok-admin',
    isUniversityAdmin: true,
    clubFilter: 'c-1',
    statusFilter: 'DRAFT',
    listEventsFn: async (token, filters) => {
      adminCall = { token, filters };
      return [{ id: 'ev-1' }];
    },
    listMyManagedClubsFn: async () => {
      throw new Error('Admin should not call listMyManagedClubsFn');
    },
  });
  assert.deepEqual(adminCall, {
    token: 'tok-admin',
    filters: { clubId: 'c-1', status: 'DRAFT' },
  });
  assert.deepEqual(adminRes, { clubs: null, events: [{ id: 'ev-1' }] });

  const mgrCalls = [];
  const mgrRes = await loadAuthorizedEventsForScope({
    token: 'tok-mgr',
    isUniversityAdmin: false,
    statusFilter: 'PUBLISHED',
    listMyManagedClubsFn: async () => [{ id: 'c-1' }, { id: 'c-2' }],
    listEventsFn: async (_token, filters) => {
      mgrCalls.push(filters);
      return [{ id: `ev-${filters.clubId}` }];
    },
  });
  assert.deepEqual(mgrCalls, [
    { clubId: 'c-1', status: 'PUBLISHED' },
    { clubId: 'c-2', status: 'PUBLISHED' },
  ]);
  assert.deepEqual(mgrRes.clubs, [{ id: 'c-1' }, { id: 'c-2' }]);
  assert.deepEqual(mgrRes.events, [{ id: 'ev-c-1' }, { id: 'ev-c-2' }]);
});
