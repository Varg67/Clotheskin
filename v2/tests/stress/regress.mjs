// The same days in this version and in an older one: every question, its time, the record, the outfits, the number of saves
// and the end of every start must be the same. The older one had one file for all choices: it gets the same ones in that.
// A difference is right only when it was made on purpose. Then `--explain` names the change, its differences are counted,
// and any other is still wrong:
// All of them explain that each send in the log names its Kin, which no version before the fixes of 29 December 2026 does, and that
// the question about the outfit asks for the full name of every item, which none before 31 December 2026 does.
//   notes  scene.json is read beside the files of the start, and no longer after the question of the clock: so the question
//          about the outfit goes out sooner, by that reading
//   files  that, and one file for each kind of choice. In some worlds one of two phones is wrong then, and of two saved times the
//          latest that can be believed counts, instead of the one that was written last
//   lock   that, and the changes from the safety lock on: the lock, a 404 that blames no Kin, the Kin in an open send, and
//          the note of the last question in outfit.json. Tried from 31035ca, f6fde8c, 864a8a9 and 5f401f6: before all of
//          them, between them and after them
//   sleep  the Kin is asked whether it sleeps too, says no or nothing clear, and that is saved. It never sleeps, so all else is the
//          same: the sends, the questions about the outfit, the notes, place.json and the log. In the question of the clock only the
//          words about the sleep are new. sleep.json comes late, fails or is damaged: a start waits for it 2 seconds longer than for its
//          other files at most, and it is saved beside place.json (regress-sleep.mjs). More ways to write an answer are read now,
//          about the place and the outfit too (READING_RULES), and the question says in which field the yes goes. Tried from af24983
//   dream  the Kins sleep in both versions, and in this one they dream. What may differ is in regress-dream.mjs, word for word. Tried
//          from 5b8a8d9
//   fixes  the Kins sleep and dream in both versions. What may differ is the first list in regress-dream.mjs. For the version right
//          before the fixes of 29 December 2026: --against 694c10e
//   review the same, for the version right before the outfit could be asked once more in the same sleep: --against 3b7fd7a. Beside the
//          words of that question only that may differ
// The older version is given files that it can read: those of this version without what is new in them.
// A rule is given to the older version, which then makes the same start again, or what it explains is worked out from the
// rule. All the rest of the start must be the same: a change that comes along with an explained one is wrong.
//   node v2/tests/stress/regress.mjs --against <git revision> [--explain notes|files|lock|sleep|dream|fixes|review]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { START_DELAY_MS } from '../../src/core/kindroid.js';
import { FILES } from '../../src/core/saved.js';
import { EVERY, LOCKED_WAIT, LOG_LENGTH, MINUTE, Model, QUARTER, countedAt, isLockedAt, isLockedIn, quarterOf, usualWait, withCutOff } from './model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import {
  CUT, Dreams, IN_PLACE, NAMED, NOTE, NO_DREAMS, ONCE_MORE, TOLD, UNREADABLE,
  inPlaceOfTheOutfit, logWithoutKins, olderFiles, sleepsWithout, withTheDream, withoutKin,
} from './regress-dream.mjs';
import { FILES_OF_THE_SLEEP, READING_RULES, mayLog, openSleepTrouble, readBy, saysWhere, waitAfter, waitBefore, withoutSleep } from './regress-sleep.mjs';
import { SLEEP_FILE } from './sleep-model.mjs';
import { SAME_ALONE, isDream, isOutfit, openTrouble } from './trouble.mjs';
import { KINS, createWorld, failure, loadApp } from './world.mjs';

const CHANGES = ['notes', 'files', 'lock', 'sleep', 'dream', 'fixes', 'review'];
const part = openPart({ app: APP, seed: 1, worlds: 250, against: '', explain: ['nothing', ...CHANGES] });
const isSleep = part.explain === 'sleep';
const isDreamNew = part.explain === 'dream';
const isReview = part.explain === 'review';
const hasDreams = isDreamNew || isReview || part.explain === 'fixes';
const isExplained = part.explain !== 'nothing';
/** Whether the Kins sleep: then both versions have the same files, sleep.json too, and meet the same trouble with each. */
const isAsleepInBoth = hasDreams || !isExplained;
const hasPlace = isSleep || isAsleepInBoth; // both versions have place.json
/** Whether the older version reads scene.json only after the question of the clock. */
const readsSceneLate = ['notes', 'files', 'lock'].includes(part.explain);

/** The app as it was at a git revision, in a folder of its own. */
function checkOut(revision) {
  const folder = mkdtempSync(join(tmpdir(), 'clotheskin-stress-'));
  const archive = execFileSync('git', ['archive', revision, 'v2'], { cwd: join(APP, '..'), maxBuffer: 1e8 });
  execFileSync('tar', ['-x', '-C', folder], { input: archive });
  return folder;
}

/** The older version had one file for all choices, and knows only the times that were written last. */
const hasOneFile = ['files', 'lock'].includes(part.explain);

const FIRST = Date.parse('2026-06-01T00:00:00Z');
const ZONE = 'America/Sao_Paulo';
const DAYS = 3;
const QUARTERS = DAYS * 96;
const play = (model, random, t, isHeld) => model.play(t, isHeld);
const PRESSES = [play, play, (model) => model.pause(),
  (model) => model.stop(),
  (model, random, t) => model.slide(random.pick(EVERY), t), (model, random, t) => model.choose(random.pick(['k1', 'k2']), t)];

const ONE_FILE = 'settings.json'; // the choices in the older version
const PHONE_WRONG_BY = [-6 * 60, -40, -10, 10, 40, 6 * 60].map((minutes) => minutes * MINUTE);

const isoOrNull = (time) => (time === null ? null : iso(time));

/** The choices of a person with two phones, of which one may be wrong, for both versions. */
function openChoices(random, from) {
  const model = new Model();
  const last = { since: null, changed: null }; // as the older version has them: the one that was written last
  const wrongBy = hasOneFile && random.is(0.3) ? random.pick(PHONE_WRONG_BY) : 0;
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

const DAMAGED = '{';
const NO_RECORD = { failures: 0, log: [] };

/** The record in a world. A damaged one tells nothing, like one that is not there. */
function recordOf({ files }) {
  const text = files.get(FILES.STATE) ?? DAMAGED;
  return text === DAMAGED ? NO_RECORD : JSON.parse(text);
}

const isSceneRead = (call, path) => call === 'read' && path === FILES.SCENE;

/**
 * The trouble for this version, when the older one reads scene.json only after the question. The first reading works, or it is lost
 * and `trouble.isFirstLost`: then the ones after the question meet what those of the older version do.
 */
const withFirstReading = (trouble) => (call, path, nth) => {
  if (!isSceneRead(call, path)) return trouble.plan(call, path, nth);
  if (nth > 1) return trouble.plan(call, path, nth - 1);
  return trouble.isFirstLost ? { fails: failure({ offline: true }) } : {};
};

/** What a version noted in outfit.json, or nothing. */
const outfitsOf = ({ files }) => JSON.parse(files.get(FILES.OUTFIT) ?? '{"v":1,"outfits":{}}');

/** What else must be the same when the sleep is explained: the place and the log. */
const alsoIn = ({ files, lines }, { linesBefore, logged }) => ({
  place: files.get(FILES.PLACE) ?? null, log: lines.slice(linesBefore).filter((line) => !logged?.includes(line)),
});

/**
 * What else must be the same when the Kins sleep: the place, the log, the sleeps, the notes and the dreams. When the dream is explained,
 * the sleeps go without what is new in them.
 */
const alsoWithDreams = (world, { all, linesBefore, notesBefore }) => ({
  ...alsoIn(world, { linesBefore }),
  sleeps: hasDreams ? sleepsWithout(world.files.get(SLEEP_FILE), part.explain) : world.files.get(SLEEP_FILE),
  notes: world.notes.slice(notesBefore).map(({ kinId, key, text, hours, startedAt }) => [kinId, key, text, hours, startedAt]),
  dreams: all.filter(({ question }) => isDream(question)).map(({ kinId, at, timeoutMs }) => [kinId, iso(at), timeoutMs]),
});

/** One start of a version: what it told, asked and saved. `logged`: for this version, the lines that it alone may log. */
async function startOf(world, logged = null) {
  const lengthOf = ({ length }) => length;
  const [before, savedBefore, linesBefore, notesBefore] = [world.asks, world.writes, world.lines, world.notes].map(lengthOf);
  const asOlder = (question) => isSleep && (logged ? withoutSleep(question) : question);
  const end = await world.start();
  const all = world.asks.slice(before);
  const ofTheClock = all.filter(({ question }) => !isOutfit(question) && !isDream(question));
  const asks = ofTheClock.map(({ kinId, at, timeoutMs, question }) => [kinId, iso(at), timeoutMs, asOlder(question)]);
  const aboutOutfit = all.filter(({ question }) => isOutfit(question))
    .map(({ kinId, at, timeoutMs, question }) => [kinId, iso(at), timeoutMs, question]);
  const { restUntil, ...record } = recordOf(world);
  const state = { ...record, version: null, ...(restUntil && { restUntil }) };
  const saved = world.writes.slice(savedBefore).map(({ path }) => path);
  const sleepSaves = saved.filter((path) => path === SLEEP_FILE).length;
  const outfit = { asks: aboutOutfit, saves: saved.filter((path) => path === FILES.OUTFIT).length, file: outfitsOf(world) };
  const saves = saved.filter((path) => ![FILES.OUTFIT, ...FILES_OF_THE_SLEEP].includes(path));
  const also = isAsleepInBoth ? alsoWithDreams(world, { all, linesBefore, notesBefore })
    : isSleep && alsoIn(world, { linesBefore, logged });
  const notes = isAsleepInBoth ? null : world.notes.length; // else they are in `also`, each with its text
  return { tries: Math.max(world.tries, asks.length), end, asks, state, saves, notes, outfit, sleepSaves, also };
}

const told = ({ tries, end, asks, state, saves, notes, outfit, also }) => (
  JSON.stringify([tries, end, asks, state, saves, notes, outfit, also]));
const withoutRetry = (start) => told({ ...start, state: { ...start.state, retrySlot: null } });

const IN_FULL = 'the question about the outfit asks for every item in full';
const [ONLY_NO, WITH_ALL] = ['', ', and name every item in full, also those that stayed'].map((words) => `Any item added, removed or changed: no${words}.`);
const inFull = ([kinId, at, timeoutMs, question]) => [kinId, at, timeoutMs, question.replace(ONLY_NO, WITH_ALL)];
/** A start of the older version as if its question about the outfit had the words of this one. */
const askedInFull = ({ outfit, ...start }) => ({ ...start, outfit: { ...outfit, asks: outfit.asks.map(inFull) } });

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
  const log = [{ slot, at, ms: null, result: 'interrupted' }, ...found.log.map(withoutKin)].slice(0, LOG_LENGTH);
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
    const next = await olderStart({ ...files, ...record }, { hasOneTry });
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

const totals = { starts: 0, questions: 0 };
let awakeSaves = 0;
const explained = {};

/**
 * The older start, `then` as it was, with the time that sleep.json may take in this version: before the question, and before the one
 * about the outfit. Adds the names of what took time.
 */
async function withTheSleepFile(then, worlds, { sleep, names, olderStart }) {
  let start = then;
  const before = waitBefore(worlds.then, sleep.plan('read', SLEEP_FILE, 1).ms);
  if (before) start = await olderStart([before]);
  const after = waitAfter(worlds, sleep.plan);
  if (after) start = await olderStart([before, after]);
  if (before) names.push('the start waits for sleep.json');
  if (after) names.push('what comes after the place waits until the sleep is saved');
  return start;
}

/** What a question holds of a Kin, by the names of its fields: {} when it goes without that. */
function heldIn(question, files, kinId) {
  if (question.includes('"same_place"')) return JSON.parse(files.get(FILES.PLACE)).places[kinId];
  return question.includes('"same_outfit"') ? JSON.parse(files.get(FILES.OUTFIT)).outfits[kinId] : {};
}
/** The fields that this version asks for with a question of the older one, in their order: about the place it asks for the sleep too. */
function namesIn(question) {
  const names = Object.keys(JSON.parse(question.split('\n').at(-1)));
  return isOutfit(question) ? names : [...new Set([...names, 'asleep'])];
}

/** What the older version hears by these reading rules. Its record must hold what the Kin wrote, but for a reply that was `found`. */
function hearsBy(rules, { onAsk, found }, then) {
  const written = new Map();
  then.onAsk = (n, question) => {
    const answer = onAsk(n, question);
    const held = heldIn(question, then.files, then.asks.at(-1).kinId);
    const text = readBy(rules, answer.text, { names: namesIn(question), held });
    if (text === answer.text) return answer;
    written.set(text, answer.text);
    return { ...answer, text };
  };
  return ({ state, ...start }) => {
    const { reply } = state;
    const isNew = reply && reply.at !== found.reply?.at;
    return { ...start, state: { ...state, ...(isNew && { reply: { ...reply, text: written.get(reply.text) ?? reply.text } }) } };
  };
}

/** The older start with one rule for reading an answer after the other. Adds the names of those that change it. */
async function withReadings(then, { names, olderStart }) {
  let start = then;
  const rules = [];
  for (const rule of READING_RULES) {
    rules.push(rule);
    const next = await olderStart([], rules);
    if (told(next) !== told(start)) names.push(rule);
    start = next;
  }
  return start;
}

/**
 * The older start with all that `--explain sleep` gives it. `olderBy(extraOf)` makes it again, with calls that take longer.
 * `worlds.asksBefore`: how many questions this version had asked before the start, and `found`: the record.
 */
async function withTheSleep(older, worlds, { sleep, names, olderBy }) {
  const { onAsk } = worlds.then;
  const olderStart = async (waits, rules = READING_RULES) => {
    const asWritten = hearsBy(rules, { onAsk, found: worlds.found }, worlds.then);
    const isSame = (call) => (wait) => wait && call.join() === [wait.call, wait.path, wait.nth].join();
    return asWritten(await olderBy((...call) => waits.find(isSame(call))?.extra ?? 0));
  };
  const asked = worlds.now.asks.slice(worlds.asksBefore);
  if (asked.some(({ question }) => saysWhere(question))) names.push('the question says in which field the yes goes');
  const read = await withReadings(older, { names, olderStart });
  const start = await withTheSleepFile(read, worlds, { sleep, names, olderStart });
  worlds.then.onAsk = onAsk;
  return start;
}

/** This start without the Kins in its log, where they are right. Adds the name of that change. */
function withoutKins(newer, { found, settings, names }) {
  const { log } = newer.state;
  const same = logWithoutKins(log, found, settings.kinId);
  if (same !== log && log[0]?.kinId && log[0].at !== found.log[0]?.at) names.push(NAMED);
  return { ...newer, state: { ...newer.state, log: same } };
}

/**
 * The older start with all that is new since the dreams, one after the other: long texts are cut in another way, the outfit may be
 * asked once more in a sleep, the note tells of the dream that counts, the dream is asked in place of the outfit, and a reply that cannot
 * be read counts as none. `asked`: sleep.json for asking once more, or null: when it is due it must be asked, so a start that is the same
 * without it is wrong. `forgets`: the Kin of that reply.
 */
async function withDreams(older, then, { newer, sleepBefore, asked, isDue, before, forgets, names, olderStart }) {
  let start = older;
  const nowAs = (name, next) => {
    if (told(next) !== told(start)) names.push(name);
    start = next;
  };
  const how = {};
  const steps = [...(isReview ? [] : [[CUT, { isShort: true }]]), ...(asked ? [[ONCE_MORE, { asked }]] : [])];
  for (const [name, more] of steps) {
    if (!asked && told(newer) === told(start)) return start;
    nowAs(name, await olderStart(Object.assign(how, more)));
  }
  if (isReview || told(newer) === told(start)) return start;
  then.wantedNotes = withTheDream(then.givenNotes, sleepBefore);
  nowAs(isDreamNew ? TOLD : NOTE, await olderStart(how));
  if (isDue) nowAs(IN_PLACE, inPlaceOfTheOutfit(await olderStart({ ...how, isInPlace: true }), before));
  if (forgets) {
    const sleeps = sleepsWithout(then.files.get(SLEEP_FILE), part.explain, forgets);
    nowAs(UNREADABLE, { ...start, also: { ...start.also, sleeps } });
  }
  then.wantedNotes = undefined;
  return start;
}

/** The older start with the times that this version takes, and with its rules of the lock. */
async function withTimesAndLock({ now, then }, { choices, t, found, settings, names, olderStart }) {
  const otherTimes = hasOneFile && told(now) !== told(then) ? choices.otherTimes(t) : null;
  const older = otherTimes ? await olderStart(otherTimes) : then;
  if (told(older) !== told(then)) names.push('the latest time counts, not the last one written');
  if (part.explain !== 'lock' || !isLockedAt(t, withCutOff(found), settings)) return older;
  return underTheLock({ now, then: older }, { found, files: otherTimes ?? choices.oneFile(), names, olderStart });
}

/** Whether the outfit was asked while the dream was due. It is right only when the answer to the send could not be saved. */
function isDreamPassedOver({ newer, now }, isDue) {
  const isSaved = now.calls.some(({ call, path, end }) => call === 'write' && path === SLEEP_FILE && end === 'ok');
  return isDue && isSaved && newer.also.dreams.length === 0 && newer.outfit.asks.length > 0;
}

/**
 * What withDreams() must know of a start of this version, from its `files` before. An earlier dream that is wrong is a difference, and
 * so is a dream that was due and not asked.
 */
function dreamsIn({ newer, files, now }, { dreams, isUnread }, { kin, slot }) {
  const sleepBefore = files.get(SLEEP_FILE) ?? null;
  const isRight = dreams.isEarlierRight(sleepBefore, now.files.get(SLEEP_FILE), slot);
  const isDue = isDreamNew && dreams.isDue(files, kin, slot);
  const isPassedOver = isDreamPassedOver({ newer, now }, isDue);
  const wrong = { ...(!isRight && { earlierDream: 'wrong' }), ...(isPassedOver && { dream: 'not asked' }) };
  const isAsked = isDue && newer.also.dreams.length > 0;
  const also = { ...newer.also, ...wrong };
  const asked = dreams.askedOnceMore(sleepBefore, kin, slot);
  return { newer: { ...newer, also }, sleepBefore, asked, isDue: isAsked, forgets: !isDreamNew && isUnread ? kin : null };
}

/** One start of both versions, from the files of this one. Compared after the rules that `--explain` names are given to the older. */
async function startBoth({ now, then }, { trouble, sleep, dreams }, { choices, t, kins }) {
  const files = new Map(now.files);
  /** A start of the older version with some files changed. With `hasOneTry` a failure comes back in place of the second try. */
  let readsScene = true;
  const olderStart = async (changed, { hasOneTry = false, plan = trouble.plan, asked = null, ...how } = {}) => {
    trouble.isNotFound = false;
    dreams.begin(how);
    const planned = readsScene ? plan : (...call) => (isSceneRead(...call) ? { ms: 0 } : plan(...call));
    then.plan = (...call) => dreams.plan(planned, call);
    const given = asked ? new Map(files).set(SLEEP_FILE, asked) : files;
    const readable = isExplained ? olderFiles(given, part.explain) : new Map(given);
    const sleepGiven = readable.get(SLEEP_FILE);
    Object.assign(then, { t, kins, files: readable, beforeWait: () => { if (hasOneTry && trouble.failed) throw trouble.failed; } });
    then.save(changed);
    const said = await startOf(then);
    const start = dreams.asWritten(isExplained ? askedInFull(said) : said, found);
    if (!asked || then.files.get(SLEEP_FILE) !== sleepGiven) return start;
    return { ...start, also: { ...start.also, sleeps: sleepsWithout(files.get(SLEEP_FILE), part.explain) } }; // it was not saved again
  };
  const [found, before, settings, names] = [recordOf(now), outfitsOf(now), choices.settings(), []];
  Object.assign(now, { t, kins });
  const asksBefore = now.asks.length;
  dreams.begin();
  let newer = await startOf(now, mayLog(sleep, now.files.get(SLEEP_FILE) === DAMAGED));
  if (isExplained && !isReview) newer = withoutKins(newer, { found, settings, names });
  const { isUnread } = dreams;
  const { outfitAnswered } = trouble;
  const oneFile = choices.oneFile();
  let older = await olderStart(oneFile);
  if (readsSceneLate && !trouble.isFirstLost && told(newer) !== told(older)) {
    readsScene = false; // it has the file from the start
    const again = await olderStart(oneFile);
    if (told(again) !== told(older)) names.push('the outfit does not wait for scene.json');
    older = again;
  }
  if (isSleep) {
    const olderBy = (extraOf) => olderStart(oneFile, { plan: (...call) => ({ ...trouble.plan(...call), extra: extraOf(...call) }) });
    older = await withTheSleep(older, { now, then, asksBefore, found }, { sleep, names, olderBy });
  }
  if (hasDreams) {
    const facts = { ...dreamsIn({ newer, files, now }, { dreams, isUnread }, { kin: settings.kinId, slot: quarterOf(t) }), before, names };
    ({ newer } = facts);
    older = await withDreams(older, then, { ...facts, olderStart: (how) => olderStart(oneFile, how) });
  }
  older = await withTimesAndLock({ now: newer, then: older }, { choices, t, found, settings, names, olderStart });
  if (isExplained && older.outfit.asks.some(([, , , question]) => question.includes(WITH_ALL))) names.push(IN_FULL);
  return { now: newer, then: older, found, before, settings, t, names, outfitAnswered, isNotFound: trouble.isNotFound };
}

/** What the Kin says to the nth question of a start. `usual`: what it says without a sleep. */
function textOf({ sleep, dreams }, [n, question], usual) {
  if (isAsleepInBoth) return dreams.reply(n, question) ?? dreams.outfit(usual);
  if (!isSleep) return usual;
  return isOutfit(question) ? sleep.outfit(usual) : sleep.reply(n);
}

/**
 * Three days of this version. The older one makes every start too, from the same files and in the same trouble: so one
 * difference does not hide the next.
 */
async function live(apps, seed) {
  const random = chance(seed);
  const from = FIRST + random.below(100 * 96) * QUARTER;
  const trouble = openTrouble(seed, random.next() * 0.25, hasPlace);
  const sleep = openSleepTrouble(seed);
  const usual = readsSceneLate ? withFirstReading(trouble) : trouble.plan;
  const dreams = isAsleepInBoth ? new Dreams(seed, { from, days: DAYS, tz: ZONE }) : NO_DREAMS;
  const planOfSleep = isSleep ? sleep.plan : () => ({ ms: 0 }); // nothing goes wrong with it, and it takes no time
  const ofFiles = (call, path, nth) => (FILES_OF_THE_SLEEP.includes(path) ? planOfSleep : usual)(call, path, nth);
  const plan = isAsleepInBoth ? (...call) => dreams.plan(usual, call) : ofFiles;
  const onAsk = (n, question) => {
    const answer = trouble.onAsk(n, question);
    return { ...answer, text: textOf({ sleep, dreams }, [n, question], answer.text) };
  };
  const [now, then] = apps.map((app) => Object.assign(createWorld(app, { t: from, tz: ZONE, isWhole: true }), { plan, onAsk }));
  then.givenNotes = apps[1].given.wantedNotes;
  const choices = openChoices(random, from);
  for (let n = 0; n < QUARTERS; n += 1) {
    const slot = from + (n + 1) * QUARTER;
    Object.assign(trouble, { n, isFirstLost: random.is(0.2) });
    sleep.n = n;
    if (random.is(0.12)) {
      const at = slot - 1 - random.below(QUARTER - START_DELAY_MS);
      choices.press(random.pick(PRESSES), at, isLockedAt(at, withCutOff(recordOf(now)), choices.settings()));
    }
    now.save(choices.files());
    if (random.is(0.02)) now.files.set(FILES.STATE, DAMAGED);
    if (isSleep && sleep.isDamaged()) now.files.set(SLEEP_FILE, DAMAGED);
    const t = quarterOf(slot) + random.below(START_DELAY_MS + 1);
    const kins = random.is(0.02) ? [KINS[1]] : KINS;
    if (random.is(0.03)) continue;
    Object.assign(dreams, { n, t, kin: choices.settings().kinId });
    compare(await startBoth({ now, then }, { trouble, sleep, dreams }, { choices, t, kins }), seed);
  }
}

/** Which rules make this start differ, or null. With `isBlamed` the older version blamed the Kin for a 404. */
function explanationOf({ now, then }, isBlamed) {
  const names = isBlamed ? ['a 404 blames no Kin'] : [];
  const older = isBlamed ? withoutBlame(then) : then;
  if (told(now) === told(older)) return names;
  return part.explain === 'lock' && isTheHour({ now, then: older }) ? [...names, 'an hour while locked'] : null;
}

/** What two texts say where they part, with a little of what stands before that. */
function firstDifference(now, then) {
  let at = 0;
  while (now[at] === then[at]) at += 1;
  const from = Math.max(0, at - 100);
  return `now  ${now.slice(from, from + 400)}\n    then ${then.slice(from, from + 400)}`;
}

function compare(start, seed) {
  const { now, then, t, names, isNotFound } = start;
  totals.starts += 1;
  totals.questions += now.asks.length;
  awakeSaves += now.sleepSaves;
  const isLock = part.explain === 'lock';
  const { plain, names: added } = isLock ? addedOf(start) : { plain: start, names: [] };
  const isSame = told(plain.now) === told(plain.then);
  const rules = isSame ? [] : explanationOf(plain, isNotFound && isLock && then.state.problem === 'no_kin');
  if (rules) for (const name of [...names, ...added, ...rules]) explained[name] = (explained[name] ?? 0) + 1;
  else part.note(seed, `${iso(t)} is not the same\n    ${firstDifference(told(now), told(then))}`);
}

const folder = checkOut(part.against);
try {
  const apps = [await loadApp(part.app), await loadApp(join(folder, 'v2'))];
  for (let seed = part.seed; seed < part.seed + part.worlds; seed += 1) await live(apps, seed);
  if (isSleep) totals['starts in which the sleep was saved'] = awakeSaves;
  const namesOfDreams = isDreamNew ? [TOLD, IN_PLACE] : [NOTE, UNREADABLE];
  const names = [...(isReview ? [] : [NAMED, CUT, ...namesOfDreams]), ONCE_MORE];
  if (isExplained) totals[`starts in which ${IN_FULL}`] = explained[IN_FULL] ?? 0;
  if (hasDreams) for (const name of names) totals[`starts in which ${name}`] = explained[name] ?? 0;
  const differences = Object.values(explained).reduce((sum, times) => sum + times, 0);
  part.finish({ worlds: part.worlds, ...totals, ...(isExplained && { [`differences that the ${part.explain} explains`]: differences }) }, explained);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
