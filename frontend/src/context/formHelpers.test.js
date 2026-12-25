import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildFieldMetaMap,
  buildFormAnswersPayload,
  canManageForms,
  canSubmitTeamFormResponse,
  canViewFormResponses,
  computeResponsePagination,
  createEmptyFormFieldDraft,
  createRequestGuard,
  formatDateAnswer,
  formatFormAnswerDisplay,
  formFieldToDraft,
  getAuthorizedFormEvents,
  getInitialFormValues,
  mapFormSubmitError,
  moveFormFieldDraft,
  normalizeFormResponseForDisplay,
  parseFormResponsesQuery,
  resolveSelectedResponseEvent,
  shouldConfirmVersionedUpdate,
  sortFormFields,
  submitLinkedFormResponse,
  validateAndBuildFormPayload,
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

test('sortFormFields orders by display_order and preserves tie order', () => {
  const fields = [
    { id: 'c', display_order: 2 },
    { id: 'a1', display_order: 0 },
    { id: 'b', display_order: 1 },
    { id: 'a2', display_order: 0 },
  ];
  assert.deepEqual(
    sortFormFields(fields).map((f) => f.id),
    ['a1', 'a2', 'b', 'c']
  );
  // Does not mutate original array
  assert.deepEqual(
    fields.map((f) => f.id),
    ['c', 'a1', 'b', 'a2']
  );
});

test('getInitialFormValues initializes all seven field types safely', () => {
  const fields = [
    { id: 'f-text', field_type: 'TEXT' },
    { id: 'f-email', field_type: 'EMAIL' },
    { id: 'f-num', field_type: 'NUMBER' },
    { id: 'f-drop', field_type: 'DROPDOWN' },
    { id: 'f-multi', field_type: 'MULTIPLE_CHOICE' },
    { id: 'f-check', field_type: 'CHECKBOX' },
    { id: 'f-date', field_type: 'DATE' },
  ];
  assert.deepEqual(getInitialFormValues(fields), {
    'f-text': '',
    'f-email': '',
    'f-num': '',
    'f-drop': '',
    'f-multi': [],
    'f-check': false,
    'f-date': '',
  });
});

test('canSubmitTeamFormResponse matches backend leader and accepted-member rules', () => {
  const baseTeam = {
    id: 't-1',
    leader_user_id: 'u-leader',
    application: { id: 'app-1', status: 'PENDING' },
    members: [
      { user_id: 'u-leader', invitation_status: 'ACCEPTED' },
      { user_id: 'u-accepted', invitation_status: 'ACCEPTED' },
      { user_id: 'u-pending', invitation_status: 'PENDING' },
      { user_id: 'u-declined', invitation_status: 'DECLINED' },
      { user_id: 'u-expired', invitation_status: 'EXPIRED' },
      { user_id: 'u-notsent', invitation_status: 'NOT_SENT' },
    ],
  };

  assert.equal(canSubmitTeamFormResponse(baseTeam, { id: 'u-leader' }), true);
  assert.equal(canSubmitTeamFormResponse(baseTeam, { id: 'u-accepted' }), true);
  assert.equal(canSubmitTeamFormResponse(baseTeam, { id: 'u-pending' }), false);
  assert.equal(canSubmitTeamFormResponse(baseTeam, { id: 'u-declined' }), false);
  assert.equal(canSubmitTeamFormResponse(baseTeam, { id: 'u-expired' }), false);
  assert.equal(canSubmitTeamFormResponse(baseTeam, { id: 'u-notsent' }), false);
  assert.equal(canSubmitTeamFormResponse(baseTeam, { id: 'u-stranger' }), false);
  assert.equal(
    canSubmitTeamFormResponse({ ...baseTeam, application: null }, { id: 'u-leader' }),
    false
  );
});

test('mapFormSubmitError classifies 401, 403, 404, 409, and 422 responses', () => {
  const e409 = mapFormSubmitError({ status: 409, message: 'Response already submitted.' });
  assert.equal(e409.isAlreadySubmitted, true);
  assert.match(e409.message, /already submitted/i);

  const e422 = mapFormSubmitError({ status: 422, message: 'Invalid answer format.' });
  assert.equal(e422.isValidationError, true);
  assert.equal(e422.message, 'Invalid answer format.');

  const e401 = mapFormSubmitError({ status: 401 });
  assert.equal(e401.isUnauthorized, true);

  const e403 = mapFormSubmitError({ status: 403 });
  assert.equal(e403.isForbidden, true);

  const e404 = mapFormSubmitError({ status: 404 });
  assert.equal(e404.isNotFound, true);
});

test('submitLinkedFormResponse enforces XOR target and submits exact ticket or team payloads', async () => {
  const form = {
    id: 'form-1',
    fields: [
      { id: 'f-name', label: 'Full Name', field_type: 'TEXT', is_required: true, display_order: 1 },
      { id: 'f-notes', label: 'Notes', field_type: 'TEXT', is_required: false, display_order: 2 },
    ],
  };

  let calls = [];
  const mockSubmit = async (token, eventId, payload) => {
    calls.push({ token, eventId, payload });
    return { id: 'resp-1', ...payload };
  };

  // Missing target
  const missingTarget = await submitLinkedFormResponse({
    token: 'tok',
    eventId: 'evt-1',
    form,
    rawValues: { 'f-name': 'Alice' },
    submitFn: mockSubmit,
  });
  assert.equal(missingTarget.ok, false);
  assert.equal(calls.length, 0);

  // Both targets provided
  const bothTargets = await submitLinkedFormResponse({
    token: 'tok',
    eventId: 'evt-1',
    form,
    rawValues: { 'f-name': 'Alice' },
    ticketId: 'tkt-1',
    teamApplicationId: 'app-1',
    submitFn: mockSubmit,
  });
  assert.equal(bothTargets.ok, false);
  assert.equal(calls.length, 0);

  // No active form
  const noForm = await submitLinkedFormResponse({
    token: 'tok',
    eventId: 'evt-1',
    form: null,
    rawValues: {},
    ticketId: 'tkt-1',
    submitFn: mockSubmit,
  });
  assert.equal(noForm.ok, false);
  assert.equal(noForm.isNotFound, true);
  assert.equal(calls.length, 0);

  // Missing auth token
  const noToken = await submitLinkedFormResponse({
    token: null,
    eventId: 'evt-1',
    form,
    rawValues: { 'f-name': 'Alice' },
    ticketId: 'tkt-1',
    submitFn: mockSubmit,
  });
  assert.equal(noToken.ok, false);
  assert.equal(noToken.isUnauthorized, true);
  assert.equal(calls.length, 0);

  // Valid individual ticket submission (omits blank optional field)
  const ticketRes = await submitLinkedFormResponse({
    token: 'tok',
    eventId: 'evt-1',
    form,
    rawValues: { 'f-name': '  Alice  ', 'f-notes': '   ' },
    ticketId: 'tkt-1',
    submitFn: mockSubmit,
  });
  assert.equal(ticketRes.ok, true);
  assert.deepEqual(calls[0], {
    token: 'tok',
    eventId: 'evt-1',
    payload: {
      ticket_id: 'tkt-1',
      answers: [{ field_id: 'f-name', value: 'Alice' }],
    },
  });

  // Valid team application submission
  const teamRes = await submitLinkedFormResponse({
    token: 'tok',
    eventId: 'evt-1',
    form,
    rawValues: { 'f-name': 'Team Alpha', 'f-notes': 'AI track' },
    teamApplicationId: 'app-1',
    submitFn: mockSubmit,
  });
  assert.equal(teamRes.ok, true);
  assert.deepEqual(calls[1], {
    token: 'tok',
    eventId: 'evt-1',
    payload: {
      team_application_id: 'app-1',
      answers: [
        { field_id: 'f-name', value: 'Team Alpha' },
        { field_id: 'f-notes', value: 'AI track' },
      ],
    },
  });

  // Client validation prevents API call
  const invalidRes = await submitLinkedFormResponse({
    token: 'tok',
    eventId: 'evt-1',
    form,
    rawValues: { 'f-name': '' },
    ticketId: 'tkt-1',
    submitFn: mockSubmit,
  });
  assert.equal(invalidRes.ok, false);
  assert.equal(invalidRes.isValidationError, true);
  assert.ok(invalidRes.fieldErrors['f-name']);
  assert.equal(calls.length, 2);

  // Backend 409 propagates cleanly
  const dupRes = await submitLinkedFormResponse({
    token: 'tok',
    eventId: 'evt-1',
    form,
    rawValues: { 'f-name': 'Alice' },
    ticketId: 'tkt-1',
    submitFn: async () => {
      const err = new Error('Already submitted');
      err.status = 409;
      throw err;
    },
  });
  assert.equal(dupRes.ok, false);
  assert.equal(dupRes.isAlreadySubmitted, true);

  // Backend 422 propagates cleanly
  const valRes = await submitLinkedFormResponse({
    token: 'tok',
    eventId: 'evt-1',
    form,
    rawValues: { 'f-name': 'Alice' },
    ticketId: 'tkt-1',
    submitFn: async () => {
      const err = new Error('Backend rejected answer');
      err.status = 422;
      throw err;
    },
  });
  assert.equal(valRes.ok, false);
  assert.equal(valRes.isValidationError, true);
  assert.equal(valRes.message, 'Backend rejected answer');

  // Backend 403 propagates cleanly
  const forbRes = await submitLinkedFormResponse({
    token: 'tok',
    eventId: 'evt-1',
    form,
    rawValues: { 'f-name': 'Alice' },
    ticketId: 'tkt-1',
    submitFn: async () => {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    },
  });
  assert.equal(forbRes.ok, false);
  assert.equal(forbRes.isForbidden, true);
});

test('form builder draft helpers convert, reorder immutably, and gate versioned updates', () => {
  const empty = createEmptyFormFieldDraft();
  assert.equal(empty.field_type, 'TEXT');
  assert.equal(empty.is_required, false);

  const mapped = formFieldToDraft({
    id: 'f-1',
    label: 'Bio',
    field_type: 'TEXT',
    is_required: true,
    validation_rules_json: { multiline: true, min_length: 10, max_length: 200 },
    options_json: null,
  });
  assert.equal(mapped.key, 'f-1');
  assert.equal(mapped.multiline, true);
  assert.equal(mapped.min_length, '10');
  assert.equal(mapped.max_length, '200');

  const drop = formFieldToDraft({
    id: 'f-2',
    label: 'Track',
    field_type: 'DROPDOWN',
    is_required: true,
    options_json: ['AI', 'Web'],
  });
  assert.equal(drop.optionsText, 'AI\nWeb');

  const original = [mapped, drop];
  const reordered = moveFormFieldDraft(original, 1, 0);
  assert.deepEqual(reordered.map((f) => f.key), ['f-2', 'f-1']);
  assert.deepEqual(original.map((f) => f.key), ['f-1', 'f-2']);
  // Out-of-bounds is a no-op
  assert.deepEqual(moveFormFieldDraft(original, 0, -1).map((f) => f.key), ['f-1', 'f-2']);

  assert.equal(shouldConfirmVersionedUpdate(null), false);
  assert.equal(shouldConfirmVersionedUpdate({ id: 'form-1' }), true);
});

test('validateAndBuildFormPayload builds exact payloads for all 7 field types', () => {
  const result = validateAndBuildFormPayload({
    title: '  Hackathon Intake  ',
    isActive: true,
    fields: [
      { label: 'Bio', field_type: 'TEXT', is_required: true, multiline: true, min_length: '5', max_length: '100' },
      { label: 'Email', field_type: 'EMAIL', is_required: true },
      { label: 'Age', field_type: 'NUMBER', is_required: false, min_value: '16', max_value: '99' },
      { label: 'Track', field_type: 'DROPDOWN', is_required: true, optionsText: 'AI\n  Security \n' },
      { label: 'Skills', field_type: 'MULTIPLE_CHOICE', is_required: false, optionsText: 'React\nPython' },
      { label: 'Terms', field_type: 'CHECKBOX', is_required: true },
      { label: 'Arrival', field_type: 'DATE', is_required: false },
    ],
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.equal(result.payload.title, 'Hackathon Intake');
  assert.equal(result.payload.is_active, true);
  assert.equal(result.payload.fields.length, 7);
  assert.deepEqual(result.payload.fields[0], {
    label: 'Bio',
    field_type: 'TEXT',
    is_required: true,
    validation_rules_json: { multiline: true, min_length: 5, max_length: 100 },
    options_json: null,
    display_order: 0,
  });
  assert.deepEqual(result.payload.fields[2], {
    label: 'Age',
    field_type: 'NUMBER',
    is_required: false,
    validation_rules_json: { min_value: 16, max_value: 99 },
    options_json: null,
    display_order: 2,
  });
  assert.deepEqual(result.payload.fields[3].options_json, ['AI', 'Security']);
  assert.equal(result.payload.fields[3].display_order, 3);
  assert.deepEqual(result.payload.fields[4].options_json, ['React', 'Python']);
  assert.equal(result.payload.fields[5].validation_rules_json, null);
  assert.equal(result.payload.fields[6].display_order, 6);
});

test('validateAndBuildFormPayload rejects invalid titles, options, and validation bounds', () => {
  const emptyTitleAndFields = validateAndBuildFormPayload({ title: 'A', fields: [] });
  assert.equal(emptyTitleAndFields.valid, false);
  assert.equal(emptyTitleAndFields.errors.length, 2);

  const invalidFields = validateAndBuildFormPayload({
    title: 'Valid Title',
    fields: [
      { label: '', field_type: 'TEXT' },
      { label: 'Dup', field_type: 'DROPDOWN', optionsText: 'A\nA' },
      { label: 'NoOpts', field_type: 'MULTIPLE_CHOICE', optionsText: '   ' },
      { label: 'BadLen', field_type: 'TEXT', min_length: '20', max_length: '5' },
      { label: 'BadNum', field_type: 'NUMBER', min_value: '10', max_value: '2' },
    ],
  });
  assert.equal(invalidFields.valid, false);
  assert.equal(invalidFields.errors.length, 5);
});

test('formatFormAnswerDisplay formats all field types and empty optional answers clearly', () => {
  assert.equal(formatFormAnswerDisplay(null, 'TEXT'), '— (Not answered)');
  assert.equal(formatFormAnswerDisplay('   ', 'TEXT'), '— (Not answered)');
  assert.equal(formatFormAnswerDisplay('Hello world', 'TEXT'), 'Hello world');
  assert.equal(formatFormAnswerDisplay('user@estin.dz', 'EMAIL'), 'user@estin.dz');
  assert.equal(formatFormAnswerDisplay(42, 'NUMBER'), '42');
  assert.equal(formatFormAnswerDisplay('AI', 'DROPDOWN'), 'AI');
  assert.equal(formatFormAnswerDisplay(['ML', 'Cloud'], 'MULTIPLE_CHOICE'), 'ML, Cloud');
  assert.equal(formatFormAnswerDisplay([], 'MULTIPLE_CHOICE'), '— (No selection)');
  assert.equal(formatFormAnswerDisplay(true, 'CHECKBOX'), 'Yes (Checked)');
  assert.equal(formatFormAnswerDisplay(false, 'CHECKBOX'), 'No (Unchecked)');
  assert.match(formatFormAnswerDisplay('2026-10-14', 'DATE'), /2026/);
});

test('buildFieldMetaMap and normalizeFormResponseForDisplay order answers and avoid raw IDs', () => {
  const forms = [
    {
      id: 'form-1',
      title: 'Intake',
      version_number: 1,
      fields: [
        { id: 'f-b', label: 'Skills', field_type: 'MULTIPLE_CHOICE', display_order: 2 },
        { id: 'f-a', label: 'Consent', field_type: 'CHECKBOX', display_order: 1 },
      ],
    },
  ];
  const metaMap = buildFieldMetaMap(forms);
  const ticketResp = normalizeFormResponseForDisplay(
    {
      id: 'resp-1',
      form_id: 'form-1',
      ticket_id: 'tkt-1',
      team_application_id: null,
      submitted_at: '2026-10-14T10:00:00Z',
      answers: [
        { id: 'a-1', field_id: 'f-b', answer_value_json: ['AI', 'Web'] },
        { id: 'a-2', field_id: 'f-a', answer_value_json: true },
        { id: 'a-3', field_id: 'f-archived', answer_value_json: 'Legacy note' },
      ],
    },
    metaMap
  );

  assert.equal(ticketResp.registrationType, 'Individual Ticket');
  assert.deepEqual(
    ticketResp.answers.map((a) => [a.label, a.fieldType, a.displayValue]),
    [
      ['Consent', 'CHECKBOX', 'Yes (Checked)'],
      ['Skills', 'MULTIPLE_CHOICE', 'AI, Web'],
      ['Archived Field #3', null, 'Legacy note'],
    ]
  );

  const teamResp = normalizeFormResponseForDisplay(
    { id: 'resp-2', form_id: 'form-1', team_application_id: 'app-1', answers: [] },
    metaMap
  );
  assert.equal(teamResp.registrationType, 'Team Application');
  assert.deepEqual(teamResp.answers, []);
});

test('computeResponsePagination and parseFormResponsesQuery handle boundaries and safe UUIDs', () => {
  assert.deepEqual(computeResponsePagination({ total: 0, limit: 20, offset: 0 }), {
    currentPage: 1,
    pageCount: 1,
    hasPrev: false,
    hasNext: false,
    prevOffset: 0,
    nextOffset: 20,
    start: 0,
    end: 0,
    total: 0,
  });

  assert.deepEqual(computeResponsePagination({ total: 45, limit: 20, offset: 20 }), {
    currentPage: 2,
    pageCount: 3,
    hasPrev: true,
    hasNext: true,
    prevOffset: 0,
    nextOffset: 40,
    start: 21,
    end: 40,
    total: 45,
  });

  const evt = '11111111-1111-1111-1111-111111111111';
  const frm = '22222222-2222-2222-2222-222222222222';
  assert.deepEqual(parseFormResponsesQuery(`#form-responses?event=${evt}&form=${frm}`), {
    eventId: evt,
    formId: frm,
  });
  assert.deepEqual(parseFormResponsesQuery('#form-responses?event=bad-id&token=secret'), {
    eventId: null,
    formId: null,
  });
});

test('resolveSelectedResponseEvent applies initial URL event once and preserves manual switching', () => {
  const events = [{ id: 'evt-a' }, { id: 'evt-b' }];

  // Initial load picks URL event
  const first = resolveSelectedResponseEvent({
    authorizedEvents: events,
    initialEventId: 'evt-b',
    currentEventId: '',
    hasAppliedInitial: false,
  });
  assert.deepEqual(first, { nextEventId: 'evt-b', appliedInitial: true });

  // After user manually selects evt-a, effect does NOT snap back to evt-b
  const afterManualSwitch = resolveSelectedResponseEvent({
    authorizedEvents: events,
    initialEventId: 'evt-b',
    currentEventId: 'evt-a',
    hasAppliedInitial: true,
  });
  assert.deepEqual(afterManualSwitch, { nextEventId: 'evt-a', appliedInitial: true });

  // Unauthorized initial event falls back to first authorized event
  const unauthorizedInitial = resolveSelectedResponseEvent({
    authorizedEvents: events,
    initialEventId: 'evt-other',
    currentEventId: '',
    hasAppliedInitial: false,
  });
  assert.deepEqual(unauthorizedInitial, { nextEventId: 'evt-a', appliedInitial: true });

  // Empty authorized list clears selection
  const empty = resolveSelectedResponseEvent({
    authorizedEvents: [],
    initialEventId: 'evt-b',
    currentEventId: 'evt-b',
    hasAppliedInitial: true,
  });
  assert.deepEqual(empty, { nextEventId: '', appliedInitial: true });
});

test('createRequestGuard ignores stale overlapping requests and invalidates on unmount', () => {
  const guard = createRequestGuard();
  const req1 = guard.next();
  assert.equal(guard.isLatest(req1), true);

  // Second request supersedes first
  const req2 = guard.next();
  assert.equal(guard.isLatest(req1), false);
  assert.equal(guard.isLatest(req2), true);

  // Unmount invalidation rejects any in-flight request
  guard.invalidate();
  assert.equal(guard.isLatest(req2), false);
});
