// What to tell the Kin and what to take back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DamagedFile } from '../../../src/core/saved.js';
import { KEYS } from '../../../src/core/communication/config.js';
import { isGoodNote, planNotes, readScene, restartScene } from '../../../src/core/communication/notes.js';

const now = new Date('2026-12-22T10:00:00.000Z');
const { SLEEP, DREAM } = KEYS;
const note = (fields) => ({ text: 'You are asleep.', until: '2026-12-22T12:00:00.000Z', sure: true, ...fields });
const ENDED = { until: '2026-12-22T10:00:00.000Z' };
const want = (text = 'You are asleep.', hours = 8) => ({ [SLEEP]: { text, hours } });
const tell = (text = 'You are asleep.', hours = 8) => ({ do: 'tell', key: SLEEP, text, hours });

test('only sleep and dream have a key', () => {
  assert.deepEqual(Object.values(KEYS), ['clotheskin.sleep', 'clotheskin.dream']);
});

test('nothing wanted, nothing told: nothing to do', () => assert.deepEqual(planNotes({}, {}, now), []));

test('a new note is told; the same one in place is not', () => {
  assert.deepEqual(planNotes(want(), {}, now), [tell()]);
  assert.deepEqual(planNotes(want(), { [SLEEP]: note() }, now), []);
  assert.deepEqual(planNotes(want('You are asleep.', 100), { [SLEEP]: note() }, now), [], 'other hours alone change nothing');
});

test('an end later than the wanted hours allow, by more than an hour, was written by a clock that was ahead: told again', () => {
  const until = (iso, hours) => planNotes(want('You are asleep.', hours), { [SLEEP]: note({ until: iso }) }, now);
  assert.deepEqual(until('2026-12-22T19:00:00.000Z', 8), [], 'an hour later is still believed');
  assert.deepEqual(until('2026-12-22T19:00:00.001Z', 8), [tell()]);
  assert.deepEqual(until('2027-12-22T19:00:00.001Z', 168), [tell('You are asleep.', 168)]);
  const waits = { sure: false, failed: { do: 'tell', times: 1, at: '2026-12-22T10:15:00.000Z' } };
  assert.deepEqual(planNotes(want(), { [SLEEP]: note({ until: '2027-12-22T19:00:00.000Z', ...waits }) }, now), [], 'a refused one still waits');
  assert.deepEqual(planNotes({}, { [SLEEP]: note({ until: '2027-12-22T19:00:00.000Z' }) }, now), [{ do: 'takeBack', key: SLEEP }]);
});

test('another text, an unknown outcome or a note that ended: told again', () => {
  assert.deepEqual(planNotes(want('You woke up.'), { [SLEEP]: note() }, now), [tell('You woke up.')]);
  assert.deepEqual(planNotes(want(), { [SLEEP]: note({ sure: false }) }, now), [tell()]);
  assert.deepEqual(planNotes(want(), { [SLEEP]: note(ENDED) }, now), [tell()]);
});

test('no longer wanted: taken back while it may be in place, forgotten when it ended', () => {
  assert.deepEqual(planNotes({}, { [SLEEP]: note() }, now), [{ do: 'takeBack', key: SLEEP }]);
  assert.deepEqual(planNotes({}, { [SLEEP]: note({ sure: false }) }, now), [{ do: 'takeBack', key: SLEEP }]);
  assert.deepEqual(planNotes({}, { [SLEEP]: note(ENDED) }, now), [{ do: 'forget', key: SLEEP }]);
});

test('nobody knows whether it is wanted: it stays, and is forgotten when it ended', () => {
  assert.deepEqual(planNotes({}, { [SLEEP]: note(), [DREAM]: note() }, now, [SLEEP]), [{ do: 'takeBack', key: DREAM }]);
  assert.deepEqual(planNotes({}, { [SLEEP]: note({ sure: false }) }, now, [SLEEP]), []);
  assert.deepEqual(planNotes({}, { [SLEEP]: note(ENDED) }, now, [SLEEP]), [{ do: 'forget', key: SLEEP }]);
});

test('takebacks come before tells', () => {
  const steps = planNotes(want(), { [DREAM]: note() }, now);
  assert.deepEqual(steps.map((step) => step.do), ['takeBack', 'tell']);
});

test('a note outside the limits is a mistake of the module', () => {
  assert.equal(planNotes(want('x'.repeat(1000), 168), {}, now).length, 1);
  for (const [text, hours] of [['', 1], ['  ', 1], ['x'.repeat(1001), 1], ['two\nlines', 1], ['a\u2028b', 1], [7, 1], ['x', 0], ['x', -1], ['x', 169], ['x', NaN], ['x', '8']]) {
    assert.throws(() => planNotes(want(text, hours), {}, now), TypeError, `${text} for ${hours}`);
  }
  assert.throws(() => planNotes({ 'clotheskin.outfit': { text: 'x', hours: 1 } }, {}, now), TypeError);
});

test('a note can be checked on its own', () => {
  assert.equal(isGoodNote([SLEEP, { text: 'You are asleep.', hours: 8 }]), true);
  for (const entry of [[SLEEP, null], [SLEEP, { text: '', hours: 1 }], ['clotheskin.outfit', { text: 'x', hours: 1 }]]) assert.equal(isGoodNote(entry), false);
});

test('a note is cleaned like a question, and is then the same note', () => {
  assert.deepEqual(planNotes(want('A <b>"red"</b> [door]'), {}, now), [tell("A b 'red' /b door")]);
  assert.deepEqual(planNotes(want('A <b>"red"</b> [door]'), { [SLEEP]: note({ text: "A b 'red' /b door" }) }, now), []);
  assert.throws(() => planNotes(want('<>'), {}, now), TypeError);
});

test('after a refusal the same call waits, the opposite one does not', () => {
  const failed = (what, at) => ({ [SLEEP]: note({ sure: false, failed: { do: what, times: 1, at: `2026-12-22T${at}:00.000Z` } }) });
  assert.deepEqual(planNotes(want(), failed('tell', '10:15'), now), []);
  assert.deepEqual(planNotes(want(), failed('tell', '10:00'), now), [tell()]);
  assert.deepEqual(planNotes({}, failed('tell', '10:15'), now), [{ do: 'takeBack', key: SLEEP }]);
  assert.deepEqual(planNotes({}, failed('takeBack', '10:15'), now), []);
  assert.deepEqual(planNotes(want(), failed('tell', '22:00'), now), [tell()], 'a clock that was wrong blocks nothing');
});

test('a wait belongs to its text: another text is told at once', () => {
  const told = { [SLEEP]: note({ sure: false, failed: { do: 'tell', times: 3, at: '2026-12-22T10:45:00.000Z' } }) };
  assert.deepEqual(planNotes(want(), told, now), []);
  assert.deepEqual(planNotes(want('You are awake.'), told, now), [tell('You are awake.')]);
});

test('starting over after damage: both keys may be in place for the selected Kin', () => {
  const { told } = restartScene('k1', now);
  assert.deepEqual(Object.keys(told.k1), [SLEEP, DREAM]);
  assert.deepEqual(planNotes({}, told.k1, now).map((step) => step.do), ['takeBack', 'takeBack']);
  assert.equal(told.k1[SLEEP].until, '2026-12-29T10:00:00.000Z');
  assert.deepEqual(readScene(JSON.stringify(restartScene('k1', now))), restartScene('k1', now));
  assert.deepEqual(restartScene(null, now), readScene(null));
});

test('scene.json: missing gives nothing told, damaged is said to be damaged', () => {
  assert.deepEqual(readScene(null), { v: 1, told: {} });
  const scene = { v: 1, told: { k1: { [SLEEP]: note() } }, outfit: 'of a later version' };
  assert.deepEqual(readScene(JSON.stringify(scene)), scene);
  for (const text of ['', '{', '[]', '{"v":2}', '{"v":1,"told":[]}', '{"v":1,"told":{"k1":5}}', '{"v":1,"told":{"k1":{"a":{"text":"x"}}}}']) {
    assert.throws(() => readScene(text), DamagedFile, text);
  }
});
