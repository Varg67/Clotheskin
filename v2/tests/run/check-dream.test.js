// The question about the dream, through whole starts of the app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFLINE, failure, status } from '../helpers/fake-kindroid.js';
import { at, resting, until } from '../helpers/sleeper.js';

const BEACH = { dreamed: 'yes', dream: 'PRIVATE I was walking on a beach' };
/** The send of 07:30, at which the Kin says that it is awake, in a world that `change` made worse. */
async function firstNo(change = () => {}) {
  const world = await resting({ dreams: BEACH });
  await world.runUntil(at('07:20'));
  change(world);
  world.jumpTo(at('07:30'));
  await world.start();
  return world;
}
const isDream = (question) => question.includes('Do you remember a dream from this sleep?');
const SAVED = { said: 'yes', text: BEACH.dream };
const NOT_KNOWN = { said: 'unknown', text: null };

test('the question, word for word, and its answer', async () => {
  const world = await firstNo();
  assert.equal(world.asks.at(-1).question, [
    'DIRECTIVE: private app check, not a chat message. It must not affect the scene: do not act, speak or narrate.',
    'You are PRIVATE Isa. Be factual, concise and consistent with the scene and your routine. English only.',
    'It is Wednesday, 07:30. You slept from about 23:15 to about 07:30.',
    'Do you remember a dream from this sleep?',
    '- The scene told of one: that dream.',
    '- If not: you decide, as your mood and your recent days make likely. Many nights leave no dream.',
    '- Cannot tell: unknown.',
    'In dream, write what happened in it: first person, past tense, at most 25 words. If there was none, write none.',
    'Replace each [...] with one of its options or a short text. Answer only with the JSON on one line.',
    '{"dreamed":"[yes|no|unknown]","dream":"[...]"}',
  ].join('\n'));
  assert.deepEqual(world.sleep().dream, SAVED);
});

test('a reply that can be read counts, whatever it says, and it is not asked again', async () => {
  for (const reply of ['{"dreamed":"unknown"}', '{"dreamed":"maybe","dream":"[...]"}', '{"dreamed":"[yes|no|unknown]","dream":"none"}', '{"dream":null}', '{"dream":7}']) {
    const world = await firstNo((one) => { one.replies.dream = () => reply; });
    assert.deepEqual(world.sleep().dream, NOT_KNOWN, reply);
    assert.deepEqual(await until(world, at('08:35')), ['07:30 place dream', '08:30 place outfit'], reply);
  }
});

test('a reply that cannot be read is none: nothing is saved, and it is asked again (story 22)', async () => {
  const replies = ['', 'I slept like a stone, love.', '{}', '{"dreamed":"[yes|no|unknown]","dream":"[...]"}', '{"dreamed":"yes","dream":"I was wal',
    '{"dreamed":"yes","dream":"I ran"} {"dreamed":"no","dream":"I flew"}'];
  for (const reply of replies) {
    const world = await firstNo((one) => { one.replies.dream = () => reply; });
    assert.deepEqual([world.sleep().dream, world.sleep().dreamQuestions, world.ends.at(-1).ok], [null, 1, true], reply);
    delete world.replies.dream;
    assert.deepEqual([await until(world, at('08:35')), world.sleep().dream], [['07:30 place dream', '08:30 place dream'], SAVED], reply);
  }
});

test('a question that fails is not repeated in the run, does not fail it and does not count (story 26)', async () => {
  for (const problem of [OFFLINE, status(500), status(429), status(403), failure({ timedOut: true })]) {
    const world = await firstNo((one) => { one.replies.dream = () => { throw problem; }; });
    assert.deepEqual([world.newSends(), world.sleep().dream], [['07:30 place dream'], null]);
    assert.deepEqual([world.ends.at(-1).ok, world.state().failures, world.state().problem], [true, 0, null]);
    delete world.replies.dream;
    assert.deepEqual([await until(world, at('08:35')), world.sleep().dream], [['08:30 place dream'], SAVED]);
  }
});

test('Pause, Stop or another Kin while it is out: nothing of it is saved (stories 28 and 29)', async () => {
  for (const change of [{ run: 'stopped' }, { run: 'paused' }, { kinId: 'k2' }]) {
    const world = await firstNo((one) => { one.during = (question) => { if (isDream(question)) one.set(change); }; });
    assert.deepEqual([world.sleep().dream, world.sleep('k2'), world.ends.at(-1).ok], [null, null, true]);
  }
});

test('without time for the question it is not asked, also when the time went into the notes before it (story 37)', async () => {
  const slow = await firstNo((one) => { one.replyMs = 72000; });
  assert.deepEqual([slow.newSends(), slow.slept(), slow.sleep().dream], [['07:30 place'], ['23:15', '07:30'], null]);
  const notes = await firstNo((one) => {
    one.replyMs = 60000;
    one.broken = (call, path) => { if (call === 'write' && path === 'sleep.json') one.pass(9000); return null; }; // after what follows was decided
  });
  assert.deepEqual([notes.newSends(), notes.sleep().dream], [['07:30 place'], null]);
});
