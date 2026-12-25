// Everything goes wrong for the notes at once: calls fail, hang or are cut off, files are damaged or lost, buttons are pressed at
// any moment, and Kins are detached. Only what must always hold is checked. Then all is well, and within an hour the chosen Kin must
// know exactly what the module wants, and no other Kin anything. Of what a module that fails wants nobody knows: there an old note
// stays until it ends. With `--clock wrong` the clock of the app jumps too, and two things may be wrong for it:
//   an old note that ended by that clock stays with the Kin until its real end (docs/decisoes.md)
//   a note that ended before the end that was written is missing until then, while that end is believed: up to the hours that are
//   wanted now and an hour more (communication.md)
import { START_DELAY_MS } from '../../src/core/kindroid.js';
import { FILES } from '../../src/core/saved.js';
import { CALL_MAX_MS, WATCHDOG_MS } from '../../run/limits.js';
import { Drawers, wayOf } from './drawers.mjs';
import { MINUTE, Model, QUARTER } from './model.mjs';
import { END_BELIEVED, END_LATER, HOUR, LONGEST_WAIT, isBelieved, wishesIn, wrongBelief } from './notes-model.mjs';
import { PretendModule } from './notes-module.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { KINS, PRIVATE, createWorld, failure, loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 300, clock: ['right', 'wrong'] });
const app = await loadApp(part.app);
const DAY = 24 * HOUR;
const FIRST = Date.parse('2026-05-01T00:00:00Z');
const BAD_QUARTERS = 2 * 96;
const GOOD_QUARTERS = 96;
const BACK_MAX = LONGEST_WAIT * MINUTE; // from the first quarter hour in which all is well
const DAMAGED = [
  '', '{', 'null', '[]', '{}', '{"v":1,"told":', '{"v":2,"told":{}}', '{"v":1,"told":{"k1":{"clotheskin.sleep":{}}}}', '{"v":1,"told":[]}',
];
const STATUSES = [400, 401, 403, 404, 429, 500, 502, 503];
const FAILURES = [{ offline: true }, { timedOut: true }, {}, ...STATUSES.map((status) => ({ status }))].map(failure);
const JUMPS = [0, 0, 20 * MINUTE, HOUR, -HOUR, 3 * DAY, -3 * DAY, 400 * DAY];
const CUTS = ['before', 'after'];

const totals = {
  starts: 0, tells: 0, takebacks: 0, 'cut off': 0, 'notes that failed': 0, 'scene.json damaged': 0, 'scene.json lost': 0, 'buttons during a start': 0, 'notes there in time': 0,
};
const OF_THE_CLOCK = { stays: 'old notes that ended by the wrong clock alone', missing: 'times that a note had ended while its end was believed' };
const byClock = { [OF_THE_CLOCK.stays]: 0, [OF_THE_CLOCK.missing]: 0 };
/** The worlds in which such an end was more than an hour too late: that should stay rare. */
const longBelieved = new Set();
/** The calls of a note that are counted. */
const KINDS = { tells: ({ hours }) => hours > 0, takebacks: ({ hours }) => hours === 0, 'notes that failed': ({ end }) => end === 'failed' };
let slowest = 0;
let longestMs = 0;

const sceneOf = (world) => world.files.get(FILES.SCENE) ?? null;
/** What scene.json holds, or null when it is damaged. */
function toldIn(world) {
  try { return app.readScene(sceneOf(world)).told; } catch { return null; }
}

function press(world, { model, random }) {
  const what = random.pick(['play', 'play', 'play', 'pause', 'stop', 'choose']);
  const now = world.t - world.skew;
  if (what === 'choose') model.choose(random.pick(KINS).id, now);
  else model[what](now);
  world.save(model.files());
}

/** Calls that fail in a `share` of the cases, hang, or end the run. A note is only told when the buttons say so right then. */
function makeTrouble(world, life, share) {
  const { random, model, wrong } = life;
  world.plan = (call) => {
    if (call === 'tell' && model.run !== 'running') wrong(`a note was told while ${model.run}`);
    if (random.is(share)) return { fails: random.pick(FAILURES), lands: random.is(0.5), ms: random.below(CALL_MAX_MS) };
    return random.is(0.02) ? { kill: random.pick(CUTS) } : { ms: random.below(900) };
  };
  world.onAsk = () => ({ ms: random.is(0.1) ? 70000 : random.below(30000) });
  world.during = () => {
    if (!random.is(0.2)) return;
    press(world, life);
    totals['buttons during a start'] += 1;
  };
}

/** Facts that the app cannot know of any more. */
function excuse(world, { excused }, isUnknown) {
  for (const fact of world.drawers.facts.values()) if (isUnknown(fact)) excused.add(fact);
}

/**
 * Damages or loses scene.json. The documents know what that costs: a lost file leaves the notes until they end, and a damaged one
 * those of a Kin that is not chosen when it starts over. `life.excused` holds these facts.
 */
function breakScene(world, life) {
  const { random } = life;
  if (sceneOf(world) === null || !random.is(0.03)) return;
  const isLost = random.is(0.3);
  if (isLost) {
    world.files.delete(FILES.SCENE);
    excuse(world, life, () => true);
  } else world.files.set(FILES.SCENE, random.pick(DAMAGED));
  totals[isLost ? 'scene.json lost' : 'scene.json damaged'] += 1;
}

/** What the Kins know, without what the app cannot know of. */
const knownOf = (world, { excused }) => ({
  isKept: world.drawers.isKept, at: (t) => world.drawers.at(t).filter((fact) => !excused.has(fact)),
});

/** An old note that this start forgot, since it was over by the clock of the app, that was wrong once. */
function excuseEnded(world, life, before) {
  const told = toldIn(world);
  if (part.clock === 'right' || !before || !told) return;
  const isForgotten = ({ kinId, key }) => !told[kinId]?.[key] && Date.parse(before[kinId]?.[key]?.until) <= world.t;
  const old = world.drawers.at(world.t - world.skew).filter(isForgotten);
  excuse(world, life, (fact) => old.includes(fact));
  byClock[OF_THE_CLOCK.stays] += old.length;
}

async function start(world, life) {
  const { wrong } = life;
  const { t } = world;
  const before = toldIn(world);
  const wasDamaged = before === null;
  Object.assign(world, { notes: [], asks: [], writes: [], wantedNotes: () => life.module.give() });
  const { kin } = life.model;
  const end = await world.start();
  if (wasDamaged) excuse(world, life, (fact) => fact.kinId !== kin);
  excuseEnded(world, life, before);
  if (world.notes.some(({ hours, kinId }) => hours > 0 && kinId !== kin)) wrong('a note was told to another Kin');
  if (world.t - t > WATCHDOG_MS) wrong(`a run of ${world.t - t} ms`);
  if (JSON.stringify([end, world.lines.splice(0)]).includes(PRIVATE)) wrong('private text in a log or in the end');
  if (!wasDamaged && toldIn(world) === null) wrong(`the app wrote a damaged scene.json: ${sceneOf(world)}`);
  const told = toldIn(world);
  const what = part.clock === 'right' && told && wrongBelief(knownOf(world, life), told, world.t);
  if (what) wrong(what);
  longestMs = Math.max(longestMs, world.t - t);
  totals.starts += 1;
  totals['cut off'] += end === null;
  for (const [name, isOne] of Object.entries(KINDS)) totals[name] += world.notes.filter(isOne).length;
}

async function liveBadly(world, life) {
  const { random } = life;
  let now = world.t; // the right time
  for (let n = 0; n < BAD_QUARTERS; n += 1) {
    now += QUARTER;
    if (part.clock === 'wrong' && random.is(0.03)) world.skew = random.pick(JUMPS);
    world.t = now + world.skew + random.below(START_DELAY_MS + 1);
    if (random.is(0.1)) press(world, life);
    if (random.is(0.2)) life.module.change();
    breakScene(world, life);
    if (random.is(0.03)) world.kins = random.pick([KINS, KINS, [KINS[0]], [KINS[1]]]);
    if (random.is(0.05)) continue; // Kindroid does not start the app
    await start(world, life);
  }
  return now + QUARTER;
}

const placeOf = ({ kinId, key, text }) => `${kinId} ${key} ${text}`;

/**
 * What the Kins should know at a moment of the good times: the good notes, and of a key that nobody knows about what the chosen
 * Kin knew when they began.
 */
function openRight(world, { model, module: pretend, excused }) {
  const isRunning = model.run === 'running';
  const { good, unknown } = isRunning ? wishesIn(pretend.isBroken ? null : pretend.wanted) : { good: {}, unknown: [] };
  const left = [...world.drawers.facts.values()].filter((fact) => fact.kinId === model.kin && unknown.includes(fact.key));
  const wanted = Object.entries(good).map(([key, { text, hours }]) => ({ kinId: model.kin, key, text, hours }));
  /** By how many ms the end that the app believes is too late, for a note that was there and has ended, or null. */
  const lateOf = (note, t) => {
    const [fact, written] = [world.drawers.facts.get(`${note.kinId} ${note.key}`), toldIn(world)?.[note.kinId]?.[note.key]];
    const isMissing = written?.sure && fact?.text === note.text && fact.until <= t && isBelieved(written, note, t);
    return part.clock === 'wrong' && isMissing ? Date.parse(written.until) - fact.until : null;
  };
  return {
    wanted,
    /** The right ones at `t`, and those among the wanted that are missing for the clock alone. */
    at(t) {
      const missing = wanted.filter((note) => lateOf(note, t) !== null);
      const [there, old] = [wanted.filter((note) => !missing.includes(note)), left.filter((fact) => fact.until > t && !excused.has(fact))];
      return { late: missing.map((note) => lateOf(note, t)), right: [...there, ...old].map(placeOf).sort().join() };
    },
  };
}

/** Nothing fails any more, and the module wants what it wanted last. */
async function liveWell(world, life, from) {
  const { random, model, wrong } = life;
  Object.assign(world, { kins: KINS, skew: 0, t: from, plan: () => ({}), onAsk: () => ({}), during: () => {} });
  if (random.is(0.25)) model.stop();
  else model.play(from);
  world.save(model.files());
  const should = openRight(world, life);
  let isThere = false;
  for (let n = 0; n < GOOD_QUARTERS; n += 1) {
    const slot = from + n * QUARTER;
    const startedAt = slot + random.below(START_DELAY_MS + 1);
    world.t = startedAt;
    await start(world, life);
    const known = knownOf(world, life).at(startedAt).map(placeOf).sort().join();
    const { right, late } = should.at(startedAt);
    byClock[OF_THE_CLOCK.missing] += late.length;
    if (late.some((ms) => ms > END_BELIEVED + END_LATER)) longBelieved.add(life.seed);
    if (known === right && !isThere) slowest = Math.max(slowest, (slot - from) / MINUTE);
    isThere ||= known === right;
    if (slot - from >= BACK_MAX && known !== right) {
      const when = `${iso(world.t)}, ${(slot - from) / MINUTE} minutes after all was well`;
      wrong(`${when}, the Kins know "${known}", right is "${right}", and scene.json holds ${sceneOf(world)}`);
      return;
    }
  }
  totals['notes there in time'] += should.wanted.length;
}

async function live(seed) {
  const random = chance(seed);
  const t = FIRST + random.below(200 * 96) * QUARTER;
  const world = createWorld(app, { t });
  world.drawers = new Drawers({ ...wayOf(seed), isKept: true }); // what a Kin forgets when it is detached, nobody tells the app
  const life = { seed, random, model: new Model({ every: 60 }), module: new PretendModule(random), excused: new Set() };
  life.wrong = (what) => part.note(seed, what);
  life.model.play(t);
  world.save(life.model.files());
  makeTrouble(world, life, random.next() * 0.3);
  await liveWell(world, life, await liveBadly(world, life));
}

for (let seed = part.seed; seed < part.seed + part.worlds; seed += 1) {
  await live(seed).catch((error) => part.note(seed, `it threw ${error.stack}`));
}
part.finish({ worlds: part.worlds, ...totals }, {
  ...(part.clock === 'wrong' && { ...byClock, 'worlds in which that end was more than an hour too late': longBelieved.size }),
  'minutes until the Kin knew what it should': slowest, 'ms in the longest run': longestMs,
});
