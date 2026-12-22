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

/** The waits after the first, second and later failures in a row. */
export const WAITS = [15, 30, 60];
export const WAITS_UPDATING = [30, 60]; // an update of Kindroid takes longer
export const WAITS_DENIED = [60]; // only the person can mend it

/** A saved time further ahead was written by a clock that was wrong. A little ahead is normal: the phone and Kindroid differ. */
export const AHEAD_MAX = 15;

export const LOG_LENGTH = 24;
