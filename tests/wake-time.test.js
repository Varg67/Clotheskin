// The wake-up time in the sleep answer, read against the person's clock: a bare hour is the next plausible wake-up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../run/program.js';
import { parseClockTime, parseSleepAnswer } from '../src/core/sleep.js';
import { fakeKindroid } from './support/fake-kindroid.js';

const tz = 'America/Sao_Paulo';
/** The time read from an answer given at `time` on the person's clock; undefined when it stays unread. */
const read = (value, time) => /** @type {any} */ (parseSleepAnswer(JSON.stringify({ sleeping: true, wake_at: value }),
  time && { now: new Date(`2026-11-20T${time}:00-03:00`), tz })).wakeAt;

for (const value of [7, '7', '07', '7h', '7 h', '07h', 'at 7', 'seven', "seven o'clock", 'tomorrow morning at 7', '7 tomorrow morning', 'at 7 in the morning tomorrow', '7 da manhã', '7h da manhã', 'às 7', '7 horas', 'in 8 hours', '8 hours from now', 'em 8 horas', 'about 7ish']) {
  test(`goodnight at 23:00, waking up ${JSON.stringify(value)}`, () => assert.equal(read(value, '23:00'), '07:00'));
}
for (const value of [730, '730', '0730', 'half past seven', 'half past 7', 'seven thirty', '7 e meia', 'sete e meia da manhã', 'tomorrow at half past seven', 'half past seven in the morning', 'in 8.5 hours', 'in 8 and a half hours']) {
  test(`goodnight at 23:00, waking up ${JSON.stringify(value)} (half an hour later)`, () => assert.equal(read(value, '23:00'), '07:30'));
}

for (const [time, value, wakeAt] of [
  ['14:00', '4', '16:00'], ['14:00', 'around 4', '16:00'], ['14:00', 'in 2 hours', '16:00'], ['14:00', 'in an hour', '15:00'], ['14:00', 'in 45 minutes', '14:45'], ['14:00', 'half past three', '15:30'],
  ['14:00', '4 da tarde', '16:00'], ['13:00', 2, '14:00'], ['12:30', '1', '13:00'], ['22:00', '10', '10:00'], ['22:00', '11', '11:00'], ['23:30', '12', '12:00'], ['02:00', '7', '07:00'], ['03:00', '11', '11:00'],
  ['06:00', '7', '07:00'], ['06:00', '2', '14:00'], ['23:00', '19', '19:00'], ['16:30', '5', '17:00'], ['20:00', '6', '06:00'], ['23:30', 'in 45 minutes', '00:15'], ['14:00', 'tomorrow at 7', '07:00'],
  // In the evening it is the morning, not a short sleep.
  ['20:30', '10', '10:00'], ['20:30', 'at 10', '10:00'], ['20:00', 'around 10', '10:00'], ['19:00', 'at 9', '09:00'], ['20:00', '9', '09:00'], ['18:00', 'at 8', '08:00'], ['18:30', '8', '08:00'],
  ['18:00', '7', '07:00'], ['21:30', 'around 11', '11:00'], ['17:00', '6', '18:00']]) {
  test(`at ${time}, ${JSON.stringify(value)} is ${wakeAt}`, () => assert.equal(read(value, time), wakeAt));
}

for (const [time, value] of [['18:00', '6:'], ['17:00', '8 to 9'], ['02:00', '3'], ['23:00', 0], ['23:00', '0'], ['23:00', '00'], ['23:00', 'ten to seven'], ['20:30', '10 to 7'], ['23:00', 'at five to eight'], ['23:00', 'ten to seven in the morning'], ['23:00', '1'], ['14:00', '2'], ['23:00', '25'], ['23:00', '7.5'], ['23:00', '7:3'], ['23:00', '775'], ['23:00', null], ['23:00', true], ['23:00', 'morning'],
  ['23:00', 'tomorrow'], ['23:00', 'seven dwarfs'], ['23:00', 'between 7 and 8'], ['23:00', 'when Ari is back at 7 or the cat'], ['23:00', '7 days'], ['23:00', 'in 7'], ['23:00', '-7'], ['23:00', '13 pm']]) {
  test(`at ${time}, ${JSON.stringify(value)} stays unread`, () => assert.equal(read(value, time), undefined));
}

test('without the time of the question a bare hour cannot be chosen, and a clock time is still strict', () => {
  for (const value of [7, '7', '7h', 730, 'half past seven', 'in 8 hours']) assert.equal(read(value), undefined, String(value));
  for (const value of ['7', '7h', '730', 'seven']) assert.equal(parseClockTime(value), null, value);
});

for (const [value, start, wakeAt] of [['7', '2026-11-20T23:00:00-03:00', '2026-11-21T10:00:00.000Z'], ['7h', '2026-11-20T23:00:00-03:00', '2026-11-21T10:00:00.000Z'],
  ['4', '2026-11-20T14:00:00-03:00', '2026-11-20T19:00:00.000Z']]) {
  test(`the app starts the sleep at ${start.slice(11, 16)} with the answer "${value}"`, async () => {
    const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', intervalS: 900 }, now: start });
    k.answers.reading.push(JSON.stringify({ location: 'in bed', pose: 'lying in bed', action: 'sleeping' }));
    k.answers.sleep.push(JSON.stringify({ sleeping: true, wake_at: value }));
    await runProgram({ event: { trigger: 'schedule' }, kin: k.kin, clock: k.clock, retryAfterMs: 0 });
    assert.equal(k.entry().sleep?.wakeAt, wakeAt);
    assert.deepEqual(k.asks(), ['reading', 'sleep']);
  });
}
