import test from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../run/program.js';
import { cleanAction } from '../src/core/phrases.js';
import { looksAsleep } from '../src/core/sleep.js';
import { ACTION } from '../src/core/state.js';
import { fakeKindroid } from './support/fake-kindroid.js';

async function read(k, fields) {
  k.answers.reading.splice(0, Infinity, JSON.stringify(fields));
  const result = await runProgram({
    event: { trigger: 'action', action: ACTION, input: { kin: 'k1', op: 'read' } },
    kin: k.kin, clock: k.clock, retryAfterMs: 0,
  });
  assert.ok(result.ok, result.message);
  k.advance(15);
  return result.message;
}

test('roleplay marks, dialogue and the object of a current action', () => {
  for (const action of ['*making coffee*', '**making coffee**', '*making coffee* "Morning!"', '“Morning!” **making coffee**'])
    assert.equal(cleanAction(action), 'making coffee', action);
  assert.equal(cleanAction('*smiles* making coffee'), 'making coffee');
  assert.equal(cleanAction('packing for tomorrow’s trip'), 'packing for tomorrow’s trip');
  assert.equal(cleanAction('packing tomorrow'), null);
  assert.equal(cleanAction('going to sing'), null);
  assert.equal(cleanAction('going to the theatre'), 'going to the theatre');
});

test('sleep belongs to the subject and can follow a posture', () => {
  for (const text of ['Watching a sleeping baby.', 'Sitting, reading about someone sleeping.', 'Lying on a sleeping bag.'])
    assert.equal(looksAsleep(text), false, text);
  for (const text of ['Fast asleep.', 'Lying in bed and sleeping.', 'Curled up on the couch fast asleep.'])
    assert.equal(looksAsleep(text), true, text);
});

test('confirmation, a compatible pose, then waking up', async () => {
  const k = fakeKindroid();
  k.answers.sleep.push('{"sleeping":true,"wake_at":"07:30"}');
  await read(k, { pose: 'lying in bed', action: 'sleeping' });
  const night = k.entry().sleep;
  assert.ok(night);
  assert.equal(k.entry().reading.doing, 'Lying in bed, sleeping.');
  await read(k, { pose: 'curled up on the couch' });
  assert.deepEqual(k.entry().sleep, night);
  k.answers.dream.push('{"dream":"","remembered":"nothing"}');
  await read(k, { pose: 'lying in bed', action: 'watching a sleeping baby' });
  assert.equal(k.entry().sleep, null);
  assert.equal(k.entry().reading.doing, 'Lying in bed, watching a sleeping baby.');
  assert.deepEqual(k.asks(), ['reading', 'sleep', 'reading', 'reading', 'dream']);
});

test('a denied sleep claim keeps the posture even if the same claim returns', async () => {
  const k = fakeKindroid();
  k.answers.sleep.push('{"sleeping":false}');
  for (let i = 0; i < 2; i++) {
    const log = await read(k, { pose: 'lying in bed', action: 'sleeping' });
    assert.equal(k.entry().reading.doing, 'Lying in bed, awake.');
    assert.doesNotMatch(log, /lying in bed, sleeping/i);
    assert.equal(k.entry().sleep, null);
  }
  assert.deepEqual(k.asks(), ['reading', 'sleep', 'reading']);
});

async function wakeNow(k, options = {}) {
  const result = await runProgram({
    event: { trigger: 'action', action: ACTION, input: { kin: 'k1', op: 'wake' } },
    kin: k.kin, clock: k.clock, retryAfterMs: 0, ...options,
  });
  k.advance(15);
  return result;
}

test('after Wake now the card no longer says the Kin is asleep, even if the still chat repeats it', async () => {
  for (const dream of ['{"dream":"flying over the sea","remembered":"most"}', 'no idea']) {
    const k = fakeKindroid();
    k.answers.sleep.push('{"sleeping":true,"wake_at":"07:30"}');
    k.answers.dream.push(dream);
    await read(k, { pose: 'lying in bed', action: 'sleeping' });
    assert.ok(k.entry().sleep);
    const woken = await wakeNow(k);
    assert.ok(woken.ok, woken.message);
    assert.equal(k.entry().sleep, null, dream);
    assert.equal(k.entry().reading.doing, 'Lying in bed, awake.', dream);
    await read(k, { pose: 'lying in bed', action: 'sleeping' });
    assert.equal(k.entry().reading.doing, 'Lying in bed, awake.', 'the same sleeping chat is not a new night');
    assert.equal(k.entry().sleep, null);
    // An unusable dream answer gets one correction question; no new sleep question follows either way.
    assert.deepEqual(k.asks().filter((kind) => kind !== 'dream'), ['reading', 'sleep', 'reading']);
  }
});

test('a dream question that waits keeps the night and the sleeping card together', async () => {
  const k = fakeKindroid();
  k.answers.sleep.push('{"sleeping":true,"wake_at":"07:30"}');
  await read(k, { pose: 'lying in bed', action: 'sleeping' });
  await wakeNow(k, { budgetMs: 20000 });
  assert.ok(k.entry().sleep, 'not enough time for the question: the night goes on');
  assert.equal(k.entry().reading.doing, 'Lying in bed, sleeping.');
});

test('a newly observed action retires an incompatible sleeping or stationary pose', async () => {
  const k = fakeKindroid();
  k.answers.sleep.push('{"sleeping":true,"wake_at":"07:30"}');
  await read(k, { pose: 'sleeping' });
  await read(k, { action: 'reading a book' });
  assert.equal(k.entry().reading.doing, 'Reading a book.');
  assert.equal(k.entry().reading.motion.poseAt, null);
  assert.equal(k.entry().sleep, null);

  await read(k, { pose: 'lying in bed', action: 'scrolling a phone' });
  await read(k, { action: 'awake' });
  assert.equal(k.entry().reading.doing, 'Lying in bed, awake.');
  await read(k, { action: 'running down the corridor' });
  assert.equal(k.entry().reading.doing, 'Running down the corridor.');
  await read(k, { pose: 'standing at the window' });
  assert.equal(k.entry().reading.doing, 'Standing at the window.');
});

test('a tracked night survives missing activity and repeated sleep without another confirmation', async () => {
  const k = fakeKindroid();
  k.answers.sleep.push('{"sleeping":true,"wake_at":"07:30"}');
  await read(k, { pose: 'lying in bed', action: 'sleeping' });
  const { sleep, sleptOn } = k.entry();
  assert.ok(sleep && sleptOn);
  for (const fields of [{ location: 'in the bedroom' }, { pose: 'lying in bed', action: 'sleeping' }]) {
    const writes = k.puts();
    assert.equal(await read(k, fields), 'Status updated.');
    assert.equal(k.puts() - writes, 1);
    assert.deepEqual(k.entry().sleep, sleep);
    assert.equal(k.entry().sleptOn, sleptOn);
  }
  assert.deepEqual(k.asks(), ['reading', 'sleep', 'reading', 'reading']);
});
