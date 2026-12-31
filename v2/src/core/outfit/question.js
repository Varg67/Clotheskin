// The question about the outfit. Its words are the owner's: a change needs a new approval.
import { TEXT, isCurrent } from '../field.js';
import { ONE_PIECE } from './config.js';
import { isGarment } from './outfit.js';

/** The outfit in words: its parts, without the ones that name nothing. */
const inWords = ({ upper, lower, shoes, accessories }) => (
  [upper, lower, shoes, accessories].filter((part) => isGarment(part) && part !== ONE_PIECE).join(', ') || 'none');

/** The question, for the directive. `last` is the saved outfit, or null. One that has changed is not asked about. */
export const outfitQuestion = (last) => ({
  topic: 'outfit',
  saved: isCurrent(last) ? inWords(last) : null,
  lines: [
    'What are you wearing now?',
    '- In a scene: what you are wearing in it now.',
    '- No scene: you decide, as your routine and the hour make likely.',
    '- Cannot tell: unknown.',
    '- If you wear none, write none.',
    '- One piece covering both, like a dress: write it in upper, and write one piece in lower.',
  ],
  still: 'Still exactly the saved outfit: answer yes and copy it. Any item added, removed or changed: no, and name every item in full, also those that stayed.',
  fields: { upper: TEXT, lower: TEXT, shoes: TEXT, accessories: TEXT },
});
