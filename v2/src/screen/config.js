// The times and limits of the panel. What the slider offers belongs to the clock (core/clock/config.js), the names of
// the files to core/saved.js, colours and measures to screen/clock.css.
import { HOUR_MS, MINUTE_MS, SECOND_MS } from '../core/time.js';

// Asking Kindroid
export const ANSWER_MS = 8 * SECOND_MS; // the longest wait for an answer
export const RESEND_MS = 1500; // a question goes again: the page may not listen yet when the panel starts
export const READ_FIRST_MS = 3 * SECOND_MS; // how long a save waits to read what another device may have saved

// When a send counts as lost
export const LATE_MS = 5 * MINUTE_MS; // after this long without a sign, Kindroid did not start the app
export const RUN_ENDS_MS = 2 * MINUTE_MS; // a run is ended by then: run.timeout in kin.json
export const CUT_OFF_MS = RUN_ENDS_MS + MINUTE_MS; // no run lives this long, so an older `sending` was cut off

// When the files are read again
export const READ_EVERY_MS = MINUTE_MS;
export const AFTER_SEND_MS = [30 * SECOND_MS, 2 * MINUTE_MS, LATE_MS]; // extra readings after a planned send

// The two tests
export const TEST_READS = 3;
export const KIN_TEST_MS = 3.5 * MINUTE_MS; // it may first wait for a run of the clock; then the button is free again

// What a day of sending asks
export const DAY_MIN = (24 * HOUR_MS) / MINUTE_MS;
export const QUESTIONS = { USUAL: 2, CHANGED: 3 }; // in one send: the clock's own and the outfit's (run/check-outfit.js)

export const LOG_LINES = 6; // of the list of sends
export const MOVED_PX = 8; // a finger that moved less than this is a tap
