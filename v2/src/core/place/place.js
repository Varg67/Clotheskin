// Where each Kin is and what it is doing, and what an answer does to it. Texts stay as the Kin wrote them.
import { ANSWER_STATUS, NO, checkedAgain, confirmedNow } from '../field.js';
import { hasShape, isIso, isOneOf, isText, orNull, readByKin } from '../saved.js';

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
export const readPlaces = (text) => readByKin(text, 'places', isPlace);

/** What is known after an answer (`last` null: nothing before it), or null when nothing is. An old action never stays. */
export function placeAfter(last, { same_place: same, place, action }, at) {
  if (last === null && place === null && action === null) return null;
  const before = last ?? NO_PLACE;
  const now = { action, actionAt: action === null ? null : at };
  if (place !== null && (before.place === null || same === NO)) return { place, ...confirmedNow(at), ...now };
  if (before.place === null) return { ...NO_PLACE, ...now };
  return { place: before.place, ...checkedAgain(before, same, at), ...now };
}
