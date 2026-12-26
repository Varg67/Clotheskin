// What the Kin reads about its sleep: in the questions, and in the note. The words are the owner's: a change needs a new
// approval. `entry` is what is saved of the Kin's sleep, while it counts (sleepNow in sleep.js), or null.
import { TEXT } from '../field.js';
import { HOUR_MS, wallClock } from '../time.js';
import { NOTE_HOURS } from './config.js';

/** The question about the hour of waking up, for the directive. It goes out only while the Kin sleeps. */
export const wakeQuestion = () => ({
  known: ['You are asleep.'],
  lines: [
    'At what time will you wake up?',
    '- The scene set a time or an alarm: that time.',
    '- If not: you decide, as your routine makes likely.',
    '- Cannot tell: unknown.',
    'Write the time as HH:MM, 24-hour.',
  ],
  fields: { wake_at: TEXT },
});

/** The sentence about the saved sleep, for the question of the clock, or null: the Kin is awake, or its hours cannot be written. */
export function savedSleep(entry, tz) {
  const clock = wallClock(tz);
  if (!entry?.isAsleep || !clock) return null;
  const wake = entry.wakeAt === null ? '' : `, waking up at ${clock(entry.wakeAt).time}`;
  return `Your saved sleep: asleep since ${clock(entry.since).time}${wake}.`;
}

/**
 * The note that the Kin should have now, as { text, hours }, or null. Only a sleep that is over is told: a word about being
 * asleep would answer the next question for the Kin.
 * @param {{ since: string, until: string|null }|null} entry `until` is null while the Kin sleeps, and when no sleep is known
 * @param {{ now: Date, tz: string|null }} when
 */
export function sleepNote(entry, { now, tz }) {
  const clock = wallClock(tz);
  if (!entry || entry.until === null || !clock) return null;
  if (now.getTime() >= Date.parse(entry.until) + NOTE_HOURS * HOUR_MS) return null;
  return { text: `Your last sleep was from about ${clock(entry.since).time} to about ${clock(entry.until).time}.`, hours: NOTE_HOURS };
}
