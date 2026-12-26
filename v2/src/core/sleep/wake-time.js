// The hour of waking up: from what the Kin wrote to a moment.
import { MINUTE_MS, wallClock } from '../time.js';

const HALF_DAY_H = 12;
const HOUR_M = 60;
const DAY_M = 2 * HALF_DAY_H * HOUR_M;

const minuteOf = (hour, minute) => Number(hour) * HOUR_M + Number(minute);
/** The minutes from one time of day forward to another. */
const forward = (from, to) => (to - from + DAY_M) % DAY_M;

/** H:MM or HH:MM, or with an h for the colon or after it; seconds, not used; AM or PM, also with full stops. Nothing else joined to it. */
const TIME = /(?<![\p{L}\p{N}])(\d{1,2})(?:[:hH]([0-5]\d)(?::[0-5]\d)?[hH]?)?(?:\s*([AaPp])\.?\s?[Mm]\.?)?(?![\p{L}\p{N}])/gu;

/** The minute of the day of one match of TIME, or null. Without the minutes only with AM or PM, and never with one that contradicts it. */
function minuteIn([, hourText, minuteText, half]) {
  if (minuteText === undefined && half === undefined) return null;
  const said = Number(hourText);
  const hour = half === undefined ? said : (said % HALF_DAY_H) + (half.toLowerCase() === 'p' ? HALF_DAY_H : 0);
  const isHour = said === hour || said === (hour % HALF_DAY_H || HALF_DAY_H);
  return isHour && minuteOf(hour, 0) < DAY_M ? minuteOf(hour, minuteText ?? 0) : null;
}

/** The minute of the day that a text names, or null. The words around it are not read, so another number or time is a doubt. */
function readTime(text) {
  const [minute = null, ...others] = new Set([...text.matchAll(TIME)].map(minuteIn));
  return others.length > 0 || /\p{N}/u.test(text.replace(TIME, '')) ? null : minute;
}

/**
 * The next moment at which the person's clock shows the hour that the Kin wrote, or null when it cannot be used. An hour
 * that the clock skips that night is the moment after the gap.
 * @param {string|null} text
 * @param {{ slot: string, tz: string|null, maxMin: number }} from `slot`: the quarter hour of the send. `maxMin`: the
 *   minutes after it from which on an hour is too far
 */
export function wakeTime(text, { slot, tz, maxMin }) {
  const wanted = readTime(text ?? '');
  const clock = wallClock(tz);
  if (wanted === null || !clock) return null;
  const shownAt = (ms) => {
    const [hour, minute] = clock(ms).time.split(':');
    return minuteOf(hour, minute);
  };
  // Minute by minute, so that a clock that is changed on the way needs no rule of its own.
  const start = Date.parse(slot);
  let last = shownAt(start);
  for (let ms = start + MINUTE_MS; ms < start + maxMin * MINUTE_MS; ms += MINUTE_MS) {
    const shown = shownAt(ms);
    const step = forward(last, shown); // more than half a day is a clock that was put back
    if (shown === wanted || (step < DAY_M / 2 && forward(wanted, shown) < step)) return new Date(ms).toISOString();
    last = shown;
  }
  return null;
}
