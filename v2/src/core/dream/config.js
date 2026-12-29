// The settings of the dream: every value it decides with.
import { HOUR_MS } from '../time.js';

/** Only a sleep that lasted this long is asked for its dream. */
export const DREAM_SLEEP_MS = 3 * HOUR_MS;

/** After the end of the sleep, the dream is asked for this long. */
export const DREAM_ASK_MS = 3 * HOUR_MS;

/** The questions about the dream of one sleep, with a reply or without. */
export const DREAM_QUESTIONS_MAX = 3;

/** The Kin is told of its dream until this many hours after the end of the sleep; a dream from before a nap counts as long. */
export const DREAM_NOTE_HOURS = 12;

/** What the Kin writes in place of a dream when there was none: the question asks for this word. */
export const NO_DREAM = 'none';
