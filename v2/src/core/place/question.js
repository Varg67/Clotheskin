// The question about place and action: the one the clock sends. Its words are the owner's: a change needs a new approval.
import { TEXT, YES_OR_NO } from '../field.js';

const LINES = [
  'Where are you now, and what are you doing?',
  '- In a scene: where it is now.',
  '- No scene: you decide, as your routine and the hour make likely.',
  '- Cannot tell: unknown.',
];
const FIELDS = { place: TEXT, action: TEXT };

/** The question, with the saved place when there is one (null: none). */
export function placeQuestion(place) {
  if (place === null) return { lines: LINES, fields: FIELDS };
  return {
    context: `Your saved place: ${place.replace(/[.\s]+$/, '')}.`,
    lines: [...LINES, 'Still in the saved place: answer yes and copy it.'],
    fields: { same_place: YES_OR_NO, ...FIELDS },
  };
}
