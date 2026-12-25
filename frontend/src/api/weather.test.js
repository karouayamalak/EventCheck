import test from 'node:test';
import assert from 'node:assert/strict';

import { getEventWeather } from './weather.js';

test('getEventWeather hits GET /api/v1/events/{event_id}/weather with optional token', async () => {
  const calls = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return new Response(
      JSON.stringify({ event_id: 'ev-1', status: 'AVAILABLE', temperature_c: 21.4 }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    const res = await getEventWeather('ev-1', { token: 'tok-123' });
    assert.equal(res.status, 'AVAILABLE');
    assert.equal(calls.length, 1);
    assert.ok(calls[0].url.endsWith('/api/v1/events/ev-1/weather'));
    assert.equal(calls[0].init.headers.Authorization, 'Bearer tok-123');
  } finally {
    globalThis.fetch = origFetch;
  }
});
