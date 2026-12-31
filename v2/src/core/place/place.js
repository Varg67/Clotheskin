// Where each Kin is and what it is doing, and what an answer does to it. Texts stay as the Kin wrote them.
import { ANSWER_STATUS, LEFT_OUT, NO, YES, YES_EXPLAINED, checkedAgain, checkedYes, confirmedNow, isCurrent, isSameText } from '../field.js';
import { namesAgain, pointsBack } from '../same.js';
import { hasShape, isIso, isOneOf, isText, orNull, readByKin } from '../saved.js';

/** The words that say no place beside `same`: they name the field, or point to what was said. */
const PLACE_NAMES = ['place', 'spot', 'location', 'room', 'above', 'one'];

const NO_PLACE = { place: null, since: null, checkedAt: null, status: ANSWER_STATUS.UNCONFIRMED };

const isPlace = hasShape({
  place: orNull(isText), // null: only the action was ever known
  since: orNull(isIso),
  checkedAt: orNull(isIso),
  status: isOneOf(Object.values(ANSWER_STATUS)),
  action: orNull(isText), // null: the last answer did not say
  actionAt: orNull(isIso),
});

/** place.json as text (null: no file yet), as { v, places }: a place by the id of its Kin. Throws DamagedFile. */
export const readPlaces = (text) => readByKin(text, { places: isPlace });

/**
 * What the Kin wrote, with the saved place in place of `same`. That is unknown when nothing is saved (null), or when the question
 * went without it: then nobody asked whether it is still so (`asked` undefined). Beside a yes that the Kin explained only the
 * word alone counts. A house is not the kitchen in it, so the last words of a place never name it again.
 */
function placeInFull(saved, asked, written) {
  const known = asked === undefined ? null : saved;
  const isExplained = asked === YES_EXPLAINED && saved !== null;
  const addsNothing = !isExplained && (pointsBack(written, PLACE_NAMES) || namesAgain(written, known));
  return addsNothing || isSameText(written, 'same') ? known : written;
}

/** Whether the Kin is still in the saved place: its own yes or no or, when it left that out, by the place that it wrote. */
function samePlace(saved, same, place) {
  if (same !== LEFT_OUT || place === null) return checkedYes(same, { place: saved }, { place });
  return isSameText(saved, place) ? YES : NO;
}

/**
 * What is known after an answer (`last` null: nothing before it), or null when nothing is. An old action never stays.
 * Without `same_place` in what was said (undefined) the question went without the saved place, so nothing says that it
 * still holds. LEFT_OUT is another thing: it was asked, and the Kin did not name it.
 */
export function placeAfter(last, { same_place: said, place: written, action }, at) {
  const saved = isCurrent(last) ? last.place : null;
  const place = placeInFull(saved, said, written);
  if (last === null && place === null && action === null) return null;
  const now = { action, actionAt: action === null ? null : at };
  const same = samePlace(saved, said, place);
  if (place !== null && (saved === null || same === NO || same === undefined)) return { place, ...confirmedNow(at), ...now };
  return { ...(last ?? NO_PLACE), ...(saved !== null && checkedAgain(last, same, at)), ...now };
}
