// What the Kin should know now. What becomes of it is in sync-notes.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readWanted, wantedNotes } from '../../run/wanted-notes.js';
import { KEYS } from '../../src/core/communication/config.js';
import { sleepAfter } from '../../src/core/sleep/sleep.js';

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

test('when nobody knows, every key is unknown, and the log says no more than that', () => {
  const lines = [];
  const sleepOf = () => { throw new Error('PRIVATE'); };
  const wanted = readWanted(() => wantedNotes({ ...known, sleepOf }), (line) => lines.push(line));
  assert.deepEqual(wanted, { notes: {}, unknown: Object.values(KEYS) });
  assert.deepEqual(lines, ['refused: the notes could not be made']);
});
