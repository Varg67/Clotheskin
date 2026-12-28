// The dream of a Kin's last sleep: when it is asked, and what a reply about it saves. Whether it dreamed is what the Kin
// says, with yes or no: nothing is read from its other words.
import { LEFT_OUT, NO, UNKNOWN, YES, isSameText } from '../field.js';
import { DREAM_ASK_MS, DREAM_QUESTIONS_MAX, DREAM_SLEEP_MS, NO_DREAM } from './config.js';

/**
 * Whether the dream of a sleep is to be asked at a moment (a Date or an ISO string): it was long enough, it ended a short
 * time before, the Kin gave no reply about it yet, and it was not asked too often. An end that is still to come was written
 * by a clock that was ahead.
 * @param {{ since: string, until: string|null, dream: object|null, dreamQuestions: number }|null} sleep `until` is null while
 *   the Kin sleeps, and when no sleep is known
 * @param {Date|string} at in a send its quarter hour, as for every rule of the sleep
 */
export function isDreamDue(sleep, at) {
  if (!sleep || sleep.until === null || sleep.dream !== null || sleep.dreamQuestions >= DREAM_QUESTIONS_MAX) return false;
  const end = Date.parse(sleep.until);
  const ago = new Date(at).getTime() - end;
  return end - Date.parse(sleep.since) >= DREAM_SLEEP_MS && ago >= 0 && ago <= DREAM_ASK_MS;
}

/**
 * What a reply saves of the dream: { said, text }, with a text only when `said` is yes. A Kin that wrote its dream and left
 * `dreamed` out did tell one.
 * @param {{ dreamed: string|null, dream: string|null }} answer as readCheck reads it, also from an empty reply
 */
export function dreamOf({ dreamed, dream }) {
  if (dreamed === NO) return { said: NO, text: null };
  const isTold = (dreamed === YES || dreamed === LEFT_OUT) && dream !== null && !isSameText(dream, NO_DREAM);
  return isTold ? { said: YES, text: dream } : { said: UNKNOWN, text: null };
}

// The end of a dream that needs no full stop: a sign that ends a sentence, and the quotes and brackets that close behind it.
const ENDED = /[.?!…]["'\p{Pf}\p{Pe}]*$/u;

/** A dream as the app writes it, in the note and on the panel: on one line, as a note must be, and with a full stop when it has no end. */
export function dreamSentence(text) {
  const line = text.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  return ENDED.test(line) ? line : `${line}.`;
}
