// What went wrong with a send, and how long to wait before the next try.
import { STATUS } from '../kindroid.js';
import { WAITS, WAITS_DENIED, WAITS_UPDATING } from './config.js';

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
  [STATUS.NOT_FOUND]: PROBLEM.NO_KIN,
  [STATUS.TOO_MANY]: PROBLEM.BUSY,
  [STATUS.BAD_GATEWAY]: PROBLEM.UPDATING,
  [STATUS.UNAVAILABLE]: PROBLEM.UPDATING,
  [STATUS.GATEWAY_TIMEOUT]: PROBLEM.SLOW,
};

/**
 * The problem behind a failed call.
 * @param {{ timedOut?: boolean, offline?: boolean, noKin?: boolean, empty?: boolean, status?: number|null }} failure
 *   `status` is the HTTP status that `kin` reported
 */
export function classify({ timedOut, offline, noKin, empty, status }) {
  if (timedOut) return PROBLEM.SLOW;
  if (offline) return PROBLEM.CONNECTION;
  if (noKin) return PROBLEM.NO_KIN;
  if (empty) return PROBLEM.EMPTY;
  return PROBLEM_OF_STATUS[status] ?? PROBLEM.FAILED;
}

const WAITS_AFTER = { [PROBLEM.UPDATING]: WAITS_UPDATING, [PROBLEM.DENIED]: WAITS_DENIED };

/** Minutes to wait after the `failures`-th failure in a row. */
export function retryAfter(problem, failures) {
  const waits = WAITS_AFTER[problem] ?? WAITS;
  return waits[Math.min(failures, waits.length) - 1];
}
