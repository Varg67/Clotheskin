// The settings of the traffic light and the two tests.
import { MINUTE_MS, SECOND_MS } from '../time.js';

export const LIGHT = { GREEN: 'green', YELLOW: 'yellow', RED: 'red', NONE: 'none' };

/** Why the light is what it is, when it is not a problem of the clock. */
export const REASON = {
  GOOD: 'good',
  SLOW_READ: 'slow_read', // the panel's way is slow
  SLOW_REPLY: 'slow_reply', // the Kin's way is slow
  PANEL_LOST: 'panel_lost', // the panel cannot read
  LOCKED: 'locked', // the safety lock of the clock holds
  NOT_ATTACHED: 'not_attached', // the selected Kin is not on the list, now
  NOT_READY: 'not_ready', // the Kin replied to the test, but not as it was asked
  NOT_SAVED: 'not_saved', // the panel can read, but its last choice was not saved
  NO_START: 'no_start', // no sign of the last planned start
  DAMAGED: 'damaged', // the record of the clock cannot be read
  UNKNOWN: 'unknown', // nothing was read yet
  OFF: 'off', // paused or stopped
  NO_SEND: 'no_send', // nothing was sent since Play
};

// Guesses, until the real app has given numbers. A reply of 30 s is well inside the time a send has.
export const SLOW_READ_MS = 2 * SECOND_MS;
export const SLOW_REPLY_MS = 30 * SECOND_MS;

/** Problems of the clock that no new try can mend. A test compares them with core/clock/failures.js. */
export const NEEDS_PERSON = ['denied', 'no_kin'];

/** The action in kin.json that tests the way to the Kin. */
export const TEST_ACTION = 'test_kin';

/**
 * Kindroid skips a scheduled start while a test runs. A start comes at a quarter hour or up to START_DELAY_MS
 * (core/kindroid.js) after it. So no test begins from TEST_GAP_MS before a quarter hour until its start was seen, or
 * until TEST_MARGIN_MS after that delay: the clock of the phone may be a little fast.
 */
export const TEST_GAP_MS = 2 * MINUTE_MS;
export const TEST_MARGIN_MS = MINUTE_MS;
