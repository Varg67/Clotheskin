// The same days in this version and in an older one: every send, its time, the record and the end of every start must be
// the same. A difference is right only when the clock was changed on purpose: `--explain` names that change, and then its
// differences are counted, while any other is still wrong.
//   node v2/tests/stress/regress.mjs --against <git revision> [--explain lock]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { START_DELAY_MS } from '../../src/core/kindroid.js';
import { FILES } from '../../src/core/saved.js';
import { EVERY, LOCKED_WAIT, MINUTE, Model, QUARTER, isLockedAt, isLockedIn, quarterOf, withCutOff } from './model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { KINS, createWorld, failure, loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 250, against: '', explain: ['nothing', 'lock'] });

/** The app as it was at a git revision, in a folder of its own. */
function checkOut(revision) {
  const folder = mkdtempSync(join(tmpdir(), 'clotheskin-stress-'));
  const archive = execFileSync('git', ['archive', revision, 'v2'], { cwd: join(APP, '..'), maxBuffer: 1e8 });
  execFileSync('tar', ['-x', '-C', folder], { input: archive });
  return folder;
}

const FIRST = Date.parse('2026-06-01T00:00:00Z');
const QUARTERS = 3 * 96;
const FAILURES = [{ offline: true }, { timedOut: true }, ...[403, 404, 429, 500, 502, 504].map((status) => ({ status }))].map(failure);
const PRESSES = [(model, random, t) => model.play(t), (model, random, t) => model.play(t), (model) => model.pause(),
  (model) => model.stop(),
  (model, random, t) => model.slide(random.pick(EVERY), t), (model, random, t) => model.choose(random.pick(['k1', 'k2']), t)];

/** Chance that belongs to one call, so that a version that makes other calls beside it still meets the same trouble. */
function chanceOf(...names) {
  let hash = 2166136261;
  for (const char of names.join('|')) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return chance(hash);
}

const DAMAGED = '{';
const NO_RECORD = { failures: 0, log: [] };

/** The record in a world. A damaged one tells nothing, like one that is not there. */
function recordOf({ files }) {
  const text = files.get(FILES.STATE) ?? DAMAGED;
  return text === DAMAGED ? NO_RECORD : JSON.parse(text);
}

/** One start of a version: what it told, asked and saved. */
async function startOf(world) {
  const before = world.asks.length;
  const end = await world.start();
  const asks = world.asks.slice(before).map(({ kinId, at, timeoutMs }) => [kinId, iso(at), timeoutMs]);
  const state = { ...recordOf(world), version: null };
  return { tries: Math.max(world.tries, asks.length), end, asks, state };
}

const told = ({ end, asks, state }) => JSON.stringify([end, asks, state]);
const withoutRetry = (start) => told({ ...start, state: { ...start.state, retrySlot: null } });

/** The safety lock, for `--explain lock`: which of its rules makes this start differ from the older version, or null. */
function ruleOfTheLock({ now, then, found, settings, t }) {
  const wasLocked = isLockedAt(t, withCutOff(found), settings);
  if (wasLocked && then.tries > 1 && now.tries === 1) return 'no second try while locked';
  const { lastSlot, retrySlot, sending } = now.state;
  const isAnHour = !sending && Date.parse(retrySlot) - Date.parse(lastSlot) === LOCKED_WAIT * MINUTE;
  if (!isAnHour || !isLockedIn(now.state)) return null;
  if (wasLocked && found.sending && now.tries === 0) return 'an hour after a try that was cut off';
  return withoutRetry(now) === withoutRetry(then) ? 'an hour while locked' : null;
}

const BLAMED = 'The selected Kin is not attached to the app.';

/** The same start of the older version, told as this one tells it: a 404 blames no Kin. */
function withoutBlame({ end, state, ...start }) {
  const [last, ...earlier] = state.log;
  return {
    ...start, end: end?.message === BLAMED ? { ...end, message: 'The question failed.' } : end,
    state: { ...state, problem: 'failed', log: [{ ...last, result: 'failed' }, ...earlier] },
  };
}
const EXPLAINS = { nothing: () => null, lock: ruleOfTheLock };
const NOT_FOUND = 404;

const totals = { starts: 0, questions: 0 };
const explained = {};

/**
 * Three days of this version. The older one makes every start too, from the same files and in the same trouble: so one
 * difference does not hide the next.
 */
async function live(apps, seed) {
  const random = chance(seed);
  const from = FIRST + random.below(100 * 96) * QUARTER;
  const share = random.next() * 0.25;
  const [now, then] = apps.map((app) => createWorld(app, { t: from }));
  const both = [now, then];
  const model = new Model();
  model.play(from);
  let n = 0;
  let isNotFound = false; // Kindroid answered 404, for the list of Kins or for a question
  const pickFailure = (own) => {
    const fails = own.pick(FAILURES);
    if (fails.status === NOT_FOUND) isNotFound = true;
    return fails;
  };
  const plan = (call, path, nth) => {
    if (path === FILES.PLACE) return {}; // not in every version
    const own = chanceOf(seed, n, call, path, nth);
    if (own.is(share)) return { fails: call === 'kins' ? pickFailure(own) : own.pick(FAILURES), lands: own.is(0.4) };
    return own.is(0.005) ? { kill: own.pick(['before', 'after']) } : {};
  };
  const onAsk = (nth) => {
    const own = chanceOf(seed, n, 'ask', nth);
    if (own.is(share)) return { fails: pickFailure(own), ms: own.below(10000) };
    return { ms: own.is(0.03) ? 90000 : own.below(60000), text: `reply ${n}`, kill: own.is(0.01) ? 'after' : undefined };
  };
  both.forEach((world) => Object.assign(world, { plan, onAsk }));
  for (n = 0; n < QUARTERS; n += 1) {
    const slot = from + (n + 1) * QUARTER;
    if (random.is(0.12)) random.pick(PRESSES)(model, random, slot - 1 - random.below(QUARTER - START_DELAY_MS));
    now.save(model.file());
    if (random.is(0.02)) now.files.set(FILES.STATE, DAMAGED);
    const t = quarterOf(slot) + random.below(START_DELAY_MS + 1);
    const kins = random.is(0.02) ? [KINS[1]] : KINS;
    if (random.is(0.03)) continue;
    const found = recordOf(now);
    then.files = new Map(now.files);
    both.forEach((world) => Object.assign(world, { t, kins }));
    isNotFound = false;
    compare({ now: await startOf(now), then: await startOf(then), found, settings: JSON.parse(model.file()), t, isNotFound }, seed);
  }
}

/** Which rule makes this start differ, or null. With `isBlamed` the older version blamed the Kin for a 404. */
function explanationOf(start, isBlamed) {
  if (!isBlamed) return EXPLAINS[part.explain](start);
  const then = withoutBlame(start.then);
  return told(start.now) === told(then) ? 'a 404 blames no Kin' : EXPLAINS[part.explain]({ ...start, then });
}

function compare(start, seed) {
  const { now, then, t, isNotFound } = start;
  totals.starts += 1;
  totals.questions += now.asks.length;
  if (told(now) === told(then)) return;
  const rule = explanationOf(start, isNotFound && part.explain === 'lock' && then.state.problem === 'no_kin');
  if (rule) explained[rule] = (explained[rule] ?? 0) + 1;
  else part.note(seed, `${iso(t)} is not the same\n    now  ${told(now).slice(0, 400)}\n    then ${told(then).slice(0, 400)}`);
}

const folder = checkOut(part.against);
try {
  const apps = [await loadApp(part.app), await loadApp(join(folder, 'v2'))];
  for (let seed = part.seed; seed < part.seed + part.worlds; seed += 1) await live(apps, seed);
  const isExplained = part.explain !== 'nothing';
  const differences = Object.values(explained).reduce((sum, times) => sum + times, 0);
  part.finish({ worlds: part.worlds, ...totals, ...(isExplained && { [`differences that the ${part.explain} explains`]: differences }) }, explained);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
