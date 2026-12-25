import test from 'node:test';
import assert from 'node:assert/strict';

import {
  formatWeatherHeadline,
  formatWeatherTimestamp,
  getWeatherUnavailableMessage,
} from './weatherHelpers.js';

test('formatWeatherHeadline renders live and stale forecasts and hides unavailable ones', () => {
  assert.equal(
    formatWeatherHeadline({ status: 'AVAILABLE', temperature_c: 21.4, condition: 'Clear sky' }),
    '21°C · Clear sky'
  );
  assert.equal(
    formatWeatherHeadline({ status: 'STALE', temperature_c: 18.8, condition: 'Partly cloudy' }),
    '19°C · Partly cloudy'
  );
  assert.equal(
    formatWeatherHeadline({ status: 'UNAVAILABLE', temperature_c: 20, condition: 'Clear sky' }),
    null
  );
  assert.equal(formatWeatherHeadline({ status: 'NOT_OUTDOOR' }), null);
});

test('getWeatherUnavailableMessage returns clear status messages', () => {
  assert.match(getWeatherUnavailableMessage({ status: 'NOT_OUTDOOR' }), /Indoor/);
  assert.match(getWeatherUnavailableMessage({ status: 'MISSING_COORDINATES' }), /coordinates/);
  assert.match(getWeatherUnavailableMessage({ status: 'OUT_OF_RANGE' }), /7 days/);
  assert.equal(
    getWeatherUnavailableMessage({ status: 'UNAVAILABLE', message: 'Upstream timeout.' }),
    'Upstream timeout.'
  );
});

test('formatWeatherTimestamp handles valid and invalid ISO timestamps safely', () => {
  assert.equal(formatWeatherTimestamp(null), null);
  assert.equal(formatWeatherTimestamp('not-a-date'), null);
  assert.ok(formatWeatherTimestamp('2026-12-27T10:00:00Z'));
});
