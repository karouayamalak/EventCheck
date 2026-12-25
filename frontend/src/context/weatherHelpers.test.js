import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeEventCountdown,
  formatDailyCardDate,
  formatWeatherHeadline,
  formatWeatherTimestamp,
  getWeatherGlyphType,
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

test('formatDailyCardDate parses YYYY-MM-DD without shifting day', () => {
  const res = formatDailyCardDate('2027-02-05');
  assert.equal(res.label, 'Feb 5');
  assert.ok(res.weekday.length >= 3);
  assert.deepEqual(formatDailyCardDate(null), { weekday: '', label: '' });
});

test('computeEventCountdown distinguishes upcoming, in_progress, ended, and unknown', () => {
  const base = Date.parse('2027-02-05T09:00:00Z');
  const endIso = '2027-02-07T18:00:00Z';

  const upcoming = computeEventCountdown(
    '2027-02-05T09:00:00Z',
    endIso,
    base - (2 * 86400 + 3 * 3600 + 15 * 60 + 42) * 1000
  );
  assert.equal(upcoming.phase, 'upcoming');
  assert.equal(upcoming.days, 2);
  assert.equal(upcoming.hours, 3);
  assert.equal(upcoming.minutes, 15);
  assert.equal(upcoming.seconds, 42);

  assert.equal(
    computeEventCountdown('2027-02-05T09:00:00Z', endIso, base + 3600 * 1000).phase,
    'in_progress'
  );
  assert.equal(
    computeEventCountdown('2027-02-05T09:00:00Z', endIso, Date.parse(endIso) + 1000).phase,
    'ended'
  );
  assert.equal(computeEventCountdown(null, null, base).phase, 'unknown');
});

test('getWeatherGlyphType maps WMO codes accurately', () => {
  assert.equal(getWeatherGlyphType(0), 'sunny');
  assert.equal(getWeatherGlyphType(2), 'partly-cloudy');
  assert.equal(getWeatherGlyphType(3), 'cloudy');
  assert.equal(getWeatherGlyphType(61), 'rain');
  assert.equal(getWeatherGlyphType(95), 'storm');
  assert.equal(getWeatherGlyphType(73), 'snow');
  assert.equal(getWeatherGlyphType(null), 'cloudy');
});
