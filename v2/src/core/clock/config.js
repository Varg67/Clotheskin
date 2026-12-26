// The settings of the clock: every value it decides with. Times are in minutes.
import { MINUTE_MS } from '../time.js';

/** What the buttons choose: `settings.run`. */
export const RUN = { RUNNING: 'running', PAUSED: 'paused', STOPPED: 'stopped' };

/** Kindroid starts the app this often (the trigger in kin.json), so every send belongs to one of these slots. */
export const SLOT_MIN = 15;
export const SLOT_MS = SLOT_MIN * MINUTE_MS;

/** What the slider offers: each a whole number of slots. */
export const INTERVALS = [15, 30, 45, 60];
export const FIRST_INTERVAL = 30; // before the person chose one

/** The waits after the first and the second failure in a row. Then the safety lock holds. */
export const WAITS = [15, 30];
export const WAITS_UPDATING = [30, 60]; // an update of Kindroid takes longer

/** The safety lock: it holds from this many failures in a row, and tries again after LOCKED_WAIT. No wait is longer. */
export const LOCKED_AFTER = 3;
export const LOCKED_WAIT = 60;

/** The longest rest, a time in which nothing is asked. An hour that is further ahead than this is not used. */
export const REST_MAX = 14 * 60;

/** A saved time further ahead was written by a clock that was wrong. A little ahead is normal: the phone and Kindroid differ. */
export const AHEAD_MAX = 15;

export const LOG_LENGTH = 24;
