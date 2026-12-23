// The two questions about the outfit. Their words are the owner's: a change needs a new approval.
import { TEXT, YES_OR_NO } from '../field.js';

const TITLE = 'Outfit check (private, not part of your conversation).';
const NONE = 'none';

const isWorn = (text) => text !== null && !/^none\.?$/i.test(text.trim());

/** Whether the Kin still wears the saved outfit. */
export function sameQuestion({ clothes, shoes, accessories }) {
  const worn = [clothes, shoes, accessories].filter(isWorn).join(', ') || NONE;
  return {
    title: TITLE,
    lines: [`Saved outfit: ${worn}`, 'Are you still wearing exactly this? Any item added, removed or changed: no.'],
    fields: { same_outfit: YES_OR_NO },
  };
}

/** What the Kin wears. */
export const DESCRIBE_QUESTION = {
  title: TITLE,
  lines: ['What are you wearing right now?', `If you wear none, write ${NONE}.`],
  fields: { clothes: TEXT, shoes: TEXT, accessories: TEXT },
};
