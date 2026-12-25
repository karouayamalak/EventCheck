import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildLoginHash,
  isAuthView,
  isProtectedView,
  parseHashRoute,
  resolvePostAuthHash,
  sanitizeReturnHash,
} from './hashRoutes.js';

test('parseHashRoute preserves landing and club hash routes', () => {
  assert.deepEqual(parseHashRoute(''), { view: 'landing', clubSlug: null, redirectTo: null });
  assert.deepEqual(parseHashRoute('#section-schedule'), {
    view: 'landing',
    clubSlug: null,
    redirectTo: null,
  });
  assert.deepEqual(parseHashRoute('#club/ByteCraft'), {
    view: 'club',
    clubSlug: 'bytecraft',
    redirectTo: null,
  });
});

test('parseHashRoute parses #login, #register, and #account with sanitized next hash', () => {
  assert.deepEqual(parseHashRoute('#login'), {
    view: 'login',
    clubSlug: null,
    redirectTo: null,
  });
  assert.deepEqual(parseHashRoute('#login?next=%23account'), {
    view: 'login',
    clubSlug: null,
    redirectTo: '#account',
  });
  assert.deepEqual(parseHashRoute('#register?next=%23club%2Fnexus'), {
    view: 'register',
    clubSlug: null,
    redirectTo: '#club/nexus',
  });
  assert.deepEqual(parseHashRoute('#account'), {
    view: 'account',
    clubSlug: null,
    redirectTo: null,
  });
});

test('sanitizeReturnHash blocks unsafe URLs and auth-page loops', () => {
  assert.equal(sanitizeReturnHash('https://evil.example'), null);
  assert.equal(sanitizeReturnHash('#login'), null);
  assert.equal(sanitizeReturnHash('#register'), null);
  assert.equal(sanitizeReturnHash('#unknown-route'), null);
  assert.equal(sanitizeReturnHash('#account'), '#account');
  assert.equal(sanitizeReturnHash('#club/soai'), '#club/soai');
});

test('buildLoginHash, route predicates, and resolvePostAuthHash behave consistently', () => {
  assert.equal(buildLoginHash('#account'), '#login?next=%23account');
  assert.equal(buildLoginHash('#passes'), '#login?next=%23passes');
  assert.equal(buildLoginHash('https://evil.example'), '#login');
  assert.equal(isProtectedView('account'), true);
  assert.equal(isProtectedView('passes'), true);
  assert.equal(isProtectedView('scanner'), true);
  assert.equal(isProtectedView('attendance'), true);
  assert.equal(isProtectedView('teams'), true);
  assert.equal(isProtectedView('applications'), true);
  assert.equal(isProtectedView('forms'), true);
  assert.equal(isProtectedView('form-responses'), true);
  assert.equal(isProtectedView('notifications'), true);
  assert.equal(isProtectedView('clubs-manage'), true);
  assert.equal(isProtectedView('club-studio'), true);
  assert.equal(isProtectedView('events-manage'), true);
  assert.equal(isProtectedView('organizers-manage'), true);
  assert.equal(isProtectedView('club'), false);
  assert.deepEqual(parseHashRoute('#scanner'), {
    view: 'scanner',
    clubSlug: null,
    redirectTo: null,
  });
  assert.deepEqual(parseHashRoute('#attendance'), {
    view: 'attendance',
    clubSlug: null,
    redirectTo: null,
  });
  assert.deepEqual(parseHashRoute('#teams?event=11111111-1111-1111-1111-111111111111'), {
    view: 'teams',
    clubSlug: null,
    redirectTo: null,
    eventId: '11111111-1111-1111-1111-111111111111',
  });
  assert.deepEqual(parseHashRoute('#applications'), {
    view: 'applications',
    clubSlug: null,
    redirectTo: null,
  });
  assert.deepEqual(parseHashRoute('#forms'), {
    view: 'forms',
    clubSlug: null,
    redirectTo: null,
  });
  assert.equal(sanitizeReturnHash('#forms'), '#forms');
  assert.deepEqual(parseHashRoute('#notifications'), {
    view: 'notifications',
    clubSlug: null,
    redirectTo: null,
  });
  assert.equal(sanitizeReturnHash('#notifications'), '#notifications');
  assert.equal(sanitizeReturnHash('#NOTIFICATIONS'), '#NOTIFICATIONS');
  assert.deepEqual(parseHashRoute('#clubs-manage'), {
    view: 'clubs-manage',
    clubSlug: null,
    redirectTo: null,
  });
  assert.equal(sanitizeReturnHash('#clubs-manage'), '#clubs-manage');
  assert.deepEqual(parseHashRoute('#club-studio'), {
    view: 'club-studio',
    clubSlug: null,
    redirectTo: null,
  });
  assert.equal(sanitizeReturnHash('#club-studio'), '#club-studio');
  assert.deepEqual(parseHashRoute('#events-manage'), {
    view: 'events-manage',
    clubSlug: null,
    redirectTo: null,
  });
  assert.equal(sanitizeReturnHash('#events-manage'), '#events-manage');
  assert.deepEqual(parseHashRoute('#organizers-manage'), {
    view: 'organizers-manage',
    clubSlug: null,
    redirectTo: null,
  });
  assert.equal(sanitizeReturnHash('#organizers-manage'), '#organizers-manage');
  assert.deepEqual(
    parseHashRoute(
      '#form-responses?event=11111111-1111-1111-1111-111111111111&form=22222222-2222-2222-2222-222222222222'
    ),
    {
      view: 'form-responses',
      clubSlug: null,
      redirectTo: null,
      eventId: '11111111-1111-1111-1111-111111111111',
      formId: '22222222-2222-2222-2222-222222222222',
    }
  );
  assert.equal(
    sanitizeReturnHash('#form-responses?event=11111111-1111-1111-1111-111111111111&extra=secret'),
    '#form-responses?event=11111111-1111-1111-1111-111111111111'
  );
  // Strips unexpected query params (such as raw invite tokens) from return hashes
  assert.equal(sanitizeReturnHash('#teams?invite=secret-token'), '#teams');
  assert.equal(
    sanitizeReturnHash('#teams?event=11111111-1111-1111-1111-111111111111&invite=secret'),
    '#teams?event=11111111-1111-1111-1111-111111111111'
  );
  assert.equal(isAuthView('login'), true);
  assert.equal(isAuthView('register'), true);
  assert.equal(resolvePostAuthHash('#club/ldc'), '#club/ldc');
  assert.equal(resolvePostAuthHash('#passes'), '#passes');
  assert.equal(resolvePostAuthHash(null), '#account');
});
