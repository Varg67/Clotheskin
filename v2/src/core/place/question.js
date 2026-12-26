// The question about place, action and sleep: the one the clock sends. Its words are the owner's: a change needs a new approval.
import { TEXT, YES_OR_NO } from '../field.js';

/** The question, for the directive. `saved` is the saved place, or null. */
export const placeQuestion = (saved) => ({
  topic: 'place',
  saved,
  lines: [
    'Where are you now, what are you doing, and are you asleep?',
    '- In a scene: where it is now.',
    '- No scene: you decide, as your routine and the hour make likely.',
    '- Asleep: yes if you are sleeping, or went to sleep and would still be asleep at this hour. No if you are only resting.',
    '- Cannot tell: unknown.',
  ],
  still: 'Still in the saved place: answer yes in same_place and copy it.',
  fields: { place: TEXT, action: TEXT, asleep: YES_OR_NO },
});
