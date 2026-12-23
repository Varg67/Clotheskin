import { SAVE_EVERY_MS, STATUS } from '../src/core/kindroid.js';

/** A failure that a moment can mend: a lost connection, a server error or a save too soon after the last (429). */
export const isBrief = (failure) => failure.offline || failure.status === STATUS.TOO_MANY || failure.status >= STATUS.SERVER_ERROR;

/**
 * Makes an attempt, and one more after a failure, unless `when` says no or it could not start before `until`.
 * @template T
 * @param {() => Promise<T>} attempt
 * @param {{ elapsed: () => number, wait: (ms: number) => Promise<void> }} io
 * @param {{ until: number, when?: (failure: any, tookMs: number) => boolean, waitMs?: number }} options
 *   `until` is in ms since the process started; without `waitMs` it waits as long as the failure asks for
 * @returns {Promise<T>}
 */
export async function twice(attempt, { elapsed, wait }, { until, when = isBrief, waitMs }) {
  const startedAt = elapsed();
  try {
    return await attempt();
  } catch (/** @type {any} */ failure) {
    const pauseMs = waitMs ?? failure.retryAfterMs ?? SAVE_EVERY_MS; // an error that did not come from kin has none
    if (!when(failure, elapsed() - startedAt) || elapsed() + pauseMs > until) throw failure;
    await wait(pauseMs);
    return attempt();
  }
}
