import test from 'node:test';
import assert from 'node:assert/strict';

import {
  canReviewTeamApplications,
  evaluateTeamSubmissionReadiness,
  getAuthorizedTeamEventsForReviewer,
  isTeamLeader,
  parseTeamsQueryEventId,
} from './teamHelpers.js';

test('isTeamLeader and canReviewTeamApplications enforce exact role checks', () => {
  assert.equal(isTeamLeader({ leader_user_id: 'u-1' }, { id: 'u-1' }), true);
  assert.equal(isTeamLeader({ leader_user_id: 'u-1' }, { id: 'u-2' }), false);

  assert.equal(canReviewTeamApplications({ isUniversityAdmin: true }), true);
  assert.equal(canReviewTeamApplications({ isClubManager: true }), true);
  assert.equal(canReviewTeamApplications({ isUniversityAdmin: false, isClubManager: false }), false);
});

test('getAuthorizedTeamEventsForReviewer scopes TEAM events to admin or managed clubs', () => {
  const events = [
    { id: 'e-1', clubId: 'club-a', tier: 'hackathon', isLiveApi: true },
    { id: 'e-2', clubId: 'club-b', tier: 'hackathon', isLiveApi: true },
    { id: 'e-3', clubId: 'club-a', tier: 'conference', isLiveApi: true },
    { id: 'e-4', clubId: 'club-a', tier: 'hackathon', isLiveApi: false },
  ];

  assert.deepEqual(
    getAuthorizedTeamEventsForReviewer({ isUniversityAdmin: true, events }).map((e) => e.id),
    ['e-1', 'e-2']
  );
  assert.deepEqual(
    getAuthorizedTeamEventsForReviewer({
      isClubManager: true,
      managedClubs: [{ id: 'club-a' }],
      events,
    }).map((e) => e.id),
    ['e-1']
  );
});

test('evaluateTeamSubmissionReadiness checks leader, existing app, size bounds, and ACCEPTED members', () => {
  const leader = { id: 'u-1' };
  const event = { minimum_team_size: 2, maximum_team_size: 4 };

  const unready = evaluateTeamSubmissionReadiness(
    {
      leader_user_id: 'u-1',
      application: null,
      members: [
        { id: 'm-1', invitation_status: 'ACCEPTED' },
        { id: 'm-2', invitation_status: 'PENDING' },
      ],
    },
    event,
    leader
  );
  assert.equal(unready.ready, false);
  assert.match(unready.reasons[0], /accept their invitations/i);

  const ready = evaluateTeamSubmissionReadiness(
    {
      leader_user_id: 'u-1',
      application: null,
      members: [
        { id: 'm-1', invitation_status: 'ACCEPTED' },
        { id: 'm-2', invitation_status: 'ACCEPTED' },
      ],
    },
    event,
    leader
  );
  assert.equal(ready.ready, true);
  assert.deepEqual(ready.reasons, []);
});

test('parseTeamsQueryEventId accepts valid UUIDs and ignores non-UUID or empty params', () => {
  const uuid = '11111111-1111-1111-1111-111111111111';
  assert.equal(parseTeamsQueryEventId(`#teams?event=${uuid}`), uuid);
  assert.equal(parseTeamsQueryEventId('#teams?event=not-a-uuid'), null);
  assert.equal(parseTeamsQueryEventId('#teams'), null);
});
