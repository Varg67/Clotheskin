// The card of the sleep. The words for a sleep that is known are the owner's (docs/modules/sleep.md). What an answer does is
// in core/sleep/sleep.js.
import { ANSWER_STATUS } from '../core/field.js';
import { sleepNow } from '../core/sleep/sleep.js';
import { asksAgain, drawCard, savedIn, unsavedText } from './cards.js';
import { dreamText, toldDream } from './dream-text.js';
import { $, setText } from './draw.js';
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

/** The hour of waking up. Once it is over, by Kindroid's time, it is only what the Kin had said. */
function wakeText(wakeAt, view) {
  const { times, now } = view;
  if (wakeAt === null) return 'The time to wake up is not known.';
  return `${kindroidTime(now, view) < Date.parse(wakeAt) ? 'Wakes up' : 'Was to wake up'} at ${times.when(wakeAt, now)}.`;
}

/** What is saved, as [title, sentence]. */
function sleepText(sleep, view) {
  const { isAsleep, since, until, wakeAt } = sleep;
  const when = (at) => view.times.when(at, view.now);
  if (isAsleep) return ['Asleep', `Since about ${when(since)}. ${wakeText(wakeAt, view)}`];
  if (since === null) return ['Awake', 'No sleep is known yet.'];
  const dream = dreamText(sleep, view);
  return ['Awake', `Slept from about ${when(since)} to about ${when(until)}.${dream === null ? '' : ` ${dream}`}`];
}

function knownText(card, saved, view) {
  const [title, sentence] = sleepText(saved, view);
  if (saved.status === ANSWER_STATUS.CONFIRMED) return [title, sentence];
  return [title, `${sentence} The last reply did not say whether ${view.kin ? view.kin.name : 'the Kin'} is asleep.${asksAgain(card, view)}`];
}

/** What the last reply told is not in the file, so what is saved is not shown as true now. Null when it was saved. */
function unsavedSleepText(file, saved, view) {
  const reply = unsavedSleep(view, file);
  if (!reply) return null;
  if (!saved) return unsavedText(SLEEP_CARD, reply, null, view);
  const [title, sentence] = sleepText(saved, view);
  return unsavedText(SLEEP_CARD, reply, { at: saved.checkedAt, said: `${title.toLowerCase()}. ${sentence}` }, view);
}

/**
 * Shows only a sleep that still counts, by Kindroid's time, and returns it, or null. Every hour in this card goes without
 * its day while it is near.
 */
export function drawSleep(view, file) {
  const { times, now } = view;
  const near = { ...view, times: { ...times, when: times.near } };
  const saved = sleepNow(savedIn(file, view), kindroidTime(now, view));
  drawCard(SLEEP_CARD, file, saved, near);
  const dream = toldDream(saved, near);
  $('sleep-parts').hidden = dream === null;
  setText('dream', dream ? dream.text : '');
  setText('dream-note', dream ? dream.note : '');
  return saved;
}
