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
      'on her phone', 'scrolling on her phone', 'texting Ari', 'snuggling and talking with Ari', 'cuddling, watching a movie', 'eating breakfast', 'getting dressed',
      'saying good morning', 'cooking'],
    unclear: ['smiling softly', 'whispering goodnight', 'holding your hand', 'enjoying the warmth', 'whimpering', 'breakfast in bed', 'insomnia', 'restless',
      'cuddling and laughing with Ari', 'trying to sleep', 'listening to the rain', 'turning on the lamp', 'her phone still in her hand', 'phone beside her'],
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
    assert.equal(entry.doubtAt, undefined);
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
    assert.equal(entry.doubtAt, undefined);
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
  assert.ok(failed.doubtAt);
  assert.equal((await scene(no(BED), 60)).sleep, null);
});

test('a doubt just before the wake-up time leaves the dream question its time, and no doubt after it', async () => {
  const { scene, questions } = story();
  await scene(yes(SLEEPING), 8 * 60);
  assert.ok((await scene(no(BED))).doubtAt, '07:00');
  const entry = await scene(no(BED));
  assert.equal(entry.sleep, null);
  assert.equal(entry.doubtAt, undefined);
  assert.deepEqual(questions(), [1, 1]);
});

test('Stop, and a night nobody followed, forget the doubt, and so do hours of Pause or of another Kin', async () => {
  const doubtful = async () => {
    const one = story();
    await one.scene(yes(SLEEPING), 120);
    assert.ok((await one.scene(no(BED))).doubtAt);
    return one;
  };
  const stopped = await doubtful();
  stopped.k.settings({ autoState: 'stopped', stoppedAt: stopped.k.clock().toISOString() });
  stopped.k.advance(15);
  assert.equal((await stopped.scene(BED)).doubtAt, undefined);

  const paused = await doubtful();
  paused.k.settings({ autoState: 'paused' });
  await paused.scene(BED, 3 * 60);
  paused.k.settings({ autoState: 'running' });
  assert.ok((await paused.scene(no(BED))).sleep, 'a new first doubt');
  assert.equal((await paused.scene(no(BED))).sleep, null);

  const away = await doubtful();
  away.k.settings({ kinId: 'k2' });
  await away.scene(BED, 3 * 60);
  away.k.settings({ kinId: 'k1' });
  assert.ok((await away.scene(no(BED))).sleep);

  const other = await doubtful();
  other.k.settings({ kinId: 'k2' });
  await other.scene(BED, 24 * 60);
  assert.deepEqual([other.k.entry().sleep, other.k.entry().doubtAt], [null, undefined]);
});

test('two runs at once count one doubt, and the saved field stays optional', () => {
  const night = { sleep: { wakeAt: '2026-11-21T10:30:00Z', until: '2026-11-21T10:20:00Z' }, sleptOn: '0000abcd' };
  const start = normalizeEntry({ ...night, lastRunAt: '2026-11-21T03:00:00Z' });
  assert.equal('doubtAt' in start, false);
  const run = (second) => normalizeEntry({ ...night, doubtAt: `2026-11-21T04:00:0${second}Z`, lastRunAt: `2026-11-21T04:00:0${second}Z` });
  const { entry } = mergeConcurrent({ current: run(1), start, next: run(2) });
  assert.deepEqual([entry.sleep, Boolean(entry.doubtAt)], [start.sleep, true]);
  const asleep = normalizeEntry({ ...night, lastRunAt: '2026-11-21T04:00:03Z' });
  assert.equal(mergeConcurrent({ current: asleep, start: { ...start, doubtAt: '2026-11-21T03:00:00.000Z' }, next: { ...run(2) } }).entry.doubtAt, undefined, 'the run that forgot it wins');
  assert.equal(normalizeEntry({ doubtAt: 'yes' }).doubtAt, undefined);
});

test('Update status pressed twice is one doubt', async () => {
  const { k, scene } = story();
  await scene(yes(SLEEPING), 120);
  k.answers.reading = [JSON.stringify(no(BED))];
  for (let press = 0; press < 3; press += 1) {
    await runProgram({ event: { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'read' } }, kin: k.kin, clock: k.clock, retryAfterMs: 0 });
    k.advance(2);
  }
  assert.ok(k.entry().sleep);
  k.advance(9);
  assert.equal((await scene(no(BED))).sleep, null);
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

for (const [start, wakeAt] of [['21T14:00', '07:30'], ['21T16:00', '07:30'], ['21T17:15', '07:30'], ['21T08:00', '07:00']]) {
  test(`seen awake, then asleep at ${start.slice(3)} with its usual time ${wakeAt}: the card says sleeping, also 3 h later`, async () => {
    for (const before of [UP, no({ location: 'in the living room', pose: 'sitting on the sofa' }), {}]) {
      const { k, scene } = story(start, { wakeAt });
      k.advance(-15);
      await scene(before);
      for (let hour = 0; hour < 5; hour += 1) assert.match((await scene(yes(SLEEPING), 60)).reading.doing, /sleeping/i, `hour ${hour}`);
    }
  });
}

test('a sleep first denied and then confirmed is a new one', async () => {
  const { k, scene } = story('21T14:00');
  k.answers.sleep = ['{"sleeping":false}', '{"sleeping":true,"wake_at":"07:30"}'];
  await scene(SLEEPING, 60);
  assert.match((await scene(SLEEPING)).reading.doing, /sleeping/i);
});

test('an old goodnight stays old: in other words, after a failed question, and after a pause since yesterday', async () => {
  const said = ['sleeping', 'fast asleep', 'saying goodnight', 'snoring softly'];
  const old = story('21T09:00');
  old.k.answers.sleep.unshift(new Error('503'), new Error('503'));
  for (let i = 0; i < 16; i += 1) assert.ok(!(await old.scene(yes(inBed(said[i % 4])), 30)).sleep);
  assert.doesNotMatch(old.k.entry().reading.doing, /sleeping|asleep|snoring/i);

  const paused = story('20T20:00');
  await paused.scene(UP);
  paused.k.settings({ autoState: 'paused' });
  await paused.scene(UP, 13 * 60);
  paused.k.settings({ autoState: 'running' });
  assert.doesNotMatch((await paused.scene(yes(SLEEPING), 60)).reading.doing, /sleeping/i);
});

test('asleep with a time in a few minutes, or with no time, still says sleeping', async () => {
  assert.match((await story('21T14:00', { wakeAt: '14:10' }).scene(yes(BED))).reading.doing, /sleeping/i);
  assert.match((await story('21T14:00', { wakeAt: 'later' }).scene(yes(BED))).reading.doing, /sleeping/i);
});

// ---- asleep without a wake-up time, said first as falling asleep
for (const falling of ['falling asleep', 'drifting off to sleep']) {
  for (const key of [undefined, true]) {
    const said = (action) => ({ ...inBed(action), ...(key ? { asleep: true } : {}) });
    test(`"${falling}", asleep without a time, then "fast asleep": the card says asleep (key: ${key})`, async () => {
      const { scene } = story('20T23:00', { wakeAt: null });
      await scene(said(falling), 30);
      for (let i = 0; i < 8; i += 1) assert.match((await scene(said('fast asleep'))).reading.doing, /asleep|sleeping/i, `reading ${i}`);
    });

    test(`"${falling}", then a denied sleep or a finished night: the card says awake (key: ${key})`, async () => {
      const denied = story();
      denied.k.answers.sleep = ['{"sleeping":false}'];
      await denied.scene(said(falling), 30);
      for (const action of ['fast asleep', falling]) assert.match((await denied.scene(said(action))).reading.doing, /^Lying in bed, awake\.$/, action);

      const over = story();
      await over.scene(said(falling), 9 * 60);
      for (const action of ['fast asleep', falling]) assert.match((await over.scene(said(action), 60)).reading.doing, /^Lying in bed, awake\.$/, action);
    });
  }
}

test('"getting some rest" after a denied sleep or a finished night does not bring the sleep back', async () => {
  const denied = story();
  denied.k.answers.sleep = ['{"sleeping":false}'];
  await denied.scene(inBed('getting some rest'), 30);
  assert.match((await denied.scene(inBed('fast asleep'))).reading.doing, /awake\.$/);
  const over = story();
  await over.scene(SLEEPING, 9 * 60);
  for (const action of ['getting some rest', 'fast asleep']) assert.match((await over.scene(inBed(action), 60)).reading.doing, /awake\.$/, action);
});

// ---- Start on an old goodnight, answered with an hour or a duration
const OLD = yes(inBed('saying goodnight'));
for (const wakeAt of ['7', 7, '7h', 'half past seven', '07:30', 'in 8 hours']) {
  for (const hour of ['09', '10', '13', '16']) {
    test(`Start at ${hour}:00 on an old goodnight, waking up ${JSON.stringify(wakeAt)}: no night and no dream by day`, async () => {
      const { scene, questions } = story(`21T${hour}:00`, { wakeAt });
      for (let i = 0; i < (hour === '16' ? 1 : 4); i += 1) {
        const entry = await scene(OLD, 60);
        assert.equal(entry.sleep, null, `hour ${i}`);
        assert.doesNotMatch(entry.reading.doing, /sleeping/i);
      }
      assert.equal((await scene(UP)).sleep, null);
      assert.equal(questions()[1], 0);
    });
  }

  for (const [start, hours] of [['21T05:00', [7, 8]], ['21T06:30', [7, 8]], ['20T23:00', [7, 8]], ['21T01:00', [7, 9]]]) {
    test(`Start at ${start.slice(3)}, waking up ${JSON.stringify(wakeAt)}: asleep until the morning`, async () => {
      const { sleep } = await story(start, { wakeAt }).scene(OLD);
      const wake = new Date(sleep.wakeAt).getUTCHours() - 3;
      assert.ok(wake >= hours[0] && wake <= hours[1], String(wake));
    });
  }
}

for (const [start, wakeAt, hour] of [['21T14:00', '4', 16], ['21T14:00', 'in 2 hours', 16], ['21T08:00', '3', 15], ['21T08:00', 'in 8 hours', 16], ['21T10:00', '7', 19], ['20T23:00', '7', 7]]) {
  test(`seen awake, then asleep at ${start.slice(3)}: ${JSON.stringify(wakeAt)} is ${hour}:00`, async () => {
    const { k, scene } = story(start, { wakeAt });
    k.advance(-15);
    await scene(UP);
    assert.equal(new Date((await scene(OLD)).sleep.wakeAt).getUTCHours() - 3, hour);
  });
}

test('seen awake before dawn, asleep hours later: "in 8 hours" is counted from then', async () => {
  const { k, scene } = story('21T04:00', { wakeAt: 'in 8 hours', intervalS: 14400 });
  await scene(UP);
  k.advance(225);
  assert.equal((await scene(OLD)).sleep.wakeAt, '2026-11-21T15:00:00.000Z');
});
