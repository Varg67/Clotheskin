// What to tell the Kin and what to take back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DamagedFile } from '../../../src/core/saved.js';
import { KEYS, planNotes, readScene } from '../../../src/core/communication/notes.js';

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

test('scene.json: missing gives nothing told, damaged is said to be damaged', () => {
  assert.deepEqual(readScene(null), { v: 1, told: {} });
  const scene = { v: 1, told: { k1: { [SLEEP]: note() } }, outfit: 'of a later version' };
  assert.deepEqual(readScene(JSON.stringify(scene)), scene);
  for (const text of ['', '{', '[]', '{"v":2}', '{"v":1,"told":[]}', '{"v":1,"told":{"k1":5}}', '{"v":1,"told":{"k1":{"a":{"text":"x"}}}}']) {
    assert.throws(() => readScene(text), DamagedFile, text);
  }
});
