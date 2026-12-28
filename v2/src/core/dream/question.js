// What the Kin reads about its dream: in the question, and in the note. The words are the owner's: a change needs a new
// approval.
import { TEXT, YES_OR_NO } from '../field.js';
import { HOUR_MS, wallClock } from '../time.js';
import { DREAM_NOTE_HOURS } from './config.js';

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
      'In dream, write what happened in it: first person, past tense, at most 25 words. If there was none, write none.',
    ],
    fields: { dreamed: YES_OR_NO, dream: TEXT },
  };
}

/** A dream as the app writes it, in the note and on the panel: on one line, as a note must be, and with a full stop when it has no end. */
export function dreamSentence(text) {
  const line = text.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  return /[.?!]$/.test(line) ? line : `${line}.`;
}

/**
 * The note that the Kin should have now, as { text, hours }, or null. Only while it is awake after that sleep, and only a
 * dream that it told.
 * @param {{ until: string|null, dream: { text: string|null }|null }|null} sleep what is saved of it, while it counts
 * @param {Date} now
 */
export function dreamNote(sleep, now) {
  const text = sleep?.dream?.text ?? null;
  if (!sleep || sleep.until === null || text === null) return null;
  if (now.getTime() >= Date.parse(sleep.until) + DREAM_NOTE_HOURS * HOUR_MS) return null;
  return { text: `In your last sleep you dreamed this: ${dreamSentence(text)}`, hours: DREAM_NOTE_HOURS };
}
