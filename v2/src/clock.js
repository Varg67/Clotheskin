// The clock: when the next question goes out. Pure, with no Node and no browser in it: the run (run/program.js)
// and the panel (screen/) both decide with these functions, so what the panel promises is what the run does.
//
// Every time is an ISO string in UTC, exactly as Date.toISOString() writes it, so times compare as text. A quarter
// hour is the same instant in every time zone of today, so daylight saving changes nothing here.

export const VERSION = '1.0.0'; // the same as package.json
export const INTERVALS = [15, 30, 45, 60];
const MINUTE_MS = 60000;
export const SLOT_MS = 15 * MINUTE_MS;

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

const plus = (iso, minutes) => new Date(Date.parse(iso) + minutes * MINUTE_MS).toISOString();

/** The quarter hour a moment (a Date or an ISO string) belongs to, as an ISO string. */
export function slotOf(date) {
  return new Date(Math.floor(new Date(date).getTime() / SLOT_MS) * SLOT_MS).toISOString();
}
const slotAfter = (iso) => plus(slotOf(iso), 15);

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

/** The quarter hour of the next send, or null when nothing is planned. It may be in the past: then it is overdue. */
export function nextSlot({ run, since, intervalMin }, { lastSlot, retrySlot }) {
  if (run !== 'running') return null;
  const sentSince = lastSlot !== null && (since === null || lastSlot > since);
  if (sentSince) return retrySlot ?? plus(lastSlot, intervalMin);
  return since === null ? null : slotAfter(since);
}

/** What the panel shows: a shorter interval never makes the next send look overdue. The run does not use it. */
export function shownNextSlot(settings, state) {
  const next = nextSlot(settings, state);
  if (next === null || next === state.retrySlot || settings.changedAt === null) return next;
  const afterChange = slotAfter(settings.changedAt);
  return afterChange > next ? afterChange : next;
}

/** Whether a run that starts at `now` (a Date) sends. */
export function isDue(settings, state, now) {
  const slot = slotOf(now);
  if (settings.run !== 'running' || state.lastSlot === slot) return false;
  // Times from the future were written by a clock that was wrong: they are ignored, so they cannot block sending.
  if (state.lastSlot !== null && state.lastSlot > slot) return true;
  const since = settings.since !== null && settings.since > now.toISOString() ? null : settings.since;
  const retrySlot = state.retrySlot !== null && state.retrySlot > plus(slot, 60) ? null : state.retrySlot; // no wait is longer
  const next = nextSlot({ ...settings, since }, { ...state, retrySlot });
  return next === null || next <= slot;
}

/** How many sends were lost before this one, because the app was not started. The overdue one itself is not lost. */
export function missedSends(settings, state, now) {
  const next = shownNextSlot(settings, state); // a slider just moved to a shorter interval lost nothing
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
