import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildFormAnswersPayload,
  canManageForms,
  canViewFormResponses,
  formatDateAnswer,
  getAuthorizedFormEvents,
} from './formHelpers.js';

test('permission boundaries separate form management from VIEW_FORM_RESPONSES', () => {
  const viewOnlyOrg = [{ is_active: true, permissions: ['VIEW_FORM_RESPONSES'] }];
  const scanOnlyOrg = [{ is_active: true, permissions: ['SCAN_TICKETS'] }];
  const inactiveOrg = [{ is_active: false, permissions: ['VIEW_FORM_RESPONSES'] }];

  assert.equal(canManageForms({ isUniversityAdmin: true }), true);
  assert.equal(canManageForms({ isClubManager: true }), true);
  assert.equal(canManageForms({ organizerAssignments: viewOnlyOrg }), false);

  assert.equal(canViewFormResponses({ isUniversityAdmin: true }), true);
  assert.equal(canViewFormResponses({ isClubManager: true }), true);
  assert.equal(canViewFormResponses({ organizerAssignments: viewOnlyOrg }), true);
  assert.equal(canViewFormResponses({ organizerAssignments: scanOnlyOrg }), false);
  assert.equal(canViewFormResponses({ organizerAssignments: inactiveOrg }), false);
});

test('getAuthorizedFormEvents scopes events for manage vs responses modes', () => {
  const events = [
    { id: 'e-1', clubId: 'club-a', title: 'A1', backendStatus: 'PUBLISHED', isLiveApi: true },
    { id: 'e-2', clubId: 'club-b', title: 'B1', backendStatus: 'PUBLISHED', isLiveApi: true },
    { id: 'e-static', clubId: 'club-a', title: 'Showcase', isLiveApi: false },
  ];
  const orgAssignments = [
    {
      is_active: true,
      permissions: ['VIEW_FORM_RESPONSES'],
      event: { id: 'e-2', club_id: 'club-b', title: 'B1', status: 'PUBLISHED' },
    },
  ];

  // Admin gets all live events
  assert.deepEqual(
    getAuthorizedFormEvents({ mode: 'manage', isUniversityAdmin: true, events }).map((e) => e.id),
    ['e-1', 'e-2']
  );
  // Manager gets only managed club events in manage mode
  assert.deepEqual(
    getAuthorizedFormEvents({
      mode: 'manage',
      isClubManager: true,
      managedClubs: [{ id: 'club-a' }],
      organizerAssignments: orgAssignments,
      events,
    }).map((e) => e.id),
    ['e-1']
  );
  // In responses mode, organizer assignment with VIEW_FORM_RESPONSES adds e-2
  assert.deepEqual(
    getAuthorizedFormEvents({
      mode: 'responses',
      isClubManager: true,
      managedClubs: [{ id: 'club-a' }],
      organizerAssignments: orgAssignments,
      events,
    }).map((e) => e.id),
    ['e-1', 'e-2']
  );
});

test('buildFormAnswersPayload handles optional omission, NUMBER conversion, DATE formatting, and valid selections', () => {
  const fields = [
    { id: 'f-text', label: 'Bio', field_type: 'TEXT', is_required: true, validation_rules_json: { min_length: 3, max_length: 50 } },
    { id: 'f-opt', label: 'Notes', field_type: 'TEXT', is_required: false },
    { id: 'f-email', label: 'Contact', field_type: 'EMAIL', is_required: true },
    { id: 'f-num', label: 'Age', field_type: 'NUMBER', is_required: true, validation_rules_json: { min: 16, max: 99 } },
    { id: 'f-drop', label: 'Track', field_type: 'DROPDOWN', is_required: true, options_json: ['AI', 'Security'] },
    { id: 'f-multi', label: 'Topics', field_type: 'MULTIPLE_CHOICE', is_required: true, options_json: ['ML', 'Web', 'Cloud'] },
    { id: 'f-check', label: 'Terms', field_type: 'CHECKBOX', is_required: true },
    { id: 'f-date', label: 'Arrival', field_type: 'DATE', is_required: true },
  ];

  const result = buildFormAnswersPayload(fields, {
    'f-text': '  Hello EventCheck  ',
    'f-opt': '   ',
    'f-email': '  USER@ESTIN.DZ ',
    'f-num': '21',
    'f-drop': 'AI',
    'f-multi': ['ML', 'Cloud'],
    'f-check': true,
    'f-date': new Date('2026-10-14T09:30:00Z'),
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, {});
  assert.deepEqual(result.answers, [
    { field_id: 'f-text', value: 'Hello EventCheck' },
    { field_id: 'f-email', value: 'user@estin.dz' },
    { field_id: 'f-num', value: 21 },
    { field_id: 'f-drop', value: 'AI' },
    { field_id: 'f-multi', value: ['ML', 'Cloud'] },
    { field_id: 'f-check', value: true },
    { field_id: 'f-date', value: '2026-10-14' },
  ]);
  assert.equal(formatDateAnswer('2026-02-30'), null);
});

test('buildFormAnswersPayload flags required, invalid number, date, dropdown, multiple-choice, and checkbox errors', () => {
  const fields = [
    { id: 'f-text', label: 'Name', field_type: 'TEXT', is_required: true },
    { id: 'f-email', label: 'Email', field_type: 'EMAIL', is_required: true },
    { id: 'f-num', label: 'Score', field_type: 'NUMBER', is_required: true, validation_rules_json: { min_value: 10 } },
    { id: 'f-drop', label: 'Size', field_type: 'DROPDOWN', is_required: true, options_json: ['S', 'M'] },
    { id: 'f-multi', label: 'Skills', field_type: 'MULTIPLE_CHOICE', is_required: true, options_json: ['JS', 'Python'] },
    { id: 'f-check', label: 'Consent', field_type: 'CHECKBOX', is_required: true },
    { id: 'f-date', label: 'DOB', field_type: 'DATE', is_required: true },
  ];

  const res = buildFormAnswersPayload(fields, {
    'f-text': '   ',
    'f-email': 'not-an-email',
    'f-num': '5',
    'f-drop': 'XL',
    'f-multi': ['Rust'],
    'f-check': false,
    'f-date': '14/10/2026',
  });

  assert.equal(res.valid, false);
  assert.equal(Object.keys(res.errors).length, 7);
  assert.match(res.errors['f-text'], /required/i);
  assert.match(res.errors['f-email'], /email/i);
  assert.match(res.errors['f-num'], />= 10/);
  assert.match(res.errors['f-drop'], /configured options/i);
  assert.match(res.errors['f-multi'], /invalid option/i);
  assert.match(res.errors['f-check'], /must be checked/i);
  assert.match(res.errors['f-date'], /YYYY-MM-DD/);
});
