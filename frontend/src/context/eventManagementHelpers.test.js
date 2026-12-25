import test from 'node:test';
import assert from 'node:assert/strict';

import {
  canAccessEventManagement,
  canCancelEvent,
  canPublishEvent,
  canUnpublishEvent,
  fromDateTimeLocalValue,
  getEventOrganizerLabel,
  getEventScope,
  getPublishConfirmText,
  getPublishNoticeMessage,
  toDateTimeLocalValue,
  validateCategoryPayload,
  validateEventCreatePayload,
  validateEventUpdatePayload,
} from './eventManagementHelpers.js';

test('event management permissions and lifecycle predicates match backend rules', () => {
  assert.equal(canAccessEventManagement({ isUniversityAdmin: true }), true);
  assert.equal(canAccessEventManagement({ isClubManager: true }), true);
  assert.equal(canAccessEventManagement({ isUniversityAdmin: false, isClubManager: false }), false);

  assert.equal(canPublishEvent({ status: 'DRAFT', categories: [{ is_active: true }] }), true);
  assert.equal(canPublishEvent({ status: 'DRAFT', categories: [{ is_active: false }] }), false);
  assert.equal(canPublishEvent({ status: 'PUBLISHED', categories: [{ is_active: true }] }), false);

  assert.equal(canCancelEvent({ status: 'DRAFT' }), true);
  assert.equal(canCancelEvent({ status: 'PUBLISHED' }), true);
  assert.equal(canCancelEvent({ status: 'CANCELLED' }), false);
  assert.equal(canCancelEvent({ status: 'COMPLETED' }), false);
});

test('datetime-local conversions round-trip valid timestamps safely', () => {
  const iso = '2027-01-15T14:30:00.000Z';
  const local = toDateTimeLocalValue(iso);
  assert.match(local, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  assert.equal(new Date(fromDateTimeLocalValue(local)).getTime(), new Date('2027-01-15T14:30:00.000Z').getTime());
  assert.equal(toDateTimeLocalValue(''), '');
  assert.equal(fromDateTimeLocalValue(''), null);
});

test('validateEventCreatePayload handles INDIVIDUAL, TEAM, and validation errors', () => {
  const ind = validateEventCreatePayload({
    clubId: 'club-1',
    title: '  Tech Talk  ',
    description: 'Deep dive into web architecture.',
    venueName: 'Main Hall',
    isOutdoor: false,
    startsAt: '2027-02-01T10:00',
    endsAt: '2027-02-01T12:00',
    registrationDeadline: '2027-01-31T23:59',
    registrationType: 'INDIVIDUAL',
    capacityType: 'LIMITED',
    capacity: '100',
  });
  assert.equal(ind.valid, true);
  assert.equal(ind.payload.title, 'Tech Talk');
  assert.equal(ind.payload.capacity, 100);
  assert.equal(ind.payload.minimum_team_size, null);

  const team = validateEventCreatePayload({
    clubId: 'club-1',
    title: 'Hackathon',
    description: 'Annual university hackathon.',
    venueName: 'Campus Hub',
    startsAt: '2027-03-01T09:00',
    endsAt: '2027-03-02T18:00',
    registrationType: 'TEAM',
    capacityType: 'UNLIMITED',
    minimumTeamSize: '2',
    maximumTeamSize: '5',
  });
  assert.equal(team.valid, true);
  assert.equal(team.payload.capacity, null);
  assert.equal(team.payload.minimum_team_size, 2);
  assert.equal(team.payload.maximum_team_size, 5);

  const bad = validateEventCreatePayload({
    clubId: '',
    title: 'A',
    description: 'No',
    venueName: 'X',
    startsAt: '2027-02-02T12:00',
    endsAt: '2027-02-01T10:00',
    registrationDeadline: '2027-02-05T10:00',
    registrationType: 'TEAM',
    capacityType: 'LIMITED',
    capacity: '0',
    minimumTeamSize: '4',
    maximumTeamSize: '2',
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 7);
});

test('validateEventUpdatePayload omits immutable registration_type and validateCategoryPayload checks quota', () => {
  const upd = validateEventUpdatePayload({
    registrationType: 'INDIVIDUAL',
    title: 'Updated Talk',
    description: 'Updated talk description.',
    venueName: 'Room 101',
    startsAt: '2027-02-01T10:00',
    endsAt: '2027-02-01T12:00',
    capacityType: 'UNLIMITED',
    registrationStatus: 'OPEN',
  });
  assert.equal(upd.valid, true);
  assert.equal('registration_type' in upd.payload, false);
  assert.equal(upd.payload.registration_status, 'OPEN');

  const catOpen = validateCategoryPayload({ name: ' General ', quota: '', isActive: true });
  assert.equal(catOpen.valid, true);
  assert.deepEqual(catOpen.payload, { name: 'General', quota: null, is_active: true });

  const catBad = validateCategoryPayload({ name: ' ', quota: '-5' });
  assert.equal(catBad.valid, false);
  assert.equal(catBad.errors.length, 2);

  // Explicit test for deadline, isOutdoor, and TEAM size edits
  const teamUpd = validateEventUpdatePayload({
    registrationType: 'TEAM',
    title: 'Updated Hackathon',
    description: 'Updated hackathon description.',
    venueName: 'Main Courtyard',
    isOutdoor: true,
    startsAt: '2027-03-01T09:00',
    endsAt: '2027-03-02T18:00',
    registrationDeadline: '2027-02-28T23:59',
    capacityType: 'LIMITED',
    capacity: '120',
    minimumTeamSize: '3',
    maximumTeamSize: '6',
    registrationStatus: 'OPEN',
  });
  assert.equal(teamUpd.valid, true);
  assert.equal('registration_type' in teamUpd.payload, false);
  assert.equal(teamUpd.payload.is_outdoor, true);
  assert.ok(teamUpd.payload.registration_deadline);
  assert.equal(teamUpd.payload.minimum_team_size, 3);
  assert.equal(teamUpd.payload.maximum_team_size, 6);

  const teamUpdBad = validateEventUpdatePayload({
    registrationType: 'TEAM',
    title: 'Updated Hackathon',
    description: 'Updated hackathon description.',
    venueName: 'Main Courtyard',
    startsAt: '2027-03-01T09:00',
    endsAt: '2027-03-02T18:00',
    registrationDeadline: '2027-03-05T09:00',
    capacityType: 'UNLIMITED',
    minimumTeamSize: '5',
    maximumTeamSize: '2',
    registrationStatus: 'OPEN',
  });
  assert.equal(teamUpdBad.valid, false);
  assert.ok(teamUpdBad.errors.length >= 2);

  // Category edit with finite quota vs unlimited quota
  const catLimited = validateCategoryPayload({ name: ' VIP ', quota: '50', isActive: true });
  assert.equal(catLimited.valid, true);
  assert.deepEqual(catLimited.payload, { name: 'VIP', quota: 50, is_active: true });
});

test('publish confirmation and notice messages distinguish open vs closed registration', () => {
  assert.equal(
    getPublishConfirmText('Demo Day', true),
    'Publish "Demo Day" and open registration immediately?'
  );
  assert.equal(
    getPublishConfirmText('Demo Day', false),
    'Publish "Demo Day" with registration closed? You can open registration later by editing the event.'
  );
  assert.equal(
    getPublishNoticeMessage('Demo Day', true),
    'Event "Demo Day" published and open for registration.'
  );
  assert.equal(
    getPublishNoticeMessage('Demo Day', false),
    'Event "Demo Day" published with registration closed.'
  );
});

test('SCHOOL events validate without clubId and support unpublish & organizer labels', () => {
  const schoolRes = validateEventCreatePayload({
    scope: 'SCHOOL',
    clubId: '',
    title: 'ESTIN Innovation Day',
    description: 'Official school-wide innovation showcase.',
    venueName: 'Main Auditorium',
    startsAt: '2027-04-01T09:00',
    endsAt: '2027-04-01T17:00',
    registrationType: 'INDIVIDUAL',
    capacityType: 'LIMITED',
    capacity: '200',
  });
  assert.equal(schoolRes.valid, true);
  assert.equal(schoolRes.payload.title, 'ESTIN Innovation Day');

  assert.equal(canUnpublishEvent({ status: 'PUBLISHED' }), true);
  assert.equal(canUnpublishEvent({ status: 'DRAFT' }), false);
  assert.equal(canUnpublishEvent({ status: 'CANCELLED' }), false);

  assert.equal(getEventScope({ scope: 'SCHOOL', club_id: null }), 'SCHOOL');
  assert.equal(getEventScope({ club_id: null }), 'SCHOOL');
  assert.equal(getEventScope({ scope: 'CLUB', club_id: 'c-1' }), 'CLUB');

  const clubMap = new Map([['c-1', { name: 'ByteCraft' }]]);
  assert.equal(getEventOrganizerLabel({ scope: 'SCHOOL', club_id: null }, clubMap), 'ESTIN Official');
  assert.equal(getEventOrganizerLabel({ scope: 'CLUB', club_id: 'c-1' }, clubMap), 'ByteCraft');
});
