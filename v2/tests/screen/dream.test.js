// What the card of the sleep says of a dream, by docs/modules/dream.md. How it looks is tested in screen.browser.cjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sleepAfter, withDream } from '../../src/core/sleep/sleep.js';
import { dreamText } from '../../src/screen/dream-text.js';

const at = (time) => `2026-12-22T${time}.000Z`;
const NIGHT = sleepAfter(sleepAfter(null, 'yes', '2026-12-21T23:15:00.000Z'), 'no', at('07:30:00'));
const nap = (since, until) => sleepAfter(sleepAfter(null, 'yes', at(since)), 'no', at(until));
const viewAt = (time, rest) => ({ now: Date.parse(at(time)), ahead: 0, state: null, kin: { id: 'k1', name: 'Isa' }, ...rest });
const YET = 'Isa has not told a dream yet.';

test('stories 38 to 40: the dream in the words of the Kin, no dream, and one that is not known', () => {
  const told = (said, text = null) => dreamText(withDream(NIGHT, { said, text }), viewAt('08:00:00'));
  assert.equal(told('yes', 'I was walking on a beach'), 'Dream: I was walking on a beach.');
  assert.equal(told('yes', 'Was it me?'), 'Dream: Was it me?');
  assert.equal(told('no'), 'No dream remembered.');
  assert.equal(told('unknown'), 'The dream is not known.');
});

test('a dream that was told stays for as long as its sleep is shown', () => {
  assert.equal(dreamText(withDream(NIGHT, { said: 'yes', text: 'I fell.' }), viewAt('19:29:00')), 'Dream: I fell.');
});

test('stories 41 and 42: without a reply it says so for 3 hours after the sleep', () => {
  for (const time of ['07:30:00', '08:00:00', '10:30:00']) assert.equal(dreamText(NIGHT, viewAt(time)), YET, time);
  for (const time of ['10:30:01', '11:00:00']) assert.equal(dreamText(NIGHT, viewAt(time)), null, time);
  assert.equal(dreamText(NIGHT, viewAt('08:00:00', { kin: null })), 'The Kin has not told a dream yet.');
});

test('stories 8, 9 and 43: only a sleep of 3 hours or more has a dream to tell', () => {
  assert.equal(dreamText(nap('14:00:00', '17:00:00'), viewAt('17:10:00')), YET);
  assert.equal(dreamText(nap('14:00:00', '16:45:00'), viewAt('17:10:00')), null);
  assert.equal(dreamText(nap('14:15:00', '15:15:00'), viewAt('15:20:00')), null);
});

test('the 3 hours go by the time of Kindroid, not by that of the phone', () => {
  const HOUR_MS = 3600000;
  assert.equal(dreamText(NIGHT, viewAt('11:00:00', { ahead: HOUR_MS })), YET, 'a phone that is ahead: 10:00');
  assert.equal(dreamText(NIGHT, viewAt('10:00:00', { state: { lastStartAt: at('10:45:00') } })), null, 'a phone that is behind');
});
