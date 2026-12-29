// The settings of the communication: what the Kin may be told, and how much is read of what it answers.
import { HOUR_MS } from '../time.js';

/** The only things the Kin is told: the owner's decision. Each key is a drawer at Kindroid that holds one note. */
export const KEYS = { SLEEP: 'clotheskin.sleep', DREAM: 'clotheskin.dream' };

/** What can be done with a note: `step.do`, and in a saved note the call that failed. */
export const NOTE_STEP = { TELL: 'tell', TAKE_BACK: 'takeBack', FORGET: 'forget' };

export const REPLY_LENGTH = 4000; // characters of a reply that are read; Kindroid promises about 1,900
export const ANSWER_LENGTH = 300; // characters of a text the Kin fills in, with the sign behind it when it was longer
export const GOES_ON = '…'; // that sign

/** An end that is further ahead of what a note may last than this was written by a clock that was wrong. */
export const NOTE_END_SPARE_MS = HOUR_MS;

/** A refused note never waits longer. A saved time further ahead was written by a clock that was wrong. */
export const NOTE_WAIT_MAX_MS = HOUR_MS;
