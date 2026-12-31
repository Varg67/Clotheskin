// The times and limits of the panel. What the slider offers belongs to the clock (core/clock/config.js), the names of
// the files to core/saved.js, colours and measures to screen/clock.css.
import { HOUR_MS, MINUTE_MS, SECOND_MS } from '../core/time.js';

// Asking Kindroid
export const ANSWER_MS = 8 * SECOND_MS; // the longest wait for an answer
export const QUIET_MS = 1.5 * SECOND_MS; // a save that ends within this is not read aloud
export const RESEND_MS = 1500; // a question goes again: the page may not listen yet when the panel starts

// When a send counts as lost
export const LATE_MS = 5 * MINUTE_MS; // after this long without a sign, Kindroid did not start the app
export const RUN_ENDS_MS = 2 * MINUTE_MS; // a run is ended by then: run.timeout in kin.json
export const CUT_OFF_MS = RUN_ENDS_MS + MINUTE_MS; // no run lives this long, so an older `sending` was cut off

// When the files are read again
export const READ_EVERY_MS = MINUTE_MS;
// What was read is fresh until the next reading has its answer. Older than that, the phone slept or the readings fail.
export const FRESH_MS = READ_EVERY_MS + ANSWER_MS;
export const AFTER_SEND_MS = [30 * SECOND_MS, 2 * MINUTE_MS, LATE_MS]; // extra readings after a planned send

// The two tests
export const TEST_READS = 3;
export const KIN_TEST_MS = 3.5 * MINUTE_MS; // it may first wait for a run of the clock; then the button is free again

// What a day of sending asks
export const DAY_MS = 24 * HOUR_MS;
export const DAY_MIN = DAY_MS / MINUTE_MS;
export const SEND_QUESTIONS = 2; // at most: place, action and sleep, then the outfit, the hour of waking up or the dream

export const LOG_LINES = 6; // of the list of sends
export const MOVED_PX = 8; // a finger that moved less than this is a tap
export const SLIDER_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']; // the browser's own
