// Where each Kin is and what it is doing, and what an answer does to it. Texts stay as the Kin wrote them.
import { ANSWER_STATUS, NO, YES } from '../field.js';
import { everyValue, hasShape, isIso, isOneOf, isText, orNull, read } from '../saved.js';

const { CONFIRMED, UNCONFIRMED, CHANGED } = ANSWER_STATUS;
const NO_PLACE = { place: null, since: null, checkedAt: null, status: UNCONFIRMED };

const isPlace = hasShape({
  place: orNull(isText), // null: only the action was ever known
  since: orNull(isIso), // when the Kin came with this place
  checkedAt: orNull(isIso), // when it last said that this is where it is
  status: isOneOf(Object.values(ANSWER_STATUS)),
  action: orNull(isText), // null: the last answer did not say
  actionAt: orNull(isIso),
});

/** place.json as text (null: no file yet), as { v, places }: a place by the id of its Kin. Throws DamagedFile. */
export function readPlaces(text) {
  return read(text, { v: 1, places: {} }, hasShape({ v: isOneOf([1]), places: everyValue(isPlace) }));
}

export const withPlace = (saved, kinId, place) => ({ ...saved, places: { ...saved.places, [kinId]: place } });

function placeAfter({ place, since, checkedAt }, said, at) {
  const isNew = said.place !== null && (place === null || said.same_place === NO);
  if (isNew) return { place: said.place, since: at, checkedAt: at, status: CONFIRMED };
  if (place === null) return NO_PLACE;
  if (said.same_place === YES) return { place, since, checkedAt: at, status: CONFIRMED };
  return { place, since, checkedAt, status: said.same_place === NO ? CHANGED : UNCONFIRMED };
}

/** What is known after an answer (`last` null: nothing before it), or null when nothing is. An old action never stays. */
export function afterAnswer(last, said, at) {
  if (last === null && said.place === null && said.action === null) return null;
  return { ...placeAfter(last ?? NO_PLACE, said, at), action: said.action, actionAt: said.action === null ? null : at };
}
