// The outfit of each Kin, and what an answer does to it. Texts stay as the Kin wrote them.
import { NO, YES } from '../field.js';
import { everyValue, hasShape, isIso, isOneOf, isText, orNull, read } from '../saved.js';
import { OUTFIT_STATUS } from './config.js';

const { CONFIRMED, UNCONFIRMED, CHANGED } = OUTFIT_STATUS;

const isOutfit = hasShape({
  clothes: isText,
  shoes: orNull(isText), // null: the Kin did not say
  accessories: orNull(isText),
  since: isIso, // when the Kin described it
  checkedAt: isIso, // when it last said that this is what it wears
  status: isOneOf(Object.values(OUTFIT_STATUS)),
});

/** outfit.json as text (null: no file yet), as { v, outfits }: an outfit by the id of its Kin. Throws DamagedFile. */
export function readOutfits(text) {
  return read(text, { v: 1, outfits: {} }, hasShape({ v: isOneOf([1]), outfits: everyValue(isOutfit) }));
}

export const withOutfit = (saved, kinId, outfit) => ({ ...saved, outfits: { ...saved.outfits, [kinId]: outfit } });

/** Whether there is an outfit to ask about. Without one, or after a change, the Kin has to describe it. */
export const isDescribed = (outfit) => outfit !== null && outfit.status !== CHANGED;

/** The outfit after "the same?". `answer` is yes, no, or null for no clear answer. */
export function afterSame(outfit, answer, at) {
  if (answer === YES) return { ...outfit, checkedAt: at, status: CONFIRMED };
  const status = answer === NO ? CHANGED : UNCONFIRMED;
  return outfit.status === status ? outfit : { ...outfit, status };
}

/** The outfit after a description. It replaces the whole outfit, or nothing when the clothes are unknown. */
export function afterDescription(outfit, { clothes, shoes, accessories }, at) {
  return clothes === null ? outfit : { clothes, shoes, accessories, since: at, checkedAt: at, status: CONFIRMED };
}
