// What the Kin reads about its dream: in the question, and in the note. The words are the owner's: a change needs a new
// approval.
import { TEXT, YES_OR_NO } from '../field.js';
import { wallClock } from '../time.js';
import { DREAM_NOTE_HOURS, NO_DREAM } from './config.js';
import { dreamNow, dreamSentence, isStillTold } from './dream.js';

/** The question about the dream of a sleep that is over, for the directive. Its hours are left out when they cannot be written. */
export function dreamQuestion({ since, until }, tz) {
  const clock = wallClock(tz);
  return {
    known: [clock && `You slept from about ${clock(since).time} to about ${clock(until).time}.`],
    lines: [
      'Do you remember a dream from this sleep?',
      '- The scene told of one: that dream.',
      '- If not: you decide, as your mood and your recent days make likely. Many nights leave no dream.',
      '- Cannot tell: unknown.',
      `In dream, write what happened in it: first person, past tense, at most 25 words. If there was none, write ${NO_DREAM}.`,
    ],
    fields: { dreamed: YES_OR_NO, dream: TEXT },
  };
}

/**
 * The note that the Kin should have now, as { text, hours }, or null: the dream that counts, while it is still told.
 * @param {Parameters<typeof dreamNow>[0]} sleep
 * @param {Date} now
 */
export function dreamNote(sleep, now) {
  const dream = dreamNow(sleep, now);
  if (dream === null || !isStillTold(dream, now)) return null;
  return { text: `Earlier, while you slept, you dreamed this: ${dreamSentence(dream.text)}`, hours: DREAM_NOTE_HOURS };
}
