// What a field of a closed question can hold. Every module writes its questions with these.

/** A short text, instead of one of a list of options. */
export const TEXT = 'text';

export const YES = 'yes';
export const NO = 'no';
/** The options of a question of yes or no. With `unknown` the Kin says that it cannot tell, and that is no answer. */
export const YES_OR_NO = [YES, NO, 'unknown'];
