// The question of the clock: where the Kin is and what it is doing. What an answer does is decided in src/core/place/place.js.
// The clock never waits for place.json and never fails because of it.
import { isCurrent } from '../src/core/field.js';
import { placeAfter, readPlaces } from '../src/core/place/place.js';
import { placeQuestion } from '../src/core/place/question.js';
import { FILES } from '../src/core/saved.js';
import { savedAnswer } from './saved-answer.js';

const PLACE = {
  path: FILES.PLACE,
  damagedPath: FILES.PLACE_DAMAGED,
  key: 'places',
  read: readPlaces,
  question: (last) => placeQuestion(isCurrent(last) ? last.place : null),
  after: placeAfter,
};

/** Starts to read place.json, beside what the clock does before its question. */
export function openPlace({ kinId, tz }, io) {
  let text;
  io.kin.read(FILES.PLACE).then((found) => { text = found; }, () => io.log(`${FILES.PLACE} could not be read`));
  return savedAnswer(PLACE, { kinId, tz, fileText: () => text }, io);
}
