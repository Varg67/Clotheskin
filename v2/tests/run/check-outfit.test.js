// The outfit through whole starts of the app: what is asked, what is saved, and that the clock never notices it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkOutfit } from '../../run/check-outfit.js';
import { WATCHDOG_MS } from '../../run/limits.js';
import { QUESTION } from '../../src/core/clock/question.js';
import { readOutfits } from '../../src/core/outfit/outfit.js';
import { OFFLINE, createKindroid, failure, status } from '../helpers/fake-kindroid.js';

const at = (time) => `2026-12-22T${time}:00.000Z`;
const JEANS = { clothes: 'PRIVATE shirt, jeans', shoes: 'sneakers', accessories: 'none' };
const DRESS = { clothes: 'PRIVATE dress', shoes: 'PRIVATE boots', accessories: 'ring' };
const kindOf = (question) => (question === QUESTION ? 'clock' : question.includes('"same_outfit"') ? 'same' : 'describe');
/** Every combination of one value of each list. */
const mix = (...lists) => lists.reduce((all, list) => all.flatMap((some) => list.map((value) => [...some, value])), [[]]);
const throws = (problem) => () => { throw problem; };

/** A Kin that is asked every 15 minutes. `says` are its answers by kind of question: a text, a value, or a function. */
function wearing(says = {}, { outfit = true } = {}) {
  const world = createKindroid(at('09:50'));
  world.play({ intervalMin: 15 });
  world.says = { clock: 'At home.', same: { same_outfit: 'yes' }, describe: JEANS, ...says };
  world.reply = (question) => {
    const answer = world.says[kindOf(question)];
    if (typeof answer === 'function') return answer();
    return typeof answer === 'string' ? answer : JSON.stringify(answer);
  };
  if (outfit) world.afterSend = checkOutfit;
  world.outfits = () => readOutfits(world.files.get('outfit.json') ?? null).outfits;
  /** One start at a time; returns the kinds of the questions it asked. */
  world.asksAt = async (time) => {
    world.jumpTo(at(time));
    const before = world.asks.length;
    await world.start();
    return world.asks.slice(before).map(({ question }) => kindOf(question));
  };
  return world;
}

test('every row of the table', async () => {
  const world = wearing();
  assert.deepEqual(await world.asksAt('10:00'), ['clock', 'describe'], 'nothing saved');
  const first = world.outfits().k1;
  assert.deepEqual(first, { ...JEANS, since: first.since, checkedAt: first.since, status: 'confirmed' });

  assert.deepEqual(await world.asksAt('10:15'), ['clock', 'same'], 'yes');
  const same = world.outfits().k1;
  assert.deepEqual(same, { ...first, checkedAt: same.checkedAt });
  assert.ok(same.checkedAt > at('10:15'));

  world.says.same = 'I think so.';
  assert.deepEqual(await world.asksAt('10:30'), ['clock', 'same'], 'no clear answer');
  assert.deepEqual(world.outfits().k1, { ...same, status: 'unconfirmed' });
  world.says.same = { same_outfit: 'unknown' };
  world.writes.length = 0;
  assert.deepEqual(await world.asksAt('10:45'), ['clock', 'same'], 'asked again');
  assert.deepEqual(world.writes, ['state.json', 'state.json'], 'the same is not saved again');

  world.says = { ...world.says, same: { same_outfit: 'no' }, describe: { shoes: 'boots' } };
  assert.deepEqual(await world.asksAt('11:00'), ['clock', 'same', 'describe'], 'no, and no usable description');
  assert.deepEqual(world.outfits().k1, { ...same, status: 'changed' });
  world.says.describe = { clothes: DRESS.clothes, shoes: '[...]' };
  assert.deepEqual(await world.asksAt('11:15'), ['clock', 'describe'], 'straight to the description');
  const { since, checkedAt, ...worn } = world.outfits().k1;
  assert.deepEqual(worn, { clothes: DRESS.clothes, shoes: null, accessories: null, status: 'confirmed' });
  assert.ok(since > at('11:15') && checkedAt === since);

  world.says.describe = DRESS;
  assert.deepEqual(await world.asksAt('11:30'), ['clock', 'same', 'describe'], 'no, and described at once');
  assert.equal(world.outfits().k1.shoes, DRESS.shoes);
  assert.match(world.asks.at(-2).question, /\nSaved outfit: PRIVATE dress\n/);
  assert.equal(world.tells.length, 0, 'nothing is told to the Kin');
});

test('no answer to the first description: nothing is saved, and the next send asks again', async () => {
  const world = wearing({ describe: 'A shirt!' });
  await world.asksAt('10:00');
  assert.equal(world.files.has('outfit.json'), false);
  assert.deepEqual(await world.asksAt('10:15'), ['clock', 'describe']);
});

test('another Kin has its own outfit, and the first one is still there on the way back, also after Pause and Stop', async () => {
  const world = wearing();
  await world.asksAt('10:00');
  const first = world.outfits().k1;
  world.play({ kinId: 'k2' });
  world.says.describe = DRESS;
  assert.deepEqual(await world.asksAt('10:30'), ['clock', 'describe']);
  assert.deepEqual(world.outfits().k1, first);
  for (const run of ['paused', 'stopped']) {
    world.set({ run });
    assert.deepEqual(await world.asksAt('10:45'), []);
  }
  world.play({ kinId: 'k1' });
  assert.deepEqual(await world.asksAt('11:15'), ['clock', 'same']);
  assert.equal(world.outfits().k1.clothes, JEANS.clothes);
  assert.equal(world.outfits().k2.clothes, DRESS.clothes);
});

test('Pause, Stop or another Kin while a question of the outfit is out: its answer is thrown away, and no other is asked', async () => {
  for (const change of [{ run: 'paused' }, { run: 'stopped' }, { kinId: 'k2' }]) for (const during of ['same', 'describe']) {
    const world = wearing();
    await world.asksAt('10:00');
    const saved = world.files.get('outfit.json');
    world.says = { ...world.says, same: { same_outfit: 'no' }, describe: DRESS };
    world.during = (question) => { if (kindOf(question) === during) world.set(change); };
    assert.deepEqual(await world.asksAt('10:15'), during === 'same' ? ['clock', 'same'] : ['clock', 'same', 'describe']);
    assert.equal(world.files.get('outfit.json'), saved);
    assert.equal(world.ends.at(-1).message, 'The Kin replied.');
  }
});

test('nothing is asked or read when no send is due, the send failed, or its reply was thrown away', async () => {
  const world = wearing();
  await world.asksAt('10:00');
  world.reads.length = 0;
  assert.deepEqual(await world.asksAt('10:05'), []);
  assert.deepEqual(world.reads, ['settings.json', 'state.json', 'scene.json'], 'an idle start makes no extra call');
  world.says.clock = throws(status(403));
  assert.deepEqual(await world.asksAt('10:15'), ['clock']);
  world.says.clock = 'At home.';
  world.during = () => world.set({ run: 'paused' });
  assert.deepEqual(await world.asksAt('11:15'), ['clock']);
  assert.equal(world.reads.includes('outfit.json'), false);
});

test('a question of the outfit is not tried again in the same run, never fails it, and the list of Kins is fetched once', async () => {
  for (const problem of [OFFLINE, status(500), status(429), status(403), failure({ timedOut: true })]) {
    const world = wearing();
    await world.asksAt('10:00');
    world.says.same = throws(problem);
    let lists = 0;
    world.broken = (call) => { lists += call === 'kinIds'; return null; };
    assert.deepEqual(await world.asksAt('10:15'), ['clock', 'same']);
    assert.equal(lists, 1);
    assert.deepEqual([world.state().failures, world.state().problem, world.ends.at(-1).ok], [0, null, true]);
    assert.equal(world.outfits().k1.status, 'unconfirmed');
  }
});

test('a damaged outfit.json is copied once and starts over; one that cannot be read or saved changes nothing', async () => {
  const world = wearing();
  world.files.set('outfit.json', '{"v":1,"PRIVATE');
  assert.deepEqual(await world.asksAt('10:00'), ['clock', 'describe']);
  assert.equal(world.files.get('outfit.damaged.json'), '{"v":1,"PRIVATE');
  assert.equal(world.outfits().k1.clothes, JEANS.clothes);

  const again = wearing({ describe: 'What?' });
  again.files.set('outfit.json', 'x');
  await again.asksAt('10:00');
  again.writes.length = 0;
  await again.asksAt('10:15');
  assert.deepEqual(again.writes, ['state.json', 'state.json'], 'not copied a second time');

  for (const call of ['read', 'write']) {
    const failing = wearing();
    await failing.asksAt('10:00');
    const saved = failing.files.get('outfit.json');
    failing.broken = (name, path) => (name === call && path === 'outfit.json' ? OFFLINE : null);
    await failing.asksAt('10:15');
    assert.deepEqual([failing.ends.at(-1).ok, failing.state().failures, failing.files.get('outfit.json')], [true, 0, saved]);
  }
});

test('nothing of the outfit is in a log line or in the end, whatever goes wrong', async () => {
  const cases = mix([{ same_outfit: 'no' }, 'PRIVATE', throws(OFFLINE)], [DRESS, 'PRIVATE', throws(OFFLINE)], [false, true], [null, 'read', 'write']);
  for (const [same, describe, isDamaged, brokenCall] of cases) {
    const world = wearing({ same, describe });
    if (isDamaged) world.files.set('outfit.json', '{"PRIVATE');
    await world.asksAt('10:00');
    world.broken = (call, path) => (call === brokenCall && path.startsWith('outfit') ? OFFLINE : null);
    await world.asksAt('10:15');
    assert.doesNotMatch(world.lines.join() + JSON.stringify(world.ends), /PRIVATE|sneakers/);
  }
});

test('three questions, slow calls and one failure anywhere: the run still ends before its watchdog', async () => {
  const cases = mix(
    [4000, 20000, 40000, 55000, 62000, 69000, 74000], [3000, 15000, 40000, 90000], [300, 3000, 7900],
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [false, true],
  );
  let asked = 0;
  for (const [clockMs, outfitMs, callMs, brokenAt, isDamaged] of cases) {
    const world = wearing({ same: { same_outfit: 'no' }, describe: DRESS });
    await world.asksAt('10:00');
    if (isDamaged) world.files.set('outfit.json', 'x');
    world.during = (question) => { world.replyMs = kindOf(question) === 'clock' ? clockMs : outfitMs; };
    world.callMs = callMs;
    let calls = 0; // from the first one for the outfit on
    world.broken = (_call, path) => {
      if (calls > 0 || path === 'outfit.json') calls += 1;
      return calls > 0 && calls === brokenAt ? OFFLINE : null;
    };
    asked = Math.max(asked, (await world.asksAt('10:15')).length);
    const { ok, ms } = world.ends.at(-1);
    assert.ok(ms + 500 < WATCHDOG_MS, `${[clockMs, outfitMs, callMs, brokenAt, isDamaged]}: ${ms}`);
    assert.equal(ok, world.state().log[0].result === 'ok', 'the outfit never decides how the run ended');
  }
  assert.equal(asked, 3);
});

test('no time for a question: none is started, and what is known stays', async () => {
  const world = wearing();
  await world.asksAt('10:00');
  const saved = world.files.get('outfit.json');
  world.replyMs = 72000;
  assert.deepEqual(await world.asksAt('10:15'), ['clock']);
  assert.equal(world.files.get('outfit.json'), saved);
  world.replyMs = 60000;
  world.broken = (call, path) => { if (call === 'read' && path === 'outfit.json') world.pass(7500); return null; };
  assert.deepEqual(await world.asksAt('10:30'), ['clock'], 'the time ran out while the file was read');
  assert.equal(world.files.get('outfit.json'), saved, 'not asked is not the same as no clear answer');
  world.broken = () => null;
  world.says.same = { same_outfit: 'no' };
  world.during = (question) => { world.replyMs = kindOf(question) === 'clock' ? 4000 : 65000; };
  assert.deepEqual(await world.asksAt('10:45'), ['clock', 'same'], 'no time left for the description');
  assert.equal(world.outfits().k1.status, 'changed');
});

const END = Symbol('end');
/** Ends the run at the nth call after the send, as Kindroid does when it stops a container. */
async function cutOffAt(world, nth) {
  let calls = 0;
  world.afterSend = (kinId, real) => {
    const cut = (call) => async (...args) => { calls += 1; if (calls >= nth) throw END; return call(...args); };
    const cutKin = Object.fromEntries(Object.entries(real.kin).map(([name, call]) => [name, cut(call)]));
    return checkOutfit(kinId, { ...real, kin: cutKin, wait: () => { throw END; } });
  };
  await world.start();
  return calls;
}

test('a cut-off at every point of the outfit: the send stands, and the next one goes on from a whole file', async () => {
  let reached = 0;
  for (let nth = 1; nth < 12; nth += 1) {
    const world = wearing({ same: { same_outfit: 'no' }, describe: DRESS });
    await world.asksAt('10:00');
    world.jumpTo(at('10:15'));
    reached = Math.max(reached, await cutOffAt(world, nth));
    assert.deepEqual([world.state().sending, world.state().log[0].result, world.state().failures], [null, 'ok', 0]);
    assert.ok([JEANS.clothes, DRESS.clothes].includes(world.outfits().k1.clothes));
    world.afterSend = checkOutfit;
    await world.asksAt('10:30');
    assert.equal(world.outfits().k1.clothes, DRESS.clothes);
  }
  assert.ok(reached >= 6, String(reached));
});

test('days with failures, buttons and slow replies: the clock is the same with and without the outfit', async () => {
  const random = (seed) => { let a = seed; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 2 ** 32; }; };
  let questions = 0;
  for (let seed = 1; seed <= 40; seed += 1) {
    const live = async (outfit) => {
      const next = random(seed);
      const pick = (list) => list[Math.floor(next() * list.length)];
      const own = random(seed + 1000); // for what only the outfit does, so that the clock's days stay the same
      const problems = [OFFLINE, status(503), status(429), status(403)];
      const world = wearing({}, { outfit });
      let plan = {};
      let late = null;
      const change = (what) => {
        const since = new Date(Math.floor(world.now() / 60000) * 60000).toISOString();
        const fields = { kin: { kinId: 'k2', since }, back: { kinId: 'k1', since }, pause: { run: 'paused' }, stop: { run: 'stopped' }, play: { run: 'running', since } }[what];
        world.set(fields);
      };
      world.says.clock = () => { if (plan.fails) throw plan.fails; return 'At home.'; };
      world.says.same = () => (own() < 0.2 ? throws(OFFLINE)() : JSON.stringify({ same_outfit: own() < 0.5 ? 'yes' : 'no' }));
      world.says.describe = () => (own() < 0.2 ? 'What?' : JSON.stringify(own() < 0.5 ? JEANS : DRESS));
      world.during = (question) => { world.replyMs = kindOf(question) === 'clock' ? plan.replyMs : Math.floor(own() * 80000); };
      world.broken = (call, path) => {
        if (/^outfit/.test(path)) return own() < 0.3 ? OFFLINE : null;
        return null;
      };
      const runs = [];
      await world.runUntil('2026-12-23T10:00:00.000Z', {
        before: () => {
          if (late) change(late);
          late = null;
          plan = { fails: next() < 0.3 ? pick(problems) : null, replyMs: pick([4000, 30000, 60000, 74000]) };
          if (next() < 0.2) change(pick(['kin', 'back', 'pause', 'stop', 'play', 'play']));
          if (next() < 0.1) late = pick(['pause', 'stop', 'play']);
          runs.push([world.files.get('state.json'), world.ends.map(({ ok, message }) => [ok, message]).at(-1)]);
        },
        skip: () => next() < 0.05,
      });
      questions += world.asks.filter(({ question }) => question !== QUESTION).length;
      return { runs, state: world.files.get('state.json'), asks: world.asks.filter(({ question }) => question === QUESTION) };
    };
    assert.deepEqual(await live(true), await live(false), `day ${seed}`);
  }
  assert.ok(questions > 300, String(questions));
});
