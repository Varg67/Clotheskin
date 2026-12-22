// One run: the files it must not lose, what it saves, its time and what it says about itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VERSION } from '../../src/core/version.js';
import { OFFLINE, createKindroid, failure } from '../helpers/fake-kindroid.js';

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

/** Fails the given call the first `times` times, but only once the Kin was asked. */
const failsAfterReply = (world, wanted, { times = Infinity, error = OFFLINE } = {}) => {
  let left = times;
  world.broken = (call, path) => (world.asks.length > 0 && `${call} ${path}` === wanted && left-- > 0 ? error : null);
};

test('one failed second look at the settings does not cost the reply', async () => {
  for (const error of [OFFLINE, failure({ status: 500 }), failure({ status: 429 }), failure({ timedOut: true })]) {
    const world = playing();
    failsAfterReply(world, 'read settings.json', { times: 1, error });
    assert.equal((await world.start()).message, 'The Kin replied.');
    assert.equal(world.state().reply.text, 'At home.');
  }
});

test('settings that stay unreadable after a good reply: it is kept, and a real change still discards it', async () => {
  const world = playing();
  failsAfterReply(world, 'read settings.json');
  assert.deepEqual(await world.start(), { ok: true, message: 'The Kin replied.' });
  assert.equal(world.state().reply.text, 'At home.');
  assert.equal(world.state().log[0].result, 'ok');
  for (const change of [{ run: 'paused' }, { run: 'stopped' }, { kinId: 'k2' }]) {
    const changed = playing();
    changed.during = () => changed.set(change);
    failsAfterReply(changed, 'read settings.json', { times: 1 });
    assert.match((await changed.start()).message, /settings changed/);
    assert.equal(changed.state().reply, null);
  }
});

test('one failed first read does not cost the send', async () => {
  for (const path of ['settings.json', 'state.json']) for (const error of [OFFLINE, failure({ status: 503 }), failure({ timedOut: true })]) {
    const world = playing();
    let left = 1;
    world.broken = (call, name) => (call === 'read' && name === path && left-- > 0 ? error : null);
    assert.equal((await world.start()).message, 'The Kin replied.');
    assert.equal(world.state().lastSlot, at('10:00'));
  }
});

test('one failed save after the reply does not cost it', async () => {
  for (const error of [OFFLINE, failure({ status: 500 }), failure({ status: 503 }), failure({ status: 429 })]) {
    const world = playing();
    failsAfterReply(world, 'write state.json', { times: 1, error });
    assert.equal((await world.start()).ok, true);
    assert.equal(world.state().reply.text, 'At home.');
    assert.equal(world.state().sending, null);
  }
  const denied = playing();
  failsAfterReply(denied, 'write state.json', { times: 1, error: failure({ status: 403 }) });
  assert.equal((await denied.start()).ok, false, 'a refusal is not repeated');
});

test('second tries never push a run past the watchdog, and only a run with no time left gives up', async () => {
  for (const callMs of [300, 3000, 7900]) for (const replyMs of [4000, 74000, 500000]) for (const what of ['read settings.json', 'write state.json']) {
    const world = playing();
    Object.assign(world, { callMs, replyMs });
    failsAfterReply(world, what, { times: 1, error: failure({ status: 429, retryAfterMs: 5000 }) });
    await world.start();
    const label = `${what}, calls of ${callMs}, reply of ${replyMs}: ${world.ends[0].ms} ms`;
    assert.ok(world.ends[0].ms < 99500, label);
    if (callMs < 7900) assert.equal(world.state().sending, null, label);
  }
});

test('a second look at the settings that would run into the watchdog is not started', async () => {
  const world = playing();
  Object.assign(world, { callMs: 7900, replyMs: 47000 }); // the reply comes at 79 s, the failed look ends at 87 s
  failsAfterReply(world, 'read settings.json', { times: 1 });
  assert.equal((await world.start()).message, 'The Kin replied.');
  assert.equal(world.state().sending, null, 'and the end was still saved');
  assert.ok(world.ends[0].ms < 99500, `${world.ends[0].ms} ms`);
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
