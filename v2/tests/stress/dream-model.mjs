// The rules of the dream, written a second time from docs/modules/dream.md. It imports nothing of the app. Its question stands beside
// the others in sleep-model.mjs.
//
// A dream here is what sleep.json holds in the field `dream` of a sleep: null while there is no reply about it, or { said, text }.
import { isDeepStrictEqual } from 'node:util';
import { HOUR } from './notes-model.mjs';
import { unwrapped } from './reading.mjs';

export const [DREAMT, NO_DREAM, UNKNOWN] = ['yes', 'no', 'unknown'];
/** What the field `dreamed` means, beside those: the Kin did not name it at all. */
export const LEFT_OUT = 'left out';
/** Characters of a dream that are kept. */
export const TEXT_MAX = 300;
/** How often the dream of one sleep is asked, whatever comes of it. */
export const DREAM_QUESTIONS_MAX = 3;

const LEAST_SLEEP = 3 * HOUR;
const ASKED_FOR = 3 * HOUR;
const NOTE_HOURS = 12;

const isLong = ({ since, until }) => since !== null && until !== null && until - since >= LEAST_SLEEP;
/** Whether the app has not given up on a dream without a reply. An end after `slot`, from a clock that was ahead, is not due. */
const isStillAsked = ({ until, dreamQuestions }, slot) => (
  slot >= until && slot - until <= ASKED_FOR && dreamQuestions < DREAM_QUESTIONS_MAX);

/** Whether the dream of the last sleep is asked in this quarter hour, after a no. On the panel `slot` is the moment itself. */
export const isDreamDue = (record, slot) => isLong(record) && isStillAsked(record, slot) && record.dream === null;

/** The text of a dream as it is kept, or null when the Kin wrote that there was none, or that it cannot tell. */
export function dreamText(written) {
  if (typeof written !== 'string') return null;
  const text = unwrapped(written);
  return /^(none\.?|unknown\.?|\.{3}|)$/i.test(text) ? null : [...text].slice(0, TEXT_MAX).join('');
}

const NAME = [...'dreamed'].join('[\\s\\p{Pd}\\\\]*');
/** The field `dreamed` in quotes, or with a colon behind it. The word alone is likely in the dream itself, and names nothing. */
const NAMED = new RegExp(`["“”]${NAME}\\\\?["“”]|(?<![\\p{L}\\p{N}])${NAME}(?:\\\\?["'“”‘’])?\\s*:`, 'iu');
/** Whether the Kin left out that field in its reply. */
export const isLeftOut = (reply) => !NAMED.test(reply);

/** What is saved after a reply. `dreamed`: what that field means, and `text` as dreamText() gives it. */
export function dreamOf(dreamed, text) {
  if (dreamed === NO_DREAM) return { said: NO_DREAM, text: null };
  return [DREAMT, LEFT_OUT].includes(dreamed) && text !== null ? { said: DREAMT, text } : { said: UNKNOWN, text: null };
}

/** An end of its own, with the quotes and brackets that close behind it. */
const END = /[.?!…]["'”’»)\]}]*$/u;
/** A dream on one line as the app writes it: with a full stop when it has no end of its own. */
export function dreamLine({ text }) {
  const line = text.replace(/\s+/g, ' ').trim(); // the cut can leave a space at the end
  return END.test(line) ? line : `${line}.`;
}
/** Without the signs that no note may hold. */
const cleaned = (text) => text.replace(/"/g, "'").replace(/[<>[\]{}\s\p{Cc}]+/gu, ' ').trim();

/** What the Kin should know at `t` of the dream of this sleep, which is over, or null. */
export function dreamNote({ until, dream }, t) {
  if (dream?.said !== DREAMT || t >= until + NOTE_HOURS * HOUR) return null;
  return { text: `In your last sleep you dreamed this: ${cleaned(dreamLine(dream))}`, hours: NOTE_HOURS };
}

/** What the text of the card says at `t` of the dream while the Kin is awake: '' for nothing. One that it told has a line of its own. */
export function dreamSentence(record, { t, name }) {
  const { dream } = record;
  if (dream === null) return isDreamDue(record, t) ? `${name ?? 'The Kin'} has not told a dream yet.` : '';
  return { [DREAMT]: '', [NO_DREAM]: 'No dream remembered.', [UNKNOWN]: 'The dream is not known.' }[dream.said];
}

/** Whether what is `written` of a dream is this one. Its text is null unless the Kin told a dream, and never missing. */
export const isSameDream = (written, right) => isDeepStrictEqual(written, right);
