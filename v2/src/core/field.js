// What a field of a closed question can hold, and how sure the app is of an answer that it saves and asks about again.
// Every module writes its questions with these.

/** A short text, instead of one of a list of options. */
export const TEXT = 'text';

export const YES = 'yes';
export const NO = 'no';
/** How the Kin says that it cannot tell. That is no answer. */
export const UNKNOWN = 'unknown';
/** The options of a question of yes or no. */
export const YES_OR_NO = [YES, NO, UNKNOWN];
/** The same options, for whether something is still as saved: only there a yes with an explanation is told apart. */
export const STILL_SAME = [...YES_OR_NO];
/** In place of a yes to that: the Kin explained it, and the explanation may take it back. checkedYes decides. */
export const YES_EXPLAINED = 'yes, explained';
/** In place of one of those: the reply does not name the field at all. Then what the Kin wrote beside it can tell. */
export const LEFT_OUT = 'left out';

const plain = (text) => text.toLowerCase().replace(/[\s.]+/g, ' ').trim();
/** Whether two texts of the Kin say the same, apart from capitals, spaces and full stops. One that is unknown (null) says nothing. */
export const isSameText = (one, other) => one !== null && other !== null && plain(one) === plain(other);

/**
 * What the Kin wrote in a field, with the saved text in place of the word `same`. That is unknown when nothing is saved
 * there (null), or when the question went without what is saved: then nobody asked whether it is still so (`asked` undefined).
 */
export function inFull(text, saved, asked) {
  if (!isSameText(text, 'same')) return text;
  return asked === undefined ? null : saved;
}

/**
 * An answer to whether something is still as saved, once a yes that the Kin explained is checked by what it wrote beside
 * it, for the app does not read the explanation: a yes when no field differs from the saved one, otherwise no clear
 * answer (null). A field that is unknown on either side does not differ. Any other answer stays.
 */
export function checkedYes(same, saved, written) {
  if (same !== YES_EXPLAINED) return same;
  const isOther = ([field, text]) => text !== null && saved[field] !== null && !isSameText(saved[field], text);
  return Object.entries(written).some(isOther) ? null : YES;
}

/** How sure a saved answer is: its `status`. `since` is when the Kin gave it, `checkedAt` when it last confirmed it. */
export const ANSWER_STATUS = {
  CONFIRMED: 'confirmed',
  UNCONFIRMED: 'unconfirmed', // the last question had no clear answer
  CHANGED: 'changed', // it is something else now, but the Kin did not say what
};

/** Whether a saved answer can be asked about again. After a change that was not described there is none. */
export const isCurrent = (saved) => saved !== null && saved.status !== ANSWER_STATUS.CHANGED;

export const confirmedNow = (at) => ({ since: at, checkedAt: at, status: ANSWER_STATUS.CONFIRMED });

/** The same of a saved answer that stays, after the Kin was asked whether it is still so: yes, no, or no clear answer. */
export function checkedAgain({ since, checkedAt }, same, at) {
  if (same === YES) return { since, checkedAt: at, status: ANSWER_STATUS.CONFIRMED };
  return { since, checkedAt, status: same === NO ? ANSWER_STATUS.CHANGED : ANSWER_STATUS.UNCONFIRMED };
}
