// What the card of the sleep says of a dream. The words are the owner's (docs/modules/dream.md).
import { NO, UNKNOWN } from '../core/field.js';
import { dreamNow, dreamSentence, isDreamDue } from '../core/dream/dream.js';
import { kindroidTime } from './view.js';

const NONE_TOLD = { [NO]: 'No dream remembered.', [UNKNOWN]: 'The dream is not known.' };

/** The dream that counts, as { text, note }, or null. `note` is there for one from before a nap: the end of its own sleep. */
export function toldDream(sleep, view) {
  const { now, times } = view;
  const dream = dreamNow(sleep, new Date(kindroidTime(now, view)));
  if (!dream) return null;
  return { text: dreamSentence(dream.text), note: dream.isEarlier ? `From the sleep that ended at about ${times.when(dream.until, now)}.` : '' };
}

/** What the card says in place of a dream, or null: without a reply only for as long as the app would ask. */
export function dreamText(sleep, view) {
  const { dream } = sleep;
  if (dream) return NONE_TOLD[dream.said] ?? null;
  const isDue = isDreamDue(sleep, new Date(kindroidTime(view.now, view)));
  return isDue ? `${view.kin ? view.kin.name : 'The Kin'} has not told a dream yet.` : null;
}
