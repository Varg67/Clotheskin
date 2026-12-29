// What the Kin should know now. What becomes of it is in sync-notes.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readWanted, wantedNotes } from '../../run/wanted-notes.js';
import { KEYS } from '../../src/core/communication/config.js';
import { sleepAfter, withDream } from '../../src/core/sleep/sleep.js';

const EVENING = '2026-12-22T23:15:00.000Z';
const MORNING = '2026-12-23T07:30:00.000Z';
const asleep = sleepAfter(null, 'yes', EVENING);
const sleeps = { k1: sleepAfter(asleep, 'no', MORNING), k2: asleep };
const known = { kinId: 'k1', now: new Date(MORNING), tz: 'UTC', sleepOf: (kinId) => sleeps[kinId] ?? null };

test('the sleep of the chosen Kin once it is over, and nothing of any other', () => {
  assert.deepEqual(wantedNotes(known), { [KEYS.SLEEP]: { text: 'Your last sleep was from about 23:15 to about 07:30.', hours: 12 } });
  assert.deepEqual(wantedNotes({ ...known, kinId: 'k2' }), {}, 'one that sleeps');
  assert.deepEqual(wantedNotes({ ...known, kinId: 'k3' }), {}, 'one of which nothing is known');
  assert.deepEqual(wantedNotes({ ...known, tz: null }), {});
  assert.deepEqual(wantedNotes({ ...known, now: new Date('2026-12-23T19:30:00.000Z') }), {}, '12 hours after its end');
  assert.deepEqual(wantedNotes({ ...known, now: new Date('2026-12-20T07:30:00.000Z') }), {}, 'written by a clock that was days ahead');
});

test('the dream beside the sleep, also without a known time zone, and gone with it', () => {
  const dreamt = { ...known, sleepOf: () => withDream(sleeps.k1, { said: 'yes', text: 'I was walking on a beach' }) };
  const note = { text: 'Earlier, while you slept, you dreamed this: I was walking on a beach.', hours: 12 };
  assert.deepEqual(wantedNotes(dreamt), { ...wantedNotes(known), [KEYS.DREAM]: note });
  assert.deepEqual(wantedNotes({ ...dreamt, tz: null }), { [KEYS.DREAM]: note });
  assert.deepEqual(wantedNotes({ ...dreamt, now: new Date('2026-12-23T19:30:00.000Z') }), {});
  assert.deepEqual(wantedNotes({ ...dreamt, now: new Date('2026-12-20T07:30:00.000Z') }), {}, 'written by a clock that was days ahead');
  const none = withDream(sleeps.k1, { said: 'no', text: null });
  assert.deepEqual(wantedNotes({ ...known, sleepOf: () => none }), wantedNotes(known));
});

test('a note that cannot be made or is outside the limits stops no other, and its key is unknown', () => {
  const night = withDream(sleeps.k1, { said: 'yes', text: 'I ran' });
  const isTold = { [KEYS.SLEEP]: 'Your last sleep was from about 23:15 to about 07:30.', [KEYS.DREAM]: 'Earlier, while you slept, you dreamed this: I ran.' };
  const cases = [
    [KEYS.SLEEP, { ...night, since: 'PRIVATE' }], // its hour cannot be written
    [KEYS.DREAM, { ...night, dream: { said: 'yes', text: { PRIVATE: 1 } } }],
    [KEYS.DREAM, { ...night, dream: { said: 'yes', text: 'PRIVATE '.repeat(1000) } }],
  ];
  for (const [bad, saved] of cases) {
    const lines = [];
    const { notes, unknown } = readWanted(() => wantedNotes({ ...known, sleepOf: () => saved }), (line) => lines.push(line));
    const other = Object.values(KEYS).find((key) => key !== bad);
    assert.deepEqual([unknown, Object.keys(notes), notes[other].text], [[bad], [other], isTold[other]]);
    assert.deepEqual(lines, [`refused a note outside the limits: ${bad}`]);
  }
});

test('when nobody knows, every key is unknown, and the log says no more than that', () => {
  const lines = [];
  const sleepOf = () => { throw new Error('PRIVATE'); };
  const wanted = readWanted(() => wantedNotes({ ...known, sleepOf }), (line) => lines.push(line));
  assert.deepEqual(wanted, { notes: {}, unknown: Object.values(KEYS) });
  assert.deepEqual(lines, ['refused: the notes could not be made']);
});
