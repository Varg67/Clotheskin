// GENERATED from v2/src by v2/scripts/build-screen.mjs: do not edit.
/* eslint-disable */
(() => {
'use strict';

// --- core/version.js
const VERSION = '2.0.0'; // the same as package.json

// --- core/time.js
const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;

/**
 * What the clock on the wall shows at a moment (a Date, an ISO string or ms) in a time zone: { weekday, time }, in English and
 * as HH:MM. Null instead of that function when the zone is not known.
 */
function wallClock(tz) {
  if (!tz) return null;
  let format;
  try {
    format = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  } catch {
    return null;
  }
  return (moment) => {
    const { weekday, hour, minute } = Object.fromEntries(format.formatToParts(new Date(moment)).map(({ type, value }) => [type, value]));
    return { weekday, time: `${hour}:${minute}` };
  };
}

// --- core/kindroid.js
// What Kindroid allows and answers, as its developer guide says. None of it is a choice of the app.

const START_DELAY_MS = 2 * MINUTE_MS; // a planned start comes up to this much later
const SAVE_EVERY_MS = 1100; // it refuses to write one file more than about once a second

const ASK_LENGTH = 8000; // characters in one question
const TELL_LENGTH = 1000; // characters in one note
const TELL_HOURS = 168; // the longest a note may last

/** The HTTP statuses that `kin` reports and the app tells apart. */
const STATUS = {
  NOT_SIGNED_IN: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  TOO_MANY: 429, // or a file saved again too soon
  SERVER_ERROR: 500, // and everything above it
  BAD_GATEWAY: 502,
  UNAVAILABLE: 503,
  GATEWAY_TIMEOUT: 504,
};

// --- core/saved.js
// The saved files of the app: their names, and how one is read. Each is a JSON object with a version, which may be
// missing, old or damaged.

const FILES = {
  RUN: 'run.json', // Play, Pause or Stop; the panel writes it
  INTERVAL: 'interval.json', // how often it sends; the panel writes it
  CHOSEN_KIN: 'chosen-kin.json', // the Kin that is asked; the panel writes it
  STATE: 'state.json', // what the clock did; the run writes it
  SCENE: 'scene.json', // what the Kin was told; the run writes it
  PLACE: 'place.json', // where each Kin is and what it is doing; the run writes it
  OUTFIT: 'outfit.json', // what each Kin wears; the run writes it
  SLEEP: 'sleep.json', // whether each Kin sleeps, and since when; the run writes it
  // a copy of a file that could not be used, kept when it starts over
  STATE_DAMAGED: 'state.damaged.json',
  SCENE_DAMAGED: 'scene.damaged.json',
  PLACE_DAMAGED: 'place.damaged.json',
  OUTFIT_DAMAGED: 'outfit.damaged.json',
  SLEEP_DAMAGED: 'sleep.damaged.json',
};

/** The file has contents, but they cannot be used. Never thrown for a file that is not there yet. */
class DamagedFile extends Error {}

// The checks a shape is made of

const isText = (v) => typeof v === 'string' && v !== '';
const isCount = (v) => Number.isSafeInteger(v) && v >= 0;
/** A time as toISOString() writes it, in the years that compare as text: one above 9999 begins with a plus sign. */
const isIso = (v) => isText(v) && /^\d{4}-/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v;
const isOneOf = (values) => (v) => values.includes(v);
const orNull = (check) => (v) => v === null || check(v);
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const hasShape = (shape) => (v) => isObject(v) && Object.entries(shape).every(([key, check]) => check(v[key]));
const everyValue = (check) => (v) => isObject(v) && Object.values(v).every(check);

/** Missing fields get their defaults, except the version: without it the file is not one of ours. */
function read(text, defaults, isValid) {
  if (text === null) return defaults;
  let saved;
  try { saved = JSON.parse(text); } catch { throw new DamagedFile('not JSON'); }
  const value = isObject(saved) ? { ...defaults, ...saved, v: saved.v } : null;
  if (!isValid(value)) throw new DamagedFile('not in the expected form');
  return value;
}

/** A file that holds something of each Kin, by its id. `checks`: by the key it stands under, the check of what one Kin has there. */
function readByKin(text, checks) {
  const byKey = (value) => Object.fromEntries(Object.entries(checks).map(([key, check]) => [key, value(check)]));
  return read(text, { v: 1, ...byKey(() => ({})) }, hasShape({ v: isOneOf([1]), ...byKey(everyValue) }));
}

// --- core/clock/config.js
// The settings of the clock: every value it decides with. Times are in minutes.

/** What the buttons choose: `settings.run`. */
const RUN = { RUNNING: 'running', PAUSED: 'paused', STOPPED: 'stopped' };

/** Kindroid starts the app this often (the trigger in kin.json), so every send belongs to one of these slots. */
const SLOT_MIN = 15;
const SLOT_MS = SLOT_MIN * MINUTE_MS;

/** What the slider offers: each a whole number of slots. */
const INTERVALS = [15, 30, 45, 60];
const FIRST_INTERVAL = 30; // before the person chose one

/** The waits after the first and the second failure in a row. Then the safety lock holds. */
const WAITS = [15, 30];
const WAITS_UPDATING = [30, 60]; // an update of Kindroid takes longer

/** The safety lock: it holds from this many failures in a row, and tries again after LOCKED_WAIT. No wait is longer. */
const LOCKED_AFTER = 3;
const LOCKED_WAIT = 60;

/** The longest rest, a time in which nothing is asked. An hour that is further ahead than this is not used. */
const REST_MAX = 12 * 60;

/** A saved time further ahead was written by a clock that was wrong. A little ahead is normal: the phone and Kindroid differ. */
const AHEAD_MAX = 15;

const LOG_LENGTH = 24;

// --- core/clock/failures.js
// What went wrong with a send, and how long to wait before the next try.

/** `state.problem`, and the result of that send in the log. */
const PROBLEM = {
  CONNECTION: 'connection', // Kindroid could not be reached
  UPDATING: 'updating', // Kindroid is being updated or restarted
  BUSY: 'busy', // too many requests for a moment
  SLOW: 'slow', // no answer in the time a run has
  DENIED: 'denied', // no permission
  NO_KIN: 'no_kin', // the Kin is not attached to the app
  EMPTY: 'empty', // an answer with nothing in it
  FAILED: 'failed', // anything else
};

const PROBLEM_OF_STATUS = {
  [STATUS.NOT_SIGNED_IN]: PROBLEM.DENIED,
  [STATUS.FORBIDDEN]: PROBLEM.DENIED,
  [STATUS.TOO_MANY]: PROBLEM.BUSY,
  [STATUS.BAD_GATEWAY]: PROBLEM.UPDATING,
  [STATUS.UNAVAILABLE]: PROBLEM.UPDATING,
  [STATUS.GATEWAY_TIMEOUT]: PROBLEM.SLOW,
};

/**
 * The problem behind a failed call.
 * @param {{ timedOut?: boolean, offline?: boolean, noKin?: boolean, empty?: boolean, status?: number|null }} failure
 *   `status` is the HTTP status that `kin` reported. A 404 does not say which Kin is attached: only the list does, as `noKin`
 */
function classify({ timedOut, offline, noKin, empty, status }) {
  if (timedOut) return PROBLEM.SLOW;
  if (offline) return PROBLEM.CONNECTION;
  if (noKin) return PROBLEM.NO_KIN;
  if (empty) return PROBLEM.EMPTY;
  return PROBLEM_OF_STATUS[status] ?? PROBLEM.FAILED;
}

/** Whether no new try can mend it, only the person. */
const needsPerson = (problem) => problem === PROBLEM.DENIED || problem === PROBLEM.NO_KIN;

/** Minutes to wait after the `failures`-th failure in a row. */
function retryAfter(problem, failures) {
  if (needsPerson(problem)) return LOCKED_WAIT;
  const waits = problem === PROBLEM.UPDATING ? WAITS_UPDATING : WAITS;
  return waits[failures - 1] ?? LOCKED_WAIT;
}

// --- core/clock/schedule.js
// When the next question goes out. Pure, with no Node and no browser in it: the run (run/) and the panel (screen/) both
// decide with these functions, so what the panel promises is what the run does.
//
// Every time is an ISO string in UTC, exactly as Date.toISOString() writes it, so times compare as text. A quarter
// hour is the same instant in every time zone of today, so daylight saving changes nothing here.

const plus = (iso, minutes) => new Date(new Date(iso).getTime() + minutes * MINUTE_MS).toISOString();

/** The quarter hour a moment (a Date or an ISO string) belongs to, as an ISO string. */
function slotOf(date) {
  return new Date(Math.floor(new Date(date).getTime() / SLOT_MS) * SLOT_MS).toISOString();
}

/** The first quarter hour at or after a moment. */
function slotFrom(iso) {
  const slot = slotOf(iso);
  return slot < iso ? plus(slot, SLOT_MIN) : slot;
}
const slotAfter = (iso) => plus(slotOf(iso), SLOT_MIN);
const later = (a, b) => (b !== null && b > a ? b : a);

/** A saved time, or null when it is so far ahead that a clock that was wrong wrote it. */
const believed = (iso, now, minutes = AHEAD_MAX) => (iso !== null && iso <= plus(now, minutes) ? iso : null);
/** The latest of the saved times that can be right, or null: one from a wrong clock never hides a good one. */
const latest = (times, now) => times.filter((iso) => believed(iso, now) !== null).sort().at(-1) ?? null;

/** When the count that runs now began: the last Play after Stop, or the choice of another Kin. Null when nobody knows. */
const countedSince = (settings, now) => latest(settings.since, now);

/**
 * Whether the count that runs now has no send yet: the last one was before another Kin or a Play after Stop. Its failures
 * and its waiting are over. A pause starts no new count.
 */
function isNewCount(settings, state, now) {
  const since = countedSince(settings, now);
  return since !== null && state.lastSlot !== null && state.lastSlot <= since;
}

/** Until when nothing is asked, or null. A new count ends a rest; a pause and the slider keep it. */
const restOf = (settings, state, now) => (
  isNewCount(settings, state, now) ? null : believed(state.restUntil, now, AHEAD_MAX + REST_MAX));

/**
 * The quarter hour of the next send, or null when nothing is planned. In the past it is overdue. This is the only
 * rule: the run sends by it and the panel shows it. `now` (a Date) only tells which saved times cannot be right.
 */
function nextSlot(settings, state, now) {
  if (settings.run !== RUN.RUNNING) return null;
  const slot = slotOf(now);
  const since = countedSince(settings, now);
  const changedAt = latest(settings.changedAt, now);
  const lastSlot = believed(state.lastSlot, now);
  const retrySlot = believed(state.retrySlot, now, AHEAD_MAX + LOCKED_WAIT); // no wait is longer

  let next;
  if (lastSlot !== null && !isNewCount(settings, state, now)) {
    next = retrySlot ?? restOf(settings, state, now) ?? plus(lastSlot, settings.intervalMin);
  } else {
    next = since === null ? slot : slotAfter(since);
    if (state.lastSlot !== lastSlot) next = later(next, slot); // when the last send is unknown, nothing is overdue
  }
  return later(next, changedAt && slotAfter(changedAt)); // what a pause or the old interval left behind is not overdue
}

/** Whether the app rests now: it runs, and asks nothing until `state.restUntil`. */
function isResting(settings, state, now) {
  const until = restOf(settings, state, now);
  const next = nextSlot(settings, state, now);
  return until !== null && next !== null && now.toISOString() < until && until <= next;
}

/** Whether a run that starts at `now` sends. */
function isDue(settings, state, now) {
  const slot = slotOf(now);
  const next = nextSlot(settings, state, now);
  return next !== null && next <= slot && state.lastSlot !== slot;
}

/** How many sends were lost before this one, because the app was not started. The overdue one itself is not lost. */
function missedSends(settings, state, now) {
  const next = nextSlot(settings, state, now);
  const lateMs = next === null ? 0 : Date.parse(slotOf(now)) - Date.parse(next);
  return Math.max(0, Math.floor(lateMs / (settings.intervalMin * MINUTE_MS)));
}

// --- core/clock/settings.js
// What the person chose: one file for each kind of choice, so none is ever saved over another, and the settings they make
// together.

const isRun = hasShape({ v: isOneOf([1]), run: isOneOf(Object.values(RUN)), since: orNull(isIso), changedAt: orNull(isIso) });
const isInterval = hasShape({ v: isOneOf([1]), intervalMin: isOneOf(INTERVALS), changedAt: orNull(isIso) });
const isChosenKin = hasShape({ v: isOneOf([1]), kinId: orNull(isText), since: orNull(isIso) });

// Each takes the text of its file (null: no file yet), and throws DamagedFile.

/** The buttons. `since`: the last Play after a Stop. `changedAt`: the last Play after a Pause. */
const readRun = (text) => read(text, { v: 1, run: RUN.STOPPED, since: null, changedAt: null }, isRun);

/** The slider. `changedAt`: when it was moved. */
const readInterval = (text) => read(text, { v: 1, intervalMin: FIRST_INTERVAL, changedAt: null }, isInterval);

/** The Kin. `since`: when it was chosen. */
const readChosenKin = (text) => read(text, { v: 1, kinId: null, since: null }, isChosenKin);

/**
 * The settings that schedule.js decides with. `since` starts a new count, `changedAt` keeps it; two files know a time of each.
 * Without a Kin nobody can be asked, so running is stopped until one is saved.
 */
const joined = ({ run, interval, chosenKin }) => ({
  run: run.run === RUN.RUNNING && chosenKin.kinId === null ? RUN.STOPPED : run.run,
  intervalMin: interval.intervalMin,
  kinId: chosenKin.kinId,
  since: [run.since, chosenKin.since],
  changedAt: [run.changedAt, interval.changedAt],
});

// --- core/clock/records.js
// What the clock saves: its own record (state.json).

/** The results in the log, besides the problems. */
const RESULT = {
  OK: 'ok',
  DISCARDED: 'discarded', // paused, stopped or another Kin while waiting: the reply was thrown away
  INTERRUPTED: 'interrupted', // the run was cut off before it could note the end
  MISSED: 'missed', // `count` sends that never went out, because the app was not started; `slot` is the first
};

// Reading

const isSlot = (v) => isIso(v) && slotOf(v) === v;

const isLogEntry = hasShape({ slot: isSlot, at: isIso, ms: orNull(isCount), result: isText, kinId: orNull(isText) });
const isState = hasShape({
  v: isOneOf([1]),
  version: orNull(isText),
  tz: orNull(isText),
  lastStartAt: orNull(isIso),
  sending: orNull(hasShape({ slot: isSlot, at: isIso, kinId: orNull(isText) })), // the Kin that was asked
  lastSlot: orNull(isSlot),
  failures: isCount,
  retrySlot: orNull(isSlot),
  restUntil: orNull(isSlot),
  problem: orNull(isOneOf(Object.values(PROBLEM))),
  reply: orNull(hasShape({ kinId: isText, at: isIso, ms: isCount, text: isText })),
  log: (v) => Array.isArray(v) && v.every(isLogEntry),
});

/** state.json as text (null: no file yet). Throws DamagedFile. */
function readState(text) {
  return read(text, {
    v: 1, version: null, tz: null, lastStartAt: null, sending: null, lastSlot: null,
    failures: 0, retrySlot: null, problem: null, restUntil: null, reply: null, log: [],
  }, isState);
}

// The safety lock

/** The latest problem that only the person can mend, among the failures in a row; null when there is none. */
function personProblem({ failures, log }) {
  const sent = log.filter(({ result }) => result !== RESULT.MISSED);
  return sent.slice(0, failures).find(({ result }) => needsPerson(result))?.result ?? null;
}

/** Whether the safety lock holds: then the app tries once an hour until a reply comes, or a new count starts. */
const isLocked = (state) => state.failures >= LOCKED_AFTER || personProblem(state) !== null;

// Changing the record

/** The state with one more entry in its log: { slot, at, ms, result, kinId }. No rule looks at the Kin; it is for the panel. */
const withEntry = (state, entry) => ({ ...state, log: [entry, ...state.log].slice(0, LOG_LENGTH) });

/** The state while a question is out: `sending` is { slot, at, kinId }. Every send ends the rest, whatever comes of it. */
const withSending = (state, sending) => ({ ...state, lastSlot: sending.slot, restUntil: null, sending });

/** The state in which nothing is asked until the quarter hour at or after this time. For null there is no rest. */
const withRest = (state, until) => ({ ...state, restUntil: until === null ? null : slotFrom(until) });

/** The state with one more failure in a row, that `entry` tells of. The next try is not held back by a rest. */
function withFailure(state, entry, problem) {
  const failed = withEntry({ ...state, restUntil: null, failures: state.failures + 1, problem }, entry); // a wait depends on all of them
  return { ...failed, retrySlot: plus(entry.slot, retryAfter(personProblem(failed) ?? problem, failed.failures)) };
}

/** The state with nothing to wait for but the interval: after a reply, and when a new count starts. */
const withoutFailures = (state) => ({ ...state, restUntil: null, failures: 0, retrySlot: null, problem: null });

/** The state after a send that was cut off: `sending` stays set only when its run never came to its end. */
function closeCutOff(state) {
  if (state.sending === null) return state;
  const { slot, at, kinId } = state.sending;
  const entry = { slot, at, ms: null, result: RESULT.INTERRUPTED, kinId };
  return withFailure({ ...state, sending: null, lastSlot: slot }, entry, PROBLEM.FAILED);
}

// --- core/connection/config.js
// The settings of the traffic light and the two tests.

const LIGHT = { GREEN: 'green', YELLOW: 'yellow', RED: 'red', NONE: 'none' };

/** Why the light is what it is, when it is not a problem of the clock. */
const REASON = {
  GOOD: 'good',
  SLOW_READ: 'slow_read', // the panel's way is slow
  SLOW_REPLY: 'slow_reply', // the Kin's way is slow
  PANEL_LOST: 'panel_lost', // the panel cannot read
  LOCKED: 'locked', // the safety lock of the clock holds
  NOT_ATTACHED: 'not_attached', // the selected Kin is not on the list, now
  NOT_READY: 'not_ready', // the Kin replied to the test, but not as it was asked
  NOT_SAVED: 'not_saved', // the panel can read, but its last choice was not saved
  NO_START: 'no_start', // no sign of the last planned start
  DAMAGED: 'damaged', // the record of the clock cannot be read
  UNKNOWN: 'unknown', // nothing was read yet
  OFF: 'off', // paused or stopped
  NO_SEND: 'no_send', // nothing was sent since Play
};

// Guesses, until the real app has given numbers. A reply of 30 s is well inside the time a send has.
const SLOW_READ_MS = 2 * SECOND_MS;
const SLOW_REPLY_MS = 30 * SECOND_MS;

/** Problems of the clock that no new try can mend. A test compares them with core/clock/failures.js. */
const NEEDS_PERSON = ['denied', 'no_kin'];

/** The action in kin.json that tests the way to the Kin. */
const TEST_ACTION = 'test_kin';

/**
 * Kindroid skips a scheduled start while a test runs. A start comes at a quarter hour or up to START_DELAY_MS
 * (core/kindroid.js) after it. So no test begins from TEST_GAP_MS before a quarter hour until its start was seen, or
 * until TEST_MARGIN_MS after that delay: the clock of the phone may be a little fast.
 */
const TEST_GAP_MS = 2 * MINUTE_MS;
const TEST_MARGIN_MS = MINUTE_MS;

// --- core/connection/light.js
// The traffic light: how the connection is. It shows, and decides nothing about sending.

const { GREEN, YELLOW, RED, NONE } = LIGHT;
const show = (light, reason) => ({ light, reason });

/** One reading by the panel, or its connection test. `ms` is the time it took. */
function lightOfRead({ ok, ms }) {
  if (!ok) return show(RED, REASON.PANEL_LOST);
  return ms > SLOW_READ_MS ? show(YELLOW, REASON.SLOW_READ) : show(GREEN, REASON.GOOD);
}

const lightOfReply = (ms) => (ms > SLOW_REPLY_MS ? show(YELLOW, REASON.SLOW_REPLY) : show(GREEN, REASON.GOOD));

/** The result of the test with the Kin: the summary of run/test-kin.js. */
function lightOfTest({ result, ms, ready }) {
  if (result !== 'ok') return show(NEEDS_PERSON.includes(result) ? RED : YELLOW, result);
  return ready ? lightOfReply(ms) : show(YELLOW, REASON.NOT_READY);
}

/** Both ways work: the slow one tells. */
const worse = (reading, sending) => (reading.light === YELLOW ? reading : sending);

/**
 * The app's way to the Kin, while it sends and is not locked.
 * @param {{ isDamaged?: boolean, isStartMissing?: boolean, lastSend: { ok: boolean, ms: number, problem: string|null }|null }} facts
 */
function lightOfApp({ isDamaged, isStartMissing, lastSend }) {
  if (isDamaged) return show(YELLOW, REASON.DAMAGED);
  if (isStartMissing) return show(YELLOW, REASON.NO_START);
  if (!lastSend) return show(NONE, REASON.NO_SEND);
  return lastSend.ok ? lightOfReply(lastSend.ms) : show(YELLOW, lastSend.problem);
}

/**
 * The light for what the panel knows, as { light, reason }: the reason is one of REASON or a problem of the clock.
 * @param {{ panel: { ok: boolean, ms: number }|null, saveFailed?: boolean, isRunning: boolean, isAttached: boolean|null,
 *   isLocked?: boolean, isDamaged?: boolean, isStartMissing?: boolean,
 *   lastSend: { ok: boolean, ms: number, problem: string|null }|null }} facts
 *   `panel` is its last reading, `saveFailed` tells that a choice is not saved, `isAttached` is null until the
 *   list of Kins came, `isLocked` is what the clock says of its safety lock in the running count, `isDamaged` is about the
 *   record of the clock, and `lastSend` is null when nothing was sent since Play
 */
function lightOf({ panel, saveFailed, isRunning, isAttached, isLocked, ...app }) {
  if (!panel) return show(NONE, REASON.UNKNOWN);
  const reading = lightOfRead(panel);
  if (reading.light === RED) return reading;
  if (isRunning && isLocked) return show(RED, REASON.LOCKED);
  if (isAttached === false) return show(RED, REASON.NOT_ATTACHED);
  if (saveFailed) return show(YELLOW, REASON.NOT_SAVED);
  if (!isRunning) return show(NONE, REASON.OFF);
  const sending = lightOfApp(app);
  return sending.light === GREEN ? worse(reading, sending) : sending;
}

// --- core/field.js
// What a field of a closed question can hold, and how sure the app is of an answer that it saves and asks about again.
// Every module writes its questions with these.

/** A short text, instead of one of a list of options. */
const TEXT = 'text';

const YES = 'yes';
const NO = 'no';
/** How the Kin says that it cannot tell. That is no answer. */
const UNKNOWN = 'unknown';
/** The options of a question of yes or no. */
const YES_OR_NO = [YES, NO, UNKNOWN];
/** The same options, for whether something is still as saved: only there a yes with an explanation is told apart. */
const STILL_SAME = [...YES_OR_NO];
/** In place of a yes to that: the Kin explained it, and the explanation may take it back. checkedYes decides. */
const YES_EXPLAINED = 'yes, explained';
/** In place of one of those: the reply does not name the field at all. Then what the Kin wrote beside it can tell. */
const LEFT_OUT = 'left out';

const plain = (text) => text.toLowerCase().replace(/[\s.]+/g, ' ').trim();
/** Whether two texts of the Kin say the same, apart from capitals, spaces and full stops. One that is unknown (null) says nothing. */
const isSameText = (one, other) => one !== null && other !== null && plain(one) === plain(other);

/**
 * An answer to whether something is still as saved, once a yes that the Kin explained is checked by what it wrote beside
 * it, for the app does not read the explanation: a yes when no field differs from the saved one, otherwise no clear
 * answer (null). A field that is unknown on either side does not differ. Any other answer stays.
 */
function checkedYes(same, saved, written) {
  if (same !== YES_EXPLAINED) return same;
  const isOther = ([field, text]) => text !== null && saved[field] !== null && !isSameText(saved[field], text);
  return Object.entries(written).some(isOther) ? null : YES;
}

/** How sure a saved answer is: its `status`. `since` is when the Kin gave it, `checkedAt` when it last confirmed it. */
const ANSWER_STATUS = {
  CONFIRMED: 'confirmed',
  UNCONFIRMED: 'unconfirmed', // the last question had no clear answer
  CHANGED: 'changed', // it is something else now, but the Kin did not say what
};

/** Whether a saved answer can be asked about again. After a change that was not described there is none. */
const isCurrent = (saved) => saved !== null && saved.status !== ANSWER_STATUS.CHANGED;

const confirmedNow = (at) => ({ since: at, checkedAt: at, status: ANSWER_STATUS.CONFIRMED });

/** The same of a saved answer that stays, after the Kin was asked whether it is still so: yes, no, or no clear answer. */
function checkedAgain({ since, checkedAt }, same, at) {
  if (same === YES) return { since, checkedAt: at, status: ANSWER_STATUS.CONFIRMED };
  return { since, checkedAt, status: same === NO ? ANSWER_STATUS.CHANGED : ANSWER_STATUS.UNCONFIRMED };
}

// --- core/same.js
// The word `same` in an answer about something that is saved: whether the words beside it add nothing. Any other text stays as the
// Kin wrote it, for a clumsy text that is true is better than an old one that is shown as confirmed.

/** The only words that may stand before `same`. */
const BEFORE_SAME = new Set(['the', 'still', 'exactly']);
/** Words that only point back to what was said before. */
const POINTS_BACK = new Set([...BEFORE_SAME, 'as', 'before', 'earlier', 'previously', 'saved', 'last', 'time', 'ones']);

/** A saved text names one thing in at most so many words, */
const THING_WORDS_MAX = 4;
/** and without one of these, which set two things beside each other. A dash is one only with a space beside it. */
const SIGNS_BETWEEN_THINGS = /[,;+&/]|\s\p{Pd}|\p{Pd}\s/u;
const WORDS_BETWEEN_THINGS = new Set((
  'and or plus with without over under underneath above below beneath atop across against along around at behind beside between by covered covering '
  + 'facing for from in inside into layered near next of on onto opposite outside overlooking through tied to tucked upon worn').split(' '));

/** The words of a text without capitals and without the signs between them. */
const plainWords = (text) => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const withoutPointing = (words) => words.filter((word) => !POINTS_BACK.has(word));

/** What a text that begins with `same`, or `still the same`, says beside it, as words. Null for any other text. */
function besideSame(text) {
  const words = text === null ? [] : plainWords(text);
  const at = words.findIndex((word) => !BEFORE_SAME.has(word));
  return words[at] === 'same' ? withoutPointing(words.slice(at + 1)) : null;
}

/** Whether a text is `same` with nothing beside it, or with one of these words, which name no thing. */
function pointsBack(text, names) {
  const words = besideSame(text);
  return words !== null && (words.length === 0 || (words.length === 1 && names.includes(words[0])));
}

/** How many words of a saved text stand before the words beside `same`, when it ends with them. Otherwise null. */
function wordsBefore(text, saved) {
  const words = besideSame(text) ?? [];
  if (words.length === 0 || saved === null) return null;
  const all = withoutPointing(plainWords(saved));
  const before = all.length - words.length;
  return words.every((word, i) => word === all[before + i]) ? before : null;
}

const namesOneThing = (text) => text.trim().split(/\s+/).length <= THING_WORDS_MAX
  && !SIGNS_BETWEEN_THINGS.test(text) && !plainWords(text).some((word) => WORDS_BETWEEN_THINGS.has(word));

/** Whether a text is `same` with the whole saved text (null: none). */
const namesAgain = (text, saved) => wordsBefore(text, saved) === 0;

/** The same, or with its last words when it names one thing: of a jacket over a white shirt, the shirt may be all that is left. */
const namesAgainInShort = (text, saved) => namesAgain(text, saved) || (wordsBefore(text, saved) !== null && namesOneThing(saved));

// --- core/communication/config.js
// The settings of the communication: what the Kin may be told, and how much is read of what it answers.

/** The only things the Kin is told: the owner's decision. Each key is a drawer at Kindroid that holds one note. */
const KEYS = { SLEEP: 'clotheskin.sleep', DREAM: 'clotheskin.dream' };

/** What can be done with a note: `step.do`, and in a saved note the call that failed. */
const NOTE_STEP = { TELL: 'tell', TAKE_BACK: 'takeBack', FORGET: 'forget' };

const REPLY_LENGTH = 4000; // characters of a reply that are read; Kindroid promises about 1,900
const ANSWER_LENGTH = 300; // characters of a text the Kin fills in, with the sign behind it when it was longer
const GOES_ON = '…'; // that sign

/** An end that is further ahead of what a note may last than this was written by a clock that was wrong. */
const NOTE_END_SPARE_MS = HOUR_MS;

/** A refused note never waits longer. A saved time further ahead was written by a clock that was wrong. */
const NOTE_WAIT_MAX_MS = HOUR_MS;

// --- core/communication/json.js
// Finding the JSON in what a Kin replies, with anything around it. When there is none that is right, a second reading takes a
// row of names and values that is written wrong. It is all or nothing, so that the app never guesses.

/** The text of the object that opens at `start`, or null when it never closes. */
function objectAt(text, start) {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i += 1) {
    const char = text[i];
    if (inString && char === '\\') i += 1;
    else if (char === '"') inString = !inString;
    else if (!inString && char === '{') depth += 1;
    else if (!inString && char === '}') depth -= 1;
    if (depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

/** What JSON has for a real line break or tab, and for the backslash that Markdown puts before an underscore. */
const mendedChar = (part) => (part.startsWith('\\') ? part.replace('\\_', '_') : JSON.stringify(part).slice(1, -1));
/** The three slips that leave no doubt: those inside a text or a name, and a comma after the last field. */
const mended = (text) => text.replace(/"(?:\\.|[^"\\])*"|,(?=\s*\})/g, (part) => (
  part === ',' ? '' : part.replace(/\\.|[\n\r\t]/g, mendedChar)));

/** An object as JSON, also with the curly quotes that a phone or a model may put. */
function parse(text) {
  for (const candidate of [text, mended(text), mended(text.replace(/[“”]/g, '"'))]) {
    try { return JSON.parse(candidate); } catch { /* the next one */ }
  }
  return null;
}

const LOOKS_LIKE_JSON = /^\{\s*(["“”']|[\w\\]+\s*:)/;
const BEGINNING = 100; // characters that tell

/** The objects of a reply, each with its source. A broken or cut off one is passed over whole: what is nested in it is no answer. */
function objectsIn(text) {
  const found = [];
  for (let start = text.indexOf('{'); start >= 0;) {
    const source = objectAt(text, start);
    const object = source && parse(source);
    if (object) found.push({ object, source });
    const isJson = object || LOOKS_LIKE_JSON.test(text.slice(start, start + BEGINNING));
    if (isJson && !source) break;
    start = text.indexOf('{', isJson ? start + source.length : start + 1);
  }
  return found;
}

/** A name of a field in one form: the Kin may write it in other capitals, or with the backslash of Markdown. */
const plainName = (name) => name.replaceAll('\\_', '_').toLowerCase();
const isSameName = (one, other) => plainName(one) === plainName(other);
/** The pattern of a name in the text of a reply, where JSON writes that backslash twice. */
const nameIn = (name) => name.replaceAll('_', '\\\\{0,2}_');

const KINDS = ['"', "'", '“”', '‘’']; // of quotes: one of the same kind closes a text
const CLEAR_KINDS = ['"', '“”']; // the others stand in words too, as an apostrophe
const ANY_QUOTE = KINDS.join('');
const QUOTED = KINDS.map((kind) => `[${kind}][^${ANY_QUOTE}\\n]+[${kind}]`).join('|');
const NAMED = `\\s*(${QUOTED}|[\\p{L}_][\\p{L}\\p{N}_\\\\]*)\\s*:`; // a name, in quotes or not, with its colon
const NAME = new RegExp(`${NAMED}\\s*`, 'uy');
const NEXT_NAME = new RegExp(`\\s*,(?=${NAMED})`, 'uy');
const LAST_BRACE = /\s*(?:,\s*)?\}/y;
const END_OF_LINE = /[^\S\n]*(?:\n|`|$)/y;
const WORD_VALUE = /true|false|null/iy;
const ROW_ON_LINE = new RegExp(`(?:^|\\n|\`\`\`)[^\\S\\n\`]*(?=${NAMED}[^\\S\\n]*(?:[${ANY_QUOTE}]|true|false|null))`, 'iu'); // with a value

/** The match of a sticky pattern at a place in a text, or null. */
function matchAt(pattern, text, at) {
  pattern.lastIndex = at;
  return pattern.exec(text);
}

/** What follows a value that ends at `at`: { next }, where the next name is, or null when the row ends. Null when it is neither. */
function behind(text, at, mayBeLast) {
  const comma = matchAt(NEXT_NAME, text, at);
  if (comma) return { next: at + comma[0].length };
  return matchAt(LAST_BRACE, text, at) || (mayBeLast && matchAt(END_OF_LINE, text, at)) ? { next: null } : null;
}

/** By kind, the signs that a quote in a text is one of a value: a colon before it, or a comma, a colon or a word with a colon after it. */
const SIGNS = KINDS.map((kind) => new RegExp(`:\\s*[${kind}]|[${kind}]\\s*(?:[\\p{L}\\p{N}_\\\\]+\\s*)?:|[${kind}]\\s*,`, 'u'));

/** Whether the quotes in a text, without the escaped ones, tell that a comma, a colon or a quote is missing. */
const isBroken = (text, kind) => text.split('"').length % 2 === 0 || SIGNS[KINDS.indexOf(kind)].test(text);

/** A text as JSON reads it, from between its quotes, or null. */
function textOf(raw, kind) {
  if (isBroken(raw.replace(/\\[^]/g, ''), kind)) return null;
  const escaped = raw.replace(/\\[^]|"/g, (part) => (part === '"' ? '\\"' : part === "\\'" ? "'" : part));
  try { return JSON.parse(mended(`"${escaped}"`)); } catch { return null; }
}

/** The value that begins at `at`, as { value, next }, or null when it does not fit. `mayBeLast`: the row may end there without a brace. */
function valueAt(text, at, mayBeLast) {
  const word = matchAt(WORD_VALUE, text, at);
  if (word) {
    const after = behind(text, at + word[0].length, mayBeLast);
    return after && { value: JSON.parse(word[0].toLowerCase()), ...after };
  }
  const kind = KINDS.find((quotes) => quotes.includes(text[at]));
  if (!kind) return null;
  let isFirst = true; // of the quotes that may close it
  for (let i = at + 1; i < text.length; i += 1) {
    if (text[i] === '\\') i += 1;
    else if (kind.includes(text[i])) {
      const after = behind(text, i + 1, mayBeLast && isFirst && CLEAR_KINDS.includes(kind));
      if (after) {
        const value = textOf(text.slice(at + 1, i), kind);
        return value === null ? null : { value, ...after };
      }
      isFirst = false;
    }
  }
  return null;
}

/** The fields of the row that begins at `start`, as [name, value], or null when anything in it does not fit. */
function rowAt(text, start, lastName) {
  const fields = /** @type {[string, unknown][]} */ ([]);
  for (let at = start; at !== null;) {
    const named = matchAt(NAME, text, at);
    if (!named) return null;
    const name = named[1].replace(/["'“”‘’]/g, '').replace(/\\{2}_/g, '_');
    const said = valueAt(text, at + named[0].length, isSameName(name, lastName));
    if (!said) return null;
    fields.push([name, said.value]);
    at = said.next;
  }
  return fields;
}

/** A text with as many full stops in place of a part of it, so that every place in it stays. */
const without = (text, { source }) => text.replace(source, () => '.'.repeat(source.length));

/** Where a row begins, or null: after a brace that stands in no other object, or where a line or a code block begins and none is open. */
function startOfRow(text) {
  let outside = text;
  let open = text.length; // the first brace that never closes
  for (let brace = text.indexOf('{'); brace >= 0; brace = outside.indexOf('{', brace + 1)) {
    if (matchAt(NAME, text, brace + 1)) return brace + 1;
    const source = objectAt(outside, brace);
    if (source) outside = outside.slice(0, brace) + '.'.repeat(source.length) + outside.slice(brace + source.length);
    else open = Math.min(open, brace);
  }
  const line = ROW_ON_LINE.exec(outside);
  return line && line.index < open ? line.index + line[0].length : null;
}

/** How often a text names a field with a colon behind it, with or without quotes. */
function timesNamed(text, name) {
  const quoted = `[${ANY_QUOTE}]${nameIn(name)}\\\\?[${ANY_QUOTE}]`;
  const plain = `(?:^|[^\\p{L}\\p{N}_\\\\])${nameIn(name)}`; // a word of its own
  return [...text.matchAll(new RegExp(`(?:${quoted}|${plain})\\s*:`, 'giu'))].length;
}

const valuesOf = (fields, name) => fields.filter((field) => isSameName(field[0], name)).map((field) => field[1]);

/**
 * The second reading, for a reply without an object that answers: its fields as [name, value], or null when there is any
 * doubt. Every asked name with a colon must be that of its own field.
 * @param {string} text
 * @param {{ object: object, source: string }[]} objects those of objectsIn
 * @param {string[]} names the asked ones, in the order of the question
 * @param {(name: string, value: unknown) => boolean} isRepeated whether a value only repeats the template
 * @returns {[string, unknown][]|null}
 */
function readAgain(text, objects, names, isRepeated) {
  const isAsked = (fields) => names.some((name) => valuesOf(fields, name).length > 0);
  const isTemplate = (fields) => names.every((name) => valuesOf(fields, name).every((value) => isRepeated(name, value)));
  const asked = objects.filter(({ object }) => isAsked(Object.entries(object)));
  if (!asked.every(({ object }) => isTemplate(Object.entries(object)))) return null;
  const said = asked.reduce(without, text); // the template names nothing
  const alone = objects.map(({ object }) => Object.values(object)).filter((values) => values.length === 1);
  const inside = alone.map(([value]) => /** @type {[string, unknown][]} */ (Object.entries(value ?? {}))).find(isAsked);
  const start = startOfRow(objects.reduce(without, text));
  const fields = inside ?? (start === null ? null : rowAt(said, start, names[names.length - 1]));
  if (!fields) return null;
  const isOnce = (name) => valuesOf(fields, name).length < 2 && valuesOf(fields, name).length === timesNamed(said, name);
  return names.every(isOnce) ? fields : null;
}

// --- core/communication/ask.js
// Closed questions: the Kin completes one line of JSON, and only what it clearly filled in counts.

const slot = (field) => (field === TEXT ? '[...]' : `[${field.join('|')}]`);

/** A line for the Kin, in a question or a note. Nothing in it can pass for JSON or a slot; Kindroid removes angle brackets. */
const plainLine = (line) => line.replace(/"/g, "'").replace(/[<>[\]{}\s\p{Cc}]+/gu, ' ').trim();

/**
 * The text of a closed question.
 * @param {{ title: string, lines: string[], fields: Record<string, string[]|'text'> }} question
 *   `fields` maps a name to its options, or to TEXT. The option `unknown` is how the Kin says that it cannot tell
 */
function closedPrompt({ title, lines, fields }) {
  const kinds = Object.values(fields);
  const how = [kinds.some((kind) => kind !== TEXT) && 'one of its options', kinds.includes(TEXT) && 'a short text'].filter(Boolean).join(' or ');
  const template = Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, slot(field)]));
  const prompt = [
    ...[title, ...lines].map(plainLine),
    `Replace each [...] with ${how}. Answer only with the JSON on one line.`,
    JSON.stringify(template),
  ].join('\n');
  if (prompt.length > ASK_LENGTH) throw new TypeError('the question is too long');
  return prompt;
}

const compact = (text) => text.toLowerCase().replace(/\s/g, '');
const withoutStop = (value) => value.trim().replace(/\.$/, '').trim();
/** Whether a value only repeats the template. */
const repeatsSlot = (value, field) => typeof value === 'string' && compact(withoutStop(value)) === compact(withoutStop(slot(field)));
const isUnfilled = (value, field) => repeatsSlot(value, field) ||
  (field === TEXT && typeof value === 'string' && /^([\s[\].…]*|\[a short text\])$/i.test(withoutStop(value)));

/** A value without the pair of brackets around the whole of it, that the Kin left from the template, or a full stop after them. */
const withoutSlot = (value) => value.trim().replace(/^\[((?:[^[\]]|\[[^[\]]*\])*)\]\s*\.?$/, '$1').trim();

/** What may follow an option: nothing, or a comma, a parenthesis or a dash, and its explanation. A hyphen is a dash only beside a space. */
const AFTER_OPTION = /^(?:$|\s*[,(]|\s*(?![-‐‑])\p{Pd}|\s+[-‐‑]|[-‐‑]\s)/u;
/** A word. What a hyphen joins is one. */
const WORD = /[\p{L}\p{M}\p{N}]+(?:[-‐‑][\p{L}\p{M}\p{N}]+)*/gu;
/** The words of a text, each with a space around it. */
const wordsOf = (text) => ` ${(text.match(WORD) ?? []).join(' ')} `;
/** A word in lower case, with JSON's own words for yes and no as those. */
const asOption = (word) => (word === 'true' ? YES : word === 'false' ? NO : word);

/**
 * The option that a value (in lower case) says, or null. With another one in the explanation, nothing is clear. A yes with
 * an explanation is YES_EXPLAINED where the options are STILL_SAME.
 */
function optionOf(value, options) {
  const names = options.map((option) => option.toLowerCase());
  const said = names.findIndex((name) => value.startsWith(name) && AFTER_OPTION.test(value.slice(name.length)));
  if (said < 0) return null;
  const explanation = wordsOf(value.slice(names[said].length));
  if (names.some((name, i) => i !== said && explanation.includes(wordsOf(name))) || names[said] === 'unknown') return null;
  return options === STILL_SAME && options[said] === YES && explanation.trim() ? YES_EXPLAINED : options[said];
}

/** A text of the Kin; one that is too long ends after its last whole word that has room, or within its first one. */
function shortened(text) {
  const characters = [...text];
  if (characters.length <= ANSWER_LENGTH) return text;
  const room = ANSWER_LENGTH - GOES_ON.length;
  const words = /^(.*\S)\s/su.exec(characters.slice(0, room + 1).join('')); // one more: it may be the space behind the last word
  return (words ? words[1] : characters.slice(0, room).join('')) + GOES_ON;
}

/** What one value says, or null when it says nothing that can be used. */
function understood(value, field) {
  if (field === TEXT) {
    const text = typeof value === 'string' ? withoutSlot(value) : 'unknown';
    return /^(unknown|null)[.!]?$/i.test(text) ? null : shortened(text);
  }
  if (typeof value !== 'string' && typeof value !== 'boolean') return null;
  const said = withoutStop(withoutSlot(String(value))).toLowerCase().replace(WORD, asOption);
  return optionOf(said, field);
}

/**
 * What a reply fills in, by field: every different value once, null for unknown. None when it is said in a part that is
 * broken, unless the second reading reads the whole of it.
 */
function saidIn(reply, fields) {
  const text = reply.slice(0, REPLY_LENGTH);
  const objects = objectsIn(text);
  const again = readAgain(text, objects, Object.keys(fields), (name, value) => repeatsSlot(value, fields[name]));
  const all = again ?? objects.flatMap(({ object }) => Object.entries(object));
  return Object.fromEntries(Object.entries(fields).map(([name, field]) => {
    const said = all.filter(([own]) => isSameName(own, name)).map(([, value]) => value);
    const mentions = (where) => [...where.matchAll(new RegExp(`["“”]${nameIn(name)}["“”]\\s*:`, 'gi'))].length;
    // None said twice, or in a part that was not read.
    const isClear = again !== null || mentions(text) === mentions(JSON.stringify(objects.map(({ object }) => object)));
    const filled = new Set(said.filter((value) => !isUnfilled(value, field)).map((value) => understood(value, field)));
    if (filled.has(YES_EXPLAINED)) filled.delete(YES); // the same yes, once without the explanation
    return [name, isClear ? [...filled] : []];
  }));
}

/**
 * The fields of a reply, each `null` when it is unknown. A field that is said twice with different values, or once more
 * in a part that is broken or cut off, is unknown too: choosing one would be a guess.
 * @param {string} reply
 * @param {Record<string, string[]|'text'>} fields the ones given to closedPrompt
 */
function readAnswer(reply, fields) {
  return Object.fromEntries(Object.entries(saidIn(reply, fields)).map(([name, values]) => [name, values.length === 1 ? values[0] : null]));
}

const BETWEEN = '[\\s_\\\\\\p{Pd}]*'; // a space, a hyphen, a backslash, or nothing
const SIGN = '[^\\p{L}\\p{N}]'; // or a space: all that is no letter or digit
const SIGNS_IN_NAME = '[^\\p{L}\\p{N}:]*'; // a colon ends a name: {"dream":"Ed ..."} does not name `dreamed`
const QUOTE = `[${CLEAR_KINDS.join('')}]`;
const SIGNS_IN_QUOTES = `[^\\p{L}\\p{N}${CLEAR_KINDS.join('')}]*`;

/** The pattern of a name of one word, with any signs in it, in double quotes or with a colon behind it. */
function asField(name) {
  const word = [...name].join(SIGNS_IN_NAME);
  return `${QUOTE}${SIGNS_IN_QUOTES}${word}${SIGNS_IN_QUOTES}${QUOTE}|(?:^|${SIGN})${word}${SIGNS_IN_NAME}:`;
}

/**
 * Whether a reply names a field anywhere, also in another spelling. A name of one word is a word of the Kin too ("I dreamed
 * of..."), so that one must stand as a field.
 */
const isNamed = (name, reply) => new RegExp(name.includes('_') ? name.replaceAll('_', BETWEEN) : asField(name), 'iu').test(reply);

/**
 * readAnswer for a question about something saved: a field with options that the reply names nowhere, also not in a part
 * that is broken or in another spelling, is LEFT_OUT. That is not the same as unknown.
 */
function readCheck(reply, fields) {
  const isLeftOut = (name) => fields[name] !== TEXT && !isNamed(name, reply);
  return Object.fromEntries(Object.entries(readAnswer(reply, fields)).map(([name, value]) => [name, isLeftOut(name) ? LEFT_OUT : value]));
}

/** Whether a reply has the form of an answer: at least one field is clearly filled in, if only with unknown. */
const isReadable = (reply, fields) => Object.values(saidIn(reply, fields)).some((values) => values.length === 1);

// --- core/place/place.js
// Where each Kin is and what it is doing, and what an answer does to it. Texts stay as the Kin wrote them.

/** The words that say no place beside `same`: they name the field, or point to what was said. */
const PLACE_NAMES = ['place', 'spot', 'location', 'room', 'above', 'one'];

const NO_PLACE = { place: null, since: null, checkedAt: null, status: ANSWER_STATUS.UNCONFIRMED };

const isPlace = hasShape({
  place: orNull(isText), // null: only the action was ever known
  since: orNull(isIso),
  checkedAt: orNull(isIso),
  status: isOneOf(Object.values(ANSWER_STATUS)),
  action: orNull(isText), // null: the last answer did not say
  actionAt: orNull(isIso),
});

/** place.json as text (null: no file yet), as { v, places }: a place by the id of its Kin. Throws DamagedFile. */
const readPlaces = (text) => readByKin(text, { places: isPlace });

/**
 * What the Kin wrote, with the saved place in place of `same`. That is unknown when nothing is saved (null), or when the question
 * went without it: then nobody asked whether it is still so (`asked` undefined). Beside a yes that the Kin explained only the
 * word alone counts. A house is not the kitchen in it, so the last words of a place never name it again.
 */
function placeInFull(saved, asked, written) {
  const known = asked === undefined ? null : saved;
  const isExplained = asked === YES_EXPLAINED && saved !== null;
  const addsNothing = !isExplained && (pointsBack(written, PLACE_NAMES) || namesAgain(written, known));
  return addsNothing || isSameText(written, 'same') ? known : written;
}

/** Whether the Kin is still in the saved place: its own yes or no or, when it left that out, by the place that it wrote. */
function samePlace(saved, same, place) {
  if (same !== LEFT_OUT || place === null) return checkedYes(same, { place: saved }, { place });
  return isSameText(saved, place) ? YES : NO;
}

/**
 * What is known after an answer (`last` null: nothing before it), or null when nothing is. An old action never stays.
 * Without `same_place` in what was said (undefined) the question went without the saved place, so nothing says that it
 * still holds. LEFT_OUT is another thing: it was asked, and the Kin did not name it.
 */
function placeAfter(last, { same_place: said, place: written, action }, at) {
  const saved = isCurrent(last) ? last.place : null;
  const place = placeInFull(saved, said, written);
  if (last === null && place === null && action === null) return null;
  const now = { action, actionAt: action === null ? null : at };
  const same = samePlace(saved, said, place);
  if (place !== null && (saved === null || same === NO || same === undefined)) return { place, ...confirmedNow(at), ...now };
  return { ...(last ?? NO_PLACE), ...(saved !== null && checkedAgain(last, same, at)), ...now };
}

// --- core/place/question.js
// The question about place, action and sleep: the one the clock sends. Its words are the owner's: a change needs a new approval.

/** The question, for the directive. `saved` is the saved place, or null. */
const placeQuestion = (saved) => ({
  topic: 'place',
  saved,
  lines: [
    'Where are you now, what are you doing, and are you asleep?',
    '- In a scene: where it is now.',
    '- No scene: you decide, as your routine and the hour make likely.',
    '- Asleep: yes if you are sleeping, or went to sleep and would still be asleep at this hour. No if you are only resting.',
    '- Cannot tell: unknown.',
  ],
  still: 'Still in the saved place: answer yes in same_place and copy it.',
  fields: { place: TEXT, action: TEXT, asleep: YES_OR_NO },
});

// --- core/outfit/config.js
/** `lower` of an outfit whose `upper` is one piece for both, like a dress. */
const ONE_PIECE = 'one piece';

/** How the last question about the outfit went: `lastQuestion` in outfit.json, by Kin. It says nothing about the outfit. */
const LAST_QUESTION = {
  READ: 'read', // it was answered in a form that can be read, whatever the answer says
  UNREADABLE: 'unreadable', // it was answered, but not in that form
  FAILED: 'failed', // it did not get through
};

// --- core/outfit/outfit.js
// The outfit of each Kin, and what an answer does to it. Texts stay as the Kin wrote them.

/** The words that name nothing worn beside `same`: they point to the whole outfit, or name a part. */
const WHOLE = ['outfit', 'clothes'];
const PARTS = { upper: ['top'], lower: ['bottom', 'bottoms'], shoes: ['shoes'], accessories: ['accessory', 'accessories'] };
const NOTHING_KNOWN = { upper: null, lower: null, shoes: null, accessories: null };
const hasClothes = ({ upper, lower }) => upper !== null || lower !== null;

const isInShape = hasShape({
  upper: orNull(isText), // null in a part: the Kin did not say
  lower: orNull(isText), // or ONE_PIECE
  shoes: orNull(isText),
  accessories: orNull(isText),
  since: isIso,
  checkedAt: isIso,
  status: isOneOf(Object.values(ANSWER_STATUS)),
});

/**
 * outfit.json as text (null: no file yet), as { v, outfits, lastQuestion }: by the id of its Kin an outfit, and one of
 * LAST_QUESTION, which is there without an outfit too. Throws DamagedFile.
 */
const readOutfits = (text) => readByKin(text, {
  outfits: (outfit) => isInShape(outfit) && hasClothes(outfit),
  lastQuestion: isOneOf(Object.values(LAST_QUESTION)),
});

/** Whether a part names something that is worn. */
const isGarment = (part) => part !== null && !/^none\.?$/i.test(part.trim());

const saysOnePiece = (part) => part !== null && /^one[\s\p{Pd}]*piece\.?$/iu.test(part.trim());

/** `upper` and `lower` as the Kin meant them: one piece stands in `upper`, however it was written. */
function clothesOf({ upper, lower }) {
  const isMarked = saysOnePiece(upper) || saysOnePiece(lower);
  const [top, bottom] = [upper, lower].map((part) => (saysOnePiece(part) ? null : part));
  const piece = top ?? bottom;
  const isOne = isGarment(piece) && (isMarked || isSameText(top, bottom));
  return isOne ? { upper: piece, lower: ONE_PIECE } : { upper: top, lower: bottom };
}

/** The clothes that stay after a yes: word for word, and only a part that was unknown is filled in. */
function clothesKept({ upper, lower }, said) {
  const isOther = said.lower === ONE_PIECE && !isSameText(said.upper, upper ?? lower); // one piece says nothing about a shirt
  return isOther ? { upper, lower } : clothesOf({ upper: upper ?? said.upper, lower: lower ?? said.lower });
}

/** An outfit with the saved text in the parts for which `isSaved` holds, and what the Kin wrote in the others. */
const withSaved = (known, written, isSaved) => (
  Object.fromEntries(Object.keys(PARTS).map((part) => [part, isSaved(part) ? known[part] : written[part]])));

/**
 * What the Kin wrote in every part, with the saved text in place of `same`, which is unknown where nothing is saved. Beside a yes
 * that it explained only the word alone counts. A saved dress stays when it is named below `upper`, if that names no garment.
 */
function partsInFull(saved, asked, written) {
  const known = saved ?? NOTHING_KNOWN;
  const { upper, lower } = written;
  const alone = withSaved(known, written, (part) => isSameText(written[part], 'same'));
  if (asked === YES_EXPLAINED) return alone;
  const addsNothing = (part, words) => {
    const isNone = known[part] !== null && !isGarment(known[part]); // `same shoes` and `same clothes` say that there are some
    return pointsBack(written[part], isNone ? [] : [...PARTS[part], ...words]) || namesAgainInShort(written[part], known[part]);
  };
  const isUpper = addsNothing('upper', ['above', 'one', ...WHOLE]);
  const isBare = !isGarment(upper) || saysOnePiece(upper);
  const isSameAbove = isUpper || (!isBare && isSameText(upper, known.upper));
  const full = withSaved(known, written, (part) => (part === 'upper' ? isUpper : addsNothing(part, isSameAbove ? WHOLE : [])));
  if (known.lower !== ONE_PIECE) return full;
  if (!isBare && !isSameAbove) return { ...full, lower: alone.lower }; // the dress may still be worn below a jacket
  const isNamed = [known.upper, ONE_PIECE].some((name) => namesAgainInShort(lower, name));
  return isNamed ? { ...full, lower: ONE_PIECE, upper: isBare ? known.upper : full.upper } : full;
}

/** Whether the Kin still wears the saved outfit: its own yes or no or, when it left that out, by the parts that it named. */
function sameOutfit(saved, same, worn) {
  if (same !== LEFT_OUT || !hasClothes(worn)) return checkedYes(same, saved, worn);
  const isSaved = Object.entries(worn).every(([part, text]) => text === null || isSameText(saved[part], text));
  return isSaved ? YES : NO;
}

/** What is known after an answer (`last` null: nothing before it), or null when nothing is. */
function outfitAfter(last, { same_outfit: said, ...written }, at) {
  const saved = isCurrent(last) ? last : null;
  const { upper, lower, shoes, accessories } = partsInFull(saved, said, written);
  const clothes = clothesOf({ upper, lower });
  const worn = { ...clothes, shoes, accessories };
  const same = isCurrent(last) ? sameOutfit(last, said, worn) : NO; // without one that can be the same, any other is new
  if (hasClothes(worn) && same === NO) return { ...worn, ...confirmedNow(at) };
  if (!isCurrent(last)) return last;
  const checked = { ...last, ...checkedAgain(last, same, at) };
  if (same !== YES) return checked;
  return { ...checked, ...clothesKept(last, clothes), shoes: last.shoes ?? shoes, accessories: last.accessories ?? accessories };
}

// --- core/sleep/config.js
// The settings of the sleep: every value it decides with. The longest rest is the clock's.

/** What is saved of a sleep counts this long after the last clear answer, or after the hour of waking up. */
const COUNTS_MS = 12 * HOUR_MS;

/** A last answer further ahead was written by a clock that was wrong. A test compares it with the clock's own limit. */
const ANSWER_AHEAD_MAX_MS = 15 * MINUTE_MS;

/** Who sleeps again this soon after the end of a sleep is still in the same sleep. */
const SAME_SLEEP_MS = 90 * MINUTE_MS;

/** The questions about the hour of waking up that get a reply, in one sleep. */
const WAKE_QUESTIONS_MAX = 3;

/** The Kin is told of a sleep until this many hours after its end. */
const NOTE_HOURS = 12;

/** The one question that may follow a send. */
const FOLLOWS = { WAKE_TIME: 'wake_time', OUTFIT: 'outfit', DREAM: 'dream', NOTHING: 'nothing' };

// --- core/sleep/sleep.js
// The sleep of each Kin, what an answer does to it, and what follows it. Whether it sleeps is what the Kin says, with yes
// or no: nothing is read from its other words.
//
// `slot` is the quarter hour of the send, an ISO string: it is the "now" of an answer, not the moment of the reply.

const isYesNo = isOneOf([true, false]);
const isDream = hasShape({ said: isOneOf(YES_OR_NO), text: orNull(isText) });
const isSleep = hasShape({
  isAsleep: isYesNo,
  status: isOneOf([ANSWER_STATUS.CONFIRMED, ANSWER_STATUS.UNCONFIRMED]),
  checkedAt: isIso, // the last clear answer
  since: orNull(isIso), // the last sleep; null when none is known
  until: orNull(isIso), // null while it goes on
  wakeAt: orNull(isIso), // the hour of waking up, as the Kin gave it
  wakeQuestions: isCount, // the ones about that hour that got a reply in this sleep
  isOutfitAsked: isYesNo, // since the Kin fell asleep, the last time in this sleep
  dream: orNull((v) => isDream(v) && (v.said === YES) === (v.text !== null)), // of this sleep; null while the Kin gave no reply about it
  dreamQuestions: isCount, // the ones about the dream that went out in this sleep, with a reply or without
  earlierDream: orNull(hasShape({ text: isText, until: isIso })), // that counted when it began, and the end of its own sleep
});

/** Whether the times fit together: a sleep that goes on has only a beginning, and one that is over has an end too. */
const isWhole = ({ isAsleep, since, until }) => (isAsleep ? since !== null && until === null : (until === null) === (since === null));

/** sleep.json as text (null: no file yet), as { v, sleeps }: a sleep by the id of its Kin. Throws DamagedFile. */
const readSleeps = (text) => readByKin(text, { sleeps: (sleep) => isSleep(sleep) && isWhole(sleep) });

/** What is saved of a Kin's sleep (or null) while it still counts, else null: too old, or written by a clock that was ahead. */
function sleepNow(saved, now) {
  if (!saved) return null;
  const checked = Date.parse(saved.checkedAt);
  const last = saved.wakeAt === null ? checked : Math.max(checked, Date.parse(saved.wakeAt));
  const at = new Date(now).getTime();
  return at < last + COUNTS_MS && checked <= at + ANSWER_AHEAD_MAX_MS ? saved : null;
}

// What an answer does. `last` is what counts of the sleep before it (sleepNow), or null. `said` is yes, no, or anything
// else that is no clear answer.

const NO_SLEEP = {
  since: null, until: null, wakeAt: null, wakeQuestions: 0, isOutfitAsked: false, dream: null, dreamQuestions: 0, earlierDream: null,
};

const stillToCome = (wakeAt, slot) => (wakeAt !== null && wakeAt > slot ? wakeAt : null);

/** Whether a yes goes on with the last sleep: the Kin sleeps already, or was awake only for a while. */
const isSameSleep = ({ isAsleep, until }, slot) => (
  isAsleep || (until !== null && Date.parse(slot) - Date.parse(until) <= SAME_SLEEP_MS));

/**
 * The end of a sleep at the first no: the hour of waking up, when it came after the last yes, or the send itself. Never before
 * its beginning: a clock can step back between two answers.
 */
function endOf({ since, checkedAt, wakeAt }, slot) {
  const end = wakeAt !== null && wakeAt > checkedAt && wakeAt <= slot ? wakeAt : slot;
  return end < since ? since : end;
}

/**
 * What a yes goes on with: the last sleep, or a new one. An hour of waking up that is over was wrong. A Kin that was awake in
 * between may have changed its clothes, so the outfit is asked again.
 */
function sleepOf(last, slot, earlierDream) {
  if (last === null || !isSameSleep(last, slot)) {
    return { ...NO_SLEEP, since: slot, earlierDream: earlierDream && { text: earlierDream.text, until: earlierDream.until } };
  }
  return { ...last, until: null, wakeAt: stillToCome(last.wakeAt, slot), isOutfitAsked: last.isAsleep && last.isOutfitAsked };
}

/**
 * What is known of the sleep after an answer, or null when nothing is.
 * @param {any} last
 * @param {any} said
 * @param {string} slot
 * @param {{ text: string, until: string }|null} [earlierDream] the dream that counts just before the answer, which the dream
 *   decides (src/core/dream/). Only a yes that begins a new sleep saves it
 */
function sleepAfter(last, said, slot, earlierDream = null) {
  const checked = { status: ANSWER_STATUS.CONFIRMED, checkedAt: slot };
  if (said === YES) return { ...sleepOf(last, slot, earlierDream), isAsleep: true, ...checked };
  if (said === NO) {
    const end = last?.isAsleep ? { until: endOf(last, slot) } : {};
    return { ...(last ?? NO_SLEEP), ...end, isAsleep: false, ...checked };
  }
  return last && { ...last, status: ANSWER_STATUS.UNCONFIRMED };
}

/**
 * Until when nothing is to be asked after an answer, or null. Only a sleep that was saved before that send gives a rest:
 * one yes by mistake must not silence the app for a night. Without a known time zone there is none.
 */
const restAfter = (last, said, slot, tz) => (tz && said === YES && last?.isAsleep ? stillToCome(last.wakeAt, slot) : null);

/**
 * The one question that follows a send: one of FOLLOWS. `entry` is what was saved after the answer; null also when it could
 * not be saved, and then a yes is followed by nothing. `isDreamDue`: whether the dream of that sleep is to be asked now, which
 * the dream decides (src/core/dream/). It takes the place of the outfit after a no.
 */
function whatFollows(entry, said, tz, isDreamDue = false) {
  if (said === NO && isDreamDue) return FOLLOWS.DREAM;
  if (said !== YES) return entry?.isAsleep ? FOLLOWS.NOTHING : FOLLOWS.OUTFIT;
  if (entry === null) return FOLLOWS.NOTHING;
  if (tz && entry.wakeAt === null && entry.wakeQuestions < WAKE_QUESTIONS_MAX) return FOLLOWS.WAKE_TIME;
  return entry.isOutfitAsked ? FOLLOWS.NOTHING : FOLLOWS.OUTFIT;
}

/** The sleep after a reply to the question about the hour of waking up. `wakeAt` null: the reply held no usable one. */
const withWakeTime = (entry, wakeAt) => ({ ...entry, wakeAt, wakeQuestions: entry.wakeQuestions + 1 });

/** The sleep after a reply about its dream: { said, text }, with a text exactly when `said` is yes. */
const withDream = (entry, dream) => ({ ...entry, dream });

/** The sleep when its dream is about to be asked: that counts, whatever becomes of the question. */
const withDreamAsked = (entry) => ({ ...entry, dreamQuestions: entry.dreamQuestions + 1 });

/** The sleep when the outfit is about to be asked: that counts, also when the question then fails. Awake it is always asked. */
const withOutfitAsked = (entry) => (entry?.isAsleep ? { ...entry, isOutfitAsked: true } : entry);

// --- core/dream/config.js
// The settings of the dream: every value it decides with.

/** Only a sleep that lasted this long is asked for its dream. */
const DREAM_SLEEP_MS = 3 * HOUR_MS;

/** After the end of the sleep, the dream is asked for this long. */
const DREAM_ASK_MS = 3 * HOUR_MS;

/** The questions about the dream of one sleep, with a reply or without. */
const DREAM_QUESTIONS_MAX = 3;

/** The Kin is told of its dream until this many hours after the end of the sleep; a dream from before a nap counts as long. */
const DREAM_NOTE_HOURS = 12;

/** What the Kin writes in place of a dream when there was none: the question asks for this word. */
const NO_DREAM = 'none';

// --- core/dream/dream.js
// The dream of a Kin's last sleep: when it is asked, and what a reply about it saves. Whether it dreamed is what the Kin
// says, with yes or no: nothing is read from its other words.

/** Whether a sleep that is over was long enough for a dream of its own. */
const isLong = ({ since, until }) => Date.parse(until) - Date.parse(since) >= DREAM_SLEEP_MS;

/**
 * Whether the dream of a sleep is to be asked at a moment (a Date or an ISO string): it was long enough, it ended a short
 * time before, the Kin gave no reply about it yet, and it was not asked too often. An end that is still to come was written
 * by a clock that was ahead.
 * @param {{ since: string, until: string|null, dream: object|null, dreamQuestions: number }|null} sleep `until` is null while
 *   the Kin sleeps, and when no sleep is known
 * @param {Date|string} at in a send its quarter hour, as for every rule of the sleep
 */
function isDreamDue(sleep, at) {
  if (!sleep || sleep.until === null || sleep.dream !== null || sleep.dreamQuestions >= DREAM_QUESTIONS_MAX) return false;
  const ago = new Date(at).getTime() - Date.parse(sleep.until);
  return isLong(sleep) && ago >= 0 && ago <= DREAM_ASK_MS;
}

/**
 * What a reply saves of the dream: { said, text }, with a text only when `said` is yes. A Kin that wrote its dream and left
 * `dreamed` out did tell one.
 * @param {{ dreamed: string|null, dream: string|null }} answer as readCheck reads it, also from an empty reply
 */
function dreamOf({ dreamed, dream }) {
  if (dreamed === NO) return { said: NO, text: null };
  const isTold = (dreamed === YES || dreamed === LEFT_OUT) && dream !== null && !isSameText(dream, NO_DREAM);
  return isTold ? { said: YES, text: dream } : { said: UNKNOWN, text: null };
}

/** Whether a dream is still told at a moment. `until`: the end of the sleep that it belongs to. */
const isStillTold = ({ until }, at) => new Date(at).getTime() < Date.parse(until) + DREAM_NOTE_HOURS * HOUR_MS;

/**
 * The dream that counts at a moment, as { text, until, isEarlier }, or null: that of the last sleep or, when that was only a
 * nap, the one from before it. `until` is the end of the sleep that the dream belongs to. While the Kin sleeps none counts.
 * @param {{ since: string, until: string|null, dream: { text: string|null }|null,
 *   earlierDream: { text: string, until: string }|null }|null} sleep what is saved of the last sleep, while it counts
 * @param {Date|string} at
 */
function dreamNow(sleep, at) {
  if (!sleep || sleep.until === null) return null;
  const { until, dream, earlierDream } = sleep;
  if (dream !== null && dream.text !== null) return { text: dream.text, until, isEarlier: false };
  const isEarlier = earlierDream !== null && !isLong(sleep) && isStillTold(earlierDream, at);
  return isEarlier ? { ...earlierDream, isEarlier } : null;
}

// The end of a dream that needs no full stop: a sign that ends a sentence, and the quotes and brackets that close behind it.
const ENDED = /[.?!…]["'\p{Pf}\p{Pe}]*$/u;

/** A dream as the app writes it, in the note and on the panel: on one line, as a note must be, and with a full stop when it has no end. */
function dreamSentence(text) {
  const line = text.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  return ENDED.test(line) ? line : `${line}.`;
}

// --- screen/config.js
// The times and limits of the panel. What the slider offers belongs to the clock (core/clock/config.js), the names of
// the files to core/saved.js, colours and measures to screen/clock.css.

// Asking Kindroid
const ANSWER_MS = 8 * SECOND_MS; // the longest wait for an answer
const QUIET_MS = 1.5 * SECOND_MS; // a save that ends within this is not read aloud
const RESEND_MS = 1500; // a question goes again: the page may not listen yet when the panel starts

// When a send counts as lost
const LATE_MS = 5 * MINUTE_MS; // after this long without a sign, Kindroid did not start the app
const RUN_ENDS_MS = 2 * MINUTE_MS; // a run is ended by then: run.timeout in kin.json
const CUT_OFF_MS = RUN_ENDS_MS + MINUTE_MS; // no run lives this long, so an older `sending` was cut off

// When the files are read again
const READ_EVERY_MS = MINUTE_MS;
// What was read is fresh until the next reading has its answer. Older than that, the phone slept or the readings fail.
const FRESH_MS = READ_EVERY_MS + ANSWER_MS;
const AFTER_SEND_MS = [30 * SECOND_MS, 2 * MINUTE_MS, LATE_MS]; // extra readings after a planned send

// The two tests
const TEST_READS = 3;
const KIN_TEST_MS = 3.5 * MINUTE_MS; // it may first wait for a run of the clock; then the button is free again

// What a day of sending asks
const DAY_MS = 24 * HOUR_MS;
const DAY_MIN = DAY_MS / MINUTE_MS;
const SEND_QUESTIONS = 2; // at most: place, action and sleep, then the outfit, the hour of waking up or the dream

const LOG_LINES = 6; // of the list of sends
const MOVED_PX = 8; // a finger that moved less than this is a tap
const SLIDER_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']; // the browser's own

// --- screen/bridge.js
// The panel's side of the Workshop frame: messages to the page around it (Kindroid guide, "A screen").

/**
 * The list of Kins as the page sent it: from a Kin's chat with that Kin as `current`, from a group chat with only its Kins. When
 * the message does not tell the chat, neither does this: the panel was opened from Apps, or the page sent the list by itself.
 */
function listOf({ kins, current }) {
  const chat = { current: typeof current === 'string' ? current : null, isGroup: Boolean(current && current.group) };
  return {
    kins: kins.filter((kin) => kin && typeof kin.id === 'string')
      .map(({ id, name }) => ({ id, name: typeof name === 'string' && name.trim() ? name.trim() : 'Kin without a name' })),
    ...((chat.current || chat.isGroup) && chat),
  };
}

/**
 * The questions for files. The page may not listen yet when the panel starts, so all go again and again until it has answered
 * one of them. After that each goes once: a slow Kindroid would only get slower.
 */
function fileQuestions(send) {
  const open = new Map(); // those without an answer, with a number in the order in which they went out last
  let sent = 0;
  const goOut = (messages) => messages.forEach((message) => { open.set(message, sent += 1); send(message); });
  const again = setInterval(() => goOut([...open.keys()]), RESEND_MS);
  let isListening = false;
  return {
    ask: (message) => goOut([message]),
    giveUp: (message) => open.delete(message),

    /** The page answered this one, so it has heard everything since then. It may have missed what went out before. */
    hear(message) {
      const heard = open.get(message);
      open.delete(message);
      if (isListening) return;
      isListening = true;
      clearInterval(again);
      goOut([...open].filter(([, number]) => number < heard).map(([missed]) => missed));
    },
  };
}

/** The connection, or null when the panel is not inside Kindroid. `onKins({ kins, current, isGroup })` hears every list of Kins. */
function connect(win, onKins) {
  const page = win.parent;
  if (!page || page === win) return null;
  const send = (message) => page.postMessage(message, '*');
  const files = fileQuestions(send);
  const waiting = new Map();
  const opened = `clock-${Date.now()}-`;
  let lastId = 0;
  let kinsAgain = null; // the timer that asks for the list of Kins until it comes

  win.addEventListener('message', ({ source, data }) => {
    if (source !== page || !data || typeof data !== 'object') return;
    if (data.kin === 'kins') {
      if (data.ok === false || !Array.isArray(data.kins)) return;
      clearInterval(kinsAgain);
      onKins(listOf(data));
      return;
    }
    const request = waiting.get(data.id);
    if (!request || request.kin !== data.kin || request.path !== data.path || request.name !== data.name) return;
    waiting.delete(data.id);
    request.answer(data);
  });

  return {
    /** Asks for the list of Kins, again and again until it comes, for as long as a file is waited for. The page has it at hand. */
    askKins() {
      const ask = () => send({ kin: 'kins' });
      ask();
      clearInterval(kinsAgain);
      const again = setInterval(ask, RESEND_MS);
      kinsAgain = again;
      setTimeout(() => clearInterval(again), ANSWER_MS);
    },

    /** The text of a file, null when it does not exist yet. Rejects when it could not be read. */
    read: (path) => new Promise((resolve, reject) => {
      const message = { kin: 'files.read', path, id: opened + (lastId += 1) };
      const finish = (data) => {
        clearTimeout(limit);
        waiting.delete(message.id);
        if (data && data.ok !== false && (data.body === null || typeof data.body === 'string')) resolve(data.body);
        else reject(new Error(`${path} was not read`));
      };
      const limit = setTimeout(() => { files.giveUp(message); finish(null); }, ANSWER_MS);
      waiting.set(message.id, { kin: message.kin, path, answer: (data) => { files.hear(message); finish(data); } });
      files.ask(message);
    }),

    /** Whether the file was saved. A page that never answers leaves this open: the caller decides how long to wait. */
    write: (path, body) => new Promise((resolve) => {
      const message = { kin: 'files.write', path, body, id: opened + (lastId += 1) };
      waiting.set(message.id, { kin: message.kin, path, answer: (data) => resolve(data.ok !== false) });
      send(message);
    }),

    /** The summary the app's action ends with. It is asked once: a second message would run it twice. */
    act: (name, input) => new Promise((resolve) => {
      const message = { kin: 'action', name, input, id: opened + (lastId += 1) };
      waiting.set(message.id, { kin: message.kin, name, answer: (data) => resolve(data.summary) });
      send(message);
    }),
  };
}

// --- screen/view.js
// What the panel concludes from the saved files at this moment. The sentences about it are in texts.js.

/**
 * Kindroid's time at a moment of this phone, in ms, as far as the panel knows it: corrected by what the starts show
 * (aheadBy), and never before the last start that was saved. All saved times are judged by it.
 */
function kindroidTime(moment, { state, ahead }) {
  const lastStart = state && state.lastStartAt ? Date.parse(state.lastStartAt) : 0;
  return Math.max(moment - ahead, lastStart);
}

/** The run's record as it stands now: a send that is out for too long was cut off, even before the next run notes it. */
function stateNow(state, { readAt, now, ahead }) {
  if (!state || !state.sending) return state;
  const end = Date.parse(state.sending.at) + CUT_OFF_MS;
  // Only a record read after that time can tell.
  return kindroidTime(Math.min(readAt, now), { state, ahead }) < end ? state : closeCutOff(state);
}

/** Whether the app sends, by the choices as the panel shows them. As long as they cannot be read, nothing is sent. */
const isRunning = ({ settings }) => Boolean(settings) && settings.run === RUN.RUNNING;

/** The next send as ISO time, or null. A record that cannot be read says nothing about it. */
function nextSend(view) {
  const { settings, state, now } = view;
  if (!settings || !state) return null;
  const known = state.sending ? { ...state, retrySlot: null } : state; // that try is the one that is out now
  const time = kindroidTime(now, view);
  const next = nextSlot(settings, known, new Date(time));
  const soon = new Date(time + SLOT_MS);
  // Without a saved time to believe, the rule gives the quarter hour of now, whatever it is: the send goes at the next start.
  const isAnyStart = next !== null && next === slotOf(time) && next !== nextSlot(settings, known, soon);
  return isAnyStart ? slotOf(soon) : next;
}

/** Whether a record read long after the planned time still shows no start. */
function hasNoSign(view, next) {
  const limit = Date.parse(next) + LATE_MS;
  return kindroidTime(view.now, view) > limit && kindroidTime(view.readAt, view) >= limit;
}

/** Whether nobody can tell what became of the planned send: its time is long past, and the readings fail. */
const isUnknown = (view, next) => view.readFailed && next !== null && kindroidTime(view.now, view) > Date.parse(next) + LATE_MS;

/** The sends of this count, newest first: the log since Play after Stop, or since this Kin was chosen. */
function sendsSince(view) {
  const { settings, state, now } = view;
  if (!settings || !state) return [];
  const since = countedSince(settings, new Date(kindroidTime(now, view)));
  return state.log.filter(({ slot, result }) => result !== RESULT.MISSED && (since === null || slot >= since));
}

/** The one in the middle, by size. */
const middle = (numbers) => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)];

/** Whether the failures of the record belong to the count that runs now, and not to one before the last Play or another Kin. */
const isSameCount = (view) => !isNewCount(view.settings, view.state, new Date(kindroidTime(view.now, view)));

/** Whether the safety lock stops the usual sends now. */
function isHeld(view) {
  const { state } = view;
  return isRunning(view) && Boolean(state) && isLocked(state) && isSameCount(view);
}

/** Whether the app rests now: it asks nothing until the hour at which the Kin wakes up. */
function isAtRest(view) {
  const { settings, state, now } = view;
  return Boolean(settings && state) && isResting(settings, state, new Date(kindroidTime(now, view)));
}

/** Whether a Play is of use although the app runs: a new count ends the safety lock and a rest. */
const canPlaySooner = (view) => isHeld(view) || isAtRest(view);

/** Whether the chosen Kin is not on the list of a group: from there nobody knows whether it is attached. */
const isOutsideGroup = ({ kins, isGroup, kinId, kin }) => Boolean(kins && isGroup && kinId) && !kin;

/** Whether there is known to be no Kin to ask: the chosen one is not on the whole list, or none was chosen. */
const isGone = (view) => Boolean(view.kins) && !view.kin && !isOutsideGroup(view);

/** What stands between the question and the Kin now. The list of attached Kins is newer than what the run noted. */
function problemNow(view) {
  if (isGone(view)) return PROBLEM.NO_KIN;
  return isSameCount(view) ? view.state.problem : null;
}

const gotReply = ({ result }) => result === RESULT.OK || result === RESULT.DISCARDED;

/**
 * Whether the sends go on, as far as the panel knows: the app runs and does not rest, nothing failed, no lock holds, and the
 * newest send, of any count, got a reply.
 */
function goesOn(view) {
  const { isRunSaved, state } = view;
  if (!isRunning(view) || !isRunSaved || !state || canPlaySooner(view) || problemNow(view)) return false;
  const newest = state.log.find(({ result }) => result !== RESULT.MISSED);
  if (!newest || !gotReply(newest)) return false;
  return kindroidTime(view.now, view) <= Date.parse(nextSend(view)) + LATE_MS;
}

/** The last send since the count began. */
function lastSendOf(view) {
  const [last] = sendsSince(view);
  if (!last) return null;
  const ok = gotReply(last);
  const problem = Object.values(PROBLEM).includes(last.result) ? last.result : PROBLEM.FAILED;
  return { ok, ms: last.ms, problem: ok ? null : problem };
}

/** What the traffic light decides with. */
function factsOf(view) {
  const { state, kins, isGroup, kinId, kin, ping, readAt, failed } = view;
  const next = nextSend(view);
  const isStartMissing = next !== null && hasNoSign(view, next);
  const lastSend = isStartMissing ? null : lastSendOf(view); // after that, the last send says nothing about now
  // With several Kins and none chosen yet, nothing is wrong. The list of a group cannot tell that one is missing.
  const isAttached = kins && (kin || (!isGroup && (kinId || !kins.length))) ? Boolean(kin) : null;
  return {
    panel: ping,
    saveFailed: Boolean(failed),
    isRunning: isRunning(view),
    isAttached,
    isLocked: isHeld(view),
    isDamaged: state === null && readAt !== null,
    isStartMissing,
    lastSend,
  };
}

/**
 * How far the clock of this phone is ahead of Kindroid's, in ms, or below 0 behind it. A start tells it that was read at
 * `seenAt` and was not in the record at `missingAt` (null: nothing was read before), both by the phone. That gives only
 * bounds: `ahead`, what was thought until now, stays when it is within them. So it stays 0 for a clock that is right.
 */
function aheadBy(startAt, { missingAt, seenAt, ahead }) {
  const least = missingAt === null ? -Infinity : missingAt - Date.parse(startAt);
  const most = seenAt - Date.parse(startAt);
  if (least > most) return 0; // the phone's clock was set meanwhile
  const known = Math.max(least, Math.min(ahead, most));
  return known > 0 && known < TEST_MARGIN_MS ? 0 : known; // so little is no proof: a start is saved a moment after it began
}

/**
 * Until when the Kin test stays closed, in ms by the phone, or null. Kindroid skips a start while a test runs. The start
 * looked at is the last one that may be near by either clock. The record shows only the starts that saved something.
 */
function closedUntil({ state, now, ahead }) {
  const start = slotOf(now - Math.min(0, ahead) + TEST_GAP_MS);
  if (state && state.lastStartAt >= start) return null;
  const end = Date.parse(start) + START_DELAY_MS + TEST_MARGIN_MS + Math.max(0, ahead);
  return now < end ? end : null;
}

// --- screen/last-reply.js
// What the last reply to the clock's question says, and whether the files of the Kins hold it.

// All that the question of a send may ask; `same_place` is in it only when a place was saved (core/communication/directive.js).
const ASKED = /** @type {Record<string, string[]|'text'>} */ ({ same_place: STILL_SAME, ...placeQuestion(null).fields });

/** The last reply of this Kin and what it says: { reply, said }, `said` null when nothing in it could be read. Or null. */
function lastReply({ state, kinId }) {
  const reply = state && state.reply;
  if (!reply || reply.kinId !== kinId) return null;
  const { same_place, place, action, asleep } = readCheck(reply.text, ASKED);
  const said = { same_place, place, action, asleep };
  const isEmpty = Object.values(said).every((value) => value === null || value === LEFT_OUT);
  return { reply, said: isEmpty ? null : said };
}

/** The last reply of this Kin when nothing in it could be read, or null: what was read is in the cards of place and sleep. */
function unreadReply(view) {
  const last = lastReply(view);
  return last && !last.said ? last.reply : null;
}

/**
 * The last reply when a file (a KinFile) must hold what it says by now, or null. The run saves its files after the reply, so
 * only a reading from after the end of that run can tell.
 */
function replyToHold(view, { byKin, readAt }) {
  const last = lastReply(view);
  if (!last || !last.said || !byKin) return null;
  const { reply, said } = last;
  const endsAt = Math.min(Date.parse(view.state.lastStartAt), Date.parse(reply.at)) + RUN_ENDS_MS;
  return kindroidTime(readAt, view) < endsAt ? null : { reply, said };
}

const isSaved = (right, saved) => right === null || JSON.stringify(right) === JSON.stringify(saved);

/** The last reply when place.json does not hold what it says, or null. */
function unsavedReply(view, file) {
  const last = replyToHold(view, file);
  if (!last) return null;
  const { reply, said } = last;
  const saved = file.byKin[view.kinId] ?? null;
  if (saved && [saved.checkedAt, saved.actionAt].some((at) => at !== null && at >= reply.at)) return null;
  // LEFT_OUT may also mean that the question went without the saved place. Then `same` names nothing, and the run saved that.
  const readings = said.same_place === LEFT_OUT ? [said, { ...said, same_place: undefined }] : [said];
  return readings.some((one) => isSaved(placeAfter(saved, one, reply.at), saved)) ? null : reply;
}

/** The same for sleep.json. Its times are the quarter hour of the send, never the moment of the reply. */
function unsavedSleep(view, file) {
  const last = replyToHold(view, file);
  const send = view.state && view.state.log.find(({ result }) => result === RESULT.OK); // the one of that reply
  if (!last || !send) return null;
  const saved = file.byKin[view.kinId] ?? null;
  if (saved && saved.checkedAt >= send.slot) return null;
  return isSaved(sleepAfter(sleepNow(saved, send.slot), last.said.asleep, send.slot), saved) ? null : last.reply;
}

// --- screen/choice.js
// One kind of choice and its file: what is saved, what is on its way and what was not saved. No page elements here.

/** The contents of a file, or null when it is damaged. */
function opened(readFile, text) {
  try { return readFile(text); } catch (error) {
    if (error instanceof DamagedFile) return null;
    throw error;
  }
}

const isSame = (one, other) => JSON.stringify(one) === JSON.stringify(other);

class Choice {
  /**
   * `key` names the choice in the contents of the file at `path`, and `readFile` reads them. `isButton`: its first try does
   * not wait for the pause between two saves. `changed()` is called after a save has ended, well or not, and `reread()`
   * when only the file can tell what it holds.
   */
  constructor({ key, path, readFile, isButton = false }, { bridge, now, changed, reread }) {
    this.key = key;
    this.path = path;
    this.readFile = readFile;
    this.isButton = isButton;
    this.bridge = bridge;
    this.now = now;
    this.changed = changed;
    this.reread = reread;
    this.saved = null; // the contents as last read or confirmed; null until they were read
    this.pending = null; // the contents that are being saved
    this.tappedAt = 0; // when the person made that choice
    this.isWaiting = false; // whether a reading must tell first if it is needed (saveAfter)
    // the choice that was not saved: { content, isRefused }, and `isNeeded()` when nobody tapped it (saveAfter)
    this.failed = null;
    this.isDamaged = false;
    this.newest = null; // the newest save that was confirmed: { content, tappedAt }
    this.chosen = { content: null, order: 0, isSaved: false }; // the last choice of the person here, and the number of its save
    this.savedAt = 0; // when the last save began
    this.sent = 0; // saves are numbered, so a late answer is told from the newest one
    this.confirmed = 0;
    // the saves that may land, or have landed, over a newer one, by number: { content, landedBy }. `landedBy` is the number of
    // the last save when the answer came: one that is confirmed after that lies over it. Without an answer it may still land
    this.landing = new Map();
  }

  /** The contents as the panel shows them. */
  get content() { return this.pending || this.saved; }

  /** Whether a choice of that time may not be sent any more. A clock that went back says nothing, so then it may not. */
  isOver(tappedAt) {
    const passed = this.now() - tappedAt;
    return passed < 0 || passed >= ANSWER_MS;
  }

  /** Whether the file is damaged and nothing is being saved over it. */
  get isUnusable() { return this.isDamaged && !this.pending; }

  /** Changes with every save and every yes: a reading that crossed one may hold the older contents. */
  get mark() { return `${this.sent}/${this.confirmed}`; }

  /** Takes what a reading brought that began at this `mark`. */
  take(text, mark) {
    if (mark !== this.mark) return;
    const content = opened(this.readFile, text);
    this.isDamaged = content === null;
    this.saved = content || this.readFile(null);
    if (content && isSame(content, this.chosen.content)) this.chosen.isSaved = true;
    else if (content && this.isTakenAway) this.failed = { content: this.chosen.content, isRefused: false, isNeeded: null };
  }

  /**
   * Whether the last choice of the person was saved, and the file holds an older one that this panel sent before it. That is
   * known by all of its contents: another device may have chosen the same at a time of its own. While that last choice is being
   * put back, nobody can tell yet.
   */
  get isTakenAway() {
    const { content: chosen, isSaved, order } = this.chosen;
    if (!isSaved || isSame(chosen, this.pending)) return false;
    return [...this.landing].some(([number, { content }]) => number < order && isSame(content, this.saved));
  }

  /**
   * Saves what the person chose now. A newer save ends this one. What nobody tapped comes with `giveUp(isRefused)`, which is
   * told when it did not work.
   */
  save(content, giveUp) {
    if (!giveUp) this.chosen = { content, order: 0, isSaved: false };
    return this.send({ content, tappedAt: this.now() }, giveUp);
  }

  /**
   * Saves what goes along with a tap of another kind after `reading`, which gives whether the files were read. It is shown at
   * once, but it goes only when `isNeeded()` by what the files hold then: another device may have chosen since.
   */
  async saveAfter(reading, { content, giveUp, isNeeded }) {
    const tappedAt = this.now();
    Object.assign(this, { pending: content, tappedAt, isWaiting: true });
    const isRead = await reading;
    if (this.pending !== content) return;
    if (isRead && isNeeded()) {
      this.send({ content, tappedAt }, giveUp);
      return;
    }
    this.pending = null;
    if (!isRead) giveUp(false);
    this.changed();
  }

  /**
   * Sends these contents at the tap itself, because the panel may be closed right after it. No try goes out when the choice
   * is over: after a sleep of the phone, another device may have chosen since.
   */
  async send({ content, tappedAt }, giveUp = (isRefused) => this.fail(content, isRefused)) {
    Object.assign(this, { pending: content, tappedAt, isWaiting: false });
    let result = 'silent';
    for (let tries = 0; tries < 2 && (tries === 0 || result === 'refused'); tries += 1) {
      const pause = this.isButton && tries === 0 ? null : this.pauseBefore();
      if (pause) await pause;
      if (this.pending !== content) return;
      if (this.isOver(tappedAt)) break;
      result = await this.write({ content, tappedAt });
    }
    if (this.pending !== content) return;
    this.pending = null;
    if (result !== 'saved') {
      giveUp(result === 'refused');
      this.reread();
    }
    this.changed();
  }

  /** After a save that only put back what an older one took away, a choice that had failed before is still the one that failed. */
  fail(content, isRefused, isNeeded = null) {
    const before = this.failed || { content, isRefused: true, isNeeded };
    this.failed = { ...before, isRefused: before.isRefused && isRefused };
  }

  /** The file holds what had failed after all, maybe by an earlier save of the same: then the person's choice is saved. */
  mend() {
    if (isSame(this.failed.content, this.chosen.content)) this.chosen.isSaved = true;
    this.failed = null;
  }

  /** The time until Kindroid takes the next save of this file, or null when it is over. A clock that jumped never makes it longer. */
  pauseBefore() {
    const left = SAVE_EVERY_MS - Math.max(0, this.now() - this.savedAt);
    return left > 0 ? new Promise((resolve) => { setTimeout(resolve, left); }) : null;
  }

  /**
   * 'saved', 'refused' or 'silent' within the limit. A later yes still counts: then the file did hold the choice, and it is
   * read again, because that may be long ago.
   */
  write(choice) {
    const { content, tappedAt } = choice;
    this.savedAt = this.now();
    this.sent += 1;
    const order = this.sent;
    this.landing.set(order, { content, landedBy: Infinity });
    if (isSame(content, this.chosen.content)) this.chosen.order = order;
    const answer = this.bridge.write(this.path, JSON.stringify(content)).then((ok) => {
      const isOlder = order < this.confirmed;
      if (ok && isOlder) this.landing.set(order, { content, landedBy: this.sent });
      else this.landing.delete(order);
      if (!ok) return 'refused';
      if (isOlder) this.putBack();
      else this.takeConfirmed(choice, order);
      if (this.isOver(tappedAt)) this.reread();
      return 'saved';
    });
    return Promise.race([answer, new Promise((resolve) => { setTimeout(resolve, ANSWER_MS - (this.now() - tappedAt), 'silent'); })]);
  }

  takeConfirmed(choice, order) {
    Object.assign(this, { confirmed: order, saved: choice.content, newest: choice, isDamaged: false });
    for (const [number, { landedBy }] of this.landing) if (landedBy < order) this.landing.delete(number);
    if (isSame(choice.content, this.chosen.content)) this.chosen.isSaved = true;
    this.changed();
  }

  /** An older save landed after a newer one: the newer one goes again, for as long as it may be sent. Then a reading tells. */
  putBack() {
    const { content, tappedAt } = this.pending && !this.isWaiting ? { content: this.pending, tappedAt: this.tappedAt } : this.newest;
    if (this.isOver(tappedAt)) return;
    this.send({ content: { ...content }, tappedAt });
  }

  /** Whether the file holds the choice that had failed after all, and no newer save is out that may take it away again. */
  get isMended() {
    const newer = [...this.landing].filter(([number]) => number > this.confirmed).map(([, { content }]) => content);
    return [this.saved, ...newer].every((content) => content[this.key] === this.failed.content[this.key]);
  }
}

// --- screen/store.js
// What the panel knows: the three choices of the person, the record of the run, and the connection. No page elements here.

// The kinds of choice, by what they are called in a patch, and the contents of each file after a choice at a time.
// `since` starts a new count: Play after Stop, during the safety lock or during a rest, or another Kin. `changedAt` keeps
// it: Play after Pause, or the slider.
const RUN_KIND = { key: 'run', path: FILES.RUN, readFile: readRun, isButton: true };
const INTERVAL_KIND = { key: 'intervalMin', path: FILES.INTERVAL, readFile: readInterval };
const KIN_KIND = { key: 'kinId', path: FILES.CHOSEN_KIN, readFile: readChosenKin };
const AFTER = {
  run: (old, run, at, isNewCount) => {
    if (run !== RUN.RUNNING) return { ...old, run };
    return { ...old, run, [isNewCount || old.run === RUN.STOPPED ? 'since' : 'changedAt']: at };
  },
  intervalMin: (old, intervalMin, at) => ({ ...old, intervalMin, ...(intervalMin !== old.intervalMin && { changedAt: at }) }),
  kinId: (old, kinId, at) => ({ ...old, kinId, ...(kinId !== old.kinId && { since: at }) }),
};

/**
 * One file to save. What nobody tapped has `isNeeded()`: whether its file still needs it, by what was read of it last.
 * @typedef {{ choice: Choice, content: object, isNeeded?: () => boolean, giveUp?: (isRefused: boolean) => void }} Save
 */

class Store {
  /** `now()` in ms; `changed()` is called after every change of what the panel knows, `tried()` after every reading. */
  constructor({ bridge, now, changed, tried = () => {} }) {
    this.bridge = bridge;
    this.now = now;
    this.tried = tried;
    this.changed = () => { this.settle(); changed(); };
    const choiceOf = (kind) => new Choice(kind, { bridge, now, changed: () => this.changed(), reread: () => this.reread() });
    this.run = choiceOf(RUN_KIND);
    this.interval = choiceOf(INTERVAL_KIND);
    this.chosenKin = choiceOf(KIN_KIND);
    this.choices = [this.run, this.interval, this.chosenKin];
    this.state = null; // what the run wrote; null when never read or damaged
    this.readFailed = false;
    this.readAt = null; // when the last good reading began
    this.triedAt = null; // when the last reading began
    this.ping = null; // the last reading: { ok, ms, goodAt }, with the time of the last good one; null before the first
    this.ahead = 0; // how far the phone's clock is known to be ahead of Kindroid's, in ms
    this.kins = null; // null until the page sent the list
    this.current = null; // the Kin whose chat the panel was opened from
    this.isGroup = false; // opened from a group chat: the list has only the Kins of that group
    this.kinsAskedAt = null; // when the list was asked for that has not come
    this.reading = null;
  }

  /** The settings with the choices on their way; null until they were read. */
  get settings() {
    if (!this.choices.every(({ content }) => content)) return null;
    const settings = joined({ run: this.run.content, interval: this.interval.content, chosenKin: this.chosenKin.content });
    return this.settingsDamaged ? { ...settings, run: RUN.STOPPED } : settings; // the app sends nothing then
  }

  get settingsDamaged() { return this.choices.some(({ isUnusable }) => isUnusable); }

  /** The choices that were not saved, or null: { patch, refused }. */
  get failed() {
    const failed = this.choices.filter((choice) => choice.failed);
    if (!failed.length) return null;
    return {
      patch: Object.fromEntries(failed.map((choice) => [choice.key, choice.failed.content[choice.key]])),
      refused: failed.every((choice) => choice.failed.isRefused),
    };
  }

  /** Whether the files were read a short while ago, and no newer reading failed. A clock that went back says nothing: then no. */
  get isFresh() {
    const passed = this.now() - this.readAt;
    return this.readAt !== null && !this.readFailed && passed >= 0 && passed < FRESH_MS;
  }

  /** Whether a Play begins a new count although the app runs: during the safety lock and during a rest. */
  get canPlaySooner() {
    const { settings, readAt, ahead } = this;
    const now = this.now();
    return canPlaySooner({ settings, state: stateNow(this.state, { readAt, now, ahead }), now, ahead });
  }

  /** Takes a list of Kins. The chat it was opened from never changes: a list that does not tell it keeps the one from before. */
  setKins({ kins, current = this.current, isGroup = this.isGroup }) {
    Object.assign(this, { kins, current, isGroup });
    this.changed();
  }

  /** Whether the list of Kins did not come within the longest wait, and none before it. */
  get areKinsMissing() {
    const passed = this.now() - this.kinsAskedAt;
    return this.kins === null && this.kinsAskedAt !== null && (passed < 0 || passed >= ANSWER_MS);
  }

  /** Since when a choice is being saved, or null. */
  get savingSince() {
    const saving = this.choices.filter(({ pending }) => pending);
    return saving.length ? Math.min(...saving.map(({ tappedAt }) => tappedAt)) : null;
  }

  // Reading

  refresh() {
    if (!this.reading) this.reading = this.readFiles();
    return this.reading;
  }

  /** A new reading. One that is on its way may have begun too early, or lost its answers while the phone slept. */
  reread() { Promise.resolve(this.reading).then(() => this.refresh()); }

  async readFiles() {
    const began = this.now();
    const marks = this.choices.map(({ mark }) => mark);
    this.triedAt = began;
    this.kinsAskedAt ??= began;
    this.bridge.askKins();
    try {
      const paths = [FILES.STATE, ...this.choices.map(({ path }) => path)];
      const [state, ...choices] = await Promise.all(paths.map((path) => this.bridge.read(path)));
      this.takeState(opened(readState, state));
      this.choices.forEach((choice, i) => choice.take(choices[i], marks[i]));
      this.readFailed = false;
      this.readAt = began;
      this.takePing({ ok: true, ms: Math.max(0, this.now() - began) });
    } catch {
      this.readFailed = true;
      this.takePing({ ok: false, ms: null });
    }
    this.reading = null;
    this.changed();
    this.tried();
  }

  /** Reads the files for a tap, until it works: true when they were read, false after the longest wait. */
  readNow() {
    const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
    let isOver = false;
    const read = async () => {
      await this.refresh(); // this one may have begun before the phone slept
      while (!this.isFresh && !isOver) {
        if (this.readFailed) await wait(SECOND_MS); // the phone may not be connected again yet
        await this.refresh();
      }
      return this.isFresh;
    };
    return Promise.race([read(), wait(ANSWER_MS).then(() => { isOver = true; return false; })]);
  }

  takeState(state) {
    const startAt = state && state.lastStartAt;
    const isNew = startAt && startAt !== (this.state && this.state.lastStartAt);
    if (isNew) this.ahead = aheadBy(startAt, { missingAt: this.readAt, seenAt: this.now(), ahead: this.ahead });
    this.state = state;
  }

  takePing({ ok, ms }) {
    if (ms > ANSWER_MS) return; // a phone that slept, or a clock that jumped
    this.ping = { ok, ms, goodAt: ok ? this.now() : this.ping && this.ping.goodAt };
  }

  /** The connection test read a file too. When it worked after a reading that failed, the files are read again. */
  takeTest(result) {
    this.takePing(result);
    if (result.ok && this.readFailed) this.refresh();
  }

  // Saving

  /**
   * Saves the choices in `patch`, by their keys, each in its own file. `shownKinId`: the Kin on the screen. A Play takes it
   * along when none was saved yet, and begins a new count during the safety lock and during a rest. All three are saved, as
   * they are shown, when the app cannot go by the files as they are: one is damaged, or it runs without a Kin. `again`: what
   * went along with a tap before and was not saved.
   */
  change(patch, shownKinId = null, again = []) {
    const { settings } = this;
    if (!settings) return;
    const at = new Date(kindroidTime(this.now(), this)).toISOString();
    const shown = (choice) => ({ ...choice.content, [choice.key]: settings[choice.key] });
    /** @type {Save[]} */
    const saves = this.choices.flatMap((choice) => {
      const { key, failed } = choice;
      if (key in patch) return [{ choice, content: AFTER[key](shown(choice), patch[key], at, this.canPlaySooner) }];
      if (again.includes(choice)) return [this.along(choice, failed)];
      return this.alongWith(patch, { choice, settings, content: shown(choice), shownKinId, at });
    });
    for (const choice of this.choices) {
      if (choice.key in patch || again.includes(choice)) choice.failed = null; // a new choice replaces only one of its own kind
    }
    this.saveAll(saves, patch.run === RUN.RUNNING);
  }

  /**
   * The save of a choice of another kind than the tapped one, or none. `content`: how the panel shows it.
   * @returns {Save[]}
   */
  alongWith(patch, { choice, settings, content, shownKinId, at }) {
    if (choice === this.chosenKin && patch.run === RUN.RUNNING && !settings.kinId && shownKinId) {
      const isNeeded = () => choice.isDamaged || !choice.saved.kinId;
      const giveUp = (isRefused) => this.failPlay(isRefused);
      return [{ choice, content: AFTER.kinId(content, shownKinId, at), isNeeded, giveUp }];
    }
    const isAll = this.settingsDamaged || settings.run !== this.run.content.run;
    return isAll ? [this.along(choice, { content, isNeeded: this.needOf(choice, 'kinId' in patch) })] : [];
  }

  /** The save of a choice that nobody tapped. */
  along(choice, { content, isNeeded }) {
    return { choice, content, isNeeded, giveUp: (isRefused) => choice.fail(content, isRefused, isNeeded) };
  }

  /**
   * When a file that is saved along with a tap still needs it: while it is damaged. That of the buttons also while it runs
   * without a Kin, and for as long as nobody has changed it: the panel showed Stopped, and the tap was no Play.
   */
  needOf(choice, isKinTapped) {
    if (choice !== this.run) return () => choice.isDamaged;
    const before = JSON.stringify(choice.saved);
    return () => {
      const { isDamaged, saved } = choice;
      const isWithoutKin = saved.run === RUN.RUNNING && !isKinTapped && !this.chosenKin.saved.kinId;
      return isDamaged || isWithoutKin || (saved.run !== RUN.STOPPED && JSON.stringify(saved) === before);
    };
  }

  /**
   * On a fresh reading all go at the tap: a Play last, and anything else after a Stop, so nothing is sent by choices that are
   * only half saved. On an old one only what was tapped goes, and the rest after a new reading.
   */
  saveAll(saves, isPlay) {
    const along = this.isFresh ? [] : saves.filter(({ isNeeded }) => isNeeded);
    const now = saves.filter((save) => !along.includes(save));
    for (const { choice, content, giveUp } of isPlay ? now.reverse() : now) choice.save(content, giveUp);
    const reading = along.length ? this.readNow() : null;
    for (const save of along) save.choice.saveAfter(reading, save);
    this.changed();
  }

  /** The Kin that a Play took along was not saved: then it is the Play that failed, unless another button came after it. */
  failPlay(isRefused) {
    if (this.run.content.run === RUN.RUNNING) this.run.fail(this.run.content, isRefused);
  }

  /** Whether the Kin that was not saved cannot be chosen any more: it is not attached. A group shows only its own Kins. */
  get isFailedKinGone() {
    const { failed } = this.chosenKin;
    return Boolean(failed && this.kins) && !this.isGroup && !this.kins.some(({ id }) => id === failed.content.kinId);
  }

  /**
   * Forgets the choices that failed and are saved after all, those that nobody tapped and no file needs any more, and a Kin
   * that cannot be chosen.
   */
  settle() {
    if (this.isFailedKinGone) this.chosenKin.failed = null;
    for (const choice of this.choices) {
      const { failed } = choice;
      const isMended = failed && choice.isMended && !(choice === this.run && this.isPlayMissing);
      if (isMended) choice.mend();
      else if (failed && failed.isNeeded && !failed.isNeeded()) choice.failed = null;
    }
  }

  /** Whether a Play that failed did nothing yet in a file that says running: without a Kin, or during the lock or a rest. */
  get isPlayMissing() {
    const { failed, saved } = this.run;
    if (failed.content.run !== RUN.RUNNING) return false;
    return !this.chosenKin.saved.kinId || (this.canPlaySooner && failed.content.since !== saved.since);
  }

  /** Try again: the choices that failed or, without one, the reading. */
  retry(shownKinId) {
    if (this.failed) {
      const again = this.choices.filter(({ failed }) => failed && failed.isNeeded);
      const tapped = this.choices.filter(({ failed }) => failed && !failed.isNeeded);
      this.change(Object.fromEntries(tapped.map(({ key, failed }) => [key, failed.content[key]])), shownKinId, again);
      return;
    }
    this.kinsAskedAt = null;
    this.refresh();
    this.changed();
  }
}

// --- screen/times.js
// How the panel writes times of day and lengths of time.

const HOUR_MIN = HOUR_MS / MINUTE_MS;
const MINUTE_S = MINUTE_MS / SECOND_MS;

/** Dates and times in the zone the app runs in; an unknown zone falls back to the one of this device. */
function timesIn(zone) {
  const format = (options) => {
    try { return new Intl.DateTimeFormat('en-GB', { timeZone: zone || undefined, ...options }); } catch {
      return new Intl.DateTimeFormat('en-GB', options);
    }
  };
  const full = format({ weekday: 'long', day: 'numeric', month: 'long' });
  const day = format({ day: 'numeric', month: 'short' });
  const clock = format({ hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const seconds = (at) => clock.format(new Date(at));
  const time = (at) => seconds(at).slice(0, 'HH:MM'.length);
  const withDay = (at) => `${day.format(new Date(at))}, ${time(at)}`;
  return {
    asked: zone,
    zone: clock.resolvedOptions().timeZone,
    date: (at) => full.format(new Date(at)),
    seconds,
    time,
    /** 10:15 today, "21 Dec, 10:15" on another day. */
    when: (at, now) => (day.format(new Date(at)) === day.format(new Date(now)) ? time(at) : withDay(at)),
    /** The same, but the day is left out while the time is less than 24 hours away: for a night, that is always on two days. */
    near: (at, now) => (Math.abs(new Date(at).getTime() - new Date(now).getTime()) < DAY_MS ? time(at) : withDay(at)),
  };
}

const everyText = (minutes) => (minutes === HOUR_MIN ? '1 hour' : `${minutes} minutes`);
/** A length in ms that is a whole number of minutes. */
const minutesText = (ms) => everyText(ms / MINUTE_MS);
/** The same under the slider, where there is little room. */
const tickText = (minutes) => (minutes === HOUR_MIN ? '1 h' : String(minutes));

/** The time that is left, with the seconds only within the last hour. */
function countdownText(ms) {
  if (ms <= 0) return 'due now';
  const seconds = Math.ceil(ms / SECOND_MS);
  if (seconds < MINUTE_S) return `in ${seconds} s`;
  const minutes = Math.floor(seconds / MINUTE_S);
  if (minutes >= HOUR_MIN) return `in ${Math.floor(minutes / HOUR_MIN)} h ${String(minutes % HOUR_MIN).padStart(2, '0')} min`;
  return `in ${minutes} min ${String(seconds % MINUTE_S).padStart(2, '0')} s`;
}

const took = (ms) => `${Math.max(1, Math.round(ms / SECOND_MS))} s`;

// --- screen/texts.js
// The sentences of the clock: what happens next and when. No page elements here.

const PROBLEM_TEXT = {
  [PROBLEM.CONNECTION]: ['Lost connection', 'The question did not get through.'],
  [PROBLEM.UPDATING]: ['Maintenance or update', 'Kindroid is in maintenance or updating. It could not take the question.'],
  [PROBLEM.BUSY]: ['Kindroid is busy', 'It asked to wait.'],
  [PROBLEM.SLOW]: ['Slow reply', 'The reply did not come in time.'],
  [PROBLEM.DENIED]: ['No access', 'Kindroid did not let the app ask. Check what the app is allowed to do, in the app\'s settings in Kindroid.'],
  [PROBLEM.NO_KIN]: ['Kin not attached', 'The Kin was detached from this app or deleted. Attach one in the app\'s settings.'],
  [PROBLEM.EMPTY]: ['Empty reply', 'The Kin answered without any text.'],
  [PROBLEM.FAILED]: ['The send failed', 'Something went wrong while asking.'],
};

/** Whether the chosen Kin is missing while another one can be chosen. */
const canChooseAnother = (view) => isGone(view) && Boolean(view.kinId) && view.kins.length > 0;

/** Why there is no Kin to ask, and what to do. In a group the record can tell it, and the list has other Kins to choose. */
function noKinText(view) {
  if (canChooseAnother(view) || (isOutsideGroup(view) && view.kins.length > 0)) return 'The chosen Kin was detached or deleted. Choose another, or attach it again in the app\'s settings.';
  return view.kinId ? PROBLEM_TEXT[PROBLEM.NO_KIN][1] : 'No Kin is attached to this app yet. Attach one in the app\'s settings.';
}

/** What the app does about a send that failed, when no time can be named. */
const TRYING = { NOW: 'The app is asking again now.', SOON: 'The app is about to try again.' };
/** While the readings fail nothing can be looked up. */
const lookingFor = (what, { readFailed, readAt, now, times }) => (
  readFailed ? `The panel could not read anything since ${times.when(readAt, now)}. The app does not need this panel.` : `Looking up ${what}.`);
const noStart = (slot) => `No sign of the ${slot} start. The question goes out at the next start; one is planned every ${everyText(SLOT_MIN)}.`;
const whetherItWent = (slot, view) => lookingFor(`whether the ${slot} send went out`, view);
const isOut = (view) => kindroidTime(view.now, view) < Date.parse(view.state.sending.at) + CUT_OFF_MS;
const howItEnded = (view) => lookingFor(`how the ${view.times.time(view.state.sending.at)} send ended`, view);

/** A Kin of the list by its id. One that is not there, or before the list came, has no name. */
const kinOf = (kinId, { kins }) => (kins || []).find(({ id }) => id === kinId);
const NAMELESS = 'another Kin';
const atStart = (words) => words[0].toUpperCase() + words.slice(1);

const said = (tone, title, sentence) => ({ tone, title, sentence });
const checking = ({ readFailed }, sentence) => (readFailed ? said('idle', 'No answer', sentence) : said('wait', 'Checking', sentence));

/** Whether a question is out to another Kin than the chosen one. */
const askedOther = (view) => {
  const sending = view.state && view.state.sending;
  return Boolean(sending) && isOut(view) && sending.kinId !== null && sending.kinId !== view.kinId;
};

function otherText(view) {
  const { state, times } = view;
  const asked = kinOf(state.sending.kinId, view);
  return `The question sent at ${times.time(state.sending.at)} went to ${asked ? asked.name : NAMELESS}, and that reply will not be kept.`;
}

/** What Play will do now. After a pause the rule itself tells: the time that is kept or, when that is over, the next start. */
function playText(view) {
  const { settings, state, times } = view;
  const now = kindroidTime(view.now, view);
  if (settings.run === RUN.STOPPED) return `Play starts a new count: at the next quarter hour, then every ${everyText(settings.intervalMin)}.`;
  if (!state) return 'Press Play to go on.';
  const next = nextSend({ ...view, settings: { ...settings, run: RUN.RUNNING, changedAt: [new Date(now).toISOString()] } });
  const isKept = Date.parse(next) > Date.parse(slotOf(now)) + SLOT_MS;
  return isKept ? `The rhythm is kept: Play sends at ${times.when(next, now)}.` : 'Play sends at the next quarter hour.';
}

/** How to come to a Kin that can be asked. In a group nobody knows which others are attached. */
function chooseText({ kins, isGroup }) {
  if (kins.length) return 'Choose a Kin below, then press Play.';
  return isGroup ? 'No Kin of this group uses this app. Open the app from Apps to choose one.' : 'Attach a Kin to this app first, then press Play.';
}

function idleText(view) {
  const { settings, state, kins, kinId, times } = view;
  let left = '';
  if (askedOther(view)) left = ` ${otherText(view)}`;
  else if (state && state.sending && isOut(view)) left = ` The question sent at ${times.time(state.sending.at)} is still out, and its reply will not be kept.`;
  const title = settings.run === RUN.PAUSED ? 'Paused' : 'Stopped';
  let start = playText(view);
  if (!kins && !kinId) start = 'Looking up which Kins are attached.';
  else if (!kinId || isGone(view)) start = chooseText(view);
  return said('idle', title, `Nothing is sent. ${start}${left}`);
}

function sendingText(view) {
  const { state, times } = view;
  return isOut(view)
    ? said('wait', 'Waiting for the reply', `The question went out at ${times.time(state.sending.at)}. The app waits up to ${minutesText(RUN_ENDS_MS)}.`)
    : checking(view, howItEnded(view));
}

/** A problem in a title and a sentence, the same for the status and the light. */
function problemText(problem, view) {
  const [title, sentence] = PROBLEM_TEXT[problem];
  if (problem === PROBLEM.NO_KIN) return [title, noKinText(view)];
  const last = view.state.log[0];
  return problem === PROBLEM.FAILED && last && last.result === RESULT.INTERRUPTED
    ? ['Send not finished', `The ${view.times.time(last.at)} send was not finished.`]
    : [title, sentence];
}

const LOCK_TITLE = 'Safety pause';

/** What only the person can mend, or that it is mended; null when the lock holds for the number of failures alone. */
function personText(view) {
  if (canChooseAnother(view)) return noKinText(view); // whatever began the lock
  const { state, kin } = view;
  const problem = personProblem(state);
  if (problem !== PROBLEM.NO_KIN || !kin) return problem && problemText(problem, view)[1];
  return state.problem === problem ? 'The Kin is attached again.' : null; // the list of Kins is newer than the record
}

/** Why the safety lock holds, and what the app does about it: the same for the status and the light. */
function lockText(view) {
  const { settings, state, times } = view;
  const now = kindroidTime(view.now, view);
  const forPerson = personText(view);
  const cause = forPerson || `${state.failures} sends in a row failed.`;
  if (state.sending) return `${cause} ${isOut(view) ? TRYING.NOW : howItEnded(view)}`;
  const next = nextSend(view);
  const slot = times.when(next, now);
  if (now >= Date.parse(next)) {
    if (hasNoSign(view, next) && !isUnknown(view, next)) return noStart(slot);
    return `${cause} ${now > Date.parse(next) + LATE_MS ? whetherItWent(slot, view) : TRYING.SOON}`;
  }
  const after = forPerson ? '' : ` When a try works, it goes on every ${everyText(settings.intervalMin)}.`;
  return `${cause} The app tries once an hour, next at ${slot}.${after}${isGone(view) ? '' : ' To try sooner, press Play.'}`;
}

function plannedText(view) {
  const { settings, kin, times } = view;
  const now = kindroidTime(view.now, view);
  const next = nextSend(view);
  const due = Date.parse(next);
  const slot = times.when(next, now);
  if (now > due + LATE_MS) {
    // Only a record read after that moment can tell that nothing started.
    return hasNoSign(view, next) && !isUnknown(view, next)
      ? said('problem', 'No sign of a start', noStart(slot))
      : checking(view, whetherItWent(slot, view));
  }
  const problem = problemNow(view);
  if (problem) {
    const [title, sentence] = problemText(problem, view);
    return said('problem', title, `${sentence} ${now < due ? `Tries again at ${slot}.` : `Trying again now, planned for ${slot}.`}`);
  }
  if (now >= due) return said('wait', 'Starting', `The ${slot} send is about to go out. Kindroid may take up to ${minutesText(START_DELAY_MS)} to start it.`);
  if (isAtRest(view)) return said('ok', 'Asleep', `${kin ? kin.name : 'Your Kin'} is asleep. The app asks again at ${times.near(next, now)}. To ask sooner, press Play.`);
  return said('ok', 'Running', `Asks ${kin ? kin.name : 'your Kin'} at ${slot}, then every ${everyText(settings.intervalMin)}.`);
}

/** The state in a title and a sentence: { tone, title, sentence }. */
function describe(view) {
  const { settings, savingSince, state, readFailed } = view;
  if (!settings) return readFailed ? said('idle', 'No answer', 'The panel does not know yet what was saved.') : said('idle', 'Loading', 'Reading what was saved in Kindroid.');
  if (savingSince) return said('wait', 'Saving', 'Keep Kindroid open until this is done.');
  if (settings.run !== RUN.RUNNING) return idleText(view);
  if (!state) return said('problem', 'The record is damaged', `The panel cannot tell when the last send was. The app starts a new record at its next start; one is planned every ${everyText(SLOT_MIN)}.`);
  if (isHeld(view)) return said('problem', LOCK_TITLE, lockText(view));
  if (askedOther(view)) {
    const { tone, title, sentence } = plannedText(view);
    return said(tone, title, `${sentence} ${otherText(view)}`);
  }
  return state.sending ? sendingText(view) : plannedText(view);
}

/** What was not saved, in the person's words. */
function changeName(patch) {
  const names = [];
  if (patch.run) names.push({ [RUN.RUNNING]: 'Play', [RUN.PAUSED]: 'Pause', [RUN.STOPPED]: 'Stop' }[patch.run]);
  if (patch.intervalMin) names.push(`Every ${everyText(patch.intervalMin)}`);
  return names.join(' and ');
}

/** What the panel does not know of the Kins, or null: as a notice. */
function kinsNotice(view) {
  if (view.areKinsMissing) return { text: 'Kindroid did not give the list of Kins. The panel asks again every minute.', retry: true };
  if (!isOutsideGroup(view)) return null;
  const text = 'This panel was opened from a group chat and only sees the Kins of that group that use this app. The chosen Kin is not one of them.';
  return { text, rest: goesOn(view) ? ' The sends go on as usual.' : '', retry: false, isInfo: true };
}

/**
 * What went wrong between the panel and Kindroid, or what the panel cannot see, or null: { text, retry }. `rest` comes and
 * goes with the state, and `isInfo` tells that nothing is wrong.
 */
function noticeText(view) {
  const { failed, settingsDamaged, readFailed, readAt, now, times } = view;
  if (failed) {
    const what = changeName(failed.patch);
    const kin = what && failed.patch.kinId ? ' The chosen Kin was not saved either.' : '';
    return { text: `${what || 'The chosen Kin'} was not saved: Kindroid ${failed.refused ? 'refused it' : 'did not confirm it'}. The panel shows what was saved before.${kin}`, retry: true };
  }
  if (readFailed) {
    const known = readAt === null ? 'The buttons work once it is read.' : `This is what was known at ${times.when(readAt, now)}.`;
    return { text: `Kindroid did not give the panel the latest. ${known}`, retry: true };
  }
  if (settingsDamaged) return { text: 'The saved choices are damaged, so nothing is sent. Choose the Kin and the interval, then press Play to save them again.', retry: false };
  return kinsNotice(view);
}

const RESULT_TEXT = {
  [RESULT.OK]: 'Reply',
  [RESULT.DISCARDED]: 'Reply not kept',
  [RESULT.INTERRUPTED]: 'Not finished',
};

/** What stands before a send to another Kin than the one shown: its name. */
function whomText(kinId, view) {
  if (kinId === null || kinId === view.kinId) return '';
  const asked = kinOf(kinId, view);
  return `${asked ? asked.name : atStart(NAMELESS)} · `;
}

/** One line of the list of sends: [when, what happened]. */
function logLine({ slot, at, ms, result, count, kinId }, view) {
  const { now, times } = view;
  if (result === RESULT.MISSED) return [times.when(slot, now), count > 1 ? `${count} sends missed` : 'Send missed'];
  const text = RESULT_TEXT[result] || (PROBLEM_TEXT[result] || PROBLEM_TEXT[PROBLEM.FAILED])[0];
  return [times.when(at, now), whomText(kinId, view) + (result === RESULT.OK && ms !== null ? `${text} in ${took(ms)}` : text)];
}

function replyNote(reply, { kin, now, times }) {
  return `${kin ? `${kin.name}, ` : ''}${times.when(reply.at, now)}. The reply took ${took(reply.ms)}.`;
}

/** What the app uses. `intervalMin` is null until the settings were read. */
function costsText(intervalMin) {
  const day = intervalMin
    ? ` Sending every ${everyText(intervalMin)} makes about ${(DAY_MIN / intervalMin) * SEND_QUESTIONS} questions a day, fewer when they sleep.` : '';
  return `Each send asks your Kin two questions at most: where they are, what they are doing and if they are asleep, then what they are wearing, when they will wake up or what they dreamed.${day}`
    + ` Kindroid starts this app every ${everyText(SLOT_MIN)}, even when it is paused or stopped. Each start, each question and this panel while it is open use a little of your credits.`;
}

// --- screen/connection-texts.js
// The sentences of the traffic light and of the two tests. No page elements here.

/** The outcome of a Kin test without an answer. */
const SILENT = 'silent';
const NOTHING = '\u2014';
const USUAL_FROM = 3; // fewer replies than this say nothing about what is usual

const pingText = (ms) => (ms < SECOND_MS ? `${Math.round(ms)} ms` : `${(ms / SECOND_MS).toFixed(1)} s`);

/**
 * A problem of the clock in one sentence. Where only the person can mend it, what to do.
 * @type {(problem: string, said: string[]) => string}
 */
const causeText = (problem, [title, sentence]) => (NEEDS_PERSON.includes(problem) ? sentence : `${title}.`);

function againText(view) {
  const { state, times } = view;
  if (state.sending) return TRYING.NOW;
  const now = kindroidTime(view.now, view);
  const next = nextSend(view);
  return Date.parse(next) > now ? `The app tries again at ${times.when(next, now)}.` : TRYING.SOON;
}

const REASON_TEXT = {
  [REASON.GOOD]: ['Connection good', 'The last reading and the last send worked.'],
  [REASON.SLOW_READ]: ['This panel is slow', 'Kindroid takes long to answer this panel.'],
  [REASON.SLOW_REPLY]: ['The Kin is slow', 'The last reply took long.'],
  [REASON.PANEL_LOST]: ['This panel is offline', 'No internet here, or Kindroid is in maintenance or updating. The app does not need this panel.'],
  [REASON.NOT_SAVED]: ['A choice was not saved', 'Kindroid answers this panel, but did not save a choice.'],
  [REASON.NO_START]: ['No sign of a start', 'Kindroid did not start the app, or the app could not read or save its files.'],
  [REASON.DAMAGED]: ['The record is damaged', 'It cannot tell how the last send went. The app starts a new one.'],
  [REASON.UNKNOWN]: ['Not known yet', 'The panel is reading the files.'],
  [REASON.OFF]: ['Sending is off', 'The light works while the app sends.'],
  [REASON.NO_SEND]: ['Not known yet', 'There is no new send to go by.'],
};

/** The light in words: [title, sentence]. The reason is one of REASON or a problem of the clock. */
function lightText(reason, view) {
  if (reason === REASON.LOCKED) return [LOCK_TITLE, lockText(view)];
  if (reason === REASON.NOT_ATTACHED) return problemText(PROBLEM.NO_KIN, view);
  if (REASON_TEXT[reason]) return REASON_TEXT[reason];
  return ['The last send failed', `${problemText(reason, view)[0]}. ${againText(view)}`]; // one that only the person can mend locks at once
}

/** Between this panel and Kindroid: [number, note]. */
function pingLine({ ping, now, times }) {
  if (!ping) return [NOTHING, 'not read yet'];
  if (ping.ok) return [pingText(ping.ms), `read at ${times.when(ping.goodAt, now)}`];
  return ['No answer', ping.goodAt === null ? '' : `last one at ${times.when(ping.goodAt, now)}`];
}

/** Between Kindroid and the Kin: [number, note]. What is known during a send is as old as the last reading. */
function replyLine(view, { lastSend }) {
  const { state, readAt, now, times } = view;
  const replies = sendsSince(view).filter(({ result, ms }) => result === RESULT.OK && ms !== null).map(({ ms }) => ms);
  const usual = replies.length < USUAL_FROM ? '' : `, usually ${took(middle(replies))}`;
  if (state && state.sending) {
    const waited = kindroidTime(now, view) - Date.parse(state.sending.at);
    return [`${took(waited)} so far`, `no reply by ${times.time(kindroidTime(readAt, view))}${usual}`];
  }
  if (!lastSend) return [NOTHING, 'no send to show'];
  const at = `at ${times.when(sendsSince(view)[0].at, now)}`;
  return lastSend.ok ? [took(lastSend.ms), `${at}${usual}`] : ['Failed', at];
}

/**
 * The result of the connection test: [light, sentence].
 * @type {(outcome: { ok: boolean, ms: number|null }) => [string, string]}
 */
function panelTestText({ ok, ms }) {
  const { light } = lightOfRead({ ok, ms });
  if (!ok) return [light, 'Failed. Kindroid did not answer this panel. Your internet may be down, or Kindroid may be in maintenance.'];
  return [light, `${light === LIGHT.GREEN ? 'Good' : 'Slow'}. Of three reads, the middle one took ${pingText(ms)}.`];
}

/**
 * The result of the Kin test: [light, sentence]. `wayMs` is the time from the tap to the answer.
 * @type {(outcome: { result: string|null, ms?: number, ready?: boolean, wayMs?: number }) => [string, string]}
 */
function kinTestText({ result, ms, ready, wayMs }) {
  if (result === SILENT) {
    return [LIGHT.RED, `No answer in ${minutesText(KIN_TEST_MS)}. The test may still wait for a run of the app. If an answer comes, it shows here.`];
  }
  if (result === null) return [LIGHT.RED, 'Not done. The app did not start the test. Try again later.'];
  const { light, reason } = lightOfTest({ result, ms, ready });
  if (result === PROBLEM.SLOW) return [light, `Slow. No reply in ${took(ms)}. A send waits longer, so it may still get one.`];
  if (result === PROBLEM.NO_KIN) return [light, 'Failed. The Kin was not attached to the app.'];
  if (result !== RESULT.OK) return [light, `Failed. ${causeText(result, PROBLEM_TEXT[result] || PROBLEM_TEXT[PROBLEM.FAILED])}`];
  const word = { [REASON.GOOD]: 'Good', [REASON.SLOW_REPLY]: 'Slow' }[reason] || 'Works';
  const form = reason === REASON.NOT_READY ? ' The reply was not in the form that was asked for.' : '';
  return [light, `${word}. The Kin replied in ${took(ms)}. With the start of the app it took ${took(wayMs)}.${form}`];
}

// --- screen/draw.js
// Puts one view on the page. Everything goes in as text, never as HTML.

// The dial: how far a hand goes in one of its steps. The minute and the second hand both have 60.
const DIAL_HOURS = 12;
const DIAL_MINUTES = 60;
const HOUR_DEG = 360 / DIAL_HOURS;
const MINUTE_DEG = 360 / DIAL_MINUTES;

// The slider runs from the first interval to the last. It has one step, so the intervals are evenly spaced.
const SHORTEST = INTERVALS[0];
const LONGEST = INTERVALS[INTERVALS.length - 1];
const STEP = INTERVALS[1] - INTERVALS[0];

/** @type {(id: string) => any} */
const $ = (id) => document.getElementById(id);
// Only real changes are written: a screen reader reads a changed text aloud, and a rebuilt list closes under the finger.
const setText = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
const setAttribute = (id, name, value) => { if ($(id).getAttribute(name) !== value) $(id).setAttribute(name, value); };
function setChildren(id, items, create) {
  const key = JSON.stringify(items);
  if ($(id).dataset.items === key) return;
  $(id).dataset.items = key;
  $(id).replaceChildren(...items.map(create));
}

function drawClock({ now, times }) {
  const clock = times.seconds(now);
  const [hours, minutes, seconds] = clock.split(':').map(Number);
  setText('date', times.date(now));
  setText('time', times.time(now));
  setText('seconds', clock.slice(times.time(now).length));
  setText('zone', times.zone);
  $('hour-hand').style.setProperty('--angle', `${(hours % DIAL_HOURS) * HOUR_DEG + (minutes * HOUR_DEG) / DIAL_MINUTES}deg`);
  $('minute-hand').style.setProperty('--angle', `${minutes * MINUTE_DEG + (seconds * MINUTE_DEG) / DIAL_MINUTES}deg`);
  $('second-hand').style.setProperty('--angle', `${seconds * MINUTE_DEG}deg`);
}

/** What stands above the buttons keeps its height while a choice is being saved, so they stay under the finger. */
function holdHeight(id, isSaving) {
  const { style } = $(id);
  if (!isSaving) style.minHeight = '';
  else if (!style.minHeight) style.minHeight = `${$(id).getBoundingClientRect().height}px`;
}

/**
 * Every tap changes the status twice: to Saving, and to what it is then. A screen reader is told of Saving only when it takes
 * long. Returns what to do when the texts are in.
 */
function holdStatus({ savingSince, now }) {
  const isSaving = Boolean(savingSince);
  for (const id of ['status', 'notice']) holdHeight(id, isSaving);
  if (isSaving && now - savingSince < QUIET_MS) setAttribute('status', 'aria-busy', 'true');
  return () => { if (!isSaving || now - savingSince >= QUIET_MS) setAttribute('status', 'aria-busy', 'false'); };
}

function drawStatus(view) {
  const { tone, title, sentence } = describe(view);
  const tell = holdStatus(view);
  $('status').dataset.tone = tone;
  setText('title', title);
  setText('sentence', sentence);
  tell();
  const notice = noticeText(view);
  $('notice').hidden = !notice;
  $('notice').dataset.tone = notice && notice.isInfo ? 'info' : 'problem';
  setText('notice-text', notice ? notice.text : '');
  setText('notice-rest', notice && notice.rest ? notice.rest : '');
  $('retry').hidden = !(notice && notice.retry);
  const { failed, kin } = view;
  $('keep-kin').hidden = !(failed && failed.patch.kinId && kin);
  setText('keep-kin', kin ? `Keep ${kin.name}` : '');
}

function drawButtons(view) {
  const { settings, kinId } = view;
  const run = settings && settings.run;
  const usable = { play: Boolean(settings && kinId) && !isGone(view), pause: run === RUN.RUNNING, stop: Boolean(settings) };
  Object.entries({ play: RUN.RUNNING, pause: RUN.PAUSED, stop: RUN.STOPPED }).forEach(([id, value]) => {
    const isPressed = run === value && !(id === 'play' && canPlaySooner(view));
    setAttribute(id, 'aria-pressed', String(isPressed));
    setAttribute(id, 'aria-disabled', String(!usable[id] && !isPressed));
  });
}

/** What never changes: what the slider offers. Until then clock.css keeps the slider's place free. */
function drawFixed() {
  Object.assign($('interval'), { min: SHORTEST, max: LONGEST, step: STEP, value: FIRST_INTERVAL });
  setChildren('ticks', INTERVALS, (minutes) => {
    const tick = document.createElement('span');
    tick.textContent = tickText(minutes);
    return tick;
  });
}

/** The words and the coloured part of the slider follow the thumb. */
function drawInterval() {
  const slider = $('interval');
  const text = everyText(Number(slider.value));
  setText('interval-value', slider.disabled ? '' : text);
  setAttribute('interval', 'aria-valuetext', text);
  slider.style.setProperty('--fill', String((slider.value - SHORTEST) / (LONGEST - SHORTEST)));
}

/** What the list says when the chosen Kin is not on it. */
function noneText(view) {
  if (!view.kinId) return 'Choose a Kin';
  return `${isOutsideGroup(view) ? 'Not in this group' : 'Not attached'}. Choose another`;
}

/** The same without any Kin to choose. */
function emptyText(view) {
  if (!view.kins) return '';
  if (view.isGroup) return view.kinId ? 'Not in this group' : 'None in this group';
  return 'None. Attach one in the app\'s settings in Kindroid.';
}

function drawKin(view) {
  const { settings, kins, kinId, kin } = view;
  const choose = Boolean(kins && settings) && (kins.length > 1 || (kins.length === 1 && !kin));
  $('kin').hidden = !choose;
  $('kin-name').hidden = choose;
  setAttribute('kin-row', 'data-long', String(choose && Boolean(kinId) && !kin)); // then the list says why
  if (!choose) {
    setText('kin-name', kin ? kin.name : emptyText(view));
    return;
  }
  const none = { id: '', name: noneText(view) };
  setChildren('kin', kin ? kins : [none, ...kins], ({ id, name }) => new Option(name, id));
  $('kin').value = kin ? kinId : '';
}

/** The next send, and whether it has a time to count down to. */
function nextText(view, next) {
  if (!next) return ['\u2014', false];
  if (isUnknown(view, next)) return ['not known', false];
  return hasNoSign(view, next) ? ['at the next start', false] : [view.times.when(next, view.now), true];
}

function drawSends(view) {
  const { state, now } = view;
  const next = nextSend(view);
  const left = Date.parse(next) - kindroidTime(now, view);
  const [text, isTimed] = nextText(view, next);
  setText('next', text);
  setText('countdown', isTimed ? countdownText(left) : '');

  const log = state ? state.log : [];
  const last = log.find((entry) => entry.result !== RESULT.MISSED);
  const [when, what] = last ? logLine(last, view) : [state ? 'None yet' : '\u2014', ''];
  setText('last', when);
  setText('last-result', what);

  const reply = unreadReply(view);
  $('reply').hidden = !reply;
  setText('reply-text', reply ? reply.text : '');
  setText('reply-note', reply ? replyNote(reply, view) : '');

  $('history').hidden = !log.length;
  setChildren('log', log.slice(0, LOG_LINES).map((entry) => logLine(entry, view)), (parts) => {
    const line = document.createElement('li');
    parts.forEach((part) => { line.appendChild(document.createElement('span')).textContent = part; });
    return line;
  });
}

/** `held`: the thumb of the slider is being moved, so it stays under the finger. */
function draw(view, held) {
  drawClock(view);
  drawStatus(view);
  drawButtons(view);
  $('interval').disabled = !view.settings;
  if (!held && view.settings) $('interval').value = view.settings.intervalMin;
  drawInterval();
  drawKin(view);
  drawSends(view);
  setText('costs', costsText(view.settings && view.settings.intervalMin));
}

// --- screen/light.js
// The traffic light on the page, with the numbers of the two connections. What it decides with is in view.js.

function drawLight(view) {
  const facts = factsOf(view);
  const { light, reason } = lightOf(facts);
  const [title, sentence] = lightText(reason, view);
  $('light').dataset.light = light;
  setText('light-title', title); // the only part that is read aloud by itself, so only when it changes
  setText('light-sentence', sentence);
  const lines = { ping: pingLine(view), 'reply-time': replyLine(view, facts) };
  Object.entries(lines).forEach(([id, [value, note]]) => {
    setText(id, value);
    setText(`${id}-note`, note);
  });
}

// --- screen/kin-file.js
// A file that holds something of each Kin, and when the panel reads it.

/**
 * What place.json, sleep.json or outfit.json holds. The run saves it some time after the start shows in state.json, but before the run
 * ends. So it is read with the readings of the store from the moment a start is seen until one that began after that run's
 * end, and then not again before the next start. A reading that fails says nothing about the connection.
 */
class KinFile {
  /** `path` and `key`: the file, and the name in it that holds what is saved by Kin. `read` checks its text. */
  constructor({ path, key, read, bridge, now, changed }) {
    this.path = path;
    this.key = key;
    this.read = read;
    this.bridge = bridge;
    this.now = now;
    this.changed = changed;
    this.content = null; // the whole file as it was checked; null when never read or damaged
    this.isDamaged = false;
    this.hasFailed = false; // the last reading
    this.readAt = null; // when the last good reading began
    this.startAt = undefined; // the last start seen, as state.json has it
    this.runEndsAt = 0;
    this.isDue = true;
    this.isReading = false;
  }

  /** What is saved, by the id of the Kin; null when never read or damaged. */
  get byKin() { return this.content && this.content[this.key]; }

  /** After a reading of the store, with the last start it knows. */
  async follow(startAt) {
    const began = this.now();
    if (startAt !== this.startAt) Object.assign(this, { startAt, runEndsAt: began + RUN_ENDS_MS, isDue: true });
    if (!this.isDue || this.isReading) return;
    this.isReading = true;
    try {
      this.content = opened(this.read, await this.bridge.read(this.path));
      this.isDamaged = this.content === null;
      this.hasFailed = false;
      this.readAt = began;
      if (began >= this.runEndsAt) this.isDue = false;
    } catch {
      this.hasFailed = true;
    }
    this.isReading = false;
    this.changed();
  }
}

// --- screen/cards.js
// The cards of what the app saves of a Kin: place and action, and the outfit. What an answer does is in core/place/place.js
// and core/outfit/outfit.js. The card of the sleep, in sleep-card.js, is drawn with the same parts.

const PLACE_CARD = {
  id: 'place',
  name: 'Place',
  none: 'No place yet',
  damaged: 'The saved places are damaged',
  nothing: (kin) => `The next send asks ${kin} where they are and what they are doing.`,
  unclear: 'The last reply was not clear about the place.',
  again: 'at the next send',
  known: savedText,
  unsaved: unsavedPlaceText,
};
const OUTFIT_CARD = {
  id: 'outfit',
  name: 'Outfit',
  none: 'No outfit yet',
  damaged: 'The saved outfits are damaged',
  nothing: (kin) => `Right after a reply, the app asks ${kin} what they are wearing.`,
  unclear: 'The last question had no clear answer.',
  failed: 'The last outfit question did not get through.',
  unreadable: (kin) => `${kin} answered about the outfit, but not in a form the app can read.`,
  again: 'after the next reply',
  known: savedText,
  unsaved: () => null,
};

/** The promise that follows a sentence, with the space before it. Nothing while the app does not send. */
const asksAgain = ({ again }, view) => (isRunning(view) ? ` The app asks again ${again}.` : '');

/** What is known of the one the card is about, as [title, sentence]. `hasFailed`: the last question did not get through. */
function savedText(card, { since, checkedAt, status }, view) {
  const { hasFailed, now, times } = view;
  const { name } = card;
  const why = hasFailed ? card.failed : card.unclear;
  if (checkedAt === null) return [`${name} not known`, `${why}${asksAgain(card, view)}`];
  const checked = times.when(checkedAt, now);
  const next = `Last confirmed at ${checked}.${asksAgain(card, view)}`;
  if (status === ANSWER_STATUS.CHANGED) {
    return [`${name} changed`, `The new one is not known yet. This is the one from before. ${hasFailed ? `${why} ` : ''}${next}`];
  }
  if (status === ANSWER_STATUS.UNCONFIRMED) return [`${name} not confirmed`, `${why} ${next}`];
  return [`${name} confirmed`, `Confirmed at ${checked}.${since === checkedAt ? '' : ` The same since ${times.when(since, now)}.`}`];
}

/** Without anything saved: the first question is still to come or, by how the last one went, what came of it. */
function nothingText(card, last, view) {
  const { kin } = view;
  if (!last) return card.nothing(kin ? kin.name : 'the Kin');
  const why = { [LAST_QUESTION.FAILED]: card.failed, [LAST_QUESTION.UNREADABLE]: card.unreadable(kin ? kin.name : 'The Kin') }[last];
  return `${why ?? card.unclear}${asksAgain(card, view)}`;
}

/** The same when what the last reply told could not be saved. `old`: when what is saved was told, and in words, or null. */
function unsavedText(card, reply, old, view) {
  const { now, times } = view;
  const text = `The ${times.when(reply.at, now)} reply could not be saved.`;
  if (!old) return [card.none, `${text}${asksAgain(card, view)}`];
  return [`${card.name} not confirmed`, `${text} This is from ${times.when(old.at, now)}${old.said ? `: ${old.said}` : '.'}`];
}

/** The same for the place, or null when it was saved. */
function unsavedPlaceText(file, saved, view) {
  const reply = unsavedReply(view, file);
  const from = saved ? [saved.checkedAt, saved.actionAt].filter(Boolean).sort().pop() : null;
  return reply && unsavedText(PLACE_CARD, reply, from ? { at: from, said: '' } : null, view);
}

/** The title and the sentence of a card. `saved` is what the file holds of the Kin, or null. */
function cardText(card, file, saved, view) {
  const { kinId, now, times } = view;
  if (file.isDamaged) return [card.damaged, `None can be shown. The app starts over${isRunning(view) ? `, and asks again ${card.again}` : ''}.`];
  if (!file.content) {
    return file.hasFailed ? [`${card.name} not known`, 'Kindroid did not give it to the panel, which tries again within a minute.']
      : [card.name, 'Reading what was saved.'];
  }
  const { lastQuestion = {} } = file.content; // only of the outfit
  const last = lastQuestion[kinId];
  if (!saved) return [card.none, nothingText(card, last, view)];
  const [title, sentence] = card.known(card, saved, { ...view, hasFailed: last === LAST_QUESTION.FAILED });
  const latest = file.hasFailed ? ` Kindroid did not give the panel the latest. This is what was known at ${times.when(file.readAt, now)}.` : '';
  return [title, sentence + latest];
}

/** What a file holds of the Kin, or null. */
const savedIn = ({ byKin }, { kinId }) => (byKin && byKin[kinId]) || null;

/** Draws the title and the sentence of a card. */
function drawCard(card, file, saved, view) {
  const [title, sentence] = card.unsaved(file, saved, view) || cardText(card, file, saved, view);
  setText(`${card.id}-title`, title);
  setText(`${card.id}-sentence`, sentence);
}

/** The same of a card with parts, which are there only with something saved. Returns what is saved, or null. */
function drawWithParts(card, file, view) {
  const saved = savedIn(file, view);
  drawCard(card, file, saved, view);
  $(`${card.id}-parts`).hidden = !saved;
  return saved;
}

/** One line of a card. `text` is what the Kin said, null when it did not say. */
function drawPart(id, name, text) {
  setText(`${id}-name`, name);
  setText(id, text ?? 'Not known');
  $(id).classList.toggle('unknown', text === null);
}

/** After a change without the new one, what is shown is what was there before, and its name says so. */
const nameOf = (name, { status }) => (status === ANSWER_STATUS.CHANGED ? `${name} before` : name);

function drawPlace(view, file) {
  const saved = drawWithParts(PLACE_CARD, file, view);
  if (!saved) return;
  drawPart('place', nameOf('Place', saved), saved.place);
  drawPart('action', 'Action', saved.action); // always of the last reply
  setText('action-note', saved.actionAt ? `at ${view.times.when(saved.actionAt, view.now)}` : '');
}

/** `sleep`: the one that still counts, or null. The outfit is asked once in a sleep, so after that the next time is when it ends. */
function drawOutfit(view, file, sleep) {
  const isLeftAlone = sleep !== null && sleep.isAsleep && sleep.isOutfitAsked;
  const card = isLeftAlone ? { ...OUTFIT_CARD, again: `when ${view.kin ? view.kin.name : 'the Kin'} is awake` } : OUTFIT_CARD;
  const saved = drawWithParts(card, file, view);
  if (!saved) return;
  const isOnePiece = saved.lower === ONE_PIECE; // it stands in `upper`
  $('lower').parentElement.hidden = isOnePiece;
  drawPart('upper', nameOf(isOnePiece ? 'Clothes' : 'Upper', saved), saved.upper);
  if (!isOnePiece) drawPart('lower', nameOf('Lower', saved), saved.lower);
  drawPart('shoes', nameOf('Shoes', saved), saved.shoes);
  drawPart('accessories', nameOf('Accessories', saved), saved.accessories);
}

// --- screen/dream-text.js
// What the card of the sleep says of a dream. The words are the owner's (docs/modules/dream.md).

const NONE_TOLD = { [NO]: 'No dream remembered.', [UNKNOWN]: 'The dream is not known.' };

/** The dream that counts, as { text, note }, or null. `note` is there for one from before a nap: the end of its own sleep. */
function toldDream(sleep, view) {
  const { now, times } = view;
  const dream = dreamNow(sleep, new Date(kindroidTime(now, view)));
  if (!dream) return null;
  return { text: dreamSentence(dream.text), note: dream.isEarlier ? `From the sleep that ended at about ${times.when(dream.until, now)}.` : '' };
}

/** What the card says in place of a dream, or null: without a reply only for as long as the app would ask. */
function dreamText(sleep, view) {
  const { dream } = sleep;
  if (dream) return NONE_TOLD[dream.said] ?? null;
  const isDue = isDreamDue(sleep, new Date(kindroidTime(view.now, view)));
  return isDue ? `${view.kin ? view.kin.name : 'The Kin'} has not told a dream yet.` : null;
}

// --- screen/sleep-card.js
// The card of the sleep. The words for a sleep that is known are the owner's (docs/modules/sleep.md). What an answer does is
// in core/sleep/sleep.js.

const SLEEP_CARD = {
  id: 'sleep',
  name: 'Sleep',
  none: 'Sleep not known',
  damaged: 'The saved sleeps are damaged',
  nothing: (kin) => `The next send asks ${kin} if they are asleep.`,
  again: 'at the next send',
  known: knownText,
  unsaved: unsavedSleepText,
};

/** The hour of waking up. Once it is over, by Kindroid's time, it is only what the Kin had said. */
function wakeText(wakeAt, view) {
  const { times, now } = view;
  if (wakeAt === null) return 'The time to wake up is not known.';
  return `${kindroidTime(now, view) < Date.parse(wakeAt) ? 'Wakes up' : 'Was to wake up'} at ${times.when(wakeAt, now)}.`;
}

/** What is saved, as [title, sentence]. */
function sleepText(sleep, view) {
  const { isAsleep, since, until, wakeAt } = sleep;
  const when = (at) => view.times.when(at, view.now);
  if (isAsleep) return ['Asleep', `Since about ${when(since)}. ${wakeText(wakeAt, view)}`];
  if (since === null) return ['Awake', 'No sleep is known yet.'];
  const dream = dreamText(sleep, view);
  return ['Awake', `Slept from about ${when(since)} to about ${when(until)}.${dream === null ? '' : ` ${dream}`}`];
}

function knownText(card, saved, view) {
  const [title, sentence] = sleepText(saved, view);
  if (saved.status === ANSWER_STATUS.CONFIRMED) return [title, sentence];
  return [title, `${sentence} The last reply did not say whether ${view.kin ? view.kin.name : 'the Kin'} is asleep.${asksAgain(card, view)}`];
}

/** What the last reply told is not in the file, so what is saved is not shown as true now. Null when it was saved. */
function unsavedSleepText(file, saved, view) {
  const reply = unsavedSleep(view, file);
  if (!reply) return null;
  if (!saved) return unsavedText(SLEEP_CARD, reply, null, view);
  const [title, sentence] = sleepText(saved, view);
  return unsavedText(SLEEP_CARD, reply, { at: saved.checkedAt, said: `${title.toLowerCase()}. ${sentence}` }, view);
}

/**
 * Shows only a sleep that still counts, by Kindroid's time, and returns it, or null. Every hour in this card goes without
 * its day while it is near.
 */
function drawSleep(view, file) {
  const { times, now } = view;
  const near = { ...view, times: { ...times, when: times.near } };
  const saved = sleepNow(savedIn(file, view), kindroidTime(now, view));
  drawCard(SLEEP_CARD, file, saved, near);
  const dream = toldDream(saved, near);
  $('sleep-parts').hidden = dream === null;
  setText('dream', dream ? dream.text : '');
  setText('dream-note', dream ? dream.note : '');
  return saved;
}

// --- screen/tester.js
// The two tests a person can start, and their part of the page. Nothing of them is saved.

const PANEL = 'test-panel'; // the tests are named after their buttons
const KIN = 'test-kin';

/** What the action answered; `result` is null when it was refused or cannot be read. */
function readAnswerOf(summary) {
  try {
    const { result, ms, ready } = JSON.parse(summary);
    if (typeof result === 'string') return { result, ms: Number.isFinite(ms) ? ms : 0, ready: ready === true };
  } catch { /* not ours */ }
  return { result: null };
}

class Tester {
  /**
   * `now()` in ms; `changed()` is called when a test starts or ends, `tested()` with the result of a connection test, and
   * `look()` gives the view.
   */
  constructor({ bridge, now, changed, tested, look }) {
    this.bridge = bridge;
    this.now = now;
    this.changed = changed;
    this.tested = tested;
    this.look = look;
    this.last = {}; // the newest run of each test: { test, kin, at, light, said }, `said` null until it ends
  }

  isRunning(test) { return Boolean(this.last[test]) && this.last[test].said === null; }

  /** The connection test needs no run of the app, so it may go beside a Kin test. The Kin test waits for its three reads. */
  isBusy(test) { return this.isRunning(test) || this.isRunning(PANEL); }

  begin(test, kin = null) {
    const run = { test, kin, at: this.now(), light: '', said: null };
    this.last[test] = run;
    this.changed();
    return run;
  }

  /**
   * An answer that comes after the test was given up still counts, unless a newer one has begun. The words are made now and
   * stay: they tell what was, for the Kin that was asked.
   */
  end(run, [light, sentence]) {
    if (this.last[run.test] !== run) return;
    const { times, now } = this.look();
    Object.assign(run, { light, said: `${times.time(now)}${run.kin ? `, ${run.kin.name}` : ''}: ${sentence}` });
    this.changed();
  }

  async testPanel() {
    if (this.isBusy(PANEL)) return;
    const run = this.begin(PANEL);
    const times = [];
    let result = { ok: false, ms: null };
    try {
      while (times.length < TEST_READS) {
        const began = this.now();
        await this.bridge.read(FILES.RUN);
        times.push(Math.max(0, this.now() - began));
      }
      result = { ok: true, ms: middle(times) };
    } catch { /* it failed */ }
    this.tested(result);
    this.end(run, panelTestText(result));
  }

  testKin(kinId, kin) {
    if (this.isBusy(KIN)) return;
    const run = this.begin(KIN, kin);
    const giveUp = setTimeout(() => this.end(run, kinTestText({ result: SILENT })), KIN_TEST_MS);
    this.bridge.act(TEST_ACTION, { kinId }).then((summary) => {
      clearTimeout(giveUp);
      this.end(run, kinTestText({ ...readAnswerOf(summary), wayMs: this.now() - run.at }));
    });
  }
}

/** Why the Kin test cannot start now, or null. */
function closedText(view) {
  if (!view.kinId) return 'Choose a Kin first.';
  const until = closedUntil(view);
  return until === null ? null : `Closed until ${view.times.time(until)}: the app starts around now, and a test could make Kindroid skip that start.`;
}

function drawTest(id, { tester, view, isClosed }) {
  setAttribute(id, 'aria-disabled', String(tester.isBusy(id) || isClosed));
  const run = tester.last[id];
  const isRunning = tester.isRunning(id);
  setText(`${id}-seconds`, isRunning ? `${took(Math.max(0, view.now - run.at))} so far` : '');
  $(`${id}-result`).dataset.light = run ? run.light : '';
  setText(`${id}-result`, isRunning ? `Testing${run.kin ? ` ${run.kin.name}` : ''}.` : run ? run.said : '');
}

function drawTests(view, tester) {
  drawTest(PANEL, { tester, view, isClosed: false });
  const closed = closedText(view);
  drawTest(KIN, { tester, view, isClosed: closed !== null });
  const isShown = closed !== null && !tester.isRunning(KIN);
  $('test-kin-closed').hidden = !isShown;
  setText('test-kin-closed', isShown ? closed : '');
}

function listenToTests(tester, look) {
  const press = (id, begin) => $(id).addEventListener('click', () => { if ($(id).getAttribute('aria-disabled') === 'false') begin(); });
  press(PANEL, () => tester.testPanel());
  press(KIN, () => {
    const view = look(); // what is on the page may be a second old
    if (closedText(view) === null) tester.testKin(view.kinId, view.kin);
  });
}

// --- screen/main.js
// Joins the page, the store and Kindroid: taps, the slider and when to read again.

/** The Kin a send would ask: the chosen one or, before any choice, the one of this chat or the only one. */
function kinToAsk({ kins, current }, settings) {
  if (settings && settings.kinId) return settings.kinId;
  if (!kins) return null;
  if (kins.some((kin) => kin.id === current)) return current;
  return kins.length === 1 ? kins[0].id : null;
}

let times = timesIn(null);
function viewOf(store) {
  const now = Date.now();
  const { settings, kins, failed, settingsDamaged, readFailed, readAt, ping, ahead } = store;
  const state = stateNow(store.state, { readAt, now, ahead });
  if (state && state.tz && state.tz !== times.asked) times = timesIn(state.tz);
  const kinId = kinToAsk(store, settings);
  const kin = (kins || []).find(({ id }) => id === kinId) || null;
  const { isGroup, areKinsMissing, savingSince } = store;
  return {
    settings, savingSince, isRunSaved: !store.run.pending, state, kins, isGroup, areKinsMissing, kinId, kin,
    failed, settingsDamaged, readFailed, readAt, ping, ahead, now, times,
  };
}

/** Every minute and at set times after a planned send. A clock that went back counts as due. */
function readingDue({ triedAt }, view) {
  const passed = view.now - triedAt;
  if (passed < 0 || passed >= READ_EVERY_MS) return true;
  const next = nextSend(view);
  const [last, now] = [triedAt, view.now].map((moment) => kindroidTime(moment, view));
  return next !== null && AFTER_SEND_MS.map((ms) => Date.parse(next) + ms).some((at) => last < at && at <= now);
}

function listenToButtons(store) {
  const press = (id, run) => $(id).addEventListener('click', () => {
    // After a change that was not confirmed, the button that looks pressed may still be needed.
    const useful = $(id).getAttribute('aria-pressed') === 'false' || store.run.failed;
    if ($(id).getAttribute('aria-disabled') === 'false' && useful) store.change({ run }, viewOf(store).kinId);
  });
  press('play', RUN.RUNNING);
  press('pause', RUN.PAUSED);
  press('stop', RUN.STOPPED);
  $('kin').addEventListener('change', () => { if ($('kin').value) store.change({ kinId: $('kin').value }); });
  const answerNotice = (id, answer) => $(id).addEventListener('click', () => {
    $('status').focus(); // the button goes away
    answer(viewOf(store).kinId);
  });
  answerNotice('retry', (kinId) => store.retry(kinId));
  answerNotice('keep-kin', (kinId) => store.change({ kinId })); // the list shows this Kin already, so it cannot be chosen there
}

/** The interval under a finger. The centre of the thumb runs from half its width to half its width before the end. */
function intervalAt(x) {
  const { left, width } = $('interval').getBoundingClientRect();
  const thumb = parseFloat(window.getComputedStyle($('interval')).getPropertyValue('--thumb'));
  const share = Math.min(1, Math.max(0, (x - left - thumb / 2) / (width - thumb)));
  return INTERVALS[Math.round(share * (INTERVALS.length - 1))];
}

const showInterval = (value) => { $('interval').value = value; drawInterval(); };

/**
 * The browser's own slider takes a finger that only scrolls past for a choice, so its box listens instead: a tap or a
 * sideways drag chooses, a finger that goes up or down scrolls the page.
 */
function listenToFinger({ hold, choose, giveUp }) {
  const box = $('track');
  let finger = null; // { id, x, y, dragging }
  const listen = (name, react) => box.addEventListener(name, (event) => { if (finger && event.pointerId === finger.id) react(event); });
  box.addEventListener('pointerdown', ({ button, pointerId, clientX, clientY }) => {
    if ($('interval').disabled || finger || button !== 0) return;
    finger = { id: pointerId, x: clientX, y: clientY, dragging: false };
    hold(true);
    box.setPointerCapture(pointerId);
  });
  listen('pointermove', ({ clientX, clientY }) => {
    const across = Math.abs(clientX - finger.x);
    const along = Math.abs(clientY - finger.y);
    if (!finger.dragging && Math.max(across, along) < MOVED_PX) return;
    if (finger.dragging || across > along) {
      finger.dragging = true;
      showInterval(intervalAt(clientX));
    } else {
      finger = null;
      giveUp();
    }
  });
  listen('pointerup', ({ clientX }) => {
    finger = null;
    $('interval').focus({ preventScroll: true });
    showInterval(intervalAt(clientX));
    choose();
  });
  listen('pointercancel', () => {
    finger = null;
    giveUp();
  });
  // For a browser that does not know touch-action: a sideways drag must not scroll.
  box.addEventListener('touchmove', (event) => { if (finger && finger.dragging && event.cancelable) event.preventDefault(); }, { passive: false });
}

function listenToSlider(store, hold) {
  const slider = $('interval');
  const choose = () => {
    hold(false);
    const intervalMin = Number(slider.value);
    if (intervalMin !== store.settings.intervalMin || store.interval.failed) store.change({ intervalMin });
  };
  const giveUp = () => {
    hold(false);
    showInterval(store.settings.intervalMin);
  };
  listenToFinger({ hold, choose, giveUp });
  // The keyboard and a screen reader use the slider itself. After a save that failed, a key that cannot move it any further
  // gives no `change`, but it chooses what the slider shows, like a tap there.
  let still = null; // that key, from when it goes down until the slider moves
  slider.addEventListener('keydown', ({ key }) => { still = store.interval.failed && SLIDER_KEYS.includes(key) ? key : null; });
  slider.addEventListener('input', () => { still = null; hold(true); drawInterval(); });
  slider.addEventListener('change', choose);
  slider.addEventListener('keyup', ({ key }) => {
    if (key === still) choose();
    still = null;
  });
}

function start() {
  let held = false;
  let store = null;
  drawFixed();
  const bridge = connect(window, (list) => store.setKins(list));
  if (!bridge) {
    drawClock({ now: Date.now(), times });
    setText('title', 'Open it in Kindroid');
    setText('sentence', 'This panel works only inside Kindroid. Open it from Apps.');
    return;
  }
  let tester = null;
  const redraw = () => {
    const view = viewOf(store);
    draw(view, held);
    drawLight(view);
    drawPlace(view, places);
    drawOutfit(view, outfits, drawSleep(view, sleeps));
    drawTests(view, tester);
  };
  const fileOf = (path, key, read) => new KinFile({ path, key, read, bridge, now: Date.now, changed: redraw });
  const places = fileOf(FILES.PLACE, 'places', readPlaces);
  const sleeps = fileOf(FILES.SLEEP, 'sleeps', readSleeps);
  const outfits = fileOf(FILES.OUTFIT, 'outfits', readOutfits);
  const tried = () => [places, sleeps, outfits].forEach((file) => file.follow(store.state && store.state.lastStartAt));
  store = new Store({ bridge, now: Date.now, changed: redraw, tried });
  tester = new Tester({ bridge, now: Date.now, changed: redraw, tested: (result) => store.takeTest(result), look: () => viewOf(store) });
  listenToButtons(store);
  listenToTests(tester, () => viewOf(store));
  listenToSlider(store, (on) => { held = on; });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) store.reread(); });
  setInterval(() => {
    if (document.hidden) return;
    redraw();
    if (readingDue(store, viewOf(store))) store.refresh();
  }, SECOND_MS);
  redraw();
  store.refresh();
}

start();
})();
