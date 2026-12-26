// The time a run has. Every moment is counted from the start of the process, and says when something may start at the
// latest. Read it from the top: the end of a run is fixed, and each moment leaves room for what comes after it.
import { MINUTE_MS } from '../src/core/time.js';

export const RUN_MAX_MS = 2 * MINUTE_MS; // Kindroid ends the run then: run.timeout in kin.json
export const CALL_MAX_MS = 8000; // every call of `kin`, except a question

const ENDED_MS = RUN_MAX_MS - 10000; // for a container that is slow to start or to stop
export const LAST_END_MS = ENDED_MS - CALL_MAX_MS;
export const WATCHDOG_MS = LAST_END_MS - 2000; // so an end that fails at once gets its second try
export const LAST_SAVE_MS = WATCHDOG_MS - CALL_MAX_MS - 1000;
export const LAST_READ_MS = LAST_SAVE_MS - CALL_MAX_MS; // a save may follow a read

/**
 * How much longer than for the other files a start waits for sleep.json. All are read at the same time and no call takes longer
 * than CALL_MAX_MS, so this never makes the longest beginning longer.
 */
export const SLEEP_WAIT_MS = 2000;

/** A question. After it the settings are read again and the state is saved. */
export const ASK = {
  UNTIL_MS: LAST_READ_MS - 3000, // the reply must be there
  MAX_MS: 75000,
  MIN_MS: 10000, // with less than this left, it is not worth starting
};

/** The latest start of a question after the clock's own. */
export const LAST_ASK_MS = ASK.UNTIL_MS - ASK.MIN_MS;

/** Before the clock's question: what every read, save and call may take in all to take a note back, and when that must be over. */
export const TAKE_BACK_MAX_MS = 8000;
export const LAST_TAKE_BACK_MS = LAST_ASK_MS - 1000;

/** The test with the Kin: the whole run fits in a minute, so it is over before the next start. */
export const LAST_END_TEST_MS = MINUTE_MS - CALL_MAX_MS;
export const WATCHDOG_TEST_MS = LAST_END_TEST_MS - 2000;
const TEST_UNTIL_MS = WATCHDOG_TEST_MS - 1000;
export const TEST = { UNTIL_MS: TEST_UNTIL_MS, MAX_MS: TEST_UNTIL_MS, MIN_MS: ASK.MIN_MS };

/** The longest a run waits to hear what started it. */
export const EVENT_MAX_MS = 1000;

/** A question is asked again only after a failure this quick, and after this wait. */
export const QUICK_FAILURE_MS = 10000;
export const ASK_AGAIN_MS = 3000;

/** A note is read, saved, told and saved again. */
const LAST_TELL_MS = LAST_SAVE_MS - CALL_MAX_MS;
const LAST_SAVE_BEFORE_MS = LAST_TELL_MS - CALL_MAX_MS;
const LAST_READ_BEFORE_MS = LAST_SAVE_BEFORE_MS - CALL_MAX_MS;
export const NOTE = {
  START_MS: LAST_READ_BEFORE_MS - 2000, // so a read that fails at once gets its second try
  READ_MS: LAST_READ_BEFORE_MS,
  SAVE_MS: LAST_SAVE_BEFORE_MS,
  TELL_MS: LAST_TELL_MS,
};
/** A note may be in place this long after the moment its call was planned. */
export const NOTE_MARGIN_MS = MINUTE_MS;

/** How long to wait when Kindroid says so (Retry-After): a moment more, but never so long that it costs the run. */
export const RETRY_MARGIN_MS = 100;
export const RETRY_AFTER_MAX_MS = 5000;
