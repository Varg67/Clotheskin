// The same days in this version and in an older one: every question, its time, the record, the outfits, the number of saves
// and the end of every start must be the same. The older one had one file for all choices: it gets the same ones in that.
// A difference is right only when it was made on purpose. Then `--explain` names the change, its differences are counted,
// and any other is still wrong:
//   files  one file for each kind of choice. In some worlds one of two phones is wrong then, and of two saved times the
//          latest that can be believed counts, instead of the one that was written last
//   lock   that, and the changes from the safety lock on: the lock, a 404 that blames no Kin, the Kin in an open send, and
//          the note of the last question in outfit.json. Tried from 31035ca, f6fde8c, 864a8a9 and 5f401f6: before all of
//          them, between them and after them
// A rule is given to the older version, which then makes the same start again, or what it explains is worked out from the
// rule. All the rest of the start must be the same: a change that comes along with an explained one is wrong.
//   node v2/tests/stress/regress.mjs --against <git revision> [--explain files|lock]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { START_DELAY_MS } from '../../src/core/kindroid.js';
import { FILES } from '../../src/core/saved.js';
import { EVERY, LOCKED_WAIT, LOG_LENGTH, MINUTE, Model, QUARTER, countedAt, isLockedAt, isLockedIn, quarterOf, usualWait, withCutOff } from './model.mjs';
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
const play = (model, random, t, isHeld) => model.play(t, isHeld);
const PRESSES = [play, play, (model) => model.pause(),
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
  /** `isHeld`: whether the record says that the lock holds. */
  function press(what, t, isHeld = false) {
    const before = { since: model.since, changed: model.changed };
    what(model, random, t + (random.is(0.5) ? wrongBy : 0), isHeld);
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

const SAME_ALONE = '{"same_outfit":"no"}'; // no answer when that was not asked, as with nothing saved
const WORN = ['a shirt', 'a robe'].map((upper) => ({ upper, lower: 'none', shoes: 'none', accessories: 'none' }));
const OUTFIT_REPLIES = [...WORN.flatMap((worn) => ['yes', 'no'].map((same) => JSON.stringify({ same_outfit: same, ...worn }))),
  SAME_ALONE, '{"same_outfit":"unknown","upper":"unknown"}', 'Clothes.', ''];
const outfitAnswer = (own, share) => (own.is(share) ? { fails: own.pick(FAILURES) }
  : { ms: own.below(40000), text: own.pick(OUTFIT_REPLIES), kill: own.is(0.02) ? own.pick(['before', 'after']) : undefined });

const told = ({ tries, end, asks, state, saves, outfit }) => JSON.stringify([tries, end, asks, state, saves, outfit]);
const withoutRetry = (start) => told({ ...start, state: { ...start.state, retrySlot: null } });

const without = (value, name) => value && Object.fromEntries(Object.entries(value).filter(([key]) => key !== name));

/** Whether an open send names the Kin that it asked: the chosen one, or the one from before when it is the same send. */
function namesItsKin({ now, found, settings }) {
  const { sending } = now.state;
  const isOld = found.sending?.at === sending?.at;
  return !sending || sending.kinId === (isOld ? found.sending?.kinId : settings.kinId);
}

/** How a question about the outfit went, from what the Kin or Kindroid did with it. Null when the run ended there. */
function wentAs({ kill, ms = 0, fails, text }, { timeoutMs, question }) {
  if (kill === 'before') return null;
  if (ms > timeoutMs) return 'failed';
  if (kill) return null;
  if (fails) return 'failed';
  return text.startsWith('{') && (text !== SAME_ALONE || question.includes('"same_outfit"')) ? 'read' : 'unreadable';
}

/** Whether outfit.json notes how the question went for the Kin that was asked now, and is as before for every other. */
function notesItsKin({ now, before, outfitAnswered }) {
  const { lastQuestion: noted = {} } = before;
  const after = now.outfit.file.lastQuestion ?? {};
  const [asked] = now.outfit.asks; // one question at the most
  const [kinId, , timeoutMs, question] = asked ?? [];
  const isAsBefore = (kin) => after[kin] === noted[kin];
  const others = Object.keys({ ...noted, ...after }).filter((kin) => kin !== kinId);
  if (!others.every(isAsBefore) || now.outfit.asks.length > 1) return false;
  const isNoted = !asked || after[kinId] === wentAs(outfitAnswered, { timeoutMs, question });
  return isNoted || (now.end === null && isAsBefore(kinId)); // a run that was ended may not have come to it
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
  if (!namesItsKin(start) || !notesItsKin(start)) return { plain: start, names: [] };
  const same = JSON.stringify(without(now.outfit.file, 'lastQuestion')) === JSON.stringify(without(then.outfit.file, 'lastQuestion'));
  const isNoted = JSON.stringify(now.outfit.file) !== JSON.stringify(then.outfit.file);
  const isOnlyNote = same && isNoted && now.outfit.saves === then.outfit.saves + 1;
  const names = [
    JSON.stringify(now.state.sending) !== JSON.stringify(then.state.sending) && 'an open send names its Kin',
    isNoted && 'outfit.json notes the last question', isOnlyNote && 'one more save, for that note alone',
  ].filter(Boolean);
  return { plain: { ...start, now: withoutAdded(now, isOnlyNote), then: withoutAdded(then, false) }, names };
}

// The rules of the safety lock, for `--explain lock`. Each is given to the older version, and then all the rest of the start
// must be the same: only the time of the next try is compared by its rule alone.

/** A record in which the send that was cut off is noted already, with an hour until the next try. */
function closedForAnHour({ sending: { slot, at }, ...found }) {
  const log = [{ slot, at, ms: null, result: 'interrupted' }, ...found.log].slice(0, LOG_LENGTH);
  const retrySlot = iso(Date.parse(slot) + LOCKED_WAIT * MINUTE);
  // the version is another one, so that the start saves the record as it does when it closes a send itself
  return { ...found, version: 'closed', sending: null, lastSlot: slot, failures: found.failures + 1, problem: 'failed', retrySlot, log };
}

/**
 * The older start with each rule for a start during the lock, one after the other, until it is the same as `now`. Adds the
 * names of those that change it.
 */
async function underTheLock({ now, then }, { found, files, names, olderStart }) {
  const steps = [['no second try while locked', { hasOneTry: true }]];
  if (found.sending) steps.unshift(['an hour after a try that was cut off', { hasOneTry: false }]);
  const record = found.sending ? { [FILES.STATE]: JSON.stringify(closedForAnHour(found)) } : {};
  let start = then;
  for (const [name, { hasOneTry }] of steps) {
    if (told(now) === told(start)) break;
    const next = await olderStart({ ...files, ...record }, hasOneTry);
    if (told(next) !== told(start)) names.push(name);
    start = next;
  }
  return start;
}

/** Whether only the time of the next try differs, and is an hour after the last one, as the lock wants it. */
function isTheHour({ now, then }) {
  const { lastSlot, retrySlot, sending } = now.state;
  const isAnHour = !sending && Date.parse(retrySlot) - Date.parse(lastSlot) === LOCKED_WAIT * MINUTE;
  return isAnHour && isLockedIn(now.state) && withoutRetry(now) === withoutRetry(then);
}

const BLAMED = 'The selected Kin is not attached to the app.';

/** The same start of the older version, told as this one tells it: a 404 blames no Kin, and has the wait of a usual failure. */
function withoutBlame({ end, state, ...start }) {
  const [last, ...earlier] = state.log;
  return {
    ...start, end: end?.message === BLAMED ? { ...end, message: 'The question failed.' } : end,
    state: {
      ...state, problem: 'failed', log: [{ ...last, result: 'failed' }, ...earlier],
      retrySlot: iso(Date.parse(state.lastSlot) + usualWait(state.failures) * MINUTE),
    },
  };
}
const NOT_FOUND = 404;

const totals = { starts: 0, questions: 0 };
const explained = {};

/** What goes wrong in the starts of a world, the same for both versions. `n` is the number of the start. */
function openTrouble(seed, share) {
  const trouble = {
    n: 0,
    outfitAnswered: null, // what became of the last question about the outfit
    failed: null, // the failure of the clock's own question or of the list of Kins, when that was the last call
    isNotFound: false, // Kindroid answered 404, for the list of Kins or for a question
  };
  const pickFailure = (own) => {
    const fails = own.pick(FAILURES);
    if (fails.status === NOT_FOUND) trouble.isNotFound = true;
    return fails;
  };
  const callOf = (call, path, nth) => {
    if (path === FILES.PLACE) return {}; // not in every version
    if (path === FILES.OUTFIT && call === 'write') return {}; // this version saves it more often, for its note
    const own = chanceOf(seed, trouble.n, call, CHOICES.includes(path) ? ONE_FILE : path, nth); // the three fail as the one did
    if (own.is(share)) return { fails: call === 'kins' ? pickFailure(own) : own.pick(FAILURES), lands: own.is(0.4) };
    return own.is(0.005) ? { kill: own.pick(['before', 'after']) } : {};
  };
  const answerOf = (nth) => {
    const own = chanceOf(seed, trouble.n, 'ask', nth);
    if (own.is(share)) return { fails: pickFailure(own), ms: own.below(10000) };
    return { ms: own.is(0.03) ? 90000 : own.below(60000), text: `reply ${trouble.n}`, kill: own.is(0.01) ? 'after' : undefined };
  };
  return Object.assign(trouble, {
    plan(call, path, nth) {
      const one = callOf(call, path, nth);
      trouble.failed = (call === 'kins' && one.fails) || null;
      return one;
    },
    onAsk(nth, question) {
      const about = isOutfit(question);
      const answer = about ? outfitAnswer(chanceOf(seed, trouble.n, 'outfit'), share) : answerOf(nth);
      if (about) trouble.outfitAnswered = answer;
      trouble.failed = (!about && answer.fails) || null;
      return answer;
    },
  });
}

/** One start of both versions, from the files of this one. Compared after the rules that `--explain` names are given to the older. */
async function startBoth({ now, then }, trouble, { choices, t, kins }) {
  const files = new Map(now.files);
  /** A start of the older version with some files changed. With `hasOneTry` a failure comes back in place of the second try. */
  const olderStart = (changed, hasOneTry = false) => {
    trouble.isNotFound = false;
    Object.assign(then, { t, kins, files: new Map(files), beforeWait: () => { if (hasOneTry && trouble.failed) throw trouble.failed; } });
    then.save(changed);
    return startOf(then);
  };
  const [found, before, settings, names] = [recordOf(now), outfitsOf(now), choices.settings(), []];
  Object.assign(now, { t, kins });
  const newer = await startOf(now);
  const { outfitAnswered } = trouble;
  let oneFile = choices.oneFile();
  let older = await olderStart(oneFile);
  const otherTimes = part.explain === 'nothing' ? null : choices.otherTimes(t);
  if (otherTimes && told(newer) !== told(older)) {
    oneFile = otherTimes;
    const again = await olderStart(oneFile);
    if (told(again) !== told(older)) names.push('the latest time counts, not the last one written');
    older = again;
  }
  if (part.explain === 'lock' && isLockedAt(t, withCutOff(found), settings)) {
    older = await underTheLock({ now: newer, then: older }, { found, files: oneFile, names, olderStart });
  }
  return { now: newer, then: older, found, before, settings, t, names, outfitAnswered, isNotFound: trouble.isNotFound };
}

/**
 * Three days of this version. The older one makes every start too, from the same files and in the same trouble: so one
 * difference does not hide the next.
 */
async function live(apps, seed) {
  const random = chance(seed);
  const from = FIRST + random.below(100 * 96) * QUARTER;
  const trouble = openTrouble(seed, random.next() * 0.25);
  const { plan, onAsk } = trouble;
  const [now, then] = apps.map((app) => Object.assign(createWorld(app, { t: from, withOutfit: true }), { plan, onAsk }));
  const choices = openChoices(random, from);
  for (let n = 0; n < QUARTERS; n += 1) {
    const slot = from + (n + 1) * QUARTER;
    trouble.n = n;
    if (random.is(0.12)) {
      const at = slot - 1 - random.below(QUARTER - START_DELAY_MS);
      choices.press(random.pick(PRESSES), at, isLockedAt(at, withCutOff(recordOf(now)), choices.settings()));
    }
    now.save(choices.files());
    if (random.is(0.02)) now.files.set(FILES.STATE, DAMAGED);
    const t = quarterOf(slot) + random.below(START_DELAY_MS + 1);
    const kins = random.is(0.02) ? [KINS[1]] : KINS;
    if (random.is(0.03)) continue;
    compare(await startBoth({ now, then }, trouble, { choices, t, kins }), seed);
  }
}

/** Which rules make this start differ, or null. With `isBlamed` the older version blamed the Kin for a 404. */
function explanationOf({ now, then }, isBlamed) {
  const names = isBlamed ? ['a 404 blames no Kin'] : [];
  const older = isBlamed ? withoutBlame(then) : then;
  if (told(now) === told(older)) return names;
  return part.explain === 'lock' && isTheHour({ now, then: older }) ? [...names, 'an hour while locked'] : null;
}

function compare(start, seed) {
  const { now, then, t, names, isNotFound } = start;
  totals.starts += 1;
  totals.questions += now.asks.length;
  const isLock = part.explain === 'lock';
  const { plain, names: added } = isLock ? addedOf(start) : { plain: start, names: [] };
  const isSame = told(plain.now) === told(plain.then);
  const rules = isSame ? [] : explanationOf(plain, isNotFound && isLock && then.state.problem === 'no_kin');
  if (rules) for (const name of [...names, ...added, ...rules]) explained[name] = (explained[name] ?? 0) + 1;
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
