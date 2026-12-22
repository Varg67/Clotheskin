// Time-scale and pacing: the story and the person's clock advance at different speeds. The Kin here always answers
// correctly for the current story moment, so a wrong card comes from the engine.
// Known failures are marked `todo`: they run and report, and the mark goes away with the fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../run/program.js';
import { fakeKindroid, READING } from './support/fake-kindroid.js';

const ASLEEP = READING('lying in bed', 'sleeping');
const COFFEE = READING('sitting on the sofa', 'drinking coffee', { location: 'in the living room' });
const BREAKFAST = READING('standing by the stove', 'making breakfast', { location: 'in the kitchen' });
const OFFICE = READING('sitting at a desk', 'typing', { location: 'at the office' });
const sleepingUntil = (time) => JSON.stringify({ sleeping: true, wake_at: time });

function story(start, { intervalS = 900, wakeAt = '07:30' } = {}) {
  const k = fakeKindroid({ now: `2026-11-${start}:00-03:00`, settings: { kinId: 'k1', autoState: 'running', intervalS, tellDream: true } });
  k.answers.sleep = [sleepingUntil(wakeAt)];
  k.answers.dream = ['{"dream":"I was flying","remembered":"some"}'];
  /** The story reaches a scene, then the scheduled starts of the next `minutes` run. */
  async function scene(answer, minutes = 15) {
    k.answers.reading = [answer];
    for (let t = 0; t < minutes; t += 15) {
      const result = await runProgram({ event: { trigger: 'schedule' }, kin: k.kin, clock: k.clock, retryAfterMs: 0 });
      assert.ok(result.ok, result.message);
      k.advance(15);
    }
    return k.entry().reading;
  }
  return { k, scene };
}

test('a slow scene stays stable for six hours', async () => {
  const { k, scene } = story('20T10:00');
  assert.equal((await scene(COFFEE, 360)).doing, 'Sitting on the sofa, drinking coffee.');
  assert.deepEqual(new Set(k.asks()), new Set(['reading']));
});

test('fast scenes between two readings are skipped, and the latest one wins', async () => {
  const { k, scene } = story('20T10:00', { intervalS: 1800 });
  await scene(COFFEE);
  assert.equal((await scene(BREAKFAST)).location, 'In the living room.');
  const reading = await scene(OFFICE);
  assert.equal(reading.location, 'At the office.');
  assert.equal(reading.doing, 'Sitting at a desk, typing.');
  assert.equal(k.asks().length, 2);
});

test('days of silence keep the last scene with its original time', async () => {
  const { scene } = story('20T10:00', { intervalS: 14400 });
  const first = await scene(COFFEE);
  const later = await scene('{}', 3 * 24 * 60);
  assert.equal(later.doing, first.doing);
  assert.equal(later.seen.doing, first.at);
  assert.notEqual(later.at, first.at);
});

test('a story night during the real afternoon does not stop the readings', async () => {
  const { k, scene } = story('20T14:00');
  await scene(ASLEEP);
  assert.equal(k.entry().sleep, null);
  assert.equal((await scene(BREAKFAST)).doing, 'Standing by the stove, making breakfast.');
});

test('a short nap ends on time and the readings go on', async () => {
  const { k, scene } = story('20T14:00', { wakeAt: '14:40' });
  await scene(ASLEEP, 45);
  assert.equal(k.entry().sleep, null);
  assert.equal((await scene(BREAKFAST)).location, 'In the kitchen.');
  assert.deepEqual(k.asks(), ['reading', 'sleep', 'dream', 'reading']);
});

test('a jump to the next morning ends the night within an hour', { todo: 'no scheduled reading runs until the planned wake-up time' }, async () => {
  const { scene } = story('20T22:00');
  await scene(ASLEEP);
  assert.equal((await scene(BREAKFAST, 60)).location, 'In the kitchen.');
});

test('the next night is recognized after a day without a described action', { todo: 'the same sleep sentence is taken for the old night, with no time limit' }, async () => {
  const { k, scene } = story('20T22:00');
  await scene(ASLEEP, 12 * 60);
  await scene('{}', 12 * 60);
  const reading = await scene(ASLEEP);
  assert.equal(reading.doing, 'Lying in bed, sleeping.');
  assert.ok(k.entry().sleep);
});

test('arriving somewhere drops the motion of the journey', { todo: 'the old place\'s motion stays on the card until a new one is described' }, async () => {
  const { scene } = story('20T10:00');
  await scene(READING('sitting by the window', 'looking out of the window', { location: 'on the bus to work' }));
  const reading = await scene('{"location":"at the office"}');
  assert.equal(reading.location, 'At the office.');
  assert.doesNotMatch(reading.doing, /window/);
});
