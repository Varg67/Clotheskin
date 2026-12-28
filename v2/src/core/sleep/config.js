// The settings of the sleep: every value it decides with. The longest rest is the clock's.
import { HOUR_MS, MINUTE_MS } from '../time.js';

/** What is saved of a sleep counts this long after the last clear answer, or after the hour of waking up. */
export const COUNTS_MS = 12 * HOUR_MS;

/** A last answer further ahead was written by a clock that was wrong. A test compares it with the clock's own limit. */
export const ANSWER_AHEAD_MAX_MS = 15 * MINUTE_MS;

/** Who sleeps again this soon after the end of a sleep is still in the same sleep. */
export const SAME_SLEEP_MS = 90 * MINUTE_MS;

/** The questions about the hour of waking up that get a reply, in one sleep. */
export const WAKE_QUESTIONS_MAX = 3;

/** The Kin is told of a sleep until this many hours after its end. */
export const NOTE_HOURS = 12;

/** The one question that may follow a send. */
export const FOLLOWS = { WAKE_TIME: 'wake_time', OUTFIT: 'outfit', DREAM: 'dream', NOTHING: 'nothing' };
