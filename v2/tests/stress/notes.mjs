// Days in which a pretend module wants, changes and drops notes, the person presses buttons and changes the Kin, and the calls
// of a note fail in every known way: in each start the calls, scene.json and what the Kins know must be what the rules in
// notes-model.mjs say. What is taken back from the chosen Kin comes before the question of a send, and everything else after it.
import { START_DELAY_MS } from '../../src/core/kindroid.js';
import { FILES } from '../../src/core/saved.js';
import { WATCHDOG_MS } from '../../run/limits.js';
import { Drawers, wayOf } from './drawers.mjs';
import { MINUTE, Model, QUARTER } from './model.mjs';
import { FORGET, KEYS, LATER_MAX, TAKE_BACK, TELL, isBeforeQuestion, noteAfter, stepsOf, wrongBelief, wrongNote } from './notes-model.mjs';
import { PretendModule } from './notes-module.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { KINS, PRIVATE, createWorld, failure, loadApp, settingsIn } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 60, days: 6 });
const app = await loadApp(part.app);
const DAY = 96; // quarter hours
const FIRST = Date.parse('2026-02-01T00:07:00Z');
const FULL_DAY = 20; // worlds: among so many there is everything

const OFFLINE = failure({ offline: true });
const status = (code) => failure({ status: code });
const isScene = (what) => (call, path) => call === what && path === FILES.SCENE;
const failing = (what, fails, more) => ({ needs: [what], plan: (call) => call === what && { fails, ...more } });
const cutting = (what, kill) => ({ needs: [what], plan: (call) => call === what && { kill } });

/**
 * What can happen to the notes of a start. `needs`: the steps without which it could not happen, and `isDue` a send. `skips`:
 * the steps that this start leaves for a later one, `skipsAll`, and `skipsAfter` for those that come after the question. `isUnsure`:
 * scene.json may say already that a note is perhaps gone.
 */
const OUTCOMES = {
  'a tell refused with 403': failing(TELL, status(403)), 'a tell refused with 404': failing(TELL, status(404)), 'a tell refused with 400': failing(TELL, status(400)),
  'a tell refused with 429': failing(TELL, status(429)), 'a tell refused with 500': failing(TELL, status(500)), 'a tell without a connection': failing(TELL, OFFLINE),
  'a tell without an answer': failing(TELL, failure({ timedOut: true }), { ms: 8000 }),
  'a tell of which the answer was lost': failing(TELL, OFFLINE, { lands: true }),
  'a tell too slow for its answer': failing(TELL, failure({ timedOut: true }), { ms: 8000, lands: true }),
  'a takeback refused with 403': failing(TAKE_BACK, status(403)), 'a takeback refused with 503': failing(TAKE_BACK, status(503)),
  'a takeback without a connection': failing(TAKE_BACK, OFFLINE),
  'a takeback of which the answer was lost': failing(TAKE_BACK, OFFLINE, { lands: true }),
  'both refused': { needs: [TELL, TAKE_BACK], plan: (call) => [TELL, TAKE_BACK].includes(call) && { fails: status(403) } },
  'the takeback refused and the tell not': { ...failing(TAKE_BACK, status(403)), needs: [TELL, TAKE_BACK] },
  'cut off before a tell': cutting(TELL, 'before'), 'cut off after a tell': cutting(TELL, 'after'),
  'cut off before a takeback': cutting(TAKE_BACK, 'before'), 'cut off after a takeback': cutting(TAKE_BACK, 'after'),
  'scene.json not read': { needs: [TELL], plan: (...one) => isScene('read')(...one) && { fails: OFFLINE }, skipsAll: true },
  'scene.json not saved': { needs: [TELL], plan: (...one) => isScene('write')(...one) && { fails: status(500) }, skipsAll: true },
  'the record not saved': {
    needs: [TAKE_BACK], isDue: true, plan: (call, path) => call === 'write' && path === FILES.STATE && { fails: status(403) }, skipsAll: true, isUnsure: true,
  },
  'a slow reply': { needs: [TELL], isDue: true, onAsk: () => ({ ms: 70000 }), skipsAfter: true },
  'the buttons not read again': {
    needs: [TELL], plan: (call, path, n, isOpen) => isOpen && call === 'read' && path === FILES.RUN && { fails: OFFLINE }, skips: (step) => step.do === TELL,
  },
  'a button right before a tell': { needs: [TELL], presses: true },
};
const NAMES = Object.keys(OUTCOMES);
OUTCOMES.nothing = {};

const totals = { starts: 0, tells: 0, takebacks: 0, 'of them before a question': 0, 'notes that ended': 0, 'steps for a Kin that is not attached': 0 };
const happened = Object.fromEntries(NAMES.map((name) => [name, 0]));
const didOfModule = {};

/** The person presses something, and it is saved. */
function press(world, model, random) {
  const what = random.pick(['play', 'play', 'play', 'pause', 'stop', 'choose', 'choose']);
  if (what === 'choose') model.choose(random.pick(KINS).id, world.t);
  else model[what](world.t);
  world.save(model.files());
}

/** What of the outcomes happens now: half of the time nothing, and else the one that this world had the least of. */
function nextOutcome({ random, had, steps, isDue }) {
  if (random.is(0.5)) return 'nothing';
  const does = (what) => steps.some((step) => step.do === what);
  const possible = NAMES.filter((name) => OUTCOMES[name].needs.every(does) && (isDue || !OUTCOMES[name].isDue));
  const least = Math.min(...possible.map((name) => had[name] ?? 0));
  const [name = 'nothing'] = possible.filter((one) => (had[one] ?? 0) === least);
  had[name] = (had[name] ?? 0) + 1;
  return name;
}

/**
 * Puts an outcome into the world. `onOpen()` comes at the first call for the notes that follow the send: a save of scene.json, or
 * the buttons read once more. In a start that sends, that is after the second save of the record.
 */
function arrange(world, { plan = () => false, onAsk = () => ({}) }, { isDue, onOpen }) {
  let isOpen = false;
  let isAfterSend = !isDue;
  world.onAsk = onAsk;
  world.plan = (call, path, n) => {
    if (call === 'write' && path === FILES.STATE && n === 2) isAfterSend = true;
    const readsBefore = world.asks.length ? 2 : 1; // at the start, and after a reply
    const isOfNotes = isScene('write')(call, path) || (call === 'read' && path === FILES.RUN && n > readsBefore);
    if (isAfterSend && isOfNotes && !isOpen) { isOpen = true; onOpen(); }
    return plan(call, path, n, isOpen) || {};
  };
}

/** What a moment can mend: `kin` ends with 75 then, and the app tries once more in the same start. */
const isBrief = ({ offline, status: code }) => offline || code === 429 || code >= 500;

/** The calls of a send before its question: its files are read together, the record is saved, and the Kins are listed. */
const CALLS_BEFORE = 3;

const sameNote = (a, b) => ['kinId', 'key', 'text', 'hours'].every((name) => a[name] === b[name]);

/**
 * The calls of a start, a second try with its first, for some are made side by side: { kinId, key, text, hours, end, at, tries },
 * when the first `startsAt`, and how many `rightTries`.
 */
function callsOf(notes) {
  const calls = [];
  for (const note of notes) {
    const last = calls.findLast((one) => sameNote(one, note));
    if (last?.end === 'failed') Object.assign(last, note, { tries: last.tries + 1 });
    else calls.push({ ...note, startsAt: note.at, tries: 1, rightTries: note.end === 'failed' && isBrief(note.failure) ? 2 : 1 });
  }
  return calls;
}

const asCall = ({ do: what, kinId, key, text, hours }) => (
  what === TELL ? { kinId, key, text, hours } : { kinId, key, text: undefined, hours: 0 });

/** The steps that the rules want against the calls that were made. Returns each that was done, with its call if it needs one. */
function compareCalls(calls, { steps, skips, isAttached, isGone }, wrong) {
  const stepOf = new Map();
  for (const call of calls) {
    const step = steps.find((one) => one.do !== FORGET && sameNote(asCall(one), call));
    if (!step || skips(step) || stepOf.has(step)) wrong(`it should not make this call: ${JSON.stringify(call)}`);
    else stepOf.set(step, call);
    if (call.tries !== call.rightTries) wrong(`${call.tries} tries, right is ${call.rightTries}: ${JSON.stringify(call)}`);
  }
  const lastTakeback = calls.findLastIndex(({ hours }) => hours === 0);
  if (calls.slice(0, Math.max(0, lastTakeback)).some(({ hours }) => hours > 0)) wrong('a note was told before one was taken back');
  const forgotten = steps.filter((step) => step.do === FORGET && (calls.at(-1)?.end !== 'cut' || isGone(step)));
  if (calls.at(-1)?.end === 'cut') return [...stepOf, ...forgotten.map((step) => [step])]; // it may not have come to all of them
  // the app may leave alone a Kin that is not attached
  const isMissing = (step) => step.do !== FORGET && !skips(step) && isAttached(step.kinId) && !stepOf.has(step);
  for (const step of steps.filter(isMissing)) wrong(`it did not do ${JSON.stringify(step)}`);
  return [...stepOf, ...forgotten.map((step) => [step])];
}

const toldIn = (world) => JSON.parse(world.files.get(FILES.SCENE) ?? '{"told":{}}').told;

/** scene.json after a start, against what it was before and what was done with each note. */
function compareScene(before, after, { done, first, isCut }, wrong) {
  const placeOf = ({ kinId, key }) => `${kinId} ${key}`;
  const saved = isCut ? first.map(placeOf) : []; // one save says of all of them that they may be gone, before the first call
  const changed = new Map(done.map(([step, call]) => [placeOf(step), noteAfter(step, before[step.kinId]?.[step.key], call)]));
  for (const { id: kinId } of KINS) for (const key of KEYS) {
    const [old, note] = [before, after].map((told) => told[kinId]?.[key]);
    const place = placeOf({ kinId, key });
    const isUnsure = saved.includes(place) && note && JSON.stringify(note) === JSON.stringify({ ...old, sure: false });
    const isKept = isUnsure || JSON.stringify(note) === JSON.stringify(old);
    const what = changed.has(place) ? wrongNote(note, changed.get(place), isCut) : !isKept && `it was ${JSON.stringify(old)} and became ${JSON.stringify(note)}`;
    if (what) wrong(`${place} in scene.json: ${what}`);
  }
}

/** What holds in every start, whatever the rules want of it. */
function compareAlways(world, { calls, asks, end, t, first }, wrong) {
  const [ask] = asks;
  const isFirst = (call) => first.some((step) => sameNote(asCall(step), call));
  const early = calls.filter((call) => ask && call.startsAt < ask.at);
  if (!early.every(isFirst)) wrong('a note went before the question that should come after it');
  if (ask && calls.some((call) => isFirst(call) && !early.includes(call))) wrong('a note was taken back after the question that should not be there any more');
  const later = ask ? ask.at - t - CALLS_BEFORE * world.callMs : 0;
  if (later < 0 || later > (first.length ? LATER_MAX : 0)) wrong(`the question goes out ${later} ms later, with ${first.length} notes to take back`);
  if (world.t - t > WATCHDOG_MS) wrong(`a run of ${world.t - t} ms`);
  if (JSON.stringify([end, world.lines]).includes(PRIVATE)) wrong('private text in a log or in the end');
  const what = wrongBelief(world.drawers, toldIn(world), world.t);
  if (what) wrong(what);
}

/** Which steps the rules want in this start, and what of the outcomes happens in it. */
function planOf(world, { model, module: pretend, random, had }) {
  const { run, kin } = model;
  const told = toldIn(world);
  const stepsAt = (t) => stepsOf({ run, kin, wanted: pretend.wishes(), told, t });
  const steps = stepsAt(world.t);
  // whether a question goes out is the matter of rules.mjs: here the app says it
  const state = app.closeCutOff(app.readState(world.files.get(FILES.STATE) ?? null));
  const isDue = app.isDue(settingsIn(app, world.files), state, new Date(world.t));
  const name = nextOutcome({ random, had, steps, isDue: isDue && world.kins.some(({ id }) => id === kin) });
  const first = isDue ? stepsAt(world.t + world.callMs).filter((step) => isBeforeQuestion(step, kin)) : [];
  return { run, kin, first, stepsAt, isDue, name, outcome: OUTCOMES[name], isStillWanted: true };
}

/** Runs the app once: { calls, asks, end, steps }. The person may press a button right before the first note after the send. */
async function runWith(world, plan, { model, random, module: pretend }) {
  let openedAt = null; // a note may have ended while the Kin replied
  const onOpen = () => {
    openedAt = world.t;
    if (!plan.outcome.presses) return;
    press(world, model, random);
    plan.isStillWanted = model.run === 'running' && model.kin === plan.kin;
  };
  arrange(world, plan.outcome, { isDue: plan.isDue, onOpen });
  const given = []; // how many questions there were each time that the module was asked
  Object.assign(world, { lines: [], notes: [], asks: [], wantedNotes: () => { given.push(world.asks.length); return pretend.give(); } });
  const end = await world.start();
  const isDone = (step) => plan.first.some(({ kinId, key }) => kinId === step.kinId && key === step.key);
  // one that could not be taken back before the question, and ended while the Kin replied, is forgotten after it
  const steps = [...plan.first, ...plan.stepsAt(openedAt ?? world.t).filter((step) => step.do === FORGET || !isDone(step))];
  return { calls: callsOf(world.notes), asks: world.asks, end, steps, given };
}

/** One start with one outcome. */
async function startOnce(world, life, seed) {
  const { t } = world;
  const told = toldIn(world);
  const plan = planOf(world, life);
  const { name, outcome } = plan;
  const wrong = (what) => part.note(seed, `${iso(t)} ${name}, ${plan.run} with ${plan.kin}: ${what}`);
  const { calls, asks, end, steps, given } = await runWith(world, plan, life);
  const isAttached = (kinId) => world.kins.some(({ id }) => id === kinId);
  const isLeft = (step) => outcome.skipsAll || (outcome.skipsAfter && !plan.first.includes(step)) || outcome.skips?.(step);
  const skips = (step) => isLeft(step) || (step.do === TELL && !plan.isStillWanted);
  const isGone = ({ kinId, key }) => !toldIn(world)[kinId]?.[key];
  const done = compareCalls(calls, { steps, skips, isAttached, isGone }, wrong);
  const isCut = end === null || outcome.isUnsure;
  compareScene(told, toldIn(world), { done: done.filter(([step]) => !skips(step)), first: plan.first, isCut }, wrong);
  compareAlways(world, { calls, asks, end, t, first: plan.first }, wrong);
  if (String(given) !== (plan.run === 'running' ? '0' : '')) wrong(`the module was asked after so many questions: "${given}", right is once and before the first`);
  const refused = plan.run === 'running' ? life.module.refused() : [];
  for (const key of refused) if (!world.lines.some((line) => line.includes(key))) wrong(`the log does not name ${key}, that was refused`);
  totals.starts += 1;
  totals.tells += calls.filter(({ hours }) => hours > 0).length;
  totals.takebacks += calls.filter(({ hours }) => hours === 0).length;
  totals['of them before a question'] += asks.length ? plan.first.length : 0;
  totals['notes that ended'] += steps.filter((step) => step.do === FORGET).length;
  totals['steps for a Kin that is not attached'] += steps.filter(({ kinId }) => !isAttached(kinId)).length;
  if (name in happened) happened[name] += 1;
}

async function live(seed) {
  const random = chance(seed);
  const t = FIRST + random.below(300 * DAY) * QUARTER;
  const world = createWorld(app, { t });
  world.drawers = new Drawers(wayOf(seed));
  const life = { random, had: {}, model: new Model({ every: 60 }), module: new PretendModule(random) };
  life.model.play(t);
  world.save(life.model.files());
  let detachedFor = 0;
  for (let slot = t - (t % QUARTER) + QUARTER; slot < t + part.days * DAY * QUARTER; slot += QUARTER) {
    world.t = Math.max(world.t, slot - random.below(14 * MINUTE));
    if (random.is(0.1)) press(world, life.model, random);
    if (random.is(0.25)) life.module.change();
    if (detachedFor <= 0) detachedFor = random.is(0.01) ? random.below(DAY) : 0;
    detachedFor -= 1;
    if (detachedFor <= 0) world.kins = KINS;
    else if (world.kins === KINS) world.kins = [random.pick(KINS)];
    if (random.is(0.01)) continue; // Kindroid does not start the app
    world.t = Math.max(world.t, slot + random.below(START_DELAY_MS + 1));
    await startOnce(world, life, seed);
  }
  for (const [what, times] of Object.entries(life.module.done)) didOfModule[what] = (didOfModule[what] ?? 0) + times;
}

for (let seed = part.seed; seed < part.seed + part.worlds; seed += 1) {
  await live(seed).catch((error) => part.note(seed, `it threw ${error.stack}`));
}
const all = { ...happened, ...didOfModule };
part.finish({ worlds: part.worlds, ...totals, ...(part.worlds >= FULL_DAY && all) }, part.worlds >= FULL_DAY ? {} : all);
