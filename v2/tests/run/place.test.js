// Place and action through whole starts of the app: they come with the clock's question, and the clock never notices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WATCHDOG_MS } from '../../run/limits.js';
import { runProgram } from '../../run/program.js';
import { readPlaces } from '../../src/core/place/place.js';
import { OFFLINE, createKindroid, status } from '../helpers/fake-kindroid.js';

const at = (time) => `2026-12-22T${time}:00.000Z`;
const KITCHEN = { place: 'PRIVATE kitchen', action: 'PRIVATE cooking' };
const isPlace = (path) => String(path).startsWith('place');

/** A Kin that is asked every 15 minutes and says `says`: a text, a value for the JSON, or a function. */
function living(says = KITCHEN) {
  const world = createKindroid(at('09:50'));
  world.names.k1 = 'PRIVATE Isa';
  world.play({ intervalMin: 15 });
  world.says = says;
  world.reply = () => {
    const said = typeof world.says === 'function' ? world.says() : world.says;
    return typeof said === 'string' ? said : JSON.stringify(said);
  };
  world.places = () => readPlaces(world.files.get('place.json') ?? null).places;
  /** One start; returns the lines of the question it asked, or null. */
  world.askedAt = async (time, startIt = world.start) => {
    world.jumpTo(at(time));
    const before = world.asks.length;
    await startIt();
    return world.asks[before]?.question.split('\n') ?? null;
  };
  return world;
}

test('the first message is without a place, the next one with it; yes, no and unknown', async () => {
  const world = living();
  assert.deepEqual((await world.askedAt('10:00')).slice(1, 4), [
    'You are PRIVATE Isa. Be factual, concise and consistent with the scene and your routine. English only.',
    'It is Tuesday, 07:00.', 'Where are you now, and what are you doing?']);
  const first = world.places().k1;
  assert.deepEqual(first, { ...KITCHEN, since: first.since, checkedAt: first.since, status: 'confirmed', actionAt: first.since });
  assert.equal(world.asks.length, 1, 'one question');

  world.says = { same_place: 'yes', place: 'x', action: 'eating' };
  assert.equal((await world.askedAt('10:15'))[2], 'It is Tuesday, 07:15. Your saved place: PRIVATE kitchen.');
  const same = world.places().k1;
  assert.deepEqual([same.place, same.since, same.action, same.status], [KITCHEN.place, first.since, 'eating', 'confirmed']);
  assert.ok(same.checkedAt > at('10:15') && same.actionAt === same.checkedAt);

  world.says = { same_place: 'no', place: 'unknown', action: 'unknown' };
  await world.askedAt('10:30');
  assert.deepEqual(world.places().k1, { ...same, status: 'changed', action: null, actionAt: null });
  world.says = 'What?';
  assert.equal((await world.askedAt('10:45'))[2], 'It is Tuesday, 07:45.', 'after a change the old place is not in the message');
  assert.doesNotMatch(world.asks.at(-1).question, /same_place|Still in/);
  assert.deepEqual([world.places().k1.place, world.places().k1.status], [KITCHEN.place, 'changed']);
  world.says = { place: 'garden', action: 'unknown' };
  await world.askedAt('11:00');
  assert.deepEqual([world.places().k1.place, world.places().k1.status], ['garden', 'confirmed']);
  assert.equal(world.tells.length, 0, 'nothing is told to the Kin');
});

test('any reply is a send that worked; what it does not clearly say is unknown', async () => {
  const cases = [
    ['*smiles* I am at the beach, love.', 'unconfirmed', null], ['Estou na praia.', 'unconfirmed', null],
    ['{"same_place":"[yes|no|unknown]","place":"[...]","action":"[...]"}', 'unconfirmed', null],
    ['{"same_place":"sim","place":"praia","action":"nadando"}', 'unconfirmed', 'nadando'],
    ['{"action":"swimming"}', 'unconfirmed', 'swimming'], ['{"same_place":"yes"}', 'confirmed', null],
    ['{"place":"beach"}', 'unconfirmed', null], ['*smiles* {"same_place":"yes","place":"","action":"swimming"} *winks*', 'confirmed', 'swimming'],
  ];
  for (const [reply, expected, action] of cases) {
    const world = living();
    await world.askedAt('10:00');
    world.says = reply;
    await world.askedAt('10:15');
    const { place, status: known, action: does } = world.places().k1;
    assert.deepEqual([place, known, does], [KITCHEN.place, expected, action], reply);
    assert.deepEqual([world.state().log[0].result, world.state().failures, world.state().reply.text], ['ok', 0, reply]);
  }
  const world = living('What?');
  await world.askedAt('10:00');
  assert.equal(world.files.has('place.json'), false, 'nothing known, nothing saved');
});

test('another Kin has its own place, and the first one is there on the way back, also after Pause and Stop', async () => {
  const world = living();
  await world.askedAt('10:00');
  const first = world.places().k1;
  world.play({ kinId: 'k2' });
  world.says = { place: 'bar', action: 'dancing' };
  assert.equal((await world.askedAt('10:30'))[2], 'It is Tuesday, 07:30.');
  for (const run of ['paused', 'stopped']) {
    world.set({ run });
    assert.equal(await world.askedAt('10:45'), null);
  }
  assert.deepEqual([world.places().k1, world.places().k2.place], [first, 'bar']);
  world.play({ kinId: 'k1' });
  assert.match((await world.askedAt('11:15'))[2], /saved place: PRIVATE kitchen\.$/);
});

test('Pause, Stop or another Kin while the question is out, and a send that failed: the place stays as it was', async () => {
  for (const change of [{ run: 'paused' }, { run: 'stopped' }, { kinId: 'k2' }, null]) {
    const world = living();
    await world.askedAt('10:00');
    const saved = world.files.get('place.json');
    world.says = change ? { same_place: 'no', place: 'bar', action: 'dancing' } : () => { throw status(403); };
    world.during = () => { if (change) world.set(change); };
    await world.askedAt('10:15');
    assert.equal(world.files.get('place.json'), saved);
    assert.equal(world.state().log[0].result, change ? 'discarded' : 'denied');
  }
});

test('an idle start does not read place.json', async () => {
  const world = living();
  await world.askedAt('10:00');
  world.reads.length = 0;
  assert.equal(await world.askedAt('10:05'), null);
  assert.deepEqual(world.reads, ['settings.json', 'state.json', 'scene.json']);
});

test('a damaged place.json: asked without a place, copied once, and it starts over, also when nothing was said', async () => {
  for (const says of [KITCHEN, 'What?']) {
    const world = living(says);
    world.files.set('place.json', '{"v":1,"PRIVATE');
    assert.equal((await world.askedAt('10:00'))[2], 'It is Tuesday, 07:00.');
    assert.equal(world.files.get('place.damaged.json'), '{"v":1,"PRIVATE');
    assert.equal(world.places().k1?.place, says.place);
    world.files.delete('place.damaged.json');
    await world.askedAt('10:15');
    assert.equal(world.files.has('place.damaged.json'), false);
  }
  const world = living();
  world.files.set('place.json', 'x');
  world.broken = (call, path) => (path === 'place.damaged.json' ? OFFLINE : null);
  await world.askedAt('10:00');
  assert.equal(world.files.get('place.json'), 'x', 'without a copy it is not replaced');
  assert.equal(world.ends.at(-1).ok, true);
});

test('a place.json that cannot be read: asked without a place, and nothing in it is overwritten', async () => {
  const world = living();
  await world.askedAt('10:00');
  const saved = world.files.get('place.json');
  world.broken = (call, path) => (call === 'read' && isPlace(path) ? OFFLINE : null);
  assert.equal((await world.askedAt('10:15'))[2], 'It is Tuesday, 07:15.');
  assert.equal(world.files.get('place.json'), saved);
  assert.deepEqual([world.ends.at(-1).ok, world.state().failures], [true, 0]);
});

test('a place.json that is read too slowly, or not at all, does not hold the question back', async () => {
  for (const readsAfter of [false, true]) {
    const world = living();
    await world.askedAt('10:00');
    const saved = world.files.get('place.json');
    let arrive;
    const reading = new Promise((resolve) => { arrive = resolve; });
    const kin = {
      kins: async () => [{ id: 'k1', name: 'Isa' }],
      read: async (path) => (path === 'place.json' ? reading : world.files.get(path) ?? null),
      write: async (path, text) => { world.files.set(path, text); },
      ask: async (kinId, question) => { world.asks.push({ question }); if (readsAfter) arrive(saved); return JSON.stringify(KITCHEN); },
    };
    const io = { kin, tz: world.tz, now: () => new Date(world.now()), elapsed: () => 1000, wait: async () => {}, log: () => {} };
    const lines = await world.askedAt('10:15', async () => assert.equal((await runProgram(io)).ok, true));
    assert.equal(lines[2], 'It is Tuesday, 07:15.');
    assert.equal(world.files.get('place.json'), saved, 'asked without the saved place, so the answer cannot be compared with it');
  }
});

test('a place.json that cannot be saved changes nothing for the clock', async () => {
  const world = living();
  world.broken = (call, path) => (call === 'write' && isPlace(path) ? OFFLINE : null);
  await world.askedAt('10:00');
  assert.deepEqual([world.ends.at(-1).ok, world.state().log[0].result, world.files.has('place.json')], [true, 'ok', false]);
});

/** One start with a reply that comes `replyAt` ms after it; every write from the first one to a place on can fail. */
async function savedAfter({ replyAt, callMs, isDamaged, brokenAt }) {
  const world = living();
  if (isDamaged) world.files.set('place.json', 'x');
  world.callMs = callMs;
  world.during = () => { world.replyMs = Math.min(74900, Math.max(1000, replyAt - (world.now() - Date.parse(at('10:00'))))); };
  let calls = 0;
  world.broken = (call, path) => {
    if (call !== 'write' || (calls === 0 && !isPlace(path))) return null;
    assert.equal(world.state().sending, null, 'the send is already saved');
    calls += 1;
    return calls === brokenAt ? OFFLINE : null;
  };
  await world.askedAt('10:00');
  return world;
}

test('state.json is saved before place.json, and a reply at the last moment still ends before the watchdog', async () => {
  const cases = [30000, 60000, 72000, 76000, 79400].flatMap((replyAt) => [300, 3000, 5000, 7900].flatMap((callMs) => (
    [false, true].flatMap((isDamaged) => [0, 1, 2, 3].map((brokenAt) => ({ replyAt, callMs, isDamaged, brokenAt }))))));
  let unsaved = 0;
  for (const one of cases) {
    const world = await savedAfter(one);
    const { ok, ms } = world.ends.at(-1);
    assert.ok(ms + 500 < WATCHDOG_MS, `${JSON.stringify(one)}: ${ms}`);
    assert.deepEqual([ok, world.state().log[0].result], [true, 'ok']);
    unsaved += one.brokenAt === 0 && !world.files.get('place.json')?.includes('PRIVATE');
  }
  assert.ok(unsaved > 0, 'the case without time was reached');
});

test('no name, no time zone, a time zone that is wrong, and one that is known from before', async () => {
  const world = living();
  world.names = {};
  world.tz = undefined;
  assert.deepEqual((await world.askedAt('10:00')).slice(1, 3), [
    'Be factual, concise and consistent with the scene and your routine. English only.', 'Where are you now, and what are you doing?']);
  world.tz = 'Mars/Base';
  assert.equal((await world.askedAt('10:15'))[2], 'Your saved place: PRIVATE kitchen.');
  world.tz = 'Asia/Tokyo';
  await world.askedAt('10:30');
  world.tz = undefined;
  assert.match((await world.askedAt('10:45'))[2], /^It is Tuesday, 19:45\./);
});

test('nothing of a name, a place or an action is in a log line or in the end, whatever goes wrong', async () => {
  for (const says of [KITCHEN, 'PRIVATE', { same_place: 'no', place: 'PRIVATE bar' }, () => { throw OFFLINE; }]) {
    for (const damaged of [false, true]) for (const brokenCall of [null, 'read', 'write', 'kinIds']) {
      const world = living();
      await world.askedAt('10:00');
      if (damaged) world.files.set('place.json', '{"PRIVATE');
      world.says = says;
      world.broken = (call, path) => (call === brokenCall && (call === 'kinIds' || isPlace(path)) ? OFFLINE : null);
      await world.askedAt('10:15');
      assert.doesNotMatch(world.lines.join() + JSON.stringify(world.ends), /PRIVATE/);
    }
  }
});

test('days with failures and buttons: the clock is the same whatever happens to place.json and to the answer', async () => {
  const random = (seed) => { let a = seed; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 2 ** 32; }; };
  for (let seed = 1; seed <= 40; seed += 1) {
    const live = async (hasTrouble) => {
      const next = random(seed);
      const own = random(seed + 1000);
      const pick = (list, r = next) => list[Math.floor(r() * list.length)];
      const world = living();
      let plan = {};
      world.says = () => {
        if (plan.fails) throw plan.fails;
        return hasTrouble ? pick([KITCHEN, 'What?', { same_place: 'yes', action: 'x' }, { same_place: 'no', place: 'bar' }], own) : 'At home.';
      };
      world.during = () => { world.replyMs = plan.replyMs; if (plan.late) world.set(plan.late); };
      world.broken = (_call, path) => (isPlace(path) && own() < 0.3 ? pick([OFFLINE, status(429), status(500)], own) : null);
      const runs = [];
      await world.runUntil('2026-12-23T10:00:00.000Z', {
        before: () => {
          const { kinId } = world.settings();
          plan = {
            fails: next() < 0.3 ? pick([OFFLINE, status(503), status(429), status(403)]) : null,
            replyMs: pick([4000, 30000, 60000, 74000, 77000]), late: next() < 0.1 ? { run: pick(['paused', 'stopped']) } : null,
          };
          if (next() < 0.3) world.play({ kinId: next() < 0.3 ? 'k2' : kinId });
          if (hasTrouble && own() < 0.1) world.files.set('place.json', '{"v":1,');
          const { reply, ...state } = world.state();
          runs.push([state, reply?.at, world.ends.at(-1)?.message]);
        },
        skip: () => next() < 0.05,
      });
      return { runs, asks: world.asks.map(({ kinId, timeoutMs, at: when }) => [kinId, timeoutMs, when]) };
    };
    assert.deepEqual(await live(true), await live(false), `day ${seed}`);
  }
});
