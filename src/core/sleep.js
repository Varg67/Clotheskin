// Runtime-only sleep decisions and parsing of follow-up answers. The panel reads the resulting state.
import { REMEMBERED } from './dream.js';
import { cleanString, toSentence } from './text.js';
import { parseJsonObject } from './json.js';
import { nextWallTime, clockText } from './time.js';
/** @import { Dream } from './dream.js' */
/** @import { Failure } from './json.js' */

export const WAKE_LEAD_S = 600; // the dream question is due this long before the wake-up time
const MIN_SLEEP_S = 15 * 60; // waking up sooner than this: no hibernation, the readings just go on
const MAX_SLEEP_S = 14 * 3600; // a wake-up time further away than this is not believed (an old chat, a typo)

// The chat usually stays still overnight, so the sleep sentence of a settled night is ignored for this long after it.
const SLEEP_MARK_TTL_S = 12 * 3600;

/** Whether the last night's sleep sentence is old enough to announce a new night.
 * @param {string|null} at when that night was settled
 * @param {Date} now */
export const sleepMarkExpired = (at, now) => at !== null && now.getTime() - Date.parse(at) >= SLEEP_MARK_TTL_S * 1000;

const ASLEEP = /^(?:(?:fast|sound|soundly|deeply|peacefully|still|already)\s+)*(?:sleeping|asleep|napping|dozing|slumbering|snoozing)\b(?!\s+(bag|pill|pills|mask|pad|pod|car|quarters|area|beauty)\b)/i;
const NOT_ASLEEP = /\b(not|never|no longer|unable to|can['’]?t|cannot|trying to|about to|going to|half)\s+(quite\s+|yet\s+|really\s+)?(be\s+|fall\s+|get\s+)?(sleeping|asleep|napping|dozing)\b|\bawake\b/i;
/** Whether the pose and action sentence says the Kin is asleep ("Lying in bed, sleeping."). */
export function looksAsleep(doing) {
  const s = String(doing ?? '');
  return !NOT_ASLEEP.test(s) && sleepClauses(s).some((part) => ASLEEP.test(part));
}

// A sleep word inside the object ("watching a sleeping baby") describes someone or something else.
function sleepClauses(s) {
  const clauses = s.replace(/[.!?]+$/, '').split(/\s*[,;]\s*/);
  return clauses.flatMap((part) => {
    const pair = part.match(/^(.+?)\s+(?:and\s+)?((?:(?:sound|fast)\s+)?(?:asleep|sleeping|napping|dozing)\b.*)$/i);
    return pair && sleepCompatiblePosture(pair[1]) ? [pair[1], pair[2]] : [part.trim()];
  });
}

/** A later answer denying sleep can still confirm a posture, e.g. lying in bed. */
export function confirmedAwake(doing) {
  const parts = sleepClauses(doing).filter((part) => !ASLEEP.test(part));
  return toSentence([...parts, 'awake'].join(', '));
}

/** An isolated resting posture gives no evidence that a confirmed sleeper woke up. */
export function sleepCompatiblePosture(doing) {
  return /^(?:lying|laying|curled up|reclining|resting|stretched out)(?: down)?(?: (?:in|on|under|beneath|against) (?:[\p{L}’'-]+ ){0,4}(?:bed|sofa|couch|mattress|pillow|bedroll|floor|ground|chair|armchair|blankets?|covers|side|back|stomach))?[.!]?$/iu.test(doing);
}

/** "07:30", "07:30:00", "0730", "7:30", "7.30", "7h30", "7 am", "7:30 PM", "19:00" -> { h, m }; anything else -> null. */
export function parseClockTime(v) {
  const s = String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (/^\d{4}$/.test(s)) return parseClockTime(`${s.slice(0, 2)}:${s.slice(2)}`); // "0730" (military style)
  const m = s.match(/^(\d{1,2})(?:\s*[:.h]\s*(\d{2})(?::\d{2})?)?\s*(a\.?m\.?|p\.?m\.?)?$/);
  if (!m) return null;
  const [, hour, minutes, suffix] = m;
  const min = minutes === undefined ? 0 : Number(minutes);
  if (min > 59) return null;
  if (suffix) {
    const h = from12h(Number(hour), suffix[0]);
    return h === null ? null : { h, m: min };
  }
  if (minutes === undefined || Number(hour) > 23) return null; // a bare "7" is not a time
  return { h: Number(hour), m: min };
}

/** An hour of a 12-hour clock ("7 pm": 7, 'p') as 0-23, or null when it is not on that clock. */
const from12h = (h, ampm) => (h < 1 || h > 12 ? null : (h % 12) + (ampm === 'p' ? 12 : 0));

/**
 * From the Kin's wake-up time (on the person's clock, zone `tz`) to a plan: { wakeAt, until } (until = when the dream
 * question is asked), or null when there is nothing to wait for (waking up within MIN_SLEEP_S) or the time is not
 * believable (beyond MAX_SLEEP_S).
 */
export function planSleep(wakeText, now, tz) {
  const t = parseClockTime(wakeText);
  if (!t) return null;
  const wakeAt = nextWallTime(t, now, tz);
  const seconds = (wakeAt.getTime() - now.getTime()) / 1000;
  if (seconds < MIN_SLEEP_S || seconds > MAX_SLEEP_S) return null;
  return { wakeAt, until: new Date(wakeAt.getTime() - WAKE_LEAD_S * 1000) };
}

const truthy = (v) => v === true || /^(true|yes|y|asleep|sleeping)$/i.test(String(v).trim());
const falsy = (v) => v === false || /^(false|no|n|awake|not sleeping)$/i.test(String(v).trim());

/**
 * The answer to the sleep question: {"sleeping":true,"wake_at":"07:30"} or {"sleeping":false}.
 * Returns { ok, sleeping, wakeAt } or { ok: false, error }. A sleeping Kin without a usable time is an error.
 */
/** @returns {{ ok: true, sleeping: boolean, wakeAt: string|null } | Failure} */
export function parseSleepAnswer(text) {
  const parsed = parseAnswerObject(text);
  if (!parsed.ok) return parsed;
  const answer = parsed.value;
  const key = Object.keys(answer).find((k) => /^(sleeping|asleep|is_?sleeping)$/i.test(k));
  if (!key) return { ok: false, error: 'The answer does not say whether the Kin is asleep.' };
  if (falsy(answer[key])) return { ok: true, sleeping: false, wakeAt: null };
  if (!truthy(answer[key])) return { ok: false, error: '"sleeping" must be true or false.' };
  const wakeKey = Object.keys(answer).find((k) => /^(wake_?at|wake_?up_?at|wake_?time|wake_?up|until)$/i.test(k));
  const t = wakeKey ? parseClockTime(answer[wakeKey]) : null;
  if (!t) return { ok: false, error: 'The answer does not give a wake-up time as HH:MM.' };
  return { ok: true, sleeping: true, wakeAt: clockText(t.h, t.m) };
}

const NO_DREAM = /^(none|nothing|no dream|n\/?a|unknown|-+)?$/i;

/**
 * The answer to the dream question: {"dream":"…","remembered":"all|most|some|little|nothing"}.
 * @returns {Dream | Failure}
 */
export function parseDreamAnswer(text) {
  const p = parseAnswerObject(text);
  if (!p.ok) return p;
  const { dream, remembered } = dreamFields(p.value);
  if (typeof dream !== 'string') return { ok: false, error: '"dream" must be a text.' };
  const summary = cleanString(dream, 240).replace(/^["“]|["”]$/g, '');
  if (NO_DREAM.test(summary)) return { ok: true, dream: null, remembered: 'nothing' };
  return { ok: true, dream: summary, remembered: REMEMBERED.includes(remembered) ? remembered : 'some' };
}

/** The dream and how much of it is remembered, under the keys a Kin uses for them. */
function dreamFields(o) {
  // A generic summary beside other scene fields could describe the whole card.
  const onlyDreamFields = Object.keys(o).every((key) => ['summary', 'remembered', 'remember'].includes(key));
  const dream = Object.prototype.hasOwnProperty.call(o, 'dream') ? (o.dream ?? '') : (onlyDreamFields ? o.summary ?? '' : '');
  return { dream, remembered: String(o.remembered ?? o.remember ?? '').trim().toLowerCase() };
}

/**
 * A follow-up answer (sleep or dream) as a JSON object.
 * @returns {{ ok: true, value: Object<string, any> } | Failure}
 */
function parseAnswerObject(text) {
  const p = parseJsonObject(text);
  if (!p.ok) return p;
  const o = p.value;
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { ok: false, error: 'The answer must be a JSON object.' };
  return { ok: true, value: o };
}

/**
 * What the Kin is told about its dream (`kin tell --key dream`), so it can remember it in the chat during the day.
 * A plain fact, in the second person, never an instruction.
 */
/** @param {Partial<Dream>} [d] */
export function dreamFact({ dream, remembered } = {}) {
  if (!dream) return null;
  const amount = { all: 'all', most: 'most', some: 'some', little: 'a little', nothing: 'almost nothing' }[remembered] || 'some';
  const text = cleanString(dream, 240).replace(/["“”]/g, "'");
  return `While you slept, you dreamt: "${text}". Now that you are awake you remember ${amount} of it.`;
}
