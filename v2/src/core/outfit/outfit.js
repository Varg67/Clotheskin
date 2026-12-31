// The outfit of each Kin, and what an answer does to it. Texts stay as the Kin wrote them.
import { ANSWER_STATUS, LEFT_OUT, NO, YES, checkedAgain, checkedYes, confirmedNow, isCurrent, isSameText } from '../field.js';
import { inFull } from '../same.js';
import { hasShape, isIso, isOneOf, isText, orNull, readByKin } from '../saved.js';
import { LAST_QUESTION, ONE_PIECE } from './config.js';

/** The parts, each with the words that name it and nothing that is worn. */
const PARTS = Object.entries({
  upper: ['outfit', 'clothes', 'top'],
  lower: ['outfit', 'clothes', 'bottom', 'bottoms'],
  shoes: ['outfit', 'clothes', 'shoes'],
  accessories: ['outfit', 'clothes', 'accessory', 'accessories'],
});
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

/**
 * outfit.json as text (null: no file yet), as { v, outfits, lastQuestion }: by the id of its Kin an outfit, and one of
 * LAST_QUESTION, which is there without an outfit too. Throws DamagedFile.
 */
export const readOutfits = (text) => readByKin(text, {
  outfits: (outfit) => isInShape(outfit) && hasClothes(outfit),
  lastQuestion: isOneOf(Object.values(LAST_QUESTION)),
});

/** Whether a part names something that is worn. */
export const isGarment = (part) => part !== null && !/^none\.?$/i.test(part.trim());

const saysOnePiece = (part) => part !== null && /^one[\s\p{Pd}]*piece\.?$/iu.test(part.trim());

/** `upper` and `lower` as the Kin meant them: one piece stands in `upper`, however it was written. */
function clothesOf({ upper, lower }) {
  const isMarked = saysOnePiece(upper) || saysOnePiece(lower);
  const [top, bottom] = [upper, lower].map((part) => (saysOnePiece(part) ? null : part));
  const piece = top ?? bottom;
  const isOne = isGarment(piece) && (isMarked || isSameText(top, bottom));
  return isOne ? { upper: piece, lower: ONE_PIECE } : { upper: top, lower: bottom };
}

/** The clothes that stay after a yes: word for word, and only a part that was unknown is filled in. */
function clothesKept({ upper, lower }, said) {
  const isOther = said.lower === ONE_PIECE && !isSameText(said.upper, upper ?? lower); // one piece says nothing about a shirt
  return isOther ? { upper, lower } : clothesOf({ upper: upper ?? said.upper, lower: lower ?? said.lower });
}

/**
 * What the Kin wrote in every part, with the saved text in place of `same`. Under a saved dress, `same dress` and `same one
 * piece` in `lower` are that dress. It stays when `upper` names no garment; one that `upper` names is the new one piece.
 */
function writtenInFull(saved, asked, written) {
  const isOnePiece = saved !== null && saved.lower === ONE_PIECE;
  const full = /** @type {Record<string, string|null>} */ (Object.fromEntries(PARTS.map(([part, names]) => {
    const field = { names, ...(isOnePiece && part === 'lower' && { comparedWith: [saved.upper, ONE_PIECE] }) };
    return [part, inFull(written[part], saved && saved[part], asked, field)];
  })));
  const isSavedDress = isOnePiece && full.lower !== written.lower;
  const isNewPiece = isGarment(full.upper) && !saysOnePiece(full.upper);
  if (isSavedDress && !isNewPiece) full.upper = saved.upper;
  return full;
}

/** Whether the Kin still wears the saved outfit: its own yes or no or, when it left that out, by the parts that it named. */
function sameOutfit(saved, same, worn) {
  if (same !== LEFT_OUT || !hasClothes(worn)) return checkedYes(same, saved, worn);
  const isSaved = Object.entries(worn).every(([part, text]) => text === null || isSameText(saved[part], text));
  return isSaved ? YES : NO;
}

/** What is known after an answer (`last` null: nothing before it), or null when nothing is. */
export function outfitAfter(last, { same_outfit: said, ...written }, at) {
  const saved = isCurrent(last) ? last : null;
  const { upper, lower, shoes, accessories } = writtenInFull(saved, said, written);
  const clothes = clothesOf({ upper, lower });
  const worn = { ...clothes, shoes, accessories };
  const same = isCurrent(last) ? sameOutfit(last, said, worn) : NO; // without one that can be the same, any other is new
  if (hasClothes(worn) && same === NO) return { ...worn, ...confirmedNow(at) };
  if (!isCurrent(last)) return last;
  const checked = { ...last, ...checkedAgain(last, same, at) };
  if (same !== YES) return checked;
  return { ...checked, ...clothesKept(last, clothes), shoes: last.shoes ?? shoes, accessories: last.accessories ?? accessories };
}
