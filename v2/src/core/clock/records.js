// What the clock saves: the person's settings (settings.json) and its own record (state.json).
import { hasShape, isCount, isIso, isOneOf, isText, orNull, read } from '../saved.js';
import { FIRST_INTERVAL, INTERVALS, LOCKED_AFTER, LOG_LENGTH, RUN } from './config.js';
import { PROBLEM, needsPerson, retryAfter } from './failures.js';
import { plus, slotOf } from './schedule.js';

/** The results in the log, besides the problems. */
export const RESULT = {
  OK: 'ok',
  DISCARDED: 'discarded', // paused, stopped or another Kin while waiting: the reply was thrown away
  INTERRUPTED: 'interrupted', // the run was cut off before it could note the end
  MISSED: 'missed', // `count` sends that never went out, because the app was not started; `slot` is the first
};

// Reading

const isSlot = (v) => isIso(v) && slotOf(v) === v;

const isSettings = hasShape({
  v: isOneOf([1]),
  kinId: orNull(isText),
  run: isOneOf(Object.values(RUN)),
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
  sending: orNull(hasShape({ slot: isSlot, at: isIso, kinId: orNull(isText) })), // the Kin that was asked,
  lastSlot: orNull(isSlot),
  failures: isCount,
  retrySlot: orNull(isSlot),
  problem: orNull(isOneOf(Object.values(PROBLEM))),
  reply: orNull(hasShape({ kinId: isText, at: isIso, ms: isCount, text: isText })),
  log: (v) => Array.isArray(v) && v.every(isLogEntry),
});

/** settings.json as text (null: no file yet). Throws DamagedFile. */
export function readSettings(text) {
  return read(text, { v: 1, kinId: null, run: RUN.STOPPED, intervalMin: FIRST_INTERVAL, since: null, changedAt: null }, isSettings);
}

/** state.json as text (null: no file yet). Throws DamagedFile. */
export function readState(text) {
  return read(text, {
    v: 1, version: null, tz: null, lastStartAt: null, sending: null, lastSlot: null,
    failures: 0, retrySlot: null, problem: null, reply: null, log: [],
  }, isState);
}

// The safety lock

/** The latest problem that only the person can mend, among the failures in a row; null when there is none. */
export function personProblem({ failures, log }) {
  const sent = log.filter(({ result }) => result !== RESULT.MISSED);
  return sent.slice(0, failures).find(({ result }) => needsPerson(result))?.result ?? null;
}

/** Whether the safety lock holds: then the app tries once an hour until a reply comes, or a new count starts. */
export const isLocked = (state) => state.failures >= LOCKED_AFTER || personProblem(state) !== null;

// Changing the record

/** The state with one more entry in its log. */
export const withEntry = (state, entry) => ({ ...state, log: [entry, ...state.log].slice(0, LOG_LENGTH) });

/** The state with one more failure in a row, that `entry` tells of. */
export function withFailure(state, entry, problem) {
  const failed = withEntry({ ...state, failures: state.failures + 1, problem }, entry); // a wait depends on all of them
  return { ...failed, retrySlot: plus(entry.slot, retryAfter(personProblem(failed) ?? problem, failed.failures)) };
}

/** The state with nothing to try again: after a reply, and when a new count starts. */
export const withoutFailures = (state) => ({ ...state, failures: 0, retrySlot: null, problem: null });

/** The state after a send that was cut off: `sending` stays set only when its run never came to its end. */
export function closeCutOff(state) {
  if (state.sending === null) return state;
  const { slot, at } = state.sending;
  return withFailure({ ...state, sending: null, lastSlot: slot }, { slot, at, ms: null, result: RESULT.INTERRUPTED }, PROBLEM.FAILED);
}
