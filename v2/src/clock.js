// The clock: when the next question goes out. Pure, with no Node and no browser in it: the run (run/program.js)
// and the panel (screen/) both decide with these functions, so what the panel promises is what the run does.
//
// Every time is an ISO string in UTC, exactly as Date.toISOString() writes it, so times compare as text. A quarter
// hour is the same instant in every time zone of today, so daylight saving changes nothing here.

export const VERSION = '1.0.0'; // the same as package.json
export const INTERVALS = [15, 30, 45, 60];
const MINUTE_MS = 60000;
export const SLOT_MS = 15 * MINUTE_MS;
const LOG_LENGTH = 24;

/** What went wrong with a send: `state.problem`, and the result of that send in the log. */
export const PROBLEM = {
  CONNECTION: 'connection', // Kindroid could not be reached
  UPDATING: 'updating', // Kindroid is being updated or restarted
  BUSY: 'busy', // too many requests for a moment
  SLOW: 'slow', // no answer in the time a run has
  DENIED: 'denied', // no permission
  NO_KIN: 'no_kin', // the Kin is not attached to the app
  EMPTY: 'empty', // an answer with nothing in it
  FAILED: 'failed', // anything else
};

/** The other results in the log. */
export const RESULT = {
  OK: 'ok',
  DISCARDED: 'discarded', // paused, stopped or another Kin while waiting: the reply was thrown away
  INTERRUPTED: 'interrupted', // the run was cut off before it could note the end
  MISSED: 'missed', // `count` sends that never went out, because the app was not started; `slot` is the first
};

/** The file has contents, but they cannot be used. Never thrown for a file that is not there yet. */
export class DamagedFile extends Error {}

const plus = (iso, minutes) => new Date(new Date(iso).getTime() + minutes * MINUTE_MS).toISOString();

/** The quarter hour a moment (a Date or an ISO string) belongs to, as an ISO string. */
export function slotOf(date) {
  return new Date(Math.floor(new Date(date).getTime() / SLOT_MS) * SLOT_MS).toISOString();
}
const slotAfter = (iso) => plus(slotOf(iso), 15);
const later = (a, b) => (b !== null && b > a ? b : a);

// Reading the two files

const isText = (v) => typeof v === 'string' && v !== '';
const isCount = (v) => Number.isSafeInteger(v) && v >= 0;
const isIso = (v) => isText(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v;
const isSlot = (v) => isIso(v) && slotOf(v) === v;
const isOneOf = (values) => (v) => values.includes(v);
const orNull = (check) => (v) => v === null || check(v);
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const hasShape = (shape) => (v) => isObject(v) && Object.entries(shape).every(([key, check]) => check(v[key]));

const isSettings = hasShape({
  v: isOneOf([1]),
  kinId: orNull(isText),
  run: isOneOf(['running', 'paused', 'stopped']),
  intervalMin: isOneOf(INTERVALS),
  since: orNull(isIso),
  changedAt: orNull(isIso),
});

const isLogEntry = hasShape({ slot: isSlot, at: isIso, ms: orNull(isCount), result: isText });
const isState = hasShape({
  v: isOneOf([1]),
  version: orNull(isText),
  tz: orNull(isText),
  lastStartAt: orNull(isIso),
  sending: orNull(hasShape({ slot: isSlot, at: isIso })),
  lastSlot: orNull(isSlot),
  failures: isCount,
  retrySlot: orNull(isSlot),
  problem: orNull(isOneOf(Object.values(PROBLEM))),
  reply: orNull(hasShape({ kinId: isText, at: isIso, ms: isCount, text: isText })),
  log: (v) => Array.isArray(v) && v.every(isLogEntry),
});

/** Missing fields get their defaults, except the version: without it the file is not one of ours. */
function read(text, defaults, isValid) {
  if (text === null) return defaults;
  let saved;
  try { saved = JSON.parse(text); } catch { throw new DamagedFile('not JSON'); }
  const value = isObject(saved) ? { ...defaults, ...saved, v: saved.v } : null;
  if (!isValid(value)) throw new DamagedFile('not in the expected form');
  return value;
}

/** settings.json as text (null: no file yet). Throws DamagedFile. */
export function readSettings(text) {
  return read(text, { v: 1, kinId: null, run: 'stopped', intervalMin: 30, since: null, changedAt: null }, isSettings);
}

/** state.json as text (null: no file yet). Throws DamagedFile. */
export function readState(text) {
  return read(text, {
    v: 1, version: null, tz: null, lastStartAt: null, sending: null, lastSlot: null,
    failures: 0, retrySlot: null, problem: null, reply: null, log: [],
  }, isState);
}

// When to send

// A saved time this far ahead was written by a clock that was wrong. A little ahead is normal: the phone and Kindroid differ.
const AHEAD_MIN = 15;

/**
 * The quarter hour of the next send, or null when nothing is planned. In the past it is overdue. This is the only
 * rule: the run sends by it and the panel shows it. `now` (a Date) only tells which saved times cannot be right.
 */
export function nextSlot(settings, state, now) {
  if (settings.run !== 'running') return null;
  const slot = slotOf(now);
  const believed = (iso, minutes) => (iso !== null && iso <= plus(now, minutes) ? iso : null);
  const since = believed(settings.since, AHEAD_MIN);
  const changedAt = believed(settings.changedAt, AHEAD_MIN);
  const lastSlot = believed(state.lastSlot, AHEAD_MIN);
  const retrySlot = believed(state.retrySlot, AHEAD_MIN + 60); // no wait is longer than an hour

  let next;
  if (lastSlot !== null && (since === null || lastSlot > since)) {
    next = retrySlot ?? plus(lastSlot, settings.intervalMin);
  } else {
    next = since === null ? slot : slotAfter(since);
    if (state.lastSlot !== lastSlot) next = later(next, slot); // when the last send is unknown, nothing is overdue
  }
  return later(next, changedAt && slotAfter(changedAt)); // what a pause or the old interval left behind is not overdue
}

/** Whether a run that starts at `now` sends. */
export function isDue(settings, state, now) {
  const slot = slotOf(now);
  const next = nextSlot(settings, state, now);
  return next !== null && next <= slot && state.lastSlot !== slot;
}

/** How many sends were lost before this one, because the app was not started. The overdue one itself is not lost. */
export function missedSends(settings, state, now) {
  const next = nextSlot(settings, state, now);
  const lateMs = next === null ? 0 : Date.parse(slotOf(now)) - Date.parse(next);
  return Math.max(0, Math.floor(lateMs / (settings.intervalMin * MINUTE_MS)));
}

// When something fails

/** Minutes to wait after the `failures`-th failure in a row. */
export function retryAfter(problem, failures) {
  if (problem === PROBLEM.DENIED) return 60;
  const waits = problem === PROBLEM.UPDATING ? [30, 60] : [15, 30, 60];
  return waits[Math.min(failures, waits.length) - 1];
}

/** The state with one more entry in its log. */
export const withEntry = (state, entry) => ({ ...state, log: [entry, ...state.log].slice(0, LOG_LENGTH) });

/** The state with one more failure in a row. */
export function withFailure(state, slot, problem) {
  const failures = state.failures + 1;
  return { ...state, failures, problem, retrySlot: plus(slot, retryAfter(problem, failures)) };
}

/** The state after a send that was cut off: `sending` stays set only when its run never came to its end. */
export function closeCutOff(state) {
  if (state.sending === null) return state;
  const { slot, at } = state.sending;
  const failed = withFailure({ ...state, sending: null, lastSlot: slot }, slot, PROBLEM.FAILED);
  return withEntry(failed, { slot, at, ms: null, result: RESULT.INTERRUPTED });
}

/**
 * The problem behind a failed call.
 * @param {{ timedOut?: boolean, offline?: boolean, noKin?: boolean, empty?: boolean, status?: number|null }} failure
 *   `status` is the HTTP status that `kin` reported
 */
export function classify({ timedOut, offline, noKin, empty, status }) {
  if (timedOut || status === 504) return PROBLEM.SLOW;
  if (offline) return PROBLEM.CONNECTION;
  if (noKin || status === 404) return PROBLEM.NO_KIN;
  if (empty) return PROBLEM.EMPTY;
  if (status === 502 || status === 503) return PROBLEM.UPDATING;
  if (status === 429) return PROBLEM.BUSY;
  if (status === 401 || status === 403) return PROBLEM.DENIED;
  return PROBLEM.FAILED;
}
