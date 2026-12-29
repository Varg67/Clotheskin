// One run: the files it must not lose, what it saves, its time and what it says about itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VERSION } from '../../src/core/version.js';
import { CHOICE_FILES, OFFLINE, createKindroid, failure, status } from '../helpers/fake-kindroid.js';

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
  assert.deepEqual(during.sending, { slot: at('10:00'), at: at('10:01'), kinId: 'k1' });
  assert.equal(world.asks[0].kinId, 'k1');
  assert.match(world.asks[0].question, /^DIRECTIVE: .*\nYou are Isa\. .*\nIt is Tuesday, 07:01\.\nWhere are you now, what are you doing, and are you asleep\?\n/);
  const { reply, ...state } = world.state();
  assert.deepEqual(state, {
    v: 1, version: VERSION, tz: 'America/Sao_Paulo', lastStartAt: at('10:01'), sending: null, lastSlot: at('10:00'),
    failures: 0, retrySlot: null, problem: null, restUntil: null, log: [{ slot: at('10:00'), at: at('10:01'), ms: 4000, result: 'ok', kinId: 'k1' }],
  });
  assert.equal(reply.text, 'At home.');
  assert.equal(reply.kinId, 'k1');
});

test('an open send keeps the Kin that was asked, also when another one is chosen meanwhile', async () => {
  const world = playing();
  let open;
  world.during = () => { world.set({ kinId: 'k2' }); open = world.state().sending; };
  await world.start();
  assert.equal(open.kinId, 'k1');
  assert.equal(world.state().sending, null);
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
  for (const path of [...CHOICE_FILES, 'state.json']) {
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
  for (const file of CHOICE_FILES) {
    const world = playing();
    world.files.set(file, '{"v":1,"run":');
    const before = new Map(world.files);
    const result = await world.start();
    assert.equal(result.ok, false);
    assert.match(result.message, /settings file is damaged/);
    for (const path of CHOICE_FILES) assert.equal(world.files.get(path), before.get(path), `${path}, with ${file} damaged`);
    assert.equal(world.asks.length, 0);
  }
});

/** Play was tapped just before a quarter hour, and only its own file is saved. Returns what the Kin's file will hold. */
const playedWithoutKin = () => {
  const world = createKindroid('2026-12-22T10:14:59.000Z');
  world.play({ intervalMin: 15 });
  world.files.delete('chosen-kin.json');
  return { world, chosenKin: JSON.stringify({ v: 1, kinId: 'k1', since: '2026-12-22T10:14:59.000Z' }) };
};

test('a start between the save of Play and that of the Kin asks nobody and locks nothing: the next one sends', async () => {
  const { world, chosenKin } = playedWithoutKin();
  world.jumpTo(at('10:15'));
  assert.deepEqual(await world.start(), { ok: true, message: 'Sending is off.' });
  const { log, failures, problem, lastSlot } = world.state();
  assert.deepEqual([log, failures, problem, lastSlot, world.asks], [[], 0, null, null, []]);
  world.files.set('chosen-kin.json', chosenKin);
  world.jumpTo(at('10:30'));
  assert.equal((await world.start()).message, 'The Kin replied.');
  assert.deepEqual(world.state().log.map(({ slot, result }) => [slot, result]), [[at('10:30'), 'ok'], [at('10:15'), 'missed']], 'one send late');
});

test('a Kin whose save was lost: no question, no lock and nothing noted for hours, and it sends as soon as it is saved', async () => {
  const { world, chosenKin } = playedWithoutKin();
  await world.runUntil(at('15:10'));
  assert.equal(world.ends.length, 20);
  assert.ok(world.ends.every(({ ok, message }) => ok && message === 'Sending is off.'));
  const { log, failures, retrySlot } = world.state();
  assert.deepEqual([log, failures, retrySlot, world.asks], [[], 0, null, []]);
  assert.deepEqual(world.writes, ['state.json'], 'the time zone, once');
  world.files.set('chosen-kin.json', chosenKin.replace('2026-12-22T10:14:59', '2026-12-22T15:11:00')); // chosen again
  await world.runUntil(at('15:50'));
  assert.deepEqual(world.state().log.map(({ slot, result }) => [slot, result]), ['15:45', '15:30', '15:15'].map((time) => [at(time), 'ok']));
});

/** Fails the given call the first `times` times, but only once the Kin was asked. */
const failsAfterReply = (world, wanted, { times = Infinity, error = OFFLINE } = {}) => {
  let left = times;
  world.broken = (call, path) => (world.asks.length > 0 && `${call} ${path}` === wanted && left-- > 0 ? error : null);
};

test('one failed second look at the settings does not cost the reply', async () => {
  for (const file of ['run.json', 'chosen-kin.json']) for (const error of [OFFLINE, status(500), status(429), failure({ timedOut: true })]) {
    const world = playing();
    failsAfterReply(world, `read ${file}`, { times: 1, error });
    assert.equal((await world.start()).message, 'The Kin replied.');
    assert.equal(world.state().reply.text, 'At home.');
  }
});

test('settings that stay unreadable after a good reply: it is kept, and a real change still discards it', async () => {
  const kept = async (world) => {
    assert.deepEqual(await world.start(), { ok: true, message: 'The Kin replied.' });
    assert.equal(world.state().reply.text, 'At home.');
    assert.equal(world.state().log[0].result, 'ok');
  };
  const neither = playing();
  neither.broken = (call) => (call === 'read' && neither.asks.length > 0 ? OFFLINE : null);
  await kept(neither);
  for (const [change, file, other] of [[{ run: 'paused' }, 'run.json', 'chosen-kin.json'], [{ run: 'stopped' }, 'run.json', 'chosen-kin.json'],
    [{ kinId: 'k2' }, 'chosen-kin.json', 'run.json']]) {
    for (const [path, times] of [[file, 1], [other, 1], [other, Infinity]]) { // one that cannot be read does not hide what the other says
      const changed = playing();
      changed.during = () => changed.set(change);
      failsAfterReply(changed, `read ${path}`, { times });
      assert.match((await changed.start()).message, /settings changed/, `${JSON.stringify(change)}, ${path} fails`);
      assert.equal(changed.state().reply, null);
    }
    const unseen = playing();
    unseen.during = () => unseen.set(change);
    failsAfterReply(unseen, `read ${file}`);
    await kept(unseen);
    const damaged = playing();
    damaged.during = () => { damaged.set(change); damaged.files.set(other, '{'); };
    assert.match((await damaged.start()).message, /settings changed/, 'nor does a damaged one');
  }
});

test('one failed first read does not cost the send', async () => {
  for (const path of [...CHOICE_FILES, 'state.json']) for (const error of [OFFLINE, failure({ status: 503 }), failure({ timedOut: true })]) {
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
  for (const callMs of [300, 3000, 7900]) for (const replyMs of [4000, 74000, 500000]) for (const what of ['read run.json', 'read chosen-kin.json', 'write state.json']) {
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
  failsAfterReply(world, 'read run.json', { times: 1 });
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
    const log = world.state().log.map((entry) => ({ ...entry, kinId: null })); // there, and only there, the saved log names the Kin
    assert.doesNotMatch(JSON.stringify([world.ends, world.lines, log]), /PRIVATE/);
  }
});

test('the saved log knows which Kin was asked, also when its reply was thrown away or never came; missed sends have none', async () => {
  const world = playing();
  await world.start();
  world.jumpTo(at('10:46'));
  world.during = () => world.set({ kinId: 'k2' });
  await world.start();
  world.during = () => {};
  world.reply = () => { throw OFFLINE; };
  world.jumpTo(at('11:01'));
  await world.start();
  world.files.set('state.json', JSON.stringify({ ...world.state(), sending: { slot: at('11:15'), at: at('11:16'), kinId: 'k1' } }));
  world.set({ run: 'paused' });
  world.jumpTo(at('11:31'));
  await world.start();
  assert.deepEqual(world.state().log.map(({ result, kinId }) => [result, kinId]),
    [['interrupted', 'k1'], ['connection', 'k2'], ['discarded', 'k1'], ['missed', null], ['ok', 'k1']]);
});

/** Playing every 15 minutes, with three failed sends at 10:00, 10:15 and 10:45; the next try would be at 11:45. */
async function failing() {
  const world = createKindroid(at('09:50'));
  world.play({ intervalMin: 15 });
  world.reply = () => { throw OFFLINE; };
  await world.runUntil(at('10:50'));
  assert.deepEqual([world.state().failures, world.state().retrySlot], [3, at('11:45')]);
  return world;
}
/** The quarter hours of the sends after that, until 14:00. */
async function sendsOf(world) {
  await world.runUntil(at('14:00'));
  return world.state().log.map(({ slot }) => slot.slice(11, 16)).filter((time) => time > '10:45').reverse();
}
const FRESH = ['11:00', '11:15', '11:45', '12:45', '13:45'];
const WAITING = ['11:45', '12:45', '13:45'];

test('failures belong to the count: another Kin, or Stop and Play, waits 15, 30 and 60 minutes anew', async () => {
  for (const change of [(world) => world.play({ kinId: 'k2' }), (world) => { world.set({ run: 'stopped' }); world.play(); }]) {
    const world = await failing();
    change(world);
    const writes = world.writes.length;
    await world.start();
    assert.equal(world.writes.length, writes, 'nothing is sent, so nothing is saved');
    assert.deepEqual(await sendsOf(world), FRESH);
    assert.equal(world.state().failures, 5, 'only those of this count');
  }
});

test('a Pause and the slider keep the failures', async () => {
  for (const change of [(world) => { world.set({ run: 'paused' }); world.resume(); }, (world) => world.slide(30)]) {
    const world = await failing();
    change(world);
    assert.deepEqual(await sendsOf(world), WAITING);
    assert.equal(world.state().failures, 6);
  }
});

test('a send of the old count that was cut off, or is still out when another Kin is chosen, does not count for the new one', async () => {
  const cutOff = await failing();
  cutOff.files.set('state.json', JSON.stringify({ ...cutOff.state(), sending: { slot: at('10:45'), at: at('10:46'), kinId: 'k1' } }));
  cutOff.play({ kinId: 'k2' });
  assert.deepEqual(await sendsOf(cutOff), FRESH);

  const out = createKindroid(at('09:50'));
  out.play({ intervalMin: 15 });
  out.reply = () => { throw OFFLINE; };
  await out.runUntil(at('10:40'));
  out.jumpTo(at('10:46'));
  out.during = () => { out.during = () => {}; out.play({ kinId: 'k2' }); };
  await out.start();
  assert.equal(out.state().failures, 3, 'it was of the old one');
  assert.deepEqual(await sendsOf(out), FRESH);
});

test('the first send of a new count is cut off: one failure, 15 minutes', async () => {
  const world = await failing();
  world.play({ kinId: 'k2' });
  world.jumpTo(at('11:01'));
  world.broken = (call, path) => (call === 'write' && path === 'state.json' && world.state().sending ? OFFLINE : null);
  await world.start();
  world.broken = () => null;
  assert.deepEqual([world.state().sending?.slot, world.state().failures, world.state().problem], [at('11:00'), 0, null]);
  world.jumpTo(at('11:16'));
  await world.start();
  assert.equal(world.asks.at(-1).at.slice(11, 16), '11:16');
});

test('a phone that is ahead or behind: the failures start anew exactly when the count does', async () => {
  const later = ['11:15', '11:30', '12:00', '13:00'];
  for (const [since, sends] of [['11:04', later], ['10:55', FRESH], ['10:46', FRESH], ['10:45', FRESH], ['10:44', WAITING]]) {
    const world = await failing();
    world.play({ kinId: 'k2', since: at(since) }); // chosen at 10:50
    assert.deepEqual(await sendsOf(world), sends, since); // before the last send, it cannot be told from an older choice
  }
});

test('a year above 9999 in a file is damage: it is said, or the record starts over, and nothing is stuck', async () => {
  const FAR = '+275760-09-13T00:00:00.000Z';
  for (const field of ['since', 'changedAt']) {
    const world = playing();
    world.set({ [field]: FAR });
    assert.deepEqual(await world.start(), { ok: false, message: 'A settings file is damaged. Nothing is sent until it is saved again.' });
    world.set({ since: at('09:50'), changedAt: null });
    world.jumpTo(at('10:16'));
    assert.equal((await world.start()).message, 'The Kin replied.', field);
  }
  const world = playing();
  world.files.set('state.json', JSON.stringify({ v: 1, lastSlot: FAR, retrySlot: FAR }));
  assert.equal((await world.start()).message, 'The Kin replied.');
  assert.ok(world.files.has('state.damaged.json'));
});

test('the safety lock: from the third failure in a row on, one try an hour that asks once, until any reply', async () => {
  const world = playing();
  world.reply = () => { throw OFFLINE; };
  await world.runUntil(at('10:46'));
  assert.equal(world.asks.length, 4, 'two sends, each with a second try');
  await world.runUntil(at('12:40'));
  const sends = () => world.state().log.filter(({ ms }) => ms !== null).map(({ slot }) => slot.slice(11, 16)).reverse();
  assert.deepEqual(sends(), ['10:15', '10:30', '11:00', '12:00']);
  assert.equal(world.asks.length, 7, 'the third was not locked yet: two calls; the fourth is a try');
  world.reply = () => 'At home.';
  await world.runUntil(at('13:20'));
  assert.deepEqual(sends(), ['10:15', '10:30', '11:00', '12:00', '13:00', '13:15'], 'back to the chosen interval');
  assert.equal(world.state().failures, 0);
});

test('a problem that only the person can mend locks at once; the list of Kins is asked for once too', async () => {
  const world = playing();
  world.reply = () => { throw status(403); };
  await world.start();
  let lists = 0;
  world.broken = (call) => { if (call !== 'kinIds') return null; lists += 1; return OFFLINE; };
  await world.runUntil(at('11:55'));
  assert.deepEqual(world.state().log.map(({ slot, result }) => [slot.slice(11, 16), result]), [['11:00', 'connection'], ['10:00', 'denied']]);
  assert.equal(lists, 1, 'no second try');
  assert.equal(world.state().retrySlot, at('12:00'), 'still an hour: another failure does not hide it');
});

test('Stop and Play ends the lock at once: the first send of the new count has its second try again', async () => {
  const world = playing();
  world.reply = () => { throw status(403); };
  await world.start();
  world.set({ run: 'stopped' });
  world.jumpTo(at('10:05'));
  world.play();
  world.reply = () => { throw OFFLINE; };
  await world.runUntil(at('10:20'));
  assert.equal(world.asks.length, 3);
  assert.equal(world.state().failures, 1);
  assert.equal(world.state().retrySlot, at('10:30'));
});

test('Play alone while a try of the lock is out: the try fails, and the next quarter hour begins a new count', async () => {
  const world = playing();
  world.reply = () => { throw status(403); };
  await world.runUntil(at('11:05'));
  world.during = () => { world.during = () => {}; world.play(); };
  await world.runUntil(at('11:25'));
  assert.equal(world.state().lastSlot, at('11:15'));
  assert.equal(world.state().failures, 2, 'the try belongs to the count before');
  world.reply = () => { throw OFFLINE; };
  await world.runUntil(at('11:40'));
  assert.equal(world.state().lastSlot, at('11:30'));
  assert.equal(world.state().failures, 1);
  assert.equal(world.state().retrySlot, at('11:45'), 'the first wait again, not the hour of the lock');
});

test('an older run.json that comes back late counts as it stands: the lock holds again, and no send is lost', async () => {
  const world = playing();
  world.reply = () => { throw status(403); };
  await world.start();
  const [older, { log }] = [world.files.get('run.json'), world.state()];
  world.jumpTo(at('10:05'));
  world.play();
  world.files.set('run.json', older);
  await world.runUntil(at('10:55'));
  assert.equal(world.asks.length, 1, 'an hour from the last try, as before that Play');
  assert.deepEqual(world.state().log, log);
  await world.runUntil(at('11:10'));
  assert.deepEqual(world.state().log.slice(1), log);
  assert.equal(world.state().failures, 2);
});
