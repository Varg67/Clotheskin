// The same days in this version and in an older one: every question, its time, the record, the outfits, the number of saves
// and the end of every start must be the same. The older one had one file for all choices: it gets the same ones in that.
// A difference is right only when it was made on purpose. Then `--explain` names the change, its differences are counted,
// and any other is still wrong:
//   files  one file for each kind of choice. In some worlds one of two phones is wrong then, and of two saved times the
//          latest that can be believed counts, instead of the one that was written last
//   lock   that, and the changes from the safety lock on: the lock, a 404 that blames no Kin, the Kin in an open send, and
//          the note of the last question in outfit.json
//   node v2/tests/stress/regress.mjs --against <git revision> [--explain files|lock]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { START_DELAY_MS } from '../../src/core/kindroid.js';
import { FILES } from '../../src/core/saved.js';
import { EVERY, LOCKED_WAIT, MINUTE, Model, QUARTER, countedAt, isLockedAt, isLockedIn, quarterOf, withCutOff } from './model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { KINS, createWorld, failure, loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 250, against: '', explain: ['nothing', 'files', 'lock'] });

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

const CHOICES = [FILES.RUN, FILES.INTERVAL, FILES.CHOSEN_KIN];
const ONE_FILE = 'settings.json'; // the choices in the older version
const PHONE_WRONG_BY = [-6 * 60, -40, -10, 10, 40, 6 * 60].map((minutes) => minutes * MINUTE);

const isoOrNull = (time) => (time === null ? null : iso(time));

/** The choices of a person with two phones, of which one may be wrong, for both versions. */
function openChoices(random, from) {
  const model = new Model();
  const last = { since: null, changed: null }; // as the older version has them: the one that was written last
  const wrongBy = part.explain !== 'nothing' && random.is(0.3) ? random.pick(PHONE_WRONG_BY) : 0;
  function press(what, t) {
    const before = { since: model.since, changed: model.changed };
    what(model, random, t + (random.is(0.5) ? wrongBy : 0));
    for (const [name, times] of Object.entries(before)) last[name] = model[name].find((time, i) => time !== times[i]) ?? last[name];
  }
  press(PRESSES[0], from);
  const inOne = ({ since, changed }) => {
    const { kin: kinId, run, every: intervalMin } = model;
    return { [ONE_FILE]: JSON.stringify({ v: 1, kinId, run, intervalMin, since: isoOrNull(since), changedAt: isoOrNull(changed) }) };
  };
  return {
    press,
    files: () => model.files(),
    settings: () => ({ kinId: model.kin, since: model.since.map(isoOrNull) }),
    oneFile: () => inOne(last),
    /** The older file with the times that count at `t` by the rule of this version, or null when those are the last ones. */
    otherTimes(t) {
      const countedOf = (times) => countedAt(t, times.map(isoOrNull));
      const isSame = ['since', 'changed'].every((name) => countedOf(model[name]) === countedOf([last[name]]));
      return isSame ? null : inOne({ since: countedOf(model.since), changed: countedOf(model.changed) });
    },
  };
}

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

const isOutfit = (question) => question.includes('What are you wearing');

/** What a version noted in outfit.json, or nothing. */
const outfitsOf = ({ files }) => JSON.parse(files.get(FILES.OUTFIT) ?? '{"v":1,"outfits":{}}');

/** One start of a version: what it told, asked and saved. */
async function startOf(world) {
  const [before, saves] = [world.asks.length, world.writes.length];
  const end = await world.start();
  const all = world.asks.slice(before);
  const ofTheClock = all.filter(({ question }) => !isOutfit(question));
  const asks = ofTheClock.map(({ kinId, at, timeoutMs }) => [kinId, iso(at), timeoutMs]);
  const aboutOutfit = all.filter(({ question }) => isOutfit(question))
    .map(({ kinId, at, timeoutMs, question }) => [kinId, iso(at), timeoutMs, question]);
  const state = { ...recordOf(world), version: null };
  const saved = world.writes.slice(saves).map(({ path }) => path);
  const outfit = { asks: aboutOutfit, saves: saved.filter((path) => path === FILES.OUTFIT).length, file: outfitsOf(world) };
  return { tries: Math.max(world.tries, asks.length), end, asks, state, saves: saved.filter((path) => path !== FILES.OUTFIT), outfit };
}

const WORN = ['a shirt', 'a robe'].map((upper) => ({ upper, lower: 'none', shoes: 'none', accessories: 'none' }));
const OUTFIT_REPLIES = [...WORN.flatMap((worn) => ['yes', 'no'].map((same) => JSON.stringify({ same_outfit: same, ...worn }))),
  '{"same_outfit":"no"}', '{"same_outfit":"unknown","upper":"unknown"}', 'Clothes.', ''];
const outfitAnswer = (own, share) => (own.is(share) ? { fails: own.pick(FAILURES) }
  : { ms: own.below(40000), text: own.pick(OUTFIT_REPLIES), kill: own.is(0.02) ? own.pick(['before', 'after']) : undefined });

const told = ({ end, asks, state, saves, outfit }) => JSON.stringify([end, asks, state, saves, outfit]);
const withoutRetry = (start) => told({ ...start, state: { ...start.state, retrySlot: null } });

const without = (value, name) => value && Object.fromEntries(Object.entries(value).filter(([key]) => key !== name));

/** Whether an open send names the Kin that it asked: the chosen one, or the one from before when it is the same send. */
function namesItsKin({ now, found, settings }) {
  const { sending } = now.state;
  const isOld = found.sending?.at === sending?.at;
  return !sending || sending.kinId === (isOld ? found.sending?.kinId : settings.kinId);
}

/** Whether outfit.json notes the last question of the Kin that was asked now, and of no other. */
function notesOnlyItsKin({ now, noted }) {
  const [before, after] = [noted, now.outfit.file.lastQuestion ?? {}];
  const changed = Object.keys(after).filter((kin) => after[kin] !== before[kin]);
  return changed.every((kin) => now.outfit.asks.some(([asked]) => asked === kin));
}

/** A start without the two fields that this version adds: the Kin of the open send, and the note in outfit.json. */
function withoutAdded({ state, outfit, ...start }, isOnlyNote) {
  const file = without(outfit.file, 'lastQuestion');
  const saves = outfit.saves - Number(isOnlyNote);
  return { ...start, state: { ...state, sending: without(state.sending, 'kinId') }, outfit: { ...outfit, saves, file } };
}

/** The same start as if this version had not added its two fields, and which of them it had. */
function addedOf(start) {
  const { now, then } = start;
  if (!namesItsKin(start) || !notesOnlyItsKin(start)) return { plain: start, names: [] };
  const same = JSON.stringify(without(now.outfit.file, 'lastQuestion')) === JSON.stringify(without(then.outfit.file, 'lastQuestion'));
  const isNoted = JSON.stringify(now.outfit.file) !== JSON.stringify(then.outfit.file);
  const isOnlyNote = same && isNoted && now.outfit.saves === then.outfit.saves + 1;
  const names = [
    JSON.stringify(now.state.sending) !== JSON.stringify(then.state.sending) && 'an open send names its Kin',
    isNoted && 'outfit.json notes the last question', isOnlyNote && 'one more save, for that note alone',
  ].filter(Boolean);
  return { plain: { ...start, now: withoutAdded(now, isOnlyNote), then: withoutAdded(then, false) }, names };
}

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
const EXPLAINS = { nothing: () => null, files: () => null, lock: ruleOfTheLock };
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
  const [now, then] = apps.map((app) => createWorld(app, { t: from, withOutfit: true }));
  const both = [now, then];
  const choices = openChoices(random, from);
  let n = 0;
  let isNotFound = false; // Kindroid answered 404, for the list of Kins or for a question
  const pickFailure = (own) => {
    const fails = own.pick(FAILURES);
    if (fails.status === NOT_FOUND) isNotFound = true;
    return fails;
  };
  const plan = (call, path, nth) => {
    if (path === FILES.PLACE) return {}; // not in every version
    if (path === FILES.OUTFIT && call === 'write') return {}; // this version saves it more often, for its note
    const own = chanceOf(seed, n, call, CHOICES.includes(path) ? ONE_FILE : path, nth); // the three fail as the one did
    if (own.is(share)) return { fails: call === 'kins' ? pickFailure(own) : own.pick(FAILURES), lands: own.is(0.4) };
    return own.is(0.005) ? { kill: own.pick(['before', 'after']) } : {};
  };
  const onAsk = (nth, question) => {
    if (isOutfit(question)) return outfitAnswer(chanceOf(seed, n, 'outfit'), share);
    const own = chanceOf(seed, n, 'ask', nth);
    if (own.is(share)) return { fails: pickFailure(own), ms: own.below(10000) };
    return { ms: own.is(0.03) ? 90000 : own.below(60000), text: `reply ${n}`, kill: own.is(0.01) ? 'after' : undefined };
  };
  both.forEach((world) => Object.assign(world, { plan, onAsk }));
  for (n = 0; n < QUARTERS; n += 1) {
    const slot = from + (n + 1) * QUARTER;
    if (random.is(0.12)) choices.press(random.pick(PRESSES), slot - 1 - random.below(QUARTER - START_DELAY_MS));
    now.save(choices.files());
    if (random.is(0.02)) now.files.set(FILES.STATE, DAMAGED);
    const t = quarterOf(slot) + random.below(START_DELAY_MS + 1);
    const kins = random.is(0.02) ? [KINS[1]] : KINS;
    if (random.is(0.03)) continue;
    const found = recordOf(now);
    const noted = outfitsOf(now).lastQuestion ?? {};
    const files = new Map(now.files);
    const olderStart = (choice) => {
      Object.assign(then, { t, kins, files: new Map(files) });
      then.save(choice);
      return startOf(then);
    };
    isNotFound = false;
    Object.assign(now, { t, kins });
    const start = { found, noted, settings: choices.settings(), t, now: await startOf(now), then: await olderStart(choices.oneFile()) };
    const otherTimes = part.explain === 'nothing' ? null : choices.otherTimes(t);
    const names = []; // of what differs by a rule
    if (otherTimes && told(start.now) !== told(start.then)) {
      const older = await olderStart(otherTimes);
      if (told(older) !== told(start.then)) names.push('the latest time counts, not the last one written');
      start.then = older;
    }
    compare({ ...start, isNotFound }, names, seed);
  }
}

/** Which rule makes this start differ, or null. With `isBlamed` the older version blamed the Kin for a 404. */
function explanationOf(start, isBlamed) {
  if (!isBlamed) return EXPLAINS[part.explain](start);
  const then = withoutBlame(start.then);
  return told(start.now) === told(then) ? 'a 404 blames no Kin' : EXPLAINS[part.explain]({ ...start, then });
}

function compare(start, names, seed) {
  const { now, then, t, isNotFound } = start;
  totals.starts += 1;
  totals.questions += now.asks.length;
  const isLock = part.explain === 'lock';
  const { plain, names: added } = isLock ? addedOf(start) : { plain: start, names: [] };
  const isSame = told(plain.now) === told(plain.then);
  const rule = isSame ? null : explanationOf(plain, isNotFound && isLock && then.state.problem === 'no_kin');
  if (isSame || rule) for (const name of [...names, ...added, rule].filter(Boolean)) explained[name] = (explained[name] ?? 0) + 1;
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
