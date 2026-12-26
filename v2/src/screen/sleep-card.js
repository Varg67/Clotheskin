// The card of the sleep. The words for a sleep that is known are the owner's (docs/modules/sleep.md). What an answer does is
// in core/sleep/sleep.js.
import { ANSWER_STATUS } from '../core/field.js';
import { sleepNow } from '../core/sleep/sleep.js';
import { asksAgain, drawCard, savedIn, unsavedText } from './cards.js';
import { unsavedSleep } from './last-reply.js';
import { kindroidTime } from './view.js';

const SLEEP_CARD = {
  id: 'sleep',
  name: 'Sleep',
  none: 'Sleep not known',
  damaged: 'The saved sleeps are damaged',
  nothing: (kin) => `The next send asks ${kin} if they are asleep.`,
  again: 'at the next send',
  known: knownText,
  unsaved: unsavedSleepText,
};

/** What is saved, as [title, sentence]. */
function sleepText({ isAsleep, since, until, wakeAt }, { now, times }) {
  const when = (at) => times.when(at, now);
  if (isAsleep) return ['Asleep', `Since about ${when(since)}. ${wakeAt === null ? 'The time to wake up is not known.' : `Wakes up at ${when(wakeAt)}.`}`];
  return ['Awake', since === null ? 'No sleep is known yet.' : `Slept from about ${when(since)} to about ${when(until)}.`];
}

function knownText(card, saved, view) {
  const [title, sentence] = sleepText(saved, view);
  if (saved.status === ANSWER_STATUS.CONFIRMED) return [title, sentence];
  return [title, `${sentence} The last reply did not say whether ${view.kin ? view.kin.name : 'the Kin'} is asleep. ${asksAgain(card)}`];
}

/** What the last reply told is not in the file, so what is saved is not shown as true now. Null when it was saved. */
function unsavedSleepText(file, saved, view) {
  const reply = unsavedSleep(view, file);
  if (!reply) return null;
  if (!saved) return unsavedText(SLEEP_CARD, reply, null, view);
  const [title, sentence] = sleepText(saved, view);
  return unsavedText(SLEEP_CARD, reply, { at: saved.checkedAt, said: `${title.toLowerCase()}. ${sentence}` }, view);
}

/** Shows only a sleep that still counts, by Kindroid's time. Every hour in this card goes without its day while it is near. */
export function drawSleep(view, file) {
  const { times, now } = view;
  const saved = sleepNow(savedIn(file, view), kindroidTime(now, view));
  drawCard(SLEEP_CARD, file, saved, { ...view, times: { ...times, when: times.near } });
}
