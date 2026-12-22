// The reading's optional key "asleep": the Kin says itself whether it sleeps. When it is there it decides, and the words
// are only a check. Without it the words decide, as before. Each case is its own story, with scheduled starts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../run/program.js';
import { parseReading } from '../src/core/outfit.js';
import { OUTFIT_PROMPT, SLEEP_PROMPT } from '../src/core/prompt.js';
import { fakeKindroid } from './support/fake-kindroid.js';

const BED = { location: 'in the bedroom', pose: 'lying in bed' };
const SLEEPING = { ...BED, action: 'sleeping' };
const GOODNIGHT = { ...BED, action: 'saying goodnight' };
const EVENING = { location: 'at home', pose: 'sitting on the sofa', action: 'reading a book' };
const UP = { location: 'in the kitchen', pose: 'standing', action: 'making coffee' };
const yes = (answer) => ({ ...answer, asleep: true });
const no = (answer) => ({ ...answer, asleep: false });
const until = (time) => JSON.stringify({ sleeping: true, wake_at: time });
const DENIED = '{"sleeping":false}';

function story(start = '20T22:00', sleep = until('07:30')) {
  const k = fakeKindroid({ now: `2026-11-${start}:00-03:00`, settings: { kinId: 'k1', autoState: 'running', intervalS: 900 } });
  k.answers.sleep = [sleep];
  k.answers.dream = ['{"dream":"I was flying","remembered":"some"}'];
  const count = (kind) => k.asks().filter((asked) => asked === kind).length;
  return {
    k,
    /** The same answer at every scheduled start for `minutes`. */
    async scene(answer, minutes = 15) {
      k.answers.reading = [JSON.stringify(answer)];
      for (let t = 0; t < minutes; t += 15) {
        await runProgram({ event: { trigger: 'schedule' }, kin: k.kin, clock: k.clock, retryAfterMs: 0 });
        k.advance(15);
      }
      return k.entry();
    },
    questions: () => [count('sleep'), count('dream')],
  };
}

// ---- reading the key
for (const [value, asleep] of [[true, true], ['true', true], ['Yes', true], ['asleep', true], [false, false], ['false', false], ['no', false], ['awake', false],
  ['maybe', undefined], [null, undefined], [3, undefined], ['unknown', undefined], [{ ari: true }, undefined]]) {
  test(`"asleep": ${JSON.stringify(value)} is read as ${asleep}`, () => {
    for (const answer of [{ asleep: value }, { is_asleep: value }, { pose: 5, asleep: value, location: 'in bed' }]) {
      const parsed = /** @type {any} */ (parseReading(JSON.stringify(answer)));
      assert.equal(parsed.ok, true, JSON.stringify(answer));
      assert.equal(parsed.asleep, asleep);
    }
  });
}

test('the key alone is an answer, and another person\'s key is not the Kin\'s', () => {
  assert.equal(/** @type {any} */ (parseReading('{"Isa":{"asleep":false},"Ari":{"asleep":true}}', 'Isa')).asleep, false);
  assert.equal(parseReading('{"Ari":{"asleep":true}}', 'Isa').ok, false);
  assert.equal(/** @type {any} */ (parseReading('{"pose":7,"asleep":true}')).ok, true);
});

test('the key does not turn an answer that says nothing into a naked Kin', () => {
  const parsed = /** @type {any} */ (parseReading('{"location":"none","pose":"none","action":"none","asleep":false,"topwear":["none"],"bottomwear":["none"]}'));
  assert.equal(parsed.outfit._naked, undefined);
});

test('the question asks for the key, and its example does not give a value to copy', () => {
  assert.match(OUTFIT_PROMPT, /^"asleep": true if you sleep or nap, or the chat ends with you going to sleep; false if awake/m);
  assert.doesNotMatch(OUTFIT_PROMPT.match(/Example: (\{.*\})/)[1], /asleep/);
});

test('the sleep question means the same by asleep as the key: ending the chat going to sleep is, planning to is not', () => {
  assert.match(SLEEP_PROMPT, /^If you are asleep \([^)]*the chat ended with you going to sleep\): \{"sleeping":true/m);
  assert.match(SLEEP_PROMPT, /^If you are not asleep \([^)]*still up and going to sleep later\): \{"sleeping":false\}/m);
});

// ---- true
for (const answer of [GOODNIGHT, { ...BED, action: 'closing her eyes' }, { ...BED, action: 'turning off the lamp' }, { pose: 'sitting on the bed', action: 'wishing Ari sweet dreams' }, BED, {}]) {
  test(`true starts and keeps a night, and the card shows sleep: ${JSON.stringify(answer)}`, async () => {
    const { scene, questions } = story();
    for (const minutes of [15, 120]) {
      const entry = await scene(yes(answer), minutes);
      assert.ok(entry.sleep);
      assert.equal(entry.reading.doing, answer.pose === 'lying in bed' ? 'Lying in bed, sleeping.' : 'Sleeping.');
    }
    const morning = await scene(yes(answer), 9 * 60);
    assert.equal(morning.sleep, null);
    assert.match(morning.reading.doing, /awake\.$/i, 'the still chat does not bring the goodnight back');
    assert.deepEqual(questions(), [1, 1]);
  });
}

test('a night keeps its card when the Kin words its goodnight anew at every reading', async () => {
  const { scene } = story();
  await scene(yes(GOODNIGHT));
  for (const action of ['wishing Ari sweet dreams', 'sighing softly', 'smiling softly', 'reading a book']) {
    const entry = await scene(yes({ ...BED, action }), 60);
    assert.ok(entry.sleep, action);
    assert.equal(entry.reading.doing, 'Lying in bed, sleeping.', action);
  }
});

test('true beside a Kin that is up: the night goes on, and the card keeps what the Kin said', async () => {
  const { scene, questions } = story();
  await scene(yes(SLEEPING));
  const entry = await scene(yes(UP), 60);
  assert.ok(entry.sleep);
  assert.equal(entry.reading.doing, 'Standing, making coffee.');
  assert.deepEqual(questions(), [1, 0]);
});

test('a mistaken true during the day costs one sleep question an hour and none of the Kin\'s words', async () => {
  const { scene, questions } = story('20T15:00', DENIED);
  for (const answer of [EVENING, { ...BED, action: 'reading a book' }]) {
    const entry = await scene(yes(answer), 60);
    assert.equal(entry.sleep, null);
    assert.equal(entry.reading.doing, answer === EVENING ? 'Sitting on the sofa, reading a book.' : 'Lying in bed, reading a book.');
  }
  assert.deepEqual(questions(), [2, 0]);
});

test('a frozen chat that says true for three days: one night a day', async () => {
  const { scene, questions } = story();
  await scene(yes(GOODNIGHT), 72 * 60);
  const [sleep, dream] = questions();
  assert.ok(sleep <= 4 && dream <= 3, `${sleep} and ${dream}`);
});

test('a nap said only with the key, an afternoon awake and a night', async () => {
  const { k, scene, questions } = story('20T14:00', until('15:00'));
  await scene(yes(BED), 75);
  await scene(no(EVENING), 6 * 60 + 45);
  k.answers.sleep = [until('07:30')];
  assert.ok((await scene(yes(GOODNIGHT))).sleep);
  assert.deepEqual(questions(), [2, 1]);
});

test('asleep without a usable wake-up time: the card says asleep and is not asked again for hours', async () => {
  const { scene, questions } = story('20T22:00', '{"sleeping":true,"wake_at":null}');
  assert.equal((await scene(yes(GOODNIGHT), 2 * 60)).reading.doing, 'Lying in bed, sleeping.');
  assert.equal(questions()[0], 2, 'the question and its correction');
});

// ---- false
for (const answer of [BED, {}, { ...BED, action: 'resting' }, { ...BED, action: 'talking with Ari' }]) {
  test(`false ends a night, whatever the pose: ${JSON.stringify(answer)}`, async () => {
    const { scene, questions } = story();
    await scene(yes(GOODNIGHT), 3 * 60);
    const entry = await scene(no(answer), 60);
    assert.equal(entry.sleep, null);
    assert.doesNotMatch(entry.reading.doing, /sleeping/i);
    assert.deepEqual(questions(), [1, 1]);
  });
}

test('one mistaken false beside a pose costs one sleep question and one early dream', async () => {
  const { scene, questions } = story();
  await scene(yes(SLEEPING), 4 * 60);
  await scene(no(BED), 60);
  assert.ok((await scene(yes(SLEEPING))).sleep);
  await scene(yes(SLEEPING), 6 * 60);
  assert.deepEqual(questions(), [2, 2]);
});

test('false beside "sleeping" ends nothing, and without a night the sleep question decides', async () => {
  const running = story();
  await running.scene(yes(SLEEPING), 2 * 60);
  assert.ok((await running.scene(no(SLEEPING), 2 * 60)).sleep);
  assert.deepEqual(running.questions(), [1, 0]);
  const denied = story('20T22:00', DENIED);
  assert.equal((await denied.scene(no(SLEEPING), 60)).reading.doing, 'Lying in bed, awake.');
  assert.deepEqual(denied.questions(), [1, 0]);
});

test('a Kin that always sends false still has one night, also when it leaves the sleep words out', async () => {
  const { scene, questions } = story();
  await scene(no(EVENING));
  await scene(no(SLEEPING));
  for (let hour = 0; hour < 8; hour += 1) assert.ok((await scene(no(hour % 2 ? SLEEPING : BED), 60)).sleep, `hour ${hour}`);
  await scene(no(SLEEPING), 2 * 60);
  assert.equal((await scene(no(UP), 60)).reading.doing, 'Standing, making coffee.');
  assert.deepEqual(questions(), [1, 1]);
});

test('a Kin that says goodnight and stays awake while the person sleeps has no night', async () => {
  const { scene, questions } = story();
  const entry = await scene(no(GOODNIGHT), 3 * 60);
  assert.equal(entry.reading.doing, 'Lying in bed, saying goodnight.');
  assert.deepEqual(questions(), [0, 0]);
});

test('goodnight, more talk, then sleep', async () => {
  const { scene } = story();
  assert.ok((await scene(yes(GOODNIGHT))).sleep);
  const talk = await scene(no({ ...BED, action: 'talking with Ari' }), 60);
  assert.equal(talk.sleep, null);
  assert.equal(talk.reading.doing, 'Lying in bed, talking with Ari.');
  assert.ok((await scene(yes(GOODNIGHT))).sleep);
});

// ---- without the key
for (const pose of ['wrapped in the blanket, scrolling on her phone', 'under the covers, texting Ari', 'on her side, reading a book',
  'curled up against Ari, watching TV', 'lying in bed, talking with Ari']) {
  test(`an activity inside the pose ends a night: "${pose}"`, async () => {
    const { scene } = story();
    await scene(SLEEPING);
    const entry = await scene({ location: 'in the bedroom', pose }, 60);
    assert.equal(entry.sleep, null);
    assert.doesNotMatch(entry.reading.doing, /sleeping/i);
  });
}

for (const pose of ['lying in bed, breathing softly', 'lying in bed, sighing softly', 'lying in bed, holding Ari\'s hand', 'curled up in bed, hugging a pillow',
  'lying in bed, saying goodnight', 'lying in bed, drifting off']) {
  test(`what fits a sleeper inside the pose keeps the night: "${pose}"`, async () => {
    const { scene } = story();
    await scene(SLEEPING);
    assert.ok((await scene({ location: 'in the bedroom', pose }, 60)).sleep);
  });
}

test('without the key "saying goodnight" asks nothing, as before', async () => {
  const { scene, questions } = story();
  assert.equal((await scene(GOODNIGHT, 3 * 60)).reading.doing, 'Lying in bed, saying goodnight.');
  assert.deepEqual(questions(), [0, 0]);
});

// ---- the key left out of one answer
test('the same sentence without the key keeps the night the key started, and the card says sleeping', async () => {
  const { scene, questions } = story('20T23:00');
  await scene(yes(GOODNIGHT), 180);
  const entry = await scene(GOODNIGHT, 60);
  assert.ok(entry.sleep);
  assert.equal(entry.reading.doing, 'Lying in bed, sleeping.');
  await scene(yes(GOODNIGHT), 60);
  assert.deepEqual(questions(), [1, 0]);
});

test('after the night the same sentence without the key does not start a second one', async () => {
  const { scene, questions } = story('20T23:00');
  await scene(yes(GOODNIGHT), 9 * 60);
  await scene(GOODNIGHT, 60);
  const entry = await scene(yes(GOODNIGHT), 60);
  assert.equal(entry.sleep, null);
  assert.deepEqual(questions(), [1, 1]);
});

test('another sentence without the key, or the same one with false, still ends the night', async () => {
  for (const awake of [UP, { ...BED, action: 'talking with Ari' }, no(GOODNIGHT)]) {
    const { scene } = story('20T23:00');
    await scene(yes(GOODNIGHT), 60);
    assert.equal((await scene(awake, 60)).sleep, null, JSON.stringify(awake));
  }
});

test('without any key, goodnight starts no night', async () => {
  const { scene, questions } = story('20T23:00');
  assert.equal((await scene(GOODNIGHT, 120)).sleep, null);
  assert.deepEqual(questions(), [0, 0]);
});

// ---- "drifting off to sleep" after the night
for (const action of ['drifting off to sleep', 'falling asleep']) {
  test(`after the dream "${action}" does not come back to the card, as "sleeping" does not`, async () => {
    const { scene } = story();
    await scene(yes({ ...BED, action }), 9 * 60);
    for (const answer of [{ ...BED, action }, yes({ ...BED, action }), { location: 'in the bedroom', pose: `lying in bed, ${action}` }]) {
      const entry = await scene(answer, 60);
      assert.equal(entry.sleep, null);
      assert.equal(entry.reading.doing, 'Lying in bed, awake.');
    }
  });
}
test('a denied sleep takes "drifting off to sleep" off the card, and keeps what else the Kin does', async () => {
  const { scene } = story('20T22:00', '{"sleeping":false}');
  assert.equal((await scene(yes({ ...BED, action: 'drifting off to sleep' }))).reading.doing, 'Lying in bed, awake.');
  assert.equal((await scene(yes({ ...BED, action: 'holding your hand' }), 90)).reading.doing, 'Lying in bed, holding your hand.');
});
test('an older "drifting off to sleep" goes when the Kin sits up or reads, as an older "sleeping" does', async () => {
  for (const action of ['drifting off to sleep', 'sleeping']) {
    const { scene } = story('20T15:00', DENIED);
    await scene({ location: 'at home', pose: 'lying on the sofa', action });
    assert.equal((await scene({ location: 'at home', pose: 'sitting on the sofa' })).reading.doing.replace(', awake', ''), 'Sitting on the sofa.', action);
    await scene({ location: 'at home', pose: `lying on the sofa, ${action}` });
    assert.equal((await scene({ location: 'at home', action: 'reading a book' })).reading.doing, 'Lying on the sofa, reading a book.', action);
  }
});
for (const [action, doing] of [['getting some rest', 'Lying in bed, getting some rest, awake.'], ['getting some rest, drifting off to sleep', 'Lying in bed, getting some rest, awake.'],
  ['drifting off to sleep, music playing', 'Lying in bed, music playing, awake.'], ['sleeping, music playing', 'Lying in bed, music playing, awake.']]) {
  test(`after a denied sleep "${action}" is "${doing}"`, async () => {
    assert.equal((await story('20T22:00', DENIED).scene(yes({ ...BED, action }))).reading.doing, doing);
  });
}
test('"getting some rest" stays when the Kin sits', async () => {
  const { scene } = story('20T15:00', DENIED);
  await scene({ location: 'on the sofa', pose: 'lying down', action: 'getting some rest' });
  assert.equal((await scene({ location: 'on the sofa', pose: 'sitting' })).reading.doing, 'Sitting, getting some rest.');
});
