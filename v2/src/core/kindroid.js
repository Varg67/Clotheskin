// What Kindroid allows and answers, as its developer guide says. None of it is a choice of the app.
import { MINUTE_MS } from './time.js';

export const START_DELAY_MS = 2 * MINUTE_MS; // a planned start comes up to this much later
export const SAVE_EVERY_MS = 1100; // it refuses to write one file more than about once a second

export const ASK_LENGTH = 8000; // characters in one question
export const TELL_LENGTH = 1000; // characters in one note
export const TELL_HOURS = 168; // the longest a note may last

/** The HTTP statuses that `kin` reports and the app tells apart. */
export const STATUS = {
  NOT_SIGNED_IN: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  TOO_MANY: 429, // or a file saved again too soon
  SERVER_ERROR: 500, // and everything above it
  BAD_GATEWAY: 502,
  UNAVAILABLE: 503,
  GATEWAY_TIMEOUT: 504,
};
