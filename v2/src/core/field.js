// What a field of a closed question can hold. Every module writes its questions with these.

/** A short text, instead of one of a list of options. */
export const TEXT = 'text';

export const YES = 'yes';
export const NO = 'no';
/** The options of a question of yes or no. With `unknown` the Kin says that it cannot tell, and that is no answer. */
export const YES_OR_NO = [YES, NO, 'unknown'];

/** How sure a saved answer is: its `status`. */
export const ANSWER_STATUS = {
  CONFIRMED: 'confirmed', // the Kin said so at `checkedAt`
  UNCONFIRMED: 'unconfirmed', // the last question had no clear answer
  CHANGED: 'changed', // it is something else now, but the Kin did not say what
};
