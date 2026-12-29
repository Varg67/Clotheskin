// The rules of the dream, written a second time from docs/modules/dream.md. It imports nothing of the app. Its question stands beside
// the others in sleep-model.mjs.
//
// A dream here is what sleep.json holds in the field `dream` of a sleep: null while there is no reply about it, or { said, text }.
import { isDeepStrictEqual } from 'node:util';
import { HOUR } from './notes-model.mjs';
import { kept, unwrapped } from './reading.mjs';

export const [DREAMT, NO_DREAM, UNKNOWN] = ['yes', 'no', 'unknown'];
/** What the field `dreamed` means, beside those: the Kin did not name it at all. */
export const LEFT_OUT = 'left out';
/** How often the dream of one sleep is asked, whatever comes of it. */
export const DREAM_QUESTIONS_MAX = 3;

const LEAST_SLEEP = 3 * HOUR;
const ASKED_FOR = 3 * HOUR;
const NOTE_HOURS = 12;

const isOver = ({ since, until }) => since !== null && until !== null;
const isLong = (record) => isOver(record) && record.until - record.since >= LEAST_SLEEP;
/** Whether the app has not given up on a dream without a reply. An end after `slot`, from a clock that was ahead, is not due. */
const isStillAsked = ({ until, dreamQuestions }, slot) => (
  slot >= until && slot - until <= ASKED_FOR && dreamQuestions < DREAM_QUESTIONS_MAX);

/** Whether the dream of the last sleep is asked in this quarter hour, after a no. On the panel `slot` is the moment itself. */
export const isDreamDue = (record, slot) => isLong(record) && isStillAsked(record, slot) && record.dream === null;

/** What is not filled in: nothing but spaces, full stops and brackets. */
const IS_EMPTY = /^[\s.[\]]*$/;
/** The text of a dream as it is kept, or null when the Kin wrote that there was none, or that it cannot tell. */
export function dreamText(written) {
  if (typeof written !== 'string') return null;
  const text = unwrapped(written);
  return IS_EMPTY.test(text) || /^(none|unknown)\.?$/i.test(text) ? null : kept(text);
}

/** The slot of the question for the field `dreamed`, which a Kin may leave as it is. */
const SLOT = '[yes|no|unknown]';
const isFilledIn = (value) => value !== undefined && value !== SLOT;
/** Whether the field `dream` is filled in. JSON's null, a number or a list says that the Kin cannot tell. */
const isDreamFilledIn = (value) => value !== undefined && !(typeof value === 'string' && IS_EMPTY.test(value));
/** Whether a reply with these fields counts: one of them is enough, whatever it says. */
export const isReply = ({ dreamed, dream }) => isFilledIn(dreamed) || isDreamFilledIn(dream);

/** What may stand between its letters and around it. A colon ends a name: the dream "Ed" does not make one with the field `dream`. */
const SIGNS = '[^\\p{L}\\p{N}:]*';
const NAME = [...'dreamed'].join(SIGNS);
/** The field `dreamed` in double quotes, or with a colon behind it. The word alone is likely in the dream itself, and names nothing. */
const NAMED = new RegExp(`["“”]${SIGNS}${NAME}${SIGNS}["“”]|(?<![\\p{L}\\p{N}])${NAME}${SIGNS}:`, 'iu');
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
  const line = text.replace(/\s+/g, ' ').trim();
  return END.test(line) ? line : `${line}.`;
}
/** Without the signs that no note may hold. */
const cleaned = (text) => text.replace(/"/g, "'").replace(/[<>[\]{}\s\p{Cc}]+/gu, ' ').trim();

/** Until when a dream of a sleep that ended then is told, and how long an earlier one counts. */
const endOf = ({ until }) => until + NOTE_HOURS * HOUR;

/**
 * The dream that counts at `t`, as { text, until } with the end of its sleep, or null: that of the last sleep, however long ago, and
 * after a nap the earlier one. While the Kin sleeps none does.
 */
export function countingDream(record, t) {
  if (!record || record.isAsleep || !isOver(record)) return null;
  const { dream, until, earlierDream } = record;
  if (dream?.said === DREAMT) return { text: dream.text, until };
  return !isLong(record) && earlierDream && t < endOf(earlierDream) ? earlierDream : null;
}

/** What the Kin should know at `t` of a dream, or null. */
export function dreamNote(record, t) {
  const dream = countingDream(record, t);
  if (!dream || t >= endOf(dream)) return null;
  return { text: `Earlier, while you slept, you dreamed this: ${cleaned(dreamLine(dream))}`, hours: NOTE_HOURS };
}

/** What the card says at `t` of the dream: { line, from }, each '' for nothing. `clock(t)` writes an hour. */
export function dreamOnCard(record, t, clock) {
  const dream = countingDream(record, t);
  if (!dream) return { line: '', from: '' };
  return { line: dreamLine(dream), from: dream === record.earlierDream ? `From the sleep that ended at about ${clock(dream.until)}.` : '' };
}

/** What the text of the card says at `t` of the dream while the Kin is awake: '' for nothing. One that it told has a line of its own. */
export function dreamSentence(record, { t, name }) {
  const { dream } = record;
  if (dream === null) return isDreamDue(record, t) ? `${name ?? 'The Kin'} has not told a dream yet.` : '';
  return { [DREAMT]: '', [NO_DREAM]: 'No dream remembered.', [UNKNOWN]: 'The dream is not known.' }[dream.said];
}

/** Whether what is `written` of a dream is this one. Its text is null unless the Kin told a dream, and never missing. */
export const isSameDream = (written, right) => isDeepStrictEqual(written, right);
