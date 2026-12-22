// Nights, naps, waking up and dreams through the whole engine. Each case is its own story.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../run/program.js';
import { parseDreamAnswer, parseSleepAnswer, dreamFact, looksAsleep } from '../src/core/sleep.js';
import { fakeKindroid } from './support/fake-kindroid.js';

const SLEEPING = { pose: 'lying in bed', action: 'sleeping' };
const UP = { pose: 'standing', action: 'making coffee' };
const until = (time) => JSON.stringify({ sleeping: true, wake_at: time });

function story(start, { sleep = until('07:30'), dream = '{"dream":"I was flying","remembered":"some"}' } = {}) {
  const k = fakeKindroid({ now: `2026-11-${start}:00-03:00`, settings: { kinId: 'k1', autoState: 'running', intervalS: 900, tellDream: true } });
  k.answers.sleep = [sleep];
  k.answers.dream = [dream];
  const run = async (event) => { await runProgram({ event, kin: k.kin, clock: k.clock, retryAfterMs: 0 }); k.advance(15); };
  return {
    k,
    /** The Kin's answer from now on, and the scheduled starts of the next `minutes`. */
    async scene(answer, minutes = 15) {
      k.answers.reading = [JSON.stringify(answer)];
      for (let t = 0; t < minutes; t += 15) await run({ trigger: 'schedule' });
      return k.entry();
    },
    wakeNow: () => run({ trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'wake' } }),
    count: (kind) => k.asks().filter((asked) => asked === kind).length,
  };
}

test('a whole night: one sleep question, one dream, told once', async () => {
  const { k, scene, count } = story('20T22:00');
  const entry = await scene(SLEEPING, 11 * 60);
  assert.equal(entry.sleep, null);
  assert.equal(entry.dream.dream, 'I was flying');
  assert.equal(entry.reading.doing, 'Lying in bed, awake.');
  assert.deepEqual([count('sleep'), count('dream'), k.tells().length], [1, 1, 1]);
});

test('up for a glass of water at night, then back to sleep: a dream for each part of the night', async () => {
  const { scene, count } = story('20T22:00');
  await scene(SLEEPING, 5 * 60);
  assert.equal((await scene({ pose: 'standing', action: 'drinking water' })).sleep, null);
  assert.ok((await scene(SLEEPING)).sleep);
  assert.equal((await scene(SLEEPING, 5 * 60)).dream.dream, 'I was flying');
  assert.equal(count('dream'), 2);
});

test('a nap, an afternoon awake and a night are two sleeps with two dreams', async () => {
  const { k, scene, count } = story('20T14:00', { sleep: until('15:00') });
  await scene(SLEEPING, 75);
  await scene(UP, 6 * 60 + 45);
  k.answers.sleep = [until('07:30')];
  await scene(SLEEPING, 10 * 60);
  assert.deepEqual([count('sleep'), count('dream')], [2, 2]);
});

test('no dream and an unusable dream answer both end the night quietly', async () => {
  for (const dream of ['{"dream":"","remembered":"nothing"}', 'I dreamt of the sea...']) {
    const { k, scene } = story('20T22:00', { dream });
    assert.equal((await scene(SLEEPING, 10 * 60)).sleep, null);
    assert.equal(k.tells().length, 0);
  }
});

test('insomnia: awake when asked, asleep an hour later with the same words', async () => {
  const { k, scene } = story('20T22:00', { sleep: '{"sleeping":false}' });
  await scene(SLEEPING, 60);
  k.answers.sleep = [until('07:30')];
  assert.ok((await scene(SLEEPING, 60)).sleep);
});

test('a night after a nap with the same words and a quiet afternoon', async () => {
  const { k, scene } = story('20T14:00', { sleep: until('15:00') });
  await scene(SLEEPING, 60);
  await scene({}, 7 * 60);
  k.answers.sleep = [until('07:30')];
  assert.ok((await scene(SLEEPING, 60)).sleep);
});

test('after Wake now, the same still chat in other words does not start the night again', async () => {
  const { scene, wakeNow, count } = story('20T22:00');
  await scene(SLEEPING, 3 * 60);
  await wakeNow();
  assert.equal((await scene({ pose: 'curled up in bed', action: 'asleep' }, 30)).sleep, null);
  assert.equal(count('sleep'), 1);
});

test('a Kin found awake by a night reading is still asked about its dream', async () => {
  const { scene } = story('20T22:00');
  await scene(SLEEPING, 8 * 60);
  const entry = await scene(UP, 60);
  assert.equal(entry.sleep, null);
  assert.equal(entry.dream?.dream, 'I was flying');
});

for (const [said, time] of [['around 7:30', '07:30'], ['07:30 tomorrow', '07:30'], ['07:30h', '07:30'], ['7 in the morning', '07:00'], ['noon', '12:00'], ['2026-11-21T07:30', '07:30']]) {
  test(`wake-up time "${said}" is understood`, () => {
    assert.equal(/** @type {any} */ (parseSleepAnswer(until(said))).wakeAt, time);
  });
}

test('a Kin that sleeps without a wake-up time is not asked over and over', async () => {
  const { scene, count } = story('20T22:00', { sleep: '{"sleeping":true,"wake_at":null}' });
  const entry = await scene(SLEEPING, 3 * 60);
  assert.equal(entry.error, null);
  assert.ok(count('sleep') <= 2, `${count('sleep')} questions in three hours`);
});

for (const dream of ['I don\'t remember', 'I did not dream', 'nothing I can recall', 'Still asleep']) {
  test(`"${dream}" is not a dream to tell the Kin`, () => {
    assert.equal(dreamFact(/** @type {any} */ (parseDreamAnswer(JSON.stringify({ dream, remembered: 'nothing' })))), null);
  });
}

for (const [said, amount] of [['most of it', 'most'], ['a little', 'little'], ['all of it', 'all']]) {
  test(`remembering "${said}" keeps the amount`, () => {
    assert.equal(/** @type {any} */ (parseDreamAnswer(JSON.stringify({ dream: 'I was flying', remembered: said }))).remembered, amount);
  });
}

for (const doing of ['Taking a nap.', 'Lying on the sofa, having a nap.', 'Lying in bed, in deep sleep.', 'Passed out on the sofa.', 'Snoring softly.', 'Lying in bed, having a nightmare.']) {
  test(`"${doing}" is asleep`, () => assert.equal(looksAsleep(doing), true));
}

test('words close to sleep that are not sleep', () => {
  for (const doing of ['Daydreaming.', 'Lying in bed, trying to sleep.', 'Pretending to be asleep.', 'Lying in bed, falling asleep.', 'Lying in bed, resting.',
    'Watching Ari sleeping.', 'Sitting up in bed, catching her breath after a nightmare.', 'Waking up.', 'Waking up from a nap.', 'Telling Ari about a nightmare.']) {
    assert.equal(looksAsleep(doing), false, doing);
  }
});

test('dreams that start like a denial, and other amounts, are kept', () => {
  for (const dream of ['I don\'t remember the house, but I was flying', 'Nothing made sense and I was falling', 'I did not dream of him, I dreamt of the sea']) {
    assert.equal(/** @type {any} */ (parseDreamAnswer(JSON.stringify({ dream, remembered: 'most' }))).dream, dream);
  }
  assert.equal(/** @type {any} */ (parseDreamAnswer('{"dream":"I was flying","remembered":"almost nothing"}')).remembered, 'nothing');
  assert.equal(/** @type {any} */ (parseDreamAnswer('{"dream":"I was flying","remembered":"almost all"}')).remembered, 'most');
});

test('a wake-up answer without a clear time is not guessed', () => {
  for (const said of ['7', 'later', 'when I feel like it', '25:00', 'in 8 hours', '']) assert.equal(parseSleepAnswer(until(said)).ok, false, said);
});

test('a still chat stays quiet for a whole day after a night, whatever its words', async () => {
  const { k, scene, count } = story('20T22:00');
  await scene(SLEEPING, 10 * 60);
  for (const answer of [{ pose: 'curled up in bed', action: 'asleep' }, SLEEPING, { pose: 'lying in bed', action: 'snoring softly' }]) await scene(answer, 3 * 60);
  assert.equal(k.entry().sleep, null);
  assert.match(k.entry().reading.doing, /awake/);
  assert.deepEqual([count('sleep'), count('dream')], [1, 1]);
});

test('denied sleep is asked again once an hour at most', async () => {
  const { scene, count } = story('20T22:00', { sleep: '{"sleeping":false}' });
  await scene(SLEEPING, 4 * 60);
  assert.equal(count('sleep'), 4);
});

test('a night that starts late is still a night, not a nap', async () => {
  const { scene, count } = story('21T04:30');
  await scene(SLEEPING, 12 * 60);
  assert.equal(count('sleep'), 1);
});

test('a dream that cannot be asked after an early wake-up leaves the reading and no error', async () => {
  const { k, scene } = story('20T22:00');
  await scene(SLEEPING, 60);
  k.answers.dream = [new Error('503 Service Unavailable')];
  const entry = await scene(UP);
  assert.equal(entry.reading.doing, 'Standing, making coffee.');
  assert.deepEqual([entry.sleep, entry.dream, entry.error], [null, null, null]);
});
