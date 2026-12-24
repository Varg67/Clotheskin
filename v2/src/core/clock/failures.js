// What went wrong with a send, and how long to wait before the next try.
import { STATUS } from '../kindroid.js';
import { LOCKED_WAIT, WAITS, WAITS_UPDATING } from './config.js';

/** `state.problem`, and the result of that send in the log. */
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
export function classify({ timedOut, offline, noKin, empty, status }) {
  if (timedOut) return PROBLEM.SLOW;
  if (offline) return PROBLEM.CONNECTION;
  if (noKin) return PROBLEM.NO_KIN;
  if (empty) return PROBLEM.EMPTY;
  return PROBLEM_OF_STATUS[status] ?? PROBLEM.FAILED;
}

/** Whether no new try can mend it, only the person. */
export const needsPerson = (problem) => problem === PROBLEM.DENIED || problem === PROBLEM.NO_KIN;

/** Minutes to wait after the `failures`-th failure in a row. */
export function retryAfter(problem, failures) {
  if (needsPerson(problem)) return LOCKED_WAIT;
  const waits = problem === PROBLEM.UPDATING ? WAITS_UPDATING : WAITS;
  return waits[failures - 1] ?? LOCKED_WAIT;
}
