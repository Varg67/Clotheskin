// Time-scale and pacing: the story and the person's clock advance at different speeds. The Kin here always answers
// correctly for the current story moment, so a wrong card comes from the engine.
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
      assert.ok(result.ok || answer instanceof Error, result.message);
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

test('a jump to the next morning ends the night within an hour', async () => {
  const { scene } = story('20T22:00');
  await scene(ASLEEP);
  assert.equal((await scene(BREAKFAST, 60)).location, 'In the kitchen.');
});

test('the next night is recognized after a day without a described action', async () => {
  const { k, scene } = story('20T22:00');
  await scene(ASLEEP, 12 * 60);
  await scene('{}', 12 * 60);
  const reading = await scene(ASLEEP);
  assert.equal(reading.doing, 'Lying in bed, sleeping.');
  assert.ok(k.entry().sleep);
});

test('arriving somewhere drops the motion of the journey', async () => {
  const { scene } = story('20T10:00');
  await scene(READING('sitting by the window', 'looking out of the window', { location: 'on the bus to work' }));
  const reading = await scene('{"location":"at the office"}');
  assert.equal(reading.location, 'At the office.');
  assert.doesNotMatch(reading.doing, /window/);
});

test('a still chat costs one reading an hour at night and never starts a second night by morning', async () => {
  const { k, scene } = story('20T22:00');
  const reading = await scene(ASLEEP, 9 * 60 + 15);
  assert.equal(reading.doing, 'Lying in bed, sleeping.');
  assert.deepEqual(k.asks(), ['reading', 'sleep', ...Array(9).fill('reading')]);
  await scene(ASLEEP, 4 * 60);
  assert.equal(k.entry().sleep, null);
  assert.deepEqual([k.asks().filter((a) => a === 'sleep').length, k.asks().filter((a) => a === 'dream').length], [1, 1]);
});

test('a night reading respects a longer interval chosen by the person', async () => {
  const { k, scene } = story('20T22:00', { intervalS: 14400 });
  await scene(ASLEEP, 9 * 60);
  assert.deepEqual(k.asks(), ['reading', 'sleep', 'reading', 'reading']);
});

test('pausing stops the night readings', async () => {
  const { k, scene } = story('20T22:00');
  await scene(ASLEEP);
  k.settings({ autoState: 'paused' });
  await scene(BREAKFAST, 120);
  assert.deepEqual(k.asks(), ['reading', 'sleep']);
  assert.ok(k.entry().sleep);
});

test('failed night readings keep the night and delay the dream by an hour at most', async () => {
  for (const intervalS of [900, 14400]) {
    const { k, scene } = story('20T22:00', { intervalS });
    await scene(ASLEEP);
    await scene(new Error('503 Service Unavailable'), 9 * 60);
    assert.ok(k.entry().sleep, 'a failure is not evidence of waking up');
    assert.equal(k.entry().dream, null);
    await scene(ASLEEP, 90);
    assert.ok(k.entry().dream, String(intervalS));
  }
});

test('a place reworded during a tracked night keeps the sleeping card', async () => {
  const { k, scene } = story('20T22:00');
  await scene(ASLEEP, 60);
  assert.equal((await scene('{"location":"in bed"}', 15)).doing, 'Lying in bed, sleeping.');
  assert.ok(k.entry().sleep);
});

test('a sleep mark from an older file counts from its next reading', async () => {
  const { k, scene } = story('20T22:00');
  await scene(ASLEEP, 10 * 60);
  const status = k.status();
  delete status.kins.k1.quietUntil;
  k.files.set('status.json', JSON.stringify(status));
  await scene(ASLEEP, 60);
  assert.equal(k.entry().sleep, null);
  assert.ok(k.entry().quietUntil);
  await scene(ASLEEP, 12 * 60);
  assert.ok(k.entry().sleep);
});
