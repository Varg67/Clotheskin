// What the card of the sleep says of a dream. The words are the owner's (docs/modules/dream.md).
import { NO, UNKNOWN, YES } from '../core/field.js';
import { isDreamDue } from '../core/dream/dream.js';
import { dreamSentence } from '../core/dream/question.js';
import { kindroidTime } from './view.js';

const NONE_TOLD = { [NO]: 'No dream remembered.', [UNKNOWN]: 'The dream is not known.' };

/** The sentence about the dream of a sleep that is over, or null: without a reply only for as long as the app would ask. */
export function dreamText(sleep, view) {
  const { dream } = sleep;
  if (dream) return dream.said === YES ? `Dream: ${dreamSentence(dream.text)}` : NONE_TOLD[dream.said];
  const isDue = isDreamDue(sleep, new Date(kindroidTime(view.now, view)));
  return isDue ? `${view.kin ? view.kin.name : 'The Kin'} has not told a dream yet.` : null;
}
