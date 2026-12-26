// Notes to the Kin through whole starts of the app, with a module that wants them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { KEYS } from '../../src/core/communication/config.js';
import { CHOICE_FILES, IDLE_READS, OFFLINE, createKindroid, failure, status } from '../helpers/fake-kindroid.js';

const { SLEEP, DREAM } = KEYS;
const at = (time) => `2026-12-22T${time}:00.000Z`;
const ASLEEP = { [SLEEP]: { text: 'PRIVATE You are asleep.', hours: 8 } };
const AWAKE = { [DREAM]: { text: 'PRIVATE You dreamt of the sea.', hours: 4 } };
const seen = (wanted, kinId = 'k1') => Object.fromEntries(Object.entries(wanted).map(([key, { text }]) => [`${kinId} ${key}`, text]));

/** Playing every hour, with a send just made and `wanted` told. */
async function telling(wanted = ASLEEP) {
  const world = createKindroid(at('09:50'));
  world.play({ intervalMin: 60 });
  world.wantedNotes = () => wanted;
  world.jumpTo(at('10:01'));
  await world.start();
  assert.deepEqual(world.seen(), seen(wanted));
  world.jumpTo(at('10:16'));
  world.tells.length = 0;
  return world;
}

/** Whatever happened, a note that Kindroid still holds is written down, and not for too short. */
function assertNoneForgotten(world, label) {
  for (const [where, { until }] of world.drawers) {
    if (until <= world.now()) continue;
    const [kinId, key] = where.split(' ');
    const note = world.scene().told[kinId]?.[key];
    assert.ok(note && Date.parse(note.until) >= until, `${label}: ${where} is forgotten`);
  }
}

test('an idle start with nothing told: six reads, no write, no tell', async () => {
  const world = createKindroid(at('10:00'));
  await world.start();
  Object.assign(world, { reads: [], writes: [] });
  await world.start();
  assert.deepEqual(world.reads, IDLE_READS);
  assert.deepEqual([world.writes, world.tells], [[], []]);
});

test('a note is told once while it is in place, and again only when the text changes or it ended', async () => {
  const world = await telling();
  await world.runUntil(at('17:50'));
  assert.deepEqual(world.tells, []);
  await world.runUntil(at('18:20'));
  assert.equal(world.tells.length, 1, 'after 8 hours it had ended');
  world.wantedNotes = () => AWAKE;
  await world.start();
  assert.deepEqual(world.seen(), seen(AWAKE));
  assert.deepEqual(world.tells.slice(1).map(({ key, text }) => [key, text]), [[SLEEP, null], [DREAM, AWAKE[DREAM].text]]);
});

test('told while the clock was days ahead: told again when it is right, with the right end', async () => {
  const world = createKindroid(at('10:01'));
  world.play({ intervalMin: 60 });
  world.wantedNotes = () => ASLEEP;
  world.pass(3 * 24 * 3600000);
  await world.start();
  world.jumpTo(at('10:16'));
  world.drawers.get(`k1 ${SLEEP}`).until = world.now() + 7.75 * 3600000; // Kindroid counts by a clock of its own
  world.tells.length = 0;
  await world.start();
  assert.equal(world.tells.length, 1);
  assert.equal(world.scene().told.k1[SLEEP].until.slice(0, 16), '2026-12-22T18:16');
  await world.runUntil(at('17:50'));
  assert.equal(world.tells.length, 1, 'and only once');
});

test('hours that a module makes shorter at every start change nothing', async () => {
  const world = await telling();
  const end = Date.parse(at('18:00'));
  world.wantedNotes = () => ({ [SLEEP]: { text: ASLEEP[SLEEP].text, hours: (end - world.now()) / 3600000 } });
  await world.runUntil(at('17:50'));
  assert.deepEqual(world.tells, []);
});

/** At 11:01, with a send due and nothing wanted any more. `known` gets what the Kin knows at each question. */
async function dueAndUnwanted(told = ASLEEP) {
  const world = await telling(told);
  Object.assign(world, { asks: [], reads: [], writes: [], known: [], wantedNotes: () => ({}) });
  world.during = () => world.known.push(world.seen());
  world.jumpTo(at('11:01'));
  return world;
}

/** The same start without any note: when its question goes out, and with how much time for the reply. */
async function plainQuestion(change = {}) {
  const world = await dueAndUnwanted({});
  await Object.assign(world, change).start();
  return world.asks[0];
}

test('what no longer holds is taken back before the question, which stays the same', async () => {
  for (const told of [ASLEEP, { ...ASLEEP, ...AWAKE }]) {
    const world = await dueAndUnwanted(told);
    await world.start();
    const [ask] = world.asks;
    const plain = await plainQuestion();
    assert.deepEqual(world.known, [{}]);
    assert.equal(ask.question, plain.question);
    assert.ok(Date.parse(ask.at) - Date.parse(plain.at) <= 300, 'at most one call later');
    assert.equal(world.tells.length, Object.keys(told).length, 'each once');
    assert.equal(world.writes.filter((path) => path === 'scene.json').length, 2, 'one save before them all, and one after');
    assert.deepEqual(world.scene().told, {});
  }
});

test('from one note to another: taken back, asked, told', async () => {
  const world = await dueAndUnwanted();
  world.wantedNotes = () => AWAKE;
  await world.start();
  assert.deepEqual(world.known, [{}]);
  assert.deepEqual(world.seen(), seen(AWAKE));
  assert.deepEqual(world.tells.map(({ key, text }) => [key, text]), [[SLEEP, null], [DREAM, AWAKE[DREAM].text]]);
});

test('only the notes of the chosen Kin are taken back before the question', async () => {
  const world = await dueAndUnwanted();
  world.set({ kinId: 'k2' });
  await world.start();
  assert.deepEqual(world.known, [seen(ASLEEP)]);
  assert.deepEqual(world.seen(), {});
});

test('a take-back that is refused or never answers: the question goes out within 8 seconds, and it is tried again a start later', async () => {
  const troubles = [
    ...[status(403), status(500), OFFLINE].flatMap((error) => ['write', 'takeBack'].map((bad) => ({ broken: (call, path) => (call === bad && path !== 'state.json' && path !== 'place.json' ? error : null) }))),
    { hangs: (call) => call === 'takeBack' }, { hangs: (call, path) => call === 'write' && path === 'scene.json' },
  ];
  for (const trouble of troubles) for (const callMs of [300, 1000, 3000, 7900]) {
    const label = `${Object.values(trouble)} with calls of ${callMs}`;
    const world = await dueAndUnwanted({ ...ASLEEP, ...AWAKE });
    let tries = 0;
    const { broken = () => null } = trouble;
    await Object.assign(world, trouble, { callMs, broken: (call, path) => { tries += call === 'takeBack' && path === SLEEP; return broken(call, path); } }).start();
    const [ask] = world.asks;
    const plain = await plainQuestion({ callMs });
    assert.ok(Date.parse(ask.at) - Date.parse(plain.at) <= 8000, `${label}: ${ask.at}`);
    assert.ok(ask.timeoutMs >= plain.timeoutMs - 8000 && ask.timeoutMs >= 10000, label);
    assert.ok(world.ends.at(-1).ok && tries <= 2, label);
    assertNoneForgotten(world, label);
    Object.assign(world, { hangs: () => false, broken: () => null, callMs: 300 });
    world.jumpTo(at('11:16'));
    await world.start();
    assert.deepEqual([world.seen(), world.scene().told], [{}, {}], label);
  }
});

test('a save that takes all the time there is: no take-back begins after it, and the next start does it', async () => {
  const world = await dueAndUnwanted();
  world.broken = (call, path) => { if (call === 'write' && path === 'scene.json' && !world.asks.length) world.pass(8000); return null; };
  world.takeBacks = 0;
  world.hangs = (call) => { world.takeBacks += call === 'takeBack'; return false; };
  await world.start();
  assert.deepEqual([world.asks.length, world.takeBacks, world.known], [1, 0, [seen(ASLEEP)]]);
  world.broken = () => null;
  world.jumpTo(at('11:16'));
  await world.start();
  assert.deepEqual([world.takeBacks, world.seen(), world.scene().told], [1, {}, {}]);
});

test('a second try when the time is over never begins: not of the save before a take-back, and not of the take-back', async () => {
  const OVER = 8800; // ms since the process started: 500 for its start, 300 for its files, and the 8 seconds
  for (const [slow, name] of [['write', 'scene.json'], ['takeBack', SLEEP]]) {
    const world = await dueAndUnwanted();
    const [startedAt, given] = [world.now() - 500, []]; // the ms that each call may take
    world.hangs = (call, path, timeoutMs) => {
      if (call === slow && path === name) given.push(timeoutMs);
      return false;
    };
    world.broken = (call, path) => {
      if (call !== slow || path !== name || world.asks.length) return null;
      world.pass(Math.max(0, startedAt + OVER - 1100 - world.now())); // the wait before the next try ends when the time does
      return status(429);
    };
    await world.start();
    assert.ok(given.length && given.every((ms) => ms > 0), `${slow}: ${given}`);
    assert.equal(Date.parse(world.asks[0].at) - startedAt, OVER, slow);
    assertNoneForgotten(world, slow);
  }
});

test('with nothing to take back the question goes out when it would without notes, also when scene.json never comes', async () => {
  const world = await dueAndUnwanted();
  world.wantedNotes = () => ASLEEP;
  await world.start();
  assert.deepEqual(world.asks[0], await plainQuestion());
  const stuck = await dueAndUnwanted();
  stuck.hangs = (call, path) => call === 'read' && path === 'scene.json';
  await stuck.start();
  assert.deepEqual(stuck.asks[0], await plainQuestion());
  assert.deepEqual(stuck.seen(), seen(ASLEEP), 'and the note waits for a later start');
});

test('a Kin that always takes 70 seconds: what was taken back is noted all the same', async () => {
  const world = await dueAndUnwanted();
  world.replyMs = 70000;
  await world.start();
  assert.deepEqual([world.seen(), world.scene().told], [{}, {}]);
});

test('a send that cannot be saved: nothing is asked or taken back, and the next start does both', async () => {
  const world = await dueAndUnwanted();
  world.broken = (call, path) => (call === 'write' && path === 'state.json' ? status(403) : null);
  await world.start();
  assert.deepEqual([world.asks, world.tells, world.seen()], [[], [], seen(ASLEEP)]);
  assertNoneForgotten(world, 'at once');
  world.broken = () => null;
  world.jumpTo(at('11:16'));
  await world.start();
  assert.deepEqual([world.asks.length, world.known, world.scene().told], [1, [{}], {}]);
});

test('a take-back never outlives its start, also when there is no question', async () => {
  const world = await dueAndUnwanted();
  world.kinIds = ['k2'];
  world.hangs = (call) => call === 'takeBack';
  await world.start();
  assert.equal(world.asks.length, 0);
  assert.ok(world.ends.at(-1).ms > 8000, 'it was waited for');
});

test('Stop takes the note back, Pause leaves it until it ends', async () => {
  const stopped = await telling();
  stopped.set({ run: 'stopped' });
  await stopped.start();
  assert.deepEqual(stopped.seen(), {});
  assert.deepEqual(stopped.scene().told, {});
  stopped.reads.length = 0;
  await stopped.start();
  assert.deepEqual(stopped.reads, IDLE_READS);
  assert.equal(stopped.tells.length, 1);

  const paused = await telling();
  paused.set({ run: 'paused' });
  paused.wantedNotes = () => AWAKE;
  await paused.runUntil(at('17:50'));
  assert.deepEqual(paused.seen(), seen(ASLEEP));
  await paused.runUntil(at('18:20'));
  assert.deepEqual(paused.tells, []);
  assert.deepEqual(paused.scene().told, {}, 'and then it is forgotten');
});

test('another Kin: taken back from the one that was told, then told to the new one, also while paused', async () => {
  const world = await telling();
  world.set({ kinId: 'k2' });
  await world.start();
  assert.deepEqual(world.seen(), seen(ASLEEP, 'k2'));
  assert.deepEqual(world.tells.map(({ kinId, text }) => [kinId, text === null]), [['k1', true], ['k2', false]]);
  world.set({ kinId: 'k1', run: 'paused' });
  await world.start();
  assert.deepEqual(world.seen(), {});
});

test('a Kin that was detached: its note is kept in mind, and does not hold back the new Kin', async () => {
  const world = await telling();
  world.broken = (call) => (call === 'takeBack' ? status(404) : null);
  world.set({ kinId: 'k2' });
  await world.start();
  assert.deepEqual(world.seen(), { ...seen(ASLEEP), ...seen(ASLEEP, 'k2') });
  world.writes.length = 0;
  await world.start();
  assert.deepEqual(world.writes, [], 'trying again writes nothing');
  world.broken = () => null;
  world.pass(15 * 60000);
  await world.start();
  assert.deepEqual(world.seen(), seen(ASLEEP, 'k2'), 'attached again: taken back at last');
});

test('stopped, paused or another Kin just before a note: it is not told', async () => {
  for (const change of [{ run: 'stopped' }, { run: 'paused' }, { kinId: 'k2' }]) {
    const world = createKindroid(at('09:50'));
    world.play({ intervalMin: 60 });
    world.wantedNotes = () => ASLEEP;
    world.jumpTo(at('10:01'));
    world.during = () => world.set(change);
    await world.start();
    assert.deepEqual(world.tells, []);
  }
  for (const file of ['run.json', 'chosen-kin.json']) {
    const unreadable = await telling();
    unreadable.wantedNotes = () => AWAKE;
    unreadable.broken = (call, path) => (path === file && unreadable.tells.length > 0 ? OFFLINE : null);
    await unreadable.start();
    assert.deepEqual(unreadable.seen(), {}, `${file}: taken back, but without a yes from both nothing new is told`);
  }
});

test('every cut-off and every failure around a note: none is forgotten, and the next start puts it right', async () => {
  const goals = [[ASLEEP, AWAKE, {}], [ASLEEP, { [SLEEP]: { text: 'PRIVATE Other.', hours: 1 } }, {}], [{}, ASLEEP, {}],
    [ASLEEP, {}, {}], [ASLEEP, ASLEEP, { run: 'stopped' }], [ASLEEP, ASLEEP, { kinId: 'k2' }]];
  const troubles = [OFFLINE, status(500), status(403), failure({ timedOut: true })].flatMap((error) => (
    [true, false].flatMap((lasting) => ['10:16', '11:01'].map((time) => ({ error, lasting, time }))))); // without a send, and with one
  for (const { error, lasting, time } of troubles) {
    for (const [before, after, change] of goals) for (let step = 1; step <= 24; step += 1) {
      const world = await telling(before);
      world.jumpTo(at(time));
      world.wantedNotes = () => after;
      world.set(change);
      let calls = 0;
      world.broken = () => { calls += 1; return calls === step || (lasting && calls > step) ? error : null; };
      await world.start();
      const label = `${time}, call ${step}, lasting ${lasting}, to ${JSON.stringify(after)} ${JSON.stringify(change)}`;
      assertNoneForgotten(world, label);
      world.broken = () => null;
      world.pass(15 * 60000);
      await world.start();
      const { run, kinId } = world.settings();
      assert.deepEqual(world.seen(), run === 'running' ? seen(after, kinId) : {}, label);
      assertNoneForgotten(world, label);
      const { length } = world.tells;
      await world.start();
      assert.equal(world.tells.length, length, `${label}: then it is quiet`);
    }
  }
});

test('taken back, but the run was cut off before it noted that: wanted again, it is told again', async () => {
  const world = await telling();
  world.set({ run: 'stopped' });
  world.broken = (call) => (call === 'takenBack' ? status(403) : null);
  await world.start();
  assert.deepEqual(world.seen(), {});
  world.broken = () => null;
  world.set({ run: 'running' });
  await world.start();
  assert.deepEqual(world.seen(), seen(ASLEEP));
});

test('a note started at the last moment, with one brief failure anywhere, still ends before the watchdog', async () => {
  const note = { text: 'x', until: at('20:00'), sure: true };
  const goals = [['k1', ASLEEP], ['k2', {}]]; // a note to tell, and one of another Kin to take back: both come after the reply
  let worst = 0;
  for (let replyMs = 20000; replyMs < 66000; replyMs += 500) for (let step = 1; step <= 7; step += 1) for (const [kinId, goal] of goals) {
    const world = createKindroid(at('09:50'));
    world.play({ intervalMin: 60 });
    world.jumpTo(at('10:01'));
    Object.assign(world, { replyMs, wantedNotes: () => goal });
    world.files.set('scene.json', JSON.stringify({ v: 1, told: { [kinId]: { [SLEEP]: note } } }));
    let calls = -1;
    const isOfNotes = (call, path) => (call === 'write' && path === 'scene.json')
      || (call === 'read' && path === 'run.json' && world.reads.filter((read) => read === path).length === 3); // after the start and the reply
    world.hangs = (call, path) => {
      if (world.asks.length && calls < 0 && isOfNotes(call, path)) { calls = 0; world.callMs = 7900; }
      return false;
    };
    world.broken = (call) => {
      if (calls < 0 || call.startsWith('t') && call.endsWith('n')) return null;
      calls += 1;
      return calls === step ? failure({ status: 429, retryAfterMs: 1100 }) : null;
    };
    await world.start();
    worst = Math.max(worst, world.ends[0].ms);
  }
  assert.ok(worst > 85000 && worst < 99500, `${worst} ms`);
});

test('a note that fails never fails the send, and its text is never in the log or the end', async () => {
  const world = createKindroid(at('09:50'));
  world.play({ intervalMin: 15 });
  world.wantedNotes = () => ASLEEP;
  world.broken = (call, path) => (call === 'tell' || path === 'scene.json' ? OFFLINE : null);
  await world.runUntil(at('11:50'));
  assert.equal(world.asks.length, 8);
  assert.ok(world.ends.every((end) => end.ok && end.message === 'The Kin replied.'));
  assert.doesNotMatch(JSON.stringify([world.ends, world.lines, world.state()]), /PRIVATE/);
  world.broken = () => null;
  world.wantedNotes = () => ({ [SLEEP]: { text: '', hours: 1 } });
  await world.runUntil(at('12:20'));
  assert.ok(world.ends.at(-1).ok, 'nor does a mistake of the module');
});

test('a due send goes first and keeps all its time; notes wait when it is short', async () => {
  for (const callMs of [300, 3000, 7900]) for (const replyMs of [4000, 30000, 74000, 500000]) for (const goal of [ASLEEP, AWAKE, {}]) {
    const world = createKindroid(at('09:50'));
    const plain = createKindroid(at('09:50'));
    for (const w of [world, plain]) {
      w.play({ intervalMin: 60 });
      w.jumpTo(at('10:01'));
      Object.assign(w, { callMs, replyMs });
    }
    const note = { text: 'x', until: at('20:00'), sure: true };
    world.files.set('scene.json', JSON.stringify({ v: 1, told: { k1: { [SLEEP]: note, [DREAM]: note }, k3: { [SLEEP]: note, [DREAM]: note } } }));
    world.wantedNotes = () => goal;
    for (let n = 0; n < 3; n += 1) {
      let failures = 1;
      world.broken = (call, path) => (n > 0 && call !== 'kinIds' && ![...CHOICE_FILES, 'state.json', 'place.json'].includes(path) && failures-- > 0 ? failure({ status: 429, retryAfterMs: 5000 }) : null);
      await world.start();
      await plain.start();
      world.jumpTo(new Date(Math.max(world.now(), plain.now()) + 15 * 60000).toISOString());
      plain.jumpTo(new Date(world.now()).toISOString());
      const label = `calls of ${callMs}, reply of ${replyMs}, start ${n}: ${world.ends.at(-1).ms} ms`;
      assert.ok(world.ends.at(-1).ms < 99500, label);
    }
    // only a note that is taken back first may delay it, and the dream always is, unless it is wanted
    const later = world.asks.map((ask, n) => Date.parse(ask.at) - Date.parse(plain.asks[n].at));
    assert.ok(later.every((ms) => ms >= 0 && ms <= 8000), `${later} ms later`);
    assert.ok(world.asks.every((ask, n) => ask.timeoutMs >= plain.asks[n].timeoutMs - 8000));
  }
});

test('a damaged scene.json is copied once and starts over; the clock goes on', async () => {
  const world = await telling();
  world.files.set('scene.json', '{"v":1,"told":');
  world.jumpTo(at('11:01'));
  assert.equal((await world.start()).message, 'The Kin replied.');
  assert.equal(world.files.get('scene.damaged.json'), '{"v":1,"told":');
  assert.deepEqual(world.seen(), seen(ASLEEP));
  const stuck = await telling({});
  stuck.files.set('scene.json', '{');
  stuck.broken = (call, path) => (path === 'scene.damaged.json' ? OFFLINE : null);
  stuck.jumpTo(at('11:01'));
  assert.equal((await stuck.start()).ok, true);
  assert.equal(stuck.files.get('scene.json'), '{', 'no copy: it stays where it is');
  stuck.broken = () => null;
  await stuck.start();
  stuck.writes.length = 0;
  await stuck.start();
  assert.deepEqual(stuck.writes, []);
});

test('a damaged scene.json forgets no note: Stop still takes it back, and a new one replaces it', async () => {
  for (const [wanted, change] of [[ASLEEP, { run: 'stopped' }], [AWAKE, {}], [{}, {}]]) {
    const world = await telling();
    world.files.set('scene.json', '{"v":1,"to');
    world.wantedNotes = () => wanted;
    world.set(change);
    await world.start();
    assert.deepEqual(world.seen(), change.run ? {} : seen(wanted));
  }
  const missing = await telling();
  missing.files.delete('scene.json');
  missing.set({ run: 'stopped' });
  await missing.start();
  assert.deepEqual(missing.tells, [], 'a missing file is a new start');
});

/** Everything that is no answer: the module breaks, or gives something that holds no notes by key. */
const NO_ANSWER = [
  () => { throw new Error('PRIVATE'); }, () => null, () => undefined, () => [], () => Object.values(AWAKE), () => 'PRIVATE', () => 7, () => () => AWAKE,
  () => new Map(Object.entries(AWAKE)), async () => AWAKE, async () => { throw new Error('PRIVATE'); },
];

test('a module that fails takes nothing back and tells nothing: what the Kin was told stays until its end', async () => {
  for (const wantedNotes of NO_ANSWER) {
    const label = String(wantedNotes);
    const world = await telling();
    world.wantedNotes = wantedNotes;
    await world.start();
    assert.equal(world.lines.length, 2, `${label}: one line for the send before, and one for the module`);
    await world.runUntil(at('17:50'));
    assert.deepEqual(world.seen(), seen(ASLEEP), label);
    assert.ok(world.ends.every(({ ok }) => ok), label);
    await world.runUntil(at('18:20'));
    assert.deepEqual([world.tells, world.scene().told], [[], {}], `${label}: and then it is forgotten`);
    assert.doesNotMatch(JSON.stringify([world.lines, world.ends]), /PRIVATE/);
  }
});

test('a module that fails and comes back: nothing is told again; Stop and another Kin take back all the same', async () => {
  for (const wantedNotes of NO_ANSWER) {
    const label = String(wantedNotes);
    const world = await telling();
    world.wantedNotes = wantedNotes;
    await world.start();
    world.wantedNotes = () => ASLEEP;
    await world.start();
    assert.deepEqual(world.tells, [], label);
    for (const change of [{ run: 'stopped' }, { kinId: 'k2' }]) {
      const other = await telling();
      other.wantedNotes = wantedNotes;
      other.set(change);
      await other.start();
      assert.deepEqual(other.seen(), {}, `${label} ${JSON.stringify(change)}`);
    }
  }
});

test('the module is asked once in a start, before the question, and only while the app is running', async () => {
  for (const [change, times] of [[{}, 1], [{ run: 'paused' }, 0], [{ run: 'stopped' }, 0]]) for (const time of ['10:20', '11:01']) {
    const world = await telling();
    world.set(change);
    world.jumpTo(at(time));
    const { length } = world.asks;
    const asked = [];
    world.wantedNotes = ({ kinId, now }) => {
      asked.push([kinId, now.toISOString(), world.asks.length]);
      return ASLEEP;
    };
    await world.start();
    assert.deepEqual(asked, Array(times).fill(['k1', at(time), length]), `${JSON.stringify(change)} at ${time}`);
  }
});

test('one bad note stops no other note and no takeback, and what was told under its key stays until its end', async () => {
  const BAD = { [SLEEP]: { text: 'PRIVATE two\nlines', hours: 8 } };
  const world = await telling();
  world.wantedNotes = () => ({ ...BAD, ...AWAKE });
  await world.start();
  assert.deepEqual(world.seen(), { ...seen(ASLEEP), ...seen(AWAKE) });
  assert.deepEqual(world.tells.map(({ key }) => key), [DREAM]);
  assert.ok(world.lines.some((line) => /refused.*clotheskin\.sleep/.test(line)));
  assert.doesNotMatch(world.lines.join(), /PRIVATE/);
  const other = await telling();
  other.wantedNotes = () => BAD;
  other.set({ kinId: 'k2' });
  await other.start();
  assert.deepEqual(other.seen(), {});
});

test('a call that keeps being refused is spaced: 15, 30, then 60 minutes', async () => {
  for (const [call, change] of [['takeBack', { run: 'stopped' }], ['tell', {}]]) {
    const world = await telling(call === 'tell' ? {} : ASLEEP);
    const times = [];
    world.wantedNotes = () => ASLEEP;
    world.set(change);
    world.broken = (name) => {
      if (name !== call) return null;
      times.push(new Date(world.now()).toISOString().slice(11, 15));
      return status(404);
    };
    await world.runUntil(at('14:20'));
    assert.deepEqual(times, ['10:3', '10:4', '11:1', '12:1', '13:1', '14:1'], call);
    world.broken = () => null;
    world.set({ run: world.settings().run === 'stopped' ? 'running' : 'stopped' });
    await world.start();
    assert.deepEqual(world.seen(), call === 'tell' ? {} : seen(ASLEEP), 'the opposite does not wait');
  }
});

test('another text does not wait for the one that was refused, and starts a count of its own', async () => {
  const world = await telling({});
  const refuse = (call) => (call === 'tell' ? status(403) : null);
  world.wantedNotes = () => ASLEEP;
  world.broken = refuse;
  await world.runUntil(at('11:10')); // the next try would be an hour after the third
  world.wantedNotes = () => ({ [SLEEP]: AWAKE[DREAM] });
  await world.runUntil(at('11:20'));
  assert.equal(world.scene().told.k1[SLEEP].failed.times, 1);
  world.wantedNotes = () => ASLEEP;
  world.broken = () => null;
  await world.runUntil(at('11:40'));
  assert.deepEqual(world.seen(), seen(ASLEEP));
});

test('a Kin that the list of this start does not hold is not called', async () => {
  const world = await telling();
  world.kinIds = ['k2'];
  world.set({ kinId: 'k2', since: at('10:16'), intervalMin: 15 });
  await world.runUntil(at('12:20'));
  assert.deepEqual(world.tells.map(({ kinId }) => kinId), ['k2']);
  assert.ok(world.scene().told.k1, 'and its note is kept in mind');
  world.kinIds = ['k1', 'k2'];
  await world.runUntil(at('12:40'));
  assert.deepEqual(world.seen(), seen(ASLEEP, 'k2'));
});

test('damaged settings leave the notes alone', async () => {
  for (const file of CHOICE_FILES) {
    const world = await telling();
    world.files.set(file, '{');
    await world.start();
    assert.deepEqual(world.tells, [], file);
  }
});

test('days of random failures, buttons and Kins: no note is ever forgotten, and it ends clean', async () => {
  let seed = 7;
  const random = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  const pick = (list) => list[random(list.length)];
  for (let day = 0; day < 40; day += 1) {
    const world = createKindroid(at('00:00'));
    world.play({ intervalMin: 30 });
    for (let start = 0; start < 60; start += 1) {
      world.pass(15 * 60000);
      if (random(4) === 0) world.set({ run: pick(['running', 'running', 'paused', 'stopped']), kinId: pick(['k1', 'k2']), since: new Date(world.now()).toISOString() });
      const goal = pick([ASLEEP, AWAKE, {}]);
      if (random(3) === 0) world.wantedNotes = () => goal;
      const odds = pick([2, 5, 1000]);
      world.broken = () => (random(odds) === 0 ? pick([OFFLINE, status(500), status(404), status(429)]) : null);
      await world.start();
      assertNoneForgotten(world, `day ${day}, start ${start}`);
    }
    world.broken = () => null;
    world.set({ run: 'stopped' });
    await world.start();
    assert.deepEqual(world.seen(), {});
  }
});
