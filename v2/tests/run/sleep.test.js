// sleep.json in a run: what is saved and when, and that a file that is late, unreadable, damaged or refused never costs a send.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SLEEP_WAIT_MS, WATCHDOG_MS } from '../../run/limits.js';
import { slotOf } from '../../src/core/clock/schedule.js';
import { OFFLINE, failure, status } from '../helpers/fake-kindroid.js';
import { at, resting, sleeper, until } from '../helpers/sleeper.js';

const FILE = 'sleep.json';
const NIGHT = 'Your last sleep was from about 23:15 to about 07:30.';
/** Fails every `call` of sleep.json, or its first `times`. */
const failing = (world, wanted, { times = Infinity, error = OFFLINE } = {}) => {
  let left = times;
  world.broken = (call, path) => (call === wanted && path === FILE && left-- > 0 ? error : null);
};
/** The night until 23:20, with the hour known; then one start at 00:15 in a world that `change` made worse. */
async function secondYes(change = () => {}, options = {}) {
  const world = sleeper(options);
  await world.runUntil(at('23:20'));
  world.newSends();
  Object.assign(world, { reads: [], writes: [], lines: [] });
  change(world);
  world.jumpTo(at('00:15'));
  await world.start();
  return world;
}

test('one save of state.json holds the reply and the rest, then place and sleep are saved, each once', async () => {
  let open;
  const world = await secondYes((one) => { one.during = () => { open ??= one.state(); }; });
  assert.deepEqual([open.restUntil, open.sending.slot], [null, at('00:15')]);
  assert.deepEqual(world.writes.slice(0, 2), ['state.json', 'state.json']);
  assert.deepEqual(world.writes.slice(2, 4).sort(), ['place.json', FILE]);
  assert.equal(world.writes.filter((path) => path === FILE).length, 1, 'the outfit is noted as asked in the same save');
  assert.equal(world.sleep().isOutfitAsked, true);
  assert.equal(world.reads.filter((path) => path === FILE).length, 1);
});

test('a send ends the rest when it goes out, also when its reply is thrown away or never comes', async () => {
  for (const change of [(world) => { world.during = () => world.set({ run: 'paused' }); }, (world) => { world.replies.place = () => { throw OFFLINE; }; }]) {
    const world = await resting();
    await world.runUntil(at('03:05'));
    world.play();
    change(world);
    const saved = world.files.get(FILE);
    await world.runUntil(at('03:20'));
    assert.deepEqual([world.state().restUntil, world.files.get(FILE)], [null, saved]);
  }
});

test('a sleep.json that can never be read: the send goes without it, no rest, a yes is followed by nothing (story 39)', async () => {
  for (const [said, sends] of [['yes', '00:15 place'], ['no', '00:15 place outfit'], [undefined, '00:15 place outfit']]) {
    let saved;
    const world = await secondYes((one) => { saved = one.files.get(FILE); failing(one, 'read'); }, { says: [[at('23:15'), 'yes'], [at('00:15'), said]] });
    assert.deepEqual([world.newSends(), world.known(), world.restUntil()], [[sends], null, null]);
    assert.equal(world.files.get(FILE), saved, 'what could not be read is not overwritten');
    assert.deepEqual([world.ends.at(-1).ok, world.state().failures, world.state().log[0].result], [true, 0, 'ok']);
  }
});

test('one that could not be read before the question is read again for the answer; the rest waits for the next yes', async () => {
  for (const times of [1, 2]) {
    const world = await secondYes((one) => failing(one, 'read', { times }));
    assert.deepEqual([world.newSends(), world.known(), world.restUntil()], [['00:15 place outfit'], null, null]);
    assert.deepEqual([world.sleep().checkedAt, world.sleep().wakeQuestions], [at('00:15'), 1]);
    await world.runUntil(at('01:20'));
    assert.deepEqual([world.newSends(), world.restUntil()], [['01:15 place'], '07:30']);
  }
});

test('a slow sleep.json holds the question back by 2 seconds at most, and one that comes in that time is used (story 40)', async () => {
  const askedAt = (world) => Date.parse(world.asks.findLast(({ question }) => question.includes('Where are you now')).at);
  const plain = askedAt(await secondYes());
  for (const [lateMs, waitedMs, isKnown] of [[1000, 1000, true], [1999, 1999, true], [60000, SLEEP_WAIT_MS, false]]) {
    const world = await secondYes((one) => {
      one.callMsOf = (call, path) => (call === 'read' && path === FILE ? one.callMs + lateMs : one.callMs);
    });
    assert.equal(askedAt(world) - plain, waitedMs, `${lateMs} ms late`);
    assert.deepEqual([world.known() !== null, world.ends.at(-1).ok], [isKnown, true]);
  }
});

test('only an app that runs waits for sleep.json', async () => {
  for (const [run, isWaiting] of [['running', true], ['paused', false], ['stopped', false]]) {
    const world = await resting();
    world.set({ run });
    world.hangs = (call, path) => call === 'read' && path === FILE;
    world.jumpTo(at('03:00'));
    await world.start();
    assert.equal(world.ends.at(-1).ms, world.callMs + (isWaiting ? SLEEP_WAIT_MS : 0), run);
  }
});

test('late, unreadable or damaged: nobody knows what is wanted, so nothing is told and what was told stays', async () => {
  const troubles = [
    (world) => failing(world, 'read'),
    (world) => { world.hangs = (call, path) => call === 'read' && path === FILE; },
    (world) => world.files.set(FILE, '{"v":1,'),
  ];
  for (const trouble of troubles) {
    const told = await resting();
    await told.runUntil(at('08:00'));
    assert.equal(told.told(), NIGHT);
    trouble(told);
    await told.runUntil(at('08:20'));
    assert.deepEqual([told.told(), told.tells.length], [NIGHT, 1]);
    const untold = await resting();
    await untold.runUntil(at('07:40'));
    trouble(untold);
    await untold.runUntil(at('08:20'));
    assert.deepEqual(untold.tells, []);
  }
});

test('a damaged sleep.json is copied once and starts over; without the copy it stays where it is (story 41)', async () => {
  const world = await secondYes((one) => one.files.set(FILE, '{"PRIVATE'));
  assert.deepEqual([world.newSends(), world.known(), world.restUntil()], [['00:15 place hour'], null, null]);
  assert.deepEqual([world.files.get('sleep.damaged.json'), world.slept()], ['{"PRIVATE', ['00:15', null]]);
  world.files.delete('sleep.damaged.json');
  await world.runUntil(at('01:20'));
  assert.deepEqual([world.files.has('sleep.damaged.json'), world.restUntil()], [false, '07:30']);

  const stuck = await secondYes((one) => {
    one.files.set(FILE, 'x');
    one.broken = (_call, path) => (path === 'sleep.damaged.json' ? OFFLINE : null);
  });
  assert.deepEqual([stuck.files.get(FILE), stuck.newSends(), stuck.ends.at(-1).ok], ['x', ['00:15 place'], true]);
});

test('an answer that cannot be saved: a yes is followed by nothing, a no and no answer as always, and the rest stands', async () => {
  const cases = [['yes', '00:15 place', '07:30'], ['no', '00:15 place outfit', null], [undefined, '00:15 place', null]];
  for (const [said, sends, rest] of cases) {
    const world = await secondYes((one) => failing(one, 'write', { error: status(403) }), { says: [[at('23:15'), 'yes'], [at('00:15'), said]] });
    assert.deepEqual([world.newSends(), world.restUntil(), world.sleep().checkedAt], [[sends], rest, at('23:15')]);
  }
});

test('a no after the night that cannot be saved is followed by the outfit: a dream is saved with its sleep', async () => {
  const world = await resting();
  failing(world, 'write');
  assert.deepEqual([await until(world, at('07:35')), world.slept()], [['07:30 place outfit'], ['23:15', null]]);
  world.broken = () => null;
  assert.deepEqual([await until(world, at('08:35')), world.slept()], [['08:30 place dream'], ['23:15', '07:30']]);
});

test('a save refused for a moment is tried once more', async () => {
  for (const error of [OFFLINE, status(429), status(500)]) {
    const world = await secondYes((one) => failing(one, 'write', { times: 1, error }));
    assert.deepEqual([world.newSends(), world.sleep().checkedAt], [['00:15 place outfit'], at('00:15')]);
  }
});

test('cut off between state.json and sleep.json: at 00:15 the rest stands, at 23:15 the next yes is the first (stories 42 and 43)', async () => {
  const cutAt = async (slot, before) => {
    const world = sleeper();
    await world.runUntil(before);
    world.broken = (call, path) => (call === 'write' && path !== 'state.json' ? failure({ status: 403 }) : null);
    world.afterSend = undefined;
    world.jumpTo(slot);
    await world.start();
    Object.assign(world, { broken: () => null, afterSend: sleeper().afterSend });
    world.newSends();
    return world;
  };
  const late = await cutAt(at('00:15'), at('23:20'));
  assert.equal(late.restUntil(), '07:30');
  await late.runUntil(at('07:50'));
  assert.deepEqual([late.newSends(), late.slept(), late.told()], [['07:30 place dream'], ['23:15', '07:30'], NIGHT]);
  const early = await cutAt(at('23:15'), at('23:10'));
  await early.runUntil(at('00:20'));
  assert.deepEqual([early.newSends(), early.slept(), early.restUntil()], [['00:15 place hour'], ['00:15', null], null]);
});

test('no time left for the outfit: it is not asked, and does not count as asked', async () => {
  const world = await secondYes((one) => { one.replyMs = 72000; });
  assert.deepEqual([world.newSends(), world.sleep().isOutfitAsked, world.sleep().checkedAt, world.restUntil()], [['00:15 place'], false, at('00:15'), '07:30']);
});

test('slow calls, slow replies and one failure anywhere: the run ends before its watchdog, and the send stands', async () => {
  const lists = [[4000, 40000, 62000, 69000, 74900], [3000, 90000], [300, 3000, 7900], [0, 1, 2, 3, 4, 5, 6, 7, 8], [null, 'x'], ['23:15', '00:15']];
  const cases = lists.reduce((all, list) => all.flatMap((some) => list.map((value) => [...some, value])), [[]]);
  let unsaved = 0;
  for (const [replyMs, hourMs, callMs, brokenAt, damaged, time] of cases) {
    const world = sleeper();
    await world.runUntil(at(time === '23:15' ? '23:10' : '23:20'));
    if (damaged) world.files.set(FILE, damaged);
    const known = world.files.get(FILE);
    Object.assign(world, { callMs, during: (question) => { world.replyMs = question.includes('Where are you now') ? replyMs : hourMs; } });
    let calls = 0; // from the first one for sleep.json on
    world.broken = (_call, path) => {
      if (calls > 0 || path === FILE) calls += 1;
      return calls > 0 && calls === brokenAt ? OFFLINE : null;
    };
    world.jumpTo(at(time));
    await world.start();
    const { ms, ok } = world.ends.at(-1);
    const label = JSON.stringify({ replyMs, hourMs, callMs, brokenAt, damaged, time });
    assert.ok(ms + 500 < WATCHDOG_MS, `${label}: ${ms}`);
    if (world.state().log[0].slot === at(time)) assert.equal(ok, world.state().log[0].result === 'ok', label);
    unsaved += brokenAt === 0 && world.files.get(FILE) === known;
  }
  assert.ok(unsaved > 0, 'the case without time was reached');
});

test('no hour, name or text of a sleep is in a log line or in the end, whatever goes wrong', async () => {
  const breaks = [null, 'read', 'write'].flatMap((bad) => [OFFLINE, status(403)].map((error) => (
    (call, path) => (call === bad && path.startsWith('sleep') ? error : null))));
  for (const broken of breaks) for (const wakes of ['07:30', 'PRIVATE at dawn']) for (const damaged of [false, true]) {
    const world = sleeper({ wakes });
    await world.runUntil(at('23:20'));
    if (damaged) world.files.set(FILE, '{"PRIVATE');
    world.broken = broken;
    await world.runUntil(at('08:50'));
    assert.doesNotMatch(JSON.stringify([world.lines, world.ends]), /PRIVATE|\d\d?:\d\d|asleep|slept/);
  }
});

test('nights with a sleep.json that fails at random: every send stands, one question at most follows, and a rest needs a yes and a sleep that was saved', async () => {
  let seed = 11;
  const random = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  let rests = 0;
  for (let night = 0; night < 60; night += 1) {
    const says = Array.from({ length: 40 }, (_, n) => [new Date(Date.parse(at('22:15')) + n * 900000).toISOString(), ['yes', 'yes', 'yes', 'no', undefined][random(5)]]);
    const world = sleeper({ says, intervalMin: [15, 60][night % 2], wakes: () => ['07:30', '03:00', 'unknown'][random(3)] });
    world.broken = (_call, path) => (path === FILE && random(3) === 0 ? OFFLINE : null);
    const wasAsleep = new Map(); // by quarter hour: what was saved when that start began
    await world.runUntil(at('09:00'), { before: (slot) => wasAsleep.set(slot, world.sleep()?.isAsleep) });
    assert.ok(world.ends.every(({ ok }) => ok) && world.state().failures === 0 && world.missed().length === 0);
    const sends = world.newSends();
    assert.ok(sends.every((send) => send.split(' ').length <= 3), sends.join());
    assert.doesNotMatch(JSON.stringify(world.tells), /asleep/);
    const places = world.asks.filter(({ question }) => question.includes('Where are you now')).map(({ at: time }) => slotOf(time));
    places.slice(1).forEach((slot, n) => {
      if (Date.parse(slot) - Date.parse(places[n]) === world.settings().intervalMin * 60000) return;
      rests += 1;
      assert.deepEqual([says.findLast(([since]) => since <= places[n])[1], wasAsleep.get(places[n])], ['yes', true], places[n]);
    });
  }
  assert.ok(rests > 20, String(rests));
});
