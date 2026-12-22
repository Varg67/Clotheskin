// One odd answer decides nothing: during a night, and in the quiet time after it, an answer that neither says the Kin
// sleeps nor clearly shows it awake is read again at the next start. Each case is its own story, with scheduled starts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../run/program.js';
import { wakingSigns } from '../src/core/sleep.js';
import { normalizeEntry } from '../src/core/state.js';
import { mergeConcurrent } from '../src/core/transitions.js';
import { fakeKindroid } from './support/fake-kindroid.js';

const BED = { location: 'in the bedroom', pose: 'lying in bed' };
const inBed = (action) => ({ ...BED, action });
const SLEEPING = inBed('sleeping');
const UP = { location: 'in the kitchen', pose: 'standing', action: 'making coffee' };
const yes = (answer) => ({ ...answer, asleep: true });
const no = (answer) => ({ ...answer, asleep: false });
const UNCLEAR = [no(BED), no({}), no(inBed('breathing softly')), inBed('smiling softly'), inBed('holding your hand'), inBed('whispering goodnight'),
  inBed('enjoying the warmth'), inBed('breakfast in bed'), inBed('cuddling and laughing with Ari'), inBed('restless')];

function story(start = '20T23:00', { wakeAt = '07:30', intervalS = 900 } = {}) {
  const k = fakeKindroid({ now: `2026-11-${start}:00-03:00`, settings: { kinId: 'k1', autoState: 'running', intervalS } });
  k.answers.sleep = [JSON.stringify({ sleeping: true, wake_at: wakeAt })];
  k.answers.dream = ['{"dream":"I was flying","remembered":"some"}'];
  const count = (kind) => k.asks().filter((asked) => asked === kind).length;
  const run = async (event) => { await runProgram({ event, kin: k.kin, clock: k.clock, retryAfterMs: 0 }); };
  return {
    k,
    /** The same answer at every scheduled start for `minutes`. */
    async scene(answer, minutes = 15) {
      k.answers.reading = [answer instanceof Error ? answer : JSON.stringify(answer)];
      for (let t = 0; t < minutes; t += 15) { await run({ trigger: 'schedule' }); k.advance(15); }
      return k.entry();
    },
    questions: () => [count('sleep'), count('dream')],
    readings: () => count('reading'),
  };
}

// ---- what the words of a sleeper show
test('clearly awake, unclear, or nothing against sleep', () => {
  const table = {
    clear: ['awake', 'waking up', 'woken by the alarm', 'unable to sleep', "can't sleep", 'not sleeping', 'struggling to fall asleep', 'in the middle of sex',
      'on her phone', 'texting Ari', 'snuggling and talking with Ari', 'cuddling, watching a movie', 'rolling over to grab her phone', 'eating breakfast', 'getting dressed',
      'saying good morning', 'cooking'],
    unclear: ['smiling softly', 'whispering goodnight', 'holding your hand', 'enjoying the warmth', 'whimpering', 'breakfast in bed', 'insomnia', 'restless',
      'cuddling and laughing with Ari', 'trying to sleep', 'listening to the rain', 'turning on the lamp'],
    none: ['breathing softly', 'resting', 'tossing and turning', 'half asleep', 'deep in sleep', 'lost in dreams', 'under the covers', 'snuggled against Ari',
      'curled around the pillow', 'being held by Ari', 'closing her eyes', 'cuddling with Ari', 'her head on the pillow', null],
  };
  for (const [signs, actions] of Object.entries(table)) {
    for (const action of actions) assert.equal(wakingSigns({ pose: 'lying in bed', action }), signs, String(action));
  }
  for (const pose of ['sitting up in bed', 'standing', 'kneeling', 'on all fours', 'lying awake', 'under the covers, texting Ari']) assert.equal(wakingSigns({ pose }), 'clear', pose);
  for (const pose of ['lying in bed, sighing softly', 'curled up in bed, hugging Ari']) assert.equal(wakingSigns({ pose }), 'unclear', pose);
  for (const pose of ['lying in bed', 'on her side', 'draped over Ari', 'in your arms']) assert.equal(wakingSigns({ pose }), 'none', pose);
});

// ---- during the night
for (const odd of UNCLEAR) {
  test(`one unclear answer at night changes nothing, two in a row end the night: ${JSON.stringify(odd)}`, async () => {
    const once = story();
    await once.scene(yes(SLEEPING), 120);
    const night = (await once.scene(odd)).sleep;
    assert.ok(night);
    assert.deepEqual((await once.scene(yes(SLEEPING), 10 * 60)).sleep, null);
    assert.deepEqual(once.questions(), [1, 1]);

    const twice = story();
    await twice.scene(yes(SLEEPING), 120);
    const before = twice.readings();
    const entry = await twice.scene(odd, 30);
    assert.equal(twice.readings() - before, 2, 'read again at the next start');
    assert.equal(entry.sleep, null);
    assert.equal(entry.doubt, undefined);
    assert.doesNotMatch(entry.reading.doing, /sleeping/i);
    assert.deepEqual(twice.questions(), [1, 1]);
  });
}

test('a "sleeps" answer in between forgets the doubt, and the night is read hourly again', async () => {
  const { scene, readings, questions } = story();
  await scene(yes(SLEEPING), 60);
  for (let i = 0; i < 4; i += 1) {
    await scene(no(BED));
    const entry = await scene(yes(BED), 60);
    assert.ok(entry.sleep, `round ${i}`);
    assert.equal(entry.doubt, undefined);
  }
  assert.equal(readings(), 1 + 4 * 2);
  assert.deepEqual(questions(), [1, 0]);
});

for (const awake of [UP, inBed('unable to sleep'), inBed('texting Ari'), { ...BED, pose: 'sitting up in bed' }, { location: 'in the garden', pose: 'lying down' }, no({ location: 'in the kitchen' })]) {
  test(`clearly awake ends the night at once: ${JSON.stringify(awake)}`, async () => {
    const { scene, questions } = story();
    await scene(SLEEPING, 120);
    assert.equal((await scene(awake)).sleep, null);
    assert.deepEqual(questions(), [1, 1]);
  });
}

test('an ordinary night has the same readings and questions as before', async () => {
  const { scene, readings, questions } = story('20T22:00');
  await scene(yes(inBed('saying goodnight')), 10 * 60);
  assert.deepEqual([readings(), questions()], [12, [1, 1]]);
});

test('a resting pose without the key keeps the night to its end', async () => {
  const { scene, questions } = story();
  await scene(SLEEPING);
  assert.ok((await scene(BED, 7 * 60)).sleep);
  assert.deepEqual(questions(), [1, 0]);
});

test('with a 4 h interval the second reading still comes at the next start', async () => {
  const { scene, readings } = story('20T22:00', { intervalS: 14400 });
  await scene(yes(SLEEPING), 4 * 60);
  assert.ok((await scene(no(BED))).sleep);
  assert.equal((await scene(no(BED))).sleep, null);
  assert.equal(readings(), 3);
});

test('a failed reading between two unclear ones keeps the doubt', async () => {
  const { scene } = story();
  await scene(yes(SLEEPING), 120);
  await scene(no(BED));
  const failed = await scene(new Error('503 Service Unavailable'));
  assert.ok(failed.sleep);
  assert.equal(failed.doubt, true);
  assert.equal((await scene(no(BED), 60)).sleep, null);
});

test('a doubt just before the wake-up time leaves the dream question its time, and no doubt after it', async () => {
  const { scene, questions } = story();
  await scene(yes(SLEEPING), 8 * 60);
  assert.equal((await scene(no(BED))).doubt, true, '07:00');
  const entry = await scene(no(BED));
  assert.equal(entry.sleep, null);
  assert.equal(entry.doubt, undefined);
  assert.deepEqual(questions(), [1, 1]);
});

test('Stop, and a night nobody followed, forget the doubt; Pause keeps it', async () => {
  const doubtful = async () => {
    const one = story();
    await one.scene(yes(SLEEPING), 120);
    assert.equal((await one.scene(no(BED))).doubt, true);
    return one;
  };
  const stopped = await doubtful();
  stopped.k.settings({ autoState: 'stopped', stoppedAt: stopped.k.clock().toISOString() });
  stopped.k.advance(15);
  assert.equal((await stopped.scene(BED)).doubt, undefined);

  const paused = await doubtful();
  paused.k.settings({ autoState: 'paused' });
  assert.equal((await paused.scene(BED, 60)).doubt, true);
  paused.k.settings({ autoState: 'running' });
  assert.equal((await paused.scene(no(BED))).sleep, null);

  const other = await doubtful();
  other.k.settings({ kinId: 'k2' });
  await other.scene(BED, 24 * 60);
  assert.deepEqual([other.k.entry().sleep, other.k.entry().doubt], [null, undefined]);
});

test('two runs at once count one doubt, and the saved field stays optional', () => {
  const night = { sleep: { wakeAt: '2026-11-21T10:30:00Z', until: '2026-11-21T10:20:00Z' }, sleptOn: '0000abcd' };
  const start = normalizeEntry({ ...night, lastRunAt: '2026-11-21T03:00:00Z' });
  assert.equal('doubt' in start, false);
  const run = (second) => normalizeEntry({ ...night, doubt: true, lastRunAt: `2026-11-21T04:00:0${second}Z` });
  const { entry } = mergeConcurrent({ current: run(1), start, next: run(2) });
  assert.deepEqual([entry.sleep, entry.doubt], [start.sleep, true]);
  const asleep = normalizeEntry({ ...night, lastRunAt: '2026-11-21T04:00:03Z' });
  assert.equal(mergeConcurrent({ current: asleep, start: { ...start, doubt: true }, next: { ...run(2) } }).entry.doubt, undefined, 'the run that forgot it wins');
  assert.equal(normalizeEntry({ doubt: 'yes' }).doubt, undefined);
});

// ---- the quiet time after the night
for (const odd of UNCLEAR) {
  test(`one unclear answer in the morning does not reopen the sleep questions: ${JSON.stringify(odd)}`, async () => {
    const { scene, questions } = story();
    await scene(yes(SLEEPING), 10 * 60);
    await scene(odd);
    const entry = await scene(yes(SLEEPING), 9 * 60);
    assert.deepEqual(questions(), [1, 1]);
    assert.doesNotMatch(entry.reading.doing, /sleeping/i);
  });
}

test('two unclear answers in a row in the morning, or a clear one, do reopen them', async () => {
  for (const [awake, minutes] of [[no(BED), 30], [UP, 15]]) {
    const { scene, questions } = story('20T23:00');
    await scene(yes(SLEEPING), 10 * 60);
    await scene(awake, minutes);
    await scene(yes(SLEEPING));
    assert.equal(questions()[0], 2, JSON.stringify(awake));
  }
});

// ---- Start pressed in the morning on an old goodnight
for (const answer of [SLEEPING, yes(SLEEPING), yes(BED), yes(inBed('saying goodnight'))]) {
  test(`a wake-up time that has just passed: the card does not say sleeping: ${JSON.stringify(answer)}`, async () => {
    const { scene, questions } = story('21T09:00');
    for (let hour = 0; hour < 9; hour += 1) assert.doesNotMatch((await scene(answer, 60)).reading.doing, /sleeping/i, `hour ${hour}`);
    assert.ok(questions()[0] <= 3);
  });
}

test('asleep with a time in a few minutes, or with no time, still says sleeping', async () => {
  assert.match((await story('21T14:00', { wakeAt: '14:10' }).scene(yes(BED))).reading.doing, /sleeping/i);
  assert.match((await story('21T14:00', { wakeAt: 'later' }).scene(yes(BED))).reading.doing, /sleeping/i);
});
