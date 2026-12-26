// The question of the clock: where the Kin is, what it is doing and whether it sleeps. What an answer does to the place is
// decided in src/core/place/place.js.
// The clock never waits for place.json and never fails because of it.
import { isCurrent } from '../src/core/field.js';
import { placeAfter, readPlaces } from '../src/core/place/place.js';
import { placeQuestion } from '../src/core/place/question.js';
import { FILES } from '../src/core/saved.js';
import { readEarly } from './files.js';
import { savedAnswer } from './saved-answer.js';

const PLACE = {
  path: FILES.PLACE,
  damagedPath: FILES.PLACE_DAMAGED,
  key: 'places',
  read: readPlaces,
  after: placeAfter,
};

/**
 * Starts to read place.json, beside what the clock does before its question. When that fails, it is read again for the answer.
 * `known` gives the sentence about the saved sleep, or null, once the question is made.
 */
export function openPlace({ kinId, tz, known }, io) {
  const question = (last) => ({ ...placeQuestion(isCurrent(last) ? last.place : null), known: [known()] });
  const file = readEarly(io, FILES.PLACE, () => io.log(`${FILES.PLACE} could not be read`));
  return savedAnswer({ ...PLACE, question }, { kinId, tz, ...file }, io);
}
