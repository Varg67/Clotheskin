// One run: the files it must not lose, what it saves, its time and what it says about itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VERSION } from '../src/clock.js';
import { OFFLINE, createKindroid, failure } from './fake-kindroid.js';

const at = (time) => `2026-12-22T${time}:00.000Z`;
const playing = () => {
  const world = createKindroid(at('09:50'));
  world.play({ intervalMin: 15 });
  world.jumpTo(at('10:01'));
  return world;
};

test('a good send: `sending` is saved before the question, and everything the panel shows after it', async () => {
  const world = playing();
  let during;
  world.during = () => { during = world.state(); };
  assert.deepEqual(await world.start(), { ok: true, message: 'The Kin replied.' });
  assert.deepEqual(during.sending, { slot: at('10:00'), at: at('10:01') });
  assert.equal(world.asks[0].kinId, 'k1');
  assert.equal(world.asks[0].question, 'Where are you and what are you doing right now? Answer in one short sentence.');
  const { reply, ...state } = world.state();
  assert.deepEqual(state, {
    v: 1, version: VERSION, tz: 'America/Sao_Paulo', lastStartAt: at('10:01'), sending: null, lastSlot: at('10:00'),
    failures: 0, retrySlot: null, problem: null, log: [{ slot: at('10:00'), at: at('10:01'), ms: 4000, result: 'ok' }],
  });
  assert.equal(reply.text, 'At home.');
  assert.equal(reply.kinId, 'k1');
});

test('a second start in the same quarter hour asks nothing', async () => {
  const world = playing();
  await world.start();
  assert.deepEqual(await world.start(), { ok: true, message: 'Not time to send yet.' });
  assert.equal(world.asks.length, 1);
});

test('the first start after installing leaves a sign of life; later ones write nothing', async () => {
  const world = createKindroid(at('10:00'));
  assert.deepEqual(await world.start(), { ok: true, message: 'Sending is off.' });
  assert.equal(world.state().version, VERSION);
  await world.start();
  assert.deepEqual(world.writes, ['state.json']);
});

test('a new time zone is saved; a run without one, or with a wrong one, keeps the saved one', async () => {
  const world = createKindroid(at('10:00'));
  await world.start();
  for (const [tz, saved] of [[undefined, 'America/Sao_Paulo'], ['Not/AZone', 'America/Sao_Paulo'], ['Europe/Lisbon', 'Europe/Lisbon']]) {
    world.tz = tz;
    await world.start();
    assert.equal(world.state().tz, saved);
  }
  assert.equal(world.writes.length, 2);
});

test('a failed read writes nothing, asks nothing and fails the run', async () => {
  for (const path of ['settings.json', 'state.json']) {
    const world = playing();
    world.broken = (call, name) => (call === 'read' && name === path ? OFFLINE : null);
    assert.equal((await world.start()).ok, false);
    assert.deepEqual([world.writes, world.asks], [[], []]);
  }
});

test('without `sending` saved, nothing is asked', async () => {
  const world = playing();
  world.broken = (call) => (call === 'write' ? OFFLINE : null);
  assert.equal((await world.start()).ok, false);
  assert.equal(world.asks.length, 0);
});

test('a damaged state is copied first, then starts over and sends, inventing no missed sends', async () => {
  for (const text of ['{"v":1,"lastSl', '', '{"v":2}']) {
    const world = playing();
    world.jumpTo(at('15:01'));
    world.files.set('state.json', text);
    assert.equal((await world.start()).ok, true);
    assert.equal(world.files.get('state.damaged.json'), text);
    assert.deepEqual(world.state().log.map((entry) => entry.result), ['ok']);
  }
  const world = playing();
  world.files.set('state.json', '{');
  world.broken = (call, path) => (path === 'state.damaged.json' ? OFFLINE : null);
  assert.equal((await world.start()).ok, false);
  assert.equal(world.files.get('state.json'), '{', 'no copy: the damaged one stays where it is');
});

test('damaged settings stop the sending and are not touched', async () => {
  const world = playing();
  world.files.set('settings.json', '{"v":1,"run":');
  const result = await world.start();
  assert.equal(result.ok, false);
  assert.match(result.message, /settings file is damaged/);
  assert.equal(world.files.get('settings.json'), '{"v":1,"run":');
  assert.equal(world.asks.length, 0);
});

test('settings that cannot be read again after the reply: the reply is not kept', async () => {
  const world = playing();
  world.broken = (call, path) => (path === 'settings.json' && world.asks.length > 0 ? OFFLINE : null);
  await world.start();
  assert.equal(world.state().reply, null);
  assert.equal(world.state().log[0].result, 'discarded');
});

test('a problem keeps the last good reply', async () => {
  const world = playing();
  await world.start();
  world.jumpTo(at('10:16'));
  world.reply = () => { throw failure({ status: 403 }); };
  assert.deepEqual(await world.start(), { ok: false, message: 'The app has no permission to ask the Kin.' });
  assert.equal(world.state().reply.text, 'At home.');
});

test('however slow everything is, the run saves before the watchdog', async () => {
  for (const callMs of [300, 3000, 8000]) for (const replyMs of [5000, 9000, 74000, 500000]) for (const works of [true, false]) {
    const world = playing();
    Object.assign(world, { callMs, replyMs });
    world.reply = () => { if (works) return 'Here.'; throw OFFLINE; };
    await world.start();
    assert.ok(world.ends[0].ms < 99000, `${world.ends[0].ms} ms with calls of ${callMs} and a reply of ${replyMs}`);
    assert.equal(world.state().sending, null);
  }
});

test('the end and the log lines never carry the reply, a Kin or a raw error', async () => {
  for (const reply of [() => 'PRIVATE scene', () => { throw OFFLINE; }]) {
    const world = playing();
    world.set({ kinId: 'PRIVATE-kin' });
    world.kinIds = ['PRIVATE-kin'];
    world.reply = reply;
    await world.start();
    assert.doesNotMatch(JSON.stringify([world.ends, world.lines, world.state().log]), /PRIVATE/);
  }
});
