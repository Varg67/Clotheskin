// Place and action through whole starts of the app: they come with the clock's question, and the clock never notices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ASK, CALL_MAX_MS, WATCHDOG_MS } from '../../run/limits.js';
import { runProgram } from '../../run/program.js';
import { readPlaces } from '../../src/core/place/place.js';
import { IDLE_READS, OFFLINE, createKindroid, status } from '../helpers/fake-kindroid.js';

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
    'It is Tuesday, 07:00.', 'Where are you now, what are you doing, and are you asleep?']);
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
    ['*smiles* {"same_place":"yes","place":"","action":"swimming"} *winks*', 'confirmed', 'swimming'],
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

test('a reply that leaves out same_place counts by the place that it names; one that says it in any way does not', async () => {
  const saved = KITCHEN.place;
  const cases = [
    [{ place: 'PRIVATE office', action: 'answering' }, 'PRIVATE office', 'confirmed', true],
    [{ place: ' private  KITCHEN. ', action: 'answering' }, saved, 'confirmed', false],
    [{ place: 'unknown', action: 'answering' }, saved, 'unconfirmed', false],
    [{ same_place: 'unknown', place: 'PRIVATE office', action: 'answering' }, saved, 'unconfirmed', false],
    [{ same_place: '[yes|no|unknown]', place: 'PRIVATE office', action: 'answering' }, saved, 'unconfirmed', false],
    ['{"same place":"yes","place":"PRIVATE office","action":"answering"}', saved, 'unconfirmed', false],
    ['{"samePlace":"no","place":"PRIVATE office","action":"answering"}', saved, 'unconfirmed', false],
    ['{"same_place":"n, {"place":"PRIVATE office","action":"answering"}', saved, 'unconfirmed', false],
  ];
  for (const [says, place, known, isNew] of cases) {
    const world = living();
    await world.askedAt('10:00');
    const { k1: first } = world.places();
    world.says = says;
    const asked = await world.askedAt('10:15');
    assert.equal(asked[2], 'It is Tuesday, 07:15. Your saved place: PRIVATE kitchen.', 'it was asked');
    const { k1 } = world.places();
    assert.deepEqual([k1.place, k1.status, k1.since === first.since, k1.checkedAt > at('10:15')], [place, known, !isNew, known === 'confirmed']);
    assert.match((await world.askedAt('10:30'))[2], isNew ? /Your saved place: PRIVATE office\.$/ : /Your saved place: PRIVATE kitchen\.$/);
    assert.doesNotMatch(JSON.stringify([world.lines, world.ends]), /PRIVATE/);
  }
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
  assert.deepEqual(world.reads, IDLE_READS);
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
  for (const readsAfter of [false, true]) for (const replyMs of [CALL_MAX_MS, 40000, ASK.MAX_MS]) {
    const world = living();
    await world.askedAt('10:00');
    const saved = world.files.get('place.json');
    let ms = 500; // since the start of the run
    let reads = 0;
    let arrive;
    let fail;
    const reading = new Promise((resolve, reject) => { arrive = resolve; fail = reject; });
    const readPlace = () => {
      reads += 1;
      if (reads === 1) return reading;
      assert.equal(world.state().sending, null, 'the send is saved before the second read');
      ms += CALL_MAX_MS; // as long as run/kin.js lets a call take
      return readsAfter ? saved : Promise.reject(OFFLINE);
    };
    const ask = async (kinId, question) => {
      world.asks.push({ question, ms });
      ms += replyMs;
      if (readsAfter) arrive(saved);
      else fail(OFFLINE);
      return JSON.stringify({ place: 'garden', action: 'reading' });
    };
    const kin = {
      kins: async () => [{ id: 'k1', name: 'Isa' }],
      read: async (path) => (path === 'place.json' ? readPlace() : world.files.get(path) ?? null),
      write: async (path, text) => { world.files.set(path, text); },
      ask,
    };
    const wait = async (pause) => { ms += pause; };
    const io = { kin, tz: world.tz, now: () => new Date(world.now()), elapsed: () => ms, wait, log: () => {} };
    const lines = await world.askedAt('10:15', async () => assert.equal((await runProgram(io)).ok, true));
    assert.equal(lines[2], 'It is Tuesday, 07:15.');
    assert.equal(world.asks.at(-1).ms, 500, 'the question did not wait');
    assert.deepEqual([world.state().lastSlot, world.state().log[0].result, world.state().failures], [at('10:15'), 'ok', 0]);
    assert.ok(reads > 1 && ms < WATCHDOG_MS, `${reads} reads, ${ms} ms`);
    if (readsAfter) assert.equal(world.places().k1.place, 'garden', 'asked without the saved place, so the answer replaces it');
    else assert.equal(world.files.get('place.json'), saved);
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
    'Be factual, concise and consistent with the scene and your routine. English only.', 'Where are you now, what are you doing, and are you asleep?']);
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

/** The first `n` reads of place.json fail. */
const failingReads = (world, n) => {
  let left = n;
  world.broken = (call, path) => {
    if (call !== 'read' || path !== 'place.json' || left === 0) return null;
    left -= 1;
    return OFFLINE;
  };
};

test('a place.json that could not be read before the question is read again after the send, for the answer', async () => {
  const other = { ...KITCHEN, since: at('08:00'), checkedAt: at('08:00'), status: 'confirmed', actionAt: at('08:00') };
  const says = [
    [{ place: 'garden', action: 'reading' }, 'garden', 'confirmed', 'reading'],
    [{ place: KITCHEN.place, action: 'eating' }, KITCHEN.place, 'confirmed', 'eating'],
    [{ place: 'unknown', action: 'reading' }, KITCHEN.place, 'unconfirmed', 'reading'],
    ['What?', KITCHEN.place, 'unconfirmed', null],
  ];
  for (const failures of [1, 2]) for (const [said, place, known, action] of says) {
    const world = living();
    world.files.set('place.json', JSON.stringify({ v: 1, places: { k1: other, k2: other } }));
    failingReads(world, failures);
    world.says = said;
    assert.equal((await world.askedAt('10:00'))[2], 'It is Tuesday, 07:00.');
    const { k1, k2 } = world.places();
    assert.deepEqual([k1.place, k1.status, k1.action], [place, known, action]);
    assert.equal(k1.since > at('10:00'), known === 'confirmed', 'a new place is known since now');
    assert.deepEqual(k2, other);
    assert.deepEqual([world.asks.length, world.state().log[0].result], [1, 'ok']);
  }
});

test('read again: a file that is damaged is copied, one that is not there yet is made, and one that still fails is left alone', async () => {
  const world = living();
  world.files.set('place.json', 'x');
  failingReads(world, 1);
  await world.askedAt('10:00');
  assert.deepEqual([world.files.get('place.damaged.json'), world.places().k1.place], ['x', KITCHEN.place]);

  const fresh = living();
  failingReads(fresh, 1);
  await fresh.askedAt('10:00');
  assert.equal(fresh.places().k1.place, KITCHEN.place);

  const lost = living();
  lost.files.set('place.json', 'x');
  failingReads(lost, 3);
  await lost.askedAt('10:00');
  assert.deepEqual([lost.files.get('place.json'), lost.files.has('place.damaged.json'), lost.ends.at(-1).ok], ['x', false, true]);
});

test('a second read waits for the send to be saved, and a late one leaves the end its room', async () => {
  let unsaved = 0;
  const cases = [30000, 60000, 72000, 76000, 79400].flatMap((replyAt) => [300, 3000, 5000, 7900].flatMap((callMs) => (
    [1, 2, 3].map((failures) => ({ replyAt, callMs, failures })))));
  for (const { replyAt, callMs, failures } of cases) {
    const world = living();
    world.files.set('place.json', 'x'); // damaged: the most to save
    world.callMs = callMs;
    world.during = () => { world.replyMs = Math.min(74900, Math.max(1000, replyAt - (world.now() - Date.parse(at('10:00'))))); };
    let reads = 0;
    world.broken = (call, path) => {
      if (call !== 'read' || path !== 'place.json') return null;
      reads += 1;
      if (reads > 1) {
        assert.equal(world.state().sending, null, 'the send is already saved');
        world.jumpTo(new Date(world.now() + callMs).toISOString()); // nothing runs beside this one
      }
      return reads <= failures ? OFFLINE : null;
    };
    await world.askedAt('10:00');
    const { ok, ms } = world.ends.at(-1);
    assert.ok(ms + 500 < WATCHDOG_MS, `${JSON.stringify({ replyAt, callMs, failures })}: ${ms}`);
    assert.deepEqual([ok, world.state().log[0].result], [true, 'ok']);
    unsaved += failures === 1 && world.files.get('place.json') === 'x';
  }
  assert.ok(unsaved > 0, 'the case without time was reached');
});
