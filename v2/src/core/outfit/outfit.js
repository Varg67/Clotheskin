// The outfit of each Kin, and what an answer does to it. Texts stay as the Kin wrote them.
import { ANSWER_STATUS, NO, YES, checkedAgain, confirmedNow } from '../field.js';
import { hasShape, isIso, isOneOf, isText, orNull, readByKin } from '../saved.js';
import { ONE_PIECE } from './config.js';

const hasClothes = ({ upper, lower }) => upper !== null || lower !== null;

const isInShape = hasShape({
  upper: orNull(isText), // null in a part: the Kin did not say
  lower: orNull(isText), // or ONE_PIECE
  shoes: orNull(isText),
  accessories: orNull(isText),
  since: isIso,
  checkedAt: isIso,
  status: isOneOf(Object.values(ANSWER_STATUS)),
});

/** outfit.json as text (null: no file yet), as { v, outfits }: an outfit by the id of its Kin. Throws DamagedFile. */
export const readOutfits = (text) => readByKin(text, 'outfits', (outfit) => isInShape(outfit) && hasClothes(outfit));

/** Whether there is an outfit to ask about. After a change that was not described there is none. */
export const isCurrent = (outfit) => outfit !== null && outfit.status !== ANSWER_STATUS.CHANGED;

/** Whether a part names something that is worn. */
export const isGarment = (part) => part !== null && !/^none\.?$/i.test(part.trim());

const saysOnePiece = (part) => part !== null && /^one[\s\p{Pd}]*piece\.?$/iu.test(part.trim());
const plain = (part) => part.toLowerCase().replace(/[\s.]+/g, ' ').trim();
const isSamePiece = (one, other) => one !== null && other !== null && plain(one) === plain(other);

/** `upper` and `lower` as the Kin meant them: one piece stands in `upper`, however it was written. */
function clothesOf({ upper, lower }) {
  const isMarked = saysOnePiece(upper) || saysOnePiece(lower);
  const [top, bottom] = [upper, lower].map((part) => (saysOnePiece(part) ? null : part));
  const piece = top ?? bottom;
  const isOne = isGarment(piece) && (isMarked || isSamePiece(top, bottom));
  return isOne ? { upper: piece, lower: ONE_PIECE } : { upper: top, lower: bottom };
}

/** The clothes that stay after a yes: word for word, and only a part that was unknown is filled in. */
function clothesKept({ upper, lower }, said) {
  const isOther = said.lower === ONE_PIECE && !isSamePiece(said.upper, upper ?? lower); // one piece says nothing about a shirt
  return isOther ? { upper, lower } : clothesOf({ upper: upper ?? said.upper, lower: lower ?? said.lower });
}

/** What is known after an answer (`last` null: nothing before it), or null when nothing is. */
export function outfitAfter(last, { same_outfit: same, shoes, accessories, ...said }, at) {
  const clothes = clothesOf(said);
  if (hasClothes(clothes) && (!isCurrent(last) || same === NO)) return { ...clothes, shoes, accessories, ...confirmedNow(at) };
  if (!isCurrent(last)) return last;
  const checked = { ...last, ...checkedAgain(last, same, at) };
  if (same !== YES) return checked;
  return { ...checked, ...clothesKept(last, clothes), shoes: last.shoes ?? shoes, accessories: last.accessories ?? accessories };
}
