// The question about place and action: the one the clock sends. Its words are the owner's: a change needs a new approval.
import { TEXT } from '../field.js';

/** The question, for the directive. `saved` is the saved place, or null. */
export const placeQuestion = (saved) => ({
  topic: 'place',
  saved,
  lines: [
    'Where are you now, and what are you doing?',
    '- In a scene: where it is now.',
    '- No scene: you decide, as your routine and the hour make likely.',
    '- Cannot tell: unknown.',
  ],
  still: 'Still in the saved place: answer yes and copy it.',
  fields: { place: TEXT, action: TEXT },
});
