// The outfit of each Kin, and what an answer does to it. Texts stay as the Kin wrote them.
import { ANSWER_STATUS, LEFT_OUT, NO, YES, YES_EXPLAINED, checkedAgain, checkedYes, confirmedNow, isCurrent, isSameText } from '../field.js';
import { namesAgainInShort, pointsBack } from '../same.js';
import { hasShape, isIso, isOneOf, isText, orNull, readByKin } from '../saved.js';
import { LAST_QUESTION, ONE_PIECE } from './config.js';

/** The words that name nothing worn beside `same`: they point to the whole outfit, or name a part. */
const WHOLE = ['outfit', 'clothes'];
const PARTS = { upper: ['top'], lower: ['bottom', 'bottoms'], shoes: ['shoes'], accessories: ['accessory', 'accessories'] };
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

/** An outfit with the saved text in the parts for which `isSaved` holds, and what the Kin wrote in the others. */
const withSaved = (known, written, isSaved) => (
  Object.fromEntries(Object.keys(PARTS).map((part) => [part, isSaved(part) ? known[part] : written[part]])));

/**
 * What the Kin wrote in every part, with the saved text in place of `same`, which is unknown where nothing is saved. Beside a yes
 * that it explained only the word alone counts. A saved dress stays when it is named below `upper`, if that names no garment.
 */
function partsInFull(saved, asked, written) {
  const known = saved ?? NOTHING_KNOWN;
  const { upper, lower } = written;
  const alone = withSaved(known, written, (part) => isSameText(written[part], 'same'));
  if (asked === YES_EXPLAINED) return alone;
  const addsNothing = (part, words) => {
    const isNone = known[part] !== null && !isGarment(known[part]); // `same shoes` and `same clothes` say that there are some
    return pointsBack(written[part], isNone ? [] : [...PARTS[part], ...words]) || namesAgainInShort(written[part], known[part]);
  };
  const isUpper = addsNothing('upper', ['above', 'one', ...WHOLE]);
  const isBare = !isGarment(upper) || saysOnePiece(upper);
  const isSameAbove = isUpper || (!isBare && isSameText(upper, known.upper));
  const full = withSaved(known, written, (part) => (part === 'upper' ? isUpper : addsNothing(part, isSameAbove ? WHOLE : [])));
  if (known.lower !== ONE_PIECE) return full;
  if (!isBare && !isSameAbove) return { ...full, lower: alone.lower }; // the dress may still be worn below a jacket
  const isNamed = [known.upper, ONE_PIECE].some((name) => namesAgainInShort(lower, name));
  return isNamed ? { ...full, lower: ONE_PIECE, upper: isBare ? known.upper : full.upper } : full;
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
  const { upper, lower, shoes, accessories } = partsInFull(saved, said, written);
  const clothes = clothesOf({ upper, lower });
  const worn = { ...clothes, shoes, accessories };
  const same = isCurrent(last) ? sameOutfit(last, said, worn) : NO; // without one that can be the same, any other is new
  if (hasClothes(worn) && same === NO) return { ...worn, ...confirmedNow(at) };
  if (!isCurrent(last)) return last;
  const checked = { ...last, ...checkedAgain(last, same, at) };
  if (same !== YES) return checked;
  return { ...checked, ...clothesKept(last, clothes), shoes: last.shoes ?? shoes, accessories: last.accessories ?? accessories };
}
