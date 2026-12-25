import test from 'node:test';
import assert from 'node:assert/strict';

import { ApiError } from './client.js';
import {
  activateEventForm,
  createEventForm,
  deactivateEventForm,
  getActiveEventForm,
  listEventFormResponses,
  listEventForms,
  submitEventFormResponse,
  updateEventForm,
} from './forms.js';

function mockFetch(handler) {
  const original = globalThis.fetch;
  globalThis.fetch = handler;
  return () => {
    globalThis.fetch = original;
  };
}

function jsonResponse(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name) => (name.toLowerCase() === 'content-type' ? 'application/json' : null),
    },
    json: async () => data,
  };
}

test('forms API wrappers hit all 8 exact endpoints with expected methods, auth, query, and payloads', async () => {
  const calls = [];
  const restore = mockFetch(async (url, opts) => {
    calls.push({ url, opts });
    return jsonResponse(200, {});
  });

  const createPayload = {
    title: 'Registration Form',
    is_active: true,
    fields: [{ label: 'Track', field_type: 'DROPDOWN', is_required: true, options_json: ['AI', 'Web'], display_order: 0 }],
  };
  const updatePayload = { title: 'Registration Form v2', is_active: true };
  const submitPayload = {
    ticket_id: 'tkt-1',
    answers: [{ field_id: 'fld-1', value: 'AI' }],
  };

  try {
    await createEventForm('jwt-mgr', 'evt-1', createPayload);
    await listEventForms('jwt-mgr', 'evt-1');
    await updateEventForm('jwt-mgr', 'evt-1', 'form-1', updatePayload);
    await activateEventForm('jwt-mgr', 'evt-1', 'form-1');
    await deactivateEventForm('jwt-mgr', 'evt-1', 'form-1');
    await getActiveEventForm('evt-1');
    await getActiveEventForm('evt-1', { token: 'jwt-mgr' });
    await submitEventFormResponse('jwt-user', 'evt-1', submitPayload);
    await listEventFormResponses('jwt-org', 'evt-1', { formId: 'form-1', limit: 25, offset: 50 });

    assert.deepEqual(
      calls.map((c) => ({ url: c.url, method: c.opts.method })),
      [
        { url: 'http://127.0.0.1:8000/api/v1/events/evt-1/forms', method: 'POST' },
        { url: 'http://127.0.0.1:8000/api/v1/events/evt-1/forms', method: 'GET' },
        { url: 'http://127.0.0.1:8000/api/v1/events/evt-1/forms/form-1', method: 'PUT' },
        { url: 'http://127.0.0.1:8000/api/v1/events/evt-1/forms/form-1/activate', method: 'POST' },
        { url: 'http://127.0.0.1:8000/api/v1/events/evt-1/forms/form-1/deactivate', method: 'POST' },
        { url: 'http://127.0.0.1:8000/api/v1/events/evt-1/form', method: 'GET' },
        { url: 'http://127.0.0.1:8000/api/v1/events/evt-1/form', method: 'GET' },
        { url: 'http://127.0.0.1:8000/api/v1/events/evt-1/form/responses', method: 'POST' },
        {
          url: 'http://127.0.0.1:8000/api/v1/events/evt-1/form/responses?form_id=form-1&limit=25&offset=50',
          method: 'GET',
        },
      ]
    );

    assert.deepEqual(JSON.parse(calls[0].opts.body), createPayload);
    assert.deepEqual(JSON.parse(calls[2].opts.body), updatePayload);
    assert.equal(calls[3].opts.body, undefined);
    assert.equal(calls[4].opts.body, undefined);
    assert.equal(calls[5].opts.headers.Authorization, undefined);
    assert.equal(calls[6].opts.headers.Authorization, 'Bearer jwt-mgr');
    assert.deepEqual(JSON.parse(calls[7].opts.body), submitPayload);
    assert.equal(calls[7].opts.headers.Authorization, 'Bearer jwt-user');
    assert.equal(calls[8].opts.headers.Authorization, 'Bearer jwt-org');
  } finally {
    restore();
  }
});

test('forms API wrappers propagate 403, 404, 409, and 422 ApiError cleanly', async () => {
  const cases = [
    { status: 403, detail: "Missing organizer permission 'VIEW_FORM_RESPONSES' for this event." },
    { status: 404, detail: 'No active registration form found for this event.' },
    { status: 409, detail: 'A form response has already been submitted for this ticket.' },
    { status: 422, detail: "Field 'Email' must be a valid email address." },
  ];

  for (const tc of cases) {
    const restore = mockFetch(async () => jsonResponse(tc.status, { detail: tc.detail }));
    try {
      await assert.rejects(
        () => submitEventFormResponse('jwt', 'evt-1', { ticket_id: 't-1', answers: [] }),
        (err) => err instanceof ApiError && err.status === tc.status && err.message === tc.detail
      );
    } finally {
      restore();
    }
  }
});
