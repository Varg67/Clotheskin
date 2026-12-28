// What the card of the sleep says of a dream. The words are the owner's (docs/modules/dream.md).
import { NO, UNKNOWN } from '../core/field.js';
import { dreamSentence, isDreamDue } from '../core/dream/dream.js';
import { kindroidTime } from './view.js';

const NONE_TOLD = { [NO]: 'No dream remembered.', [UNKNOWN]: 'The dream is not known.' };

/** The dream that the Kin told of a sleep that is over, as the app writes it, or null. `sleep` is null when none is known. */
export function toldDream(sleep) {
  const text = sleep?.dream?.text ?? null;
  return text === null || sleep.until === null ? null : dreamSentence(text);
}

/** What the card says in place of a dream, or null: without a reply only for as long as the app would ask. */
export function dreamText(sleep, view) {
  const { dream } = sleep;
  if (dream) return NONE_TOLD[dream.said] ?? null;
  const isDue = isDreamDue(sleep, new Date(kindroidTime(view.now, view)));
  return isDue ? `${view.kin ? view.kin.name : 'The Kin'} has not told a dream yet.` : null;
}
