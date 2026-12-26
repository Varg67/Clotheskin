import test from 'node:test';
import assert from 'node:assert/strict';
import { wallClock } from '../../src/core/time.js';

test('the clock on the wall: weekday and time, also in odd zones, for every form of a moment', () => {
  const moment = '2026-12-22T17:30:00.000Z';
  const shown = [['America/Sao_Paulo', 'Tuesday', '14:30'], ['Asia/Kathmandu', 'Tuesday', '23:15'], ['America/St_Johns', 'Tuesday', '14:00'],
    ['Pacific/Kiritimati', 'Wednesday', '07:30'], ['UTC', 'Tuesday', '17:30']];
  for (const [tz, weekday, time] of shown) for (const form of [moment, new Date(moment), Date.parse(moment)]) {
    assert.deepEqual(wallClock(tz)(form), { weekday, time }, tz);
  }
  assert.equal(wallClock('UTC')('2026-12-22T00:05:00.000Z').time, '00:05', 'midnight is 00, never 24');
});

test('a zone that is not known has no clock', () => {
  for (const tz of [undefined, null, '', 'Mars/Base', '../etc']) assert.equal(wallClock(tz), null, String(tz));
});
