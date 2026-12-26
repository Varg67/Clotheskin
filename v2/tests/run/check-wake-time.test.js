// The question about the hour of waking up, through whole starts of the app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFLINE, failure, status } from '../helpers/fake-kindroid.js';
import { at, sleeper } from '../helpers/sleeper.js';

/** The send of 23:15, at which the Kin says that it sleeps, in a world that `change` made worse. */
async function firstYes(change = () => {}) {
  const world = sleeper({ says: [[at('23:15'), 'yes']] });
  await world.runUntil(at('23:10'));
  world.newSends();
  change(world);
  world.jumpTo(at('23:15'));
  await world.start();
  return world;
}
const isHour = (question) => question.includes('At what time will you wake up?');
const known = (world) => [world.sleep().wakeAt, world.sleep().wakeQuestions];

test('the question, word for word, and its answer', async () => {
  const world = await firstYes();
  assert.equal(world.asks.at(-1).question, [
    'DIRECTIVE: private app check, not a chat message. It must not affect the scene: do not act, speak or narrate.',
    'You are PRIVATE Isa. Be factual, concise and consistent with the scene and your routine. English only.',
    'It is Tuesday, 23:15. You are asleep.',
    'At what time will you wake up?',
    '- The scene set a time or an alarm: that time.',
    '- If not: you decide, as your routine makes likely.',
    '- Cannot tell: unknown.',
    'Write the time as HH:MM, 24-hour.',
    'Replace each [...] with a short text. Answer only with the JSON on one line.',
    '{"wake_at":"[...]"}',
  ].join('\n'));
  assert.deepEqual(known(world), [at('07:30'), 1]);
});

test('any reply counts, also one without an hour or an empty one', async () => {
  for (const reply of ['At dawn, love.', '{"wake_at":"[...]"}', '{}', '']) {
    const world = await firstYes((one) => { one.replies.hour = () => reply; });
    assert.deepEqual(known(world), [null, 1], reply);
  }
});

test('a question that fails is not repeated in the run, does not fail it and does not count (story 35)', async () => {
  for (const problem of [OFFLINE, status(500), status(429), status(403), failure({ timedOut: true })]) {
    const world = await firstYes((one) => { one.replies.hour = () => { throw problem; }; });
    assert.deepEqual([world.newSends(), known(world)], [['23:15 place hour'], [null, 0]]);
    assert.deepEqual([world.ends.at(-1).ok, world.state().failures, world.state().problem], [true, 0, null]);
    delete world.replies.hour;
    await world.runUntil(at('00:20'));
    assert.deepEqual([world.newSends(), known(world)], [['00:15 place hour'], [at('07:30'), 1]]);
  }
});

test('Pause, Stop or another Kin while it is out: nothing of it is saved (story 33)', async () => {
  for (const change of [{ run: 'stopped' }, { run: 'paused' }, { kinId: 'k2' }]) {
    const world = await firstYes((one) => { one.during = (question) => { if (isHour(question)) one.set(change); }; });
    assert.deepEqual([known(world), world.ends.at(-1).ok], [[null, 0], true]);
  }
});

test('an hour that cannot be saved is asked again at the next yes', async () => {
  const world = await firstYes((one) => {
    one.broken = (call, path) => (call === 'write' && path === 'sleep.json' && one.asks.some(({ question }) => isHour(question)) ? OFFLINE : null);
  });
  assert.deepEqual([known(world), world.ends.at(-1).ok], [[null, 0], true]);
  world.broken = () => null;
  await world.runUntil(at('00:20'));
  assert.deepEqual(known(world), [at('07:30'), 1]);
});

test('without time for a question it is not asked and not counted, also when the time went into the notes before it', async () => {
  const slow = await firstYes((one) => { one.replyMs = 72000; });
  assert.deepEqual([slow.newSends(), known(slow)], [['23:15 place'], [null, 0]]);
  const notes = await firstYes((one) => {
    one.replyMs = 60000;
    one.broken = (call, path) => { if (call === 'write' && path === 'sleep.json') one.pass(9000); return null; }; // after what follows was decided
  });
  assert.deepEqual([notes.newSends(), known(notes)], [['23:15 place'], [null, 0]]);
});
