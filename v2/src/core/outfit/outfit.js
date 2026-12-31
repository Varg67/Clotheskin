// The outfit of each Kin, and what an answer does to it. Texts stay as the Kin wrote them.
import { ANSWER_STATUS, LEFT_OUT, NO, YES, checkedAgain, checkedYes, confirmedNow, isCurrent, isSameText } from '../field.js';
import { namesAgainInShort, pointsBack } from '../same.js';
import { hasShape, isIso, isOneOf, isText, orNull, readByKin } from '../saved.js';
import { LAST_QUESTION, ONE_PIECE } from './config.js';

/** The words that say nothing worn beside `same`: they point to the whole outfit, or name a part. */
const WHOLE = ['above', 'one', 'outfit', 'clothes'];
const PARTS = { upper: ['top', ...WHOLE], lower: ['bottom', 'bottoms'], shoes: ['shoes'], accessories: ['accessory', 'accessories'] };
const NOTHING_KNOWN = { upper: null, lower: null, shoes: null, accessories: null };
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
 * What the Kin wrote in every part, with the saved text in place of `same`, which is unknown where nothing is saved. Below
 * `upper` a word that points to the whole may mean the part above it, so it counts only when `upper` is still the saved garment.
 */
function partsInFull(saved, written) {
  const known = saved ?? NOTHING_KNOWN;
  const { upper, lower } = written;
  const isSameAbove = pointsBack(upper, PARTS.upper) || namesAgainInShort(upper, known.upper);
  const isCopied = isGarment(upper) && isSameText(upper, known.upper);
  const inFull = ([part, names]) => {
    const isWhole = isSameAbove || (known[part] === null ? upper === null : isCopied);
    const isSaved = pointsBack(written[part], isWhole ? [...names, ...WHOLE] : names) || namesAgainInShort(written[part], known[part]);
    return [part, isSaved ? known[part] : written[part]];
  };
  const full = Object.fromEntries(Object.entries(PARTS).map(inFull));
  if (known.lower !== ONE_PIECE || ![known.upper, ONE_PIECE].some((name) => namesAgainInShort(lower, name))) return full;
  // The saved dress, named below. Without a garment above, that is what the Kin wears.
  return { ...full, lower: ONE_PIECE, ...((!isGarment(upper) || saysOnePiece(upper)) && { upper: known.upper }) };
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
  const { upper, lower, shoes, accessories } = partsInFull(saved, written);
  const clothes = clothesOf({ upper, lower });
  const worn = { ...clothes, shoes, accessories };
  const same = isCurrent(last) ? sameOutfit(last, said, worn) : NO; // without one that can be the same, any other is new
  if (hasClothes(worn) && same === NO) return { ...worn, ...confirmedNow(at) };
  if (!isCurrent(last)) return last;
  const checked = { ...last, ...checkedAgain(last, same, at) };
  if (same !== YES) return checked;
  return { ...checked, ...clothesKept(last, clothes), shoes: last.shoes ?? shoes, accessories: last.accessories ?? accessories };
}
