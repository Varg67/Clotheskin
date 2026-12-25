// The outfit through whole starts of the app: what is asked, what is saved, and that the clock never notices it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkOutfit } from '../../run/check-outfit.js';
import { WATCHDOG_MS } from '../../run/limits.js';
import { LAST_QUESTION } from '../../src/core/outfit/config.js';
import { readOutfits } from '../../src/core/outfit/outfit.js';
import { IDLE_READS, OFFLINE, createKindroid, failure, status } from '../helpers/fake-kindroid.js';

const at = (time) => `2026-12-22T${time}:00.000Z`;
const JEANS = { upper: 'PRIVATE shirt', lower: 'jeans', shoes: 'sneakers', accessories: 'none' };
const DRESS = { upper: 'PRIVATE dress', lower: 'one piece', shoes: 'PRIVATE boots', accessories: 'ring' };
const UNKNOWN = { upper: 'unknown', lower: 'unknown', shoes: 'unknown', accessories: 'unknown' };
const { READ, UNREADABLE, FAILED } = LAST_QUESTION;
const YES = { same_outfit: 'yes' };
const kindOf = (question) => (question.includes('What are you wearing now?') ? 'outfit' : 'clock');
const BOTH = ['clock', 'outfit'];
/** Every combination of one value of each list. */
const mix = (...lists) => lists.reduce((all, list) => all.flatMap((some) => list.map((value) => [...some, value])), [[]]);
const throws = (problem) => () => { throw problem; };

/** A Kin that is asked every 15 minutes. `says` are its answers by kind of question: a text, a value, or a function. */
function wearing(says = {}, { outfit = true } = {}) {
  const world = createKindroid(at('09:50'));
  world.play({ intervalMin: 15 });
  world.says = { clock: 'At home.', outfit: JEANS, ...says };
  world.reply = (question) => {
    const answer = world.says[kindOf(question)];
    if (typeof answer === 'function') return answer();
    return typeof answer === 'string' ? answer : JSON.stringify(answer);
  };
  if (outfit) world.afterSend = checkOutfit;
  /** Whether the last message held a saved outfit. */
  world.heldSaved = () => /Your saved outfit: .*\n[^]*Still exactly[^]*"same_outfit"/.test(world.asks.at(-1).question);
  world.outfits = () => readOutfits(world.files.get('outfit.json') ?? null).outfits;
  /** How the last question of each Kin went. */
  world.went = () => readOutfits(world.files.get('outfit.json') ?? null).lastQuestion;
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
  assert.deepEqual(await world.asksAt('10:00'), BOTH, 'nothing saved');
  assert.equal(world.heldSaved(), false);
  const first = world.outfits().k1;
  assert.deepEqual(first, { ...JEANS, since: first.since, checkedAt: first.since, status: 'confirmed' });

  world.says.outfit = { ...DRESS, ...YES };
  assert.deepEqual(await world.asksAt('10:15'), BOTH);
  assert.match(world.asks.at(-1).question, /\nYou are Isa\. .*\nIt is Tuesday, 07:15\. Your saved outfit: PRIVATE shirt, jeans, sneakers\.\n/);
  assert.equal(world.heldSaved(), true);
  const same = world.outfits().k1;
  assert.deepEqual(same, { ...first, checkedAt: same.checkedAt }, 'yes beside a different outfit');
  assert.ok(same.checkedAt > at('10:15'));

  world.says.outfit = 'I think so.';
  await world.asksAt('10:30');
  assert.deepEqual(world.outfits().k1, { ...same, status: 'unconfirmed' });
  world.says.outfit = { same_outfit: 'unknown', ...DRESS };
  world.writes.length = 0;
  await world.asksAt('10:45');
  assert.equal(world.heldSaved(), true);
  assert.deepEqual(world.outfits().k1, { ...same, status: 'unconfirmed' });
  assert.deepEqual(world.writes, ['state.json', 'state.json', 'outfit.json'], 'only the note is new: this one could be read');

  world.says.outfit = { same_outfit: 'no', shoes: 'boots' };
  await world.asksAt('11:00');
  assert.deepEqual(world.outfits().k1, { ...same, status: 'changed' });
  world.says.outfit = 'What?';
  await world.asksAt('11:15');
  assert.equal(world.heldSaved(), false, 'after a change the old outfit is not in the message');
  assert.equal(world.outfits().k1.status, 'changed');
  world.says.outfit = { upper: 'PRIVATE robe', lower: '[...]' };
  await world.asksAt('11:30');
  const { since, checkedAt, ...worn } = world.outfits().k1;
  assert.deepEqual(worn, { upper: 'PRIVATE robe', lower: null, shoes: null, accessories: null, status: 'confirmed' });
  assert.ok(since > at('11:30') && checkedAt === since);

  world.says.outfit = { same_outfit: 'no', ...DRESS };
  await world.asksAt('11:45');
  assert.deepEqual([world.outfits().k1.upper, world.outfits().k1.lower], [DRESS.upper, 'one piece']);
  assert.equal(world.tells.length, 0, 'nothing is told to the Kin');
});

test('a reply that leaves out same_outfit counts by the parts that it names; one that says it in any way does not', async () => {
  const cases = [
    [JEANS, 'yes'], [{ upper: 'private SHIRT.', lower: ' Jeans' }, 'yes'], [DRESS, 'no'], [{ ...JEANS, shoes: 'boots' }, 'no'], [{ upper: 'PRIVATE shirt', lower: 'skirt' }, 'no'],
    [{ shoes: 'boots' }, null], [{ same_outfit: 'unknown', ...DRESS }, null], [{ same_outfit: '[yes|no|unknown]', ...JEANS }, null],
    [{ sameoutfit: 'maybe', ...DRESS }, null], [{ 'same-outfit': 'yes', ...JEANS }, null], [{ 'same outfit': 'no', ...DRESS }, null],
    [`{"same_outfit":"yes, ${JSON.stringify(JEANS)}`, null],
  ];
  for (const [says, means] of cases) {
    const world = wearing();
    await world.asksAt('10:00');
    const { k1: first } = world.outfits();
    world.says.outfit = says;
    await world.asksAt('10:15');
    assert.equal(world.heldSaved(), true, 'it was asked');
    const { k1 } = world.outfits();
    const right = {
      yes: { ...first, checkedAt: k1.checkedAt },
      no: { shoes: null, accessories: null, ...says, since: k1.since, checkedAt: k1.since, status: 'confirmed' },
    }[means] ?? { ...first, status: 'unconfirmed' };
    assert.deepEqual(k1, right, JSON.stringify(says));
    assert.equal(k1.checkedAt > at('10:15'), means !== null);
    assert.equal(k1.since > at('10:15'), means === 'no');
  }
});

test('no answer to the first message, or only the template: no outfit is saved, and the next send asks again', async () => {
  for (const outfit of ['A shirt!', { upper: '[...]', lower: '[...]', shoes: '[...]', accessories: '[...]' }]) {
    const world = wearing({ outfit });
    await world.asksAt('10:00');
    assert.deepEqual([world.outfits(), world.went()], [{}, { k1: UNREADABLE }]);
    assert.deepEqual(await world.asksAt('10:15'), BOTH);
    assert.equal(world.heldSaved(), false);
  }
});

test('how the last question went is noted for its Kin, with an outfit or without one, and never changes the outfit', async () => {
  const cases = [
    [UNKNOWN, READ], [{ shoes: 'boots' }, READ], ['PRIVATE dress and boots', UNREADABLE], ['{"upper":"PRIVATE dre', UNREADABLE], ['', UNREADABLE],
    [throws(OFFLINE), FAILED], [throws(status(500)), FAILED], [throws(failure({ timedOut: true })), FAILED],
  ];
  for (const [outfit, how] of cases) for (const first of [JEANS, UNKNOWN]) {
    const world = wearing({ outfit: first });
    await world.asksAt('10:00');
    assert.deepEqual(world.went(), { k1: READ });
    const { k1 = null } = world.outfits();
    world.play({ kinId: 'k2' });
    await world.asksAt('10:15');
    world.play({ kinId: 'k1' });
    world.says.outfit = outfit;
    world.writes.length = 0;
    await world.asksAt('10:30');
    assert.deepEqual(world.went(), { k1: how, k2: READ });
    assert.deepEqual(world.outfits().k1 ?? null, k1 && { ...k1, status: 'unconfirmed' });
    assert.doesNotMatch(JSON.stringify(world.went()), /PRIVATE/);
    const isSame = first === UNKNOWN && how === READ;
    assert.equal(world.writes.filter((path) => path === 'outfit.json').length, isSame ? 0 : 1);
    world.writes.length = 0;
    await world.asksAt('10:45');
    assert.equal(world.writes.includes('outfit.json'), false, 'the same is not saved again');
  }
});

test('the question is the same whatever is noted of the one before it', async () => {
  const asked = async (first, note) => {
    const world = wearing({ outfit: first });
    await world.asksAt('10:00');
    const file = JSON.parse(world.files.get('outfit.json'));
    world.files.set('outfit.json', JSON.stringify({ ...file, lastQuestion: note }));
    await world.asksAt('10:15');
    return world.asks.at(-1).question;
  };
  for (const first of [JEANS, UNKNOWN]) {
    const without = await asked(first, {});
    for (const how of Object.values(LAST_QUESTION)) assert.equal(await asked(first, { k1: how, k2: how }), without);
  }
});

test('another Kin has its own outfit, and the first one is still there on the way back, also after Pause and Stop', async () => {
  const world = wearing();
  await world.asksAt('10:00');
  const first = world.outfits().k1;
  world.play({ kinId: 'k2' });
  world.says.outfit = DRESS;
  await world.asksAt('10:30');
  assert.equal(world.heldSaved(), false);
  assert.deepEqual(world.outfits().k1, first);
  for (const run of ['paused', 'stopped']) {
    world.set({ run });
    assert.deepEqual(await world.asksAt('10:45'), []);
  }
  world.play({ kinId: 'k1' });
  world.says.outfit = YES;
  await world.asksAt('11:15');
  assert.equal(world.heldSaved(), true);
  assert.deepEqual([world.outfits().k1.upper, world.outfits().k2.upper], [JEANS.upper, DRESS.upper]);
});

test('Pause, Stop or another Kin while the question of the outfit is out: its answer is thrown away', async () => {
  for (const change of [{ run: 'paused' }, { run: 'stopped' }, { kinId: 'k2' }]) {
    const world = wearing();
    await world.asksAt('10:00');
    const saved = world.files.get('outfit.json');
    world.says.outfit = { same_outfit: 'no', ...DRESS };
    world.during = (question) => { if (kindOf(question) === 'outfit') world.set(change); };
    assert.deepEqual(await world.asksAt('10:15'), BOTH);
    assert.equal(world.files.get('outfit.json'), saved);
    assert.equal(world.ends.at(-1).message, 'The Kin replied.');
  }
});

test('nothing is asked or read when no send is due, the send failed, or its reply was thrown away', async () => {
  const world = wearing();
  await world.asksAt('10:00');
  world.reads.length = 0;
  assert.deepEqual(await world.asksAt('10:05'), []);
  assert.deepEqual(world.reads, IDLE_READS, 'an idle start makes no extra call');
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
    world.says.outfit = throws(problem);
    let lists = 0;
    world.broken = (call) => { lists += call === 'kinIds'; return null; };
    assert.deepEqual(await world.asksAt('10:15'), BOTH);
    assert.equal(lists, 1);
    assert.deepEqual([world.state().failures, world.state().problem, world.ends.at(-1).ok], [0, null, true]);
    assert.equal(world.outfits().k1.status, 'unconfirmed');
  }
});

test('a damaged outfit.json is copied once and starts over; one that cannot be read or saved changes nothing', async () => {
  const world = wearing();
  world.files.set('outfit.json', '{"v":1,"PRIVATE');
  assert.deepEqual(await world.asksAt('10:00'), BOTH);
  assert.equal(world.files.get('outfit.damaged.json'), '{"v":1,"PRIVATE');
  assert.equal(world.outfits().k1.upper, JEANS.upper);

  const again = wearing({ outfit: 'What?' });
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
  const cases = mix([{ same_outfit: 'no', ...DRESS }, 'PRIVATE', throws(OFFLINE)], [false, true], [null, 'read', 'write']);
  for (const [outfit, isDamaged, brokenCall] of cases) {
    const world = wearing();
    await world.asksAt('10:00');
    world.says.outfit = outfit;
    if (isDamaged) world.files.set('outfit.json', '{"PRIVATE');
    world.broken = (call, path) => (call === brokenCall && path.startsWith('outfit') ? OFFLINE : null);
    await world.asksAt('10:15');
    assert.doesNotMatch(world.lines.join() + JSON.stringify(world.ends), /PRIVATE|sneakers/);
  }
});

test('both questions, slow calls and one failure anywhere: the run still ends before its watchdog', async () => {
  const cases = mix(
    [4000, 20000, 40000, 55000, 62000, 69000, 74000], [3000, 15000, 40000, 90000], [300, 3000, 7900],
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [false, true], ['At home.', '{"same_place":"no","place":"bar","action":"dancing"}'],
  );
  let asked = 0;
  for (const [clockMs, outfitMs, callMs, brokenAt, isDamaged, clock] of cases) {
    const world = wearing({ clock });
    await world.asksAt('10:00');
    world.says.outfit = { same_outfit: 'no', ...DRESS };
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
  assert.equal(asked, 2);
});

test('no time for the question: it is not asked, and what is known stays', async () => {
  const world = wearing();
  await world.asksAt('10:00');
  const saved = world.files.get('outfit.json');
  world.replyMs = 72000;
  assert.deepEqual(await world.asksAt('10:15'), ['clock']);
  world.replyMs = 60000;
  world.broken = (call, path) => { if (call === 'read' && path === 'outfit.json') world.pass(7500); return null; };
  assert.deepEqual(await world.asksAt('10:30'), ['clock'], 'the time ran out while the file was read');
  assert.equal(world.files.get('outfit.json'), saved, 'not asked is not the same as no clear answer');
});

const END = Symbol('end');
/** Ends the run at the nth call after the send, as Kindroid does when it stops a container. */
async function cutOffAt(world, nth) {
  let calls = 0;
  world.afterSend = (who, real) => {
    const cut = (call) => async (...args) => { calls += 1; if (calls >= nth) throw END; return call(...args); };
    const cutKin = Object.fromEntries(Object.entries(real.kin).map(([name, call]) => [name, cut(call)]));
    return checkOutfit(who, { ...real, kin: cutKin, wait: () => { throw END; } });
  };
  await world.start();
  return calls;
}

test('a cut-off at every point of the outfit: the send stands, and the next one goes on from a whole file', async () => {
  let reached = 0;
  for (let nth = 1; nth < 12; nth += 1) {
    const world = wearing();
    await world.asksAt('10:00');
    world.says.outfit = { same_outfit: 'no', ...DRESS };
    world.jumpTo(at('10:15'));
    reached = Math.max(reached, await cutOffAt(world, nth));
    assert.deepEqual([world.state().sending, world.state().log[0].result, world.state().failures], [null, 'ok', 0]);
    assert.ok([JEANS.upper, DRESS.upper].includes(world.outfits().k1.upper));
    world.afterSend = checkOutfit;
    await world.asksAt('10:30');
    assert.equal(world.outfits().k1.upper, DRESS.upper);
  }
  assert.ok(reached >= 5, String(reached));
});

const PLACES = ['At home.', '{"same_place":"yes","action":"x"}', '{"same_place":"no","place":"bar","action":"dancing"}'];

test('days with failures, buttons and slow replies: clock and place are the same with and without the outfit', async () => {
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
      world.says.clock = () => { if (plan.fails) throw plan.fails; return plan.says; };
      world.says.outfit = () => {
        if (own() < 0.2) throw OFFLINE;
        return own() < 0.2 ? 'What?' : JSON.stringify({ same_outfit: own() < 0.5 ? 'yes' : 'no', ...(own() < 0.7 && DRESS) });
      };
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
          plan = { fails: next() < 0.3 ? pick(problems) : null, replyMs: pick([4000, 30000, 60000, 74000]), says: pick(PLACES) };
          if (next() < 0.2) change(pick(['kin', 'back', 'pause', 'stop', 'play', 'play']));
          if (next() < 0.1) late = pick(['pause', 'stop', 'play']);
          runs.push([world.files.get('state.json'), world.files.get('place.json'), world.ends.map(({ ok, message }) => [ok, message]).at(-1)]);
        },
        skip: () => next() < 0.05,
      });
      questions += world.asks.filter(({ question }) => kindOf(question) !== 'clock').length;
      return { runs, state: world.files.get('state.json'), asks: world.asks.filter(({ question }) => kindOf(question) === 'clock') };
    };
    assert.deepEqual(await live(true), await live(false), `day ${seed}`);
  }
  assert.ok(questions > 250, String(questions));
});
