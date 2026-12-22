// Runtime-only sleep decisions and parsing of follow-up answers. The panel reads the resulting state.
import { cleanString, clipWords, toSentence, trimEndPunctuation } from './text.js';
import { parseJsonObject } from './json.js';
import { nextWallTime, clockText, zonedParts } from './time.js';
import { motionConflicts } from './phrases.js';
/** @import { Dream } from './dream.js' */
/** @import { Failure } from './json.js' */

export const WAKE_LEAD_S = 600; // the dream question is due this long before the wake-up time
const MIN_SLEEP_S = 15 * 60; // waking up sooner than this: no hibernation, the readings just go on
const MAX_SLEEP_S = 14 * 3600; // a wake-up time further away than this is not believed (an old chat, a typo)

// The chat usually stays still after a sleep, so for a while its sleep words announce nothing new.
const HOUR_MS = 3600e3;
const QUIET_HOURS = Object.freeze({ denied: 1, nap: 3, unplanned: 3, night: 12 });
const NAP_MAX_S = 4 * 3600;
const MORNING_ENDS_H = 11; // a short sleep that ends in the morning is the end of a night, not a nap

const hoursAfter = (date, hours) => new Date(date.getTime() + hours * HOUR_MS).toISOString();

/** Until when sleep words are ignored after the Kin denied sleeping, or slept without a usable wake-up time.
 * @param {'denied'|'unplanned'} why @param {Date} now */
export const quietAfter = (why, now) => hoursAfter(now, QUIET_HOURS[why]);

/** The same for a planned sleep, counted from its wake-up time: shorter after a nap than after a night.
 * @param {{ wakeAt: Date }} plan @param {Date} now @param {string} tz */
export function quietAfterPlan({ wakeAt }, now, tz) {
  const nap = (wakeAt.getTime() - now.getTime()) / 1000 < NAP_MAX_S && zonedParts(wakeAt, tz).h >= MORNING_ENDS_H;
  return hoursAfter(wakeAt, nap ? QUIET_HOURS.nap : QUIET_HOURS.night);
}

/** An awake reading ends the quiet time of a night or a nap, but not the hour after a denial: a chat that wavers between
 * asleep and awake is asked once an hour.
 * @param {string|null} quietUntil @param {Date} now */
export const quietAfterAwake = (quietUntil, now) => (quietUntil && quietUntil <= hoursAfter(now, QUIET_HOURS.denied) ? quietUntil : null);

const MISSED_DREAM_HOURS = 6;
/** Whether a sleep that ended before its time is worth a dream question: a broken night does not ask at every awakening.
 * @param {string|null} askedAt @param {Date} now */
export const asksMissedDream = (askedAt, now) => !askedAt || hoursAfter(new Date(askedAt), MISSED_DREAM_HOURS) <= now.toISOString();

const DREAM_PATIENCE_HOURS = 3;
/** After hours of failures the dream question is dropped, so the readings can go on.
 * @param {{ failures: number, sleep: { until: string }|null }} entry @param {Date} now */
export const givesUpDream = ({ failures, sleep }, now) => sleep !== null && failures >= 2
  && hoursAfter(new Date(sleep.until), DREAM_PATIENCE_HOURS) <= now.toISOString();

/** A sleep can end before or after its planned time: the quiet time keeps its length and moves with the real end.
 * @param {{ quietUntil: string|null, sleep: { wakeAt: string }|null }} entry @param {Date} now */
export function quietFromEnd({ quietUntil, sleep }, now) {
  if (!quietUntil || !sleep) return hoursAfter(now, QUIET_HOURS.night);
  return new Date(now.getTime() + Date.parse(quietUntil) - Date.parse(sleep.wakeAt)).toISOString();
}

const ASLEEP_WORDS = /^(?:(?:fast|sound|deep|dead|now|still|already|(?!(?:bare|near|hard|scarce|on|part|real|supposed)ly\b)[a-z]+ly)\s+)*(?:sleeping|asleep|napping|dozing|slumbering|snoozing)\b(?!\s+(bag|pill|pills|mask|pad|pod|car|quarters|area|beauty)\b)/i;
// Other ways to say it: "taking a nap", "in deep sleep", "passed out on the sofa", "snoring softly".
const NAP = '(?:taking|having) (?:a|an|her|his|my|their) (?:[a-z-]+ ){0,2}nap';
const SLEEP_IDIOM = `(?:${NAP}|in (?:a )?(?:deep|sound|heavy|peaceful) (?:sleep|slumber)|passed out(?=$| (?:on|in|cold|from|asleep)\\b)|out (?:cold|like a light)|dead to the world|snoring|having (?:a|an|another) (?:[a-z]+ )?nightmare)`;
const ASLEEP_IDIOM = new RegExp(`^(?:(?:still|already|softly|quietly)\\s+)*(?:${SLEEP_IDIOM}\\b|dreaming$)`, 'i');
// "mumbling in her sleep" is the Kin; "watching Ari in her sleep" is not.
const IN_HER_SLEEP = /^(?!(?:watching|holding|kissing|hugging|looking|stroking)\b).*\bin (?:her|his|my|their) sleep\b/i;
const ASLEEP = { test: (part) => ASLEEP_WORDS.test(part) || ASLEEP_IDIOM.test(part) || IN_HER_SLEEP.test(part) };
// Awake people dream of holidays: with an object, the dream counts only beside a resting posture.
const DREAMING_OF = /^dreaming (?:about|of)\b/i;
const POSTURE_THEN_SLEEP = new RegExp(`^(.+?)\\s+(?:and\\s+)?((?:(?:(?:sound|fast|deep|dead|[a-z]+ly)\\s+)?(?:asleep|sleeping|napping|dozing)|${SLEEP_IDIOM})\\b.*)$`, 'i');
const NOT_ASLEEP = /\b(not|never|no longer|unable to|can['’]?t|cannot|trying to|about to|going to|half)\s+(quite\s+|yet\s+|really\s+)?(be\s+|fall\s+|get\s+)?(sleeping|asleep|napping|dozing)\b|\bawake\b/i;
/** Whether the pose and action sentence says the Kin is asleep ("Lying in bed, sleeping."). */
export function looksAsleep(doing) {
  const s = String(doing ?? '');
  if (NOT_ASLEEP.test(s)) return false;
  const parts = sleepClauses(s);
  return parts.some((part) => ASLEEP.test(part)) || (parts.some((part) => DREAMING_OF.test(part)) && parts.some(sleepCompatiblePosture));
}

const FALLING_ASLEEP = /^(?:(?:slowly|gently|finally|already|just|now|quietly|peacefully)\s+)*(?:falling (?:fast |back )?asleep|drifting (?:off(?! (?:topic|course|in(?:to)? (?:deep |her |his )?(?:thoughts?|memor|space|day)))|to sleep|into (?:a )?(?:\S+ )?(?:sleep|slumber))|nodding off|dozing off|slipping into (?:a )?(?:\S+ )?sleep|getting some (?:sleep|rest|shut-?eye)|going to sleep)\b/i;
/** "Drifting off to sleep": on the way to sleep. */
export const fallsAsleep = (doing) => !NOT_ASLEEP.test(String(doing ?? '')) && String(doing ?? '').replace(/[.!?]+$/, '').split(/\s*[,;]\s*/).some((part) => FALLING_ASLEEP.test(part));

// A sleep word inside the object ("watching a sleeping baby") describes someone or something else.
function sleepClauses(s) {
  const clauses = s.replace(/[.!?]+$/, '').split(/\s*[,;]\s*/);
  return clauses.flatMap((part) => {
    const pair = part.match(POSTURE_THEN_SLEEP);
    return pair && sleepCompatiblePosture(pair[1]) ? [pair[1], pair[2]] : [part.trim()];
  });
}

/** A later answer denying sleep can still confirm a posture, e.g. lying in bed. */
export function confirmedAwake(doing) {
  const parts = sleepClauses(doing).filter((part) => !ASLEEP.test(part) && !FALLING_ASLEEP.test(part));
  return toSentence([...parts, 'awake'].join(', '));
}

const RESTING = /^(?:lying|laying|reclining|resting|spooning)\b/i;
// Without an activity a sleeper may be anywhere in bed: "wrapped in your arms", "on her side", "under the covers".
const UPRIGHT = /^(?:seated|barefoot|on all fours|perched|upright|up\b|cross-legged|out of|at\b|on (?:her|his|my|their|the) (?:feet|knees|way|phone|toes))|\b(?:eyes (?:wide )?open|hand in hand|arm in arm|wide-eyed)\b/i;
const OUTDOORS = /\b(?:beach|sand|grass|sun|park|pool)\b/i;
const STILL_ASLEEP = /^(?:breathing|mumbling|murmuring|muttering|drooling|twitching|tossing|turning|shifting|rolling over|stirring|dreaming|resting|cuddling|snuggling|spooning|nuzzling|facing|being (?:held|hugged|cuddled)|closing (?:her|his|my|their) eyes|(?:hugging|holding|clutching) (?:a|an|the|her|his|my|their) (?:\S+ )?(?:pillow|blanket|teddy|plushie|bear))\b/i;
const STILL_BODY = /^(?:with )?(?:(?:her|his|my|their|both) )?(?:eyes? (?:are )?(?:closed|shut)|mouth|arms?|legs?|head|hair|face|hands?)\b/i;
const NO_ACTIVITY = /\b(?:evening|morning|during|ceiling|king|clothing)\b/gi;

/** Whether nothing in the sentence shows that a confirmed sleeper woke up: resting, breathing, "mumbling in her sleep". */
export function maySleepOn(doing) {
  return !/\bawake\b/i.test(doing) && sleepClauses(doing).every((part) => {
    if (UPRIGHT.test(part) || OUTDOORS.test(part)) return false;
    if ([ASLEEP, STILL_ASLEEP, FALLING_ASLEEP, STILL_BODY].some((still) => still.test(part))) return true;
    const activity = part.replace(RESTING, '').replace(NO_ACTIVITY, '').match(/\b[a-z]+ing\b.*$/i);
    return !activity || STILL_ASLEEP.test(activity[0]);
  });
}

// Nobody does or says this asleep. Kept short on purpose: words that are not listed anywhere are unclear, not awake.
const SURELY_AWAKE = new RegExp(String.raw`\b(?:awake|awakened|woken?|waking|good morning|phone|sex|getting (?:up|dressed|ready)`
  + String.raw`|(?:reading|watching|talking|chatting|scrolling|texting|typing|writing|eating|drinking|working|playing)`
  + String.raw`|(?:not|never|cannot|unable to|struggling to)(?: \w+){0,2} (?:sleep|asleep|sleeping))\b|n['’]t (?:\w+ ){0,2}(?:sleep|asleep|sleeping)\b`, 'i');
// An action without an activity is how the sleeper lies ("under the covers", "snuggled against Ari") or how deep it sleeps.
const LIES_THERE = /^(?:in|on|under|beneath|beside|next to|against|with|(?:curled|snuggled|nestled|cuddled|tucked|wrapped|tangled|sprawled)\b.*)(?:\s|$)|\b(?:asleep|sleep|dreams?)\b/i;

/** Whether every part of the action is something a sleeper does: "tossing and turning", not "cuddling and laughing". */
const sleeperDoes = (action) => action.split(/\s*[,;]\s*|\s+(?:and|while)\s+/).every((part) => {
  if (/^turning on (?:the|a)\b/i.test(part)) return false;
  return /ing\b/i.test(part.replace(NO_ACTIVITY, '')) ? maySleepOn(part) : [RESTING, STILL_BODY, LIES_THERE].some((words) => words.test(part));
});

/**
 * What the words of a confirmed sleeper show, when they do not say that it sleeps: 'none' (it rests), 'clear' (another
 * posture, "unable to sleep", something nobody does asleep) or 'unclear' ("smiling softly", or words nobody listed).
 * @param {{ pose?: string|null, action?: string|null }} words @returns {'none'|'unclear'|'clear'}
 */
export function wakingSigns({ pose, action }) {
  const parts = [pose, action].flatMap((words) => (words ? sleepClauses(words) : []));
  if (parts.some((part) => SURELY_AWAKE.test(part) || UPRIGHT.test(part) || OUTDOORS.test(part) || motionConflicts('lying down', part))) return 'clear';
  return parts.every(maySleepOn) && (!action || sleeperDoes(action)) ? 'none' : 'unclear';
}

// Also said of a sleeper, or of the moment before sleep, so inside a pose it settles nothing.
const SETTLES_NOTHING = /^(?:sighing|smiling|hugging|holding|clinging|nestling|saying good ?night)\b/i;
/** Whether the activity inside a pose shows that the Kin is awake: "scrolling on her phone", not "breathing softly". */
export const activityShowsAwake = (activity) => Boolean(activity) && !maySleepOn(activity) && !SETTLES_NOTHING.test(activity);

/** An isolated resting posture gives no evidence that a confirmed sleeper woke up. */
function sleepCompatiblePosture(doing) {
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

/** The wake-up time as a Kin words it: "around 7:30", "07:30 tomorrow", "7 in the morning", "noon", a date and time. */
function parseWakeTime(v) {
  const s = String(v ?? '').trim().toLowerCase().replace(/\s*\(.*$/, '').replace(/^(?:tomorrow|today)[\s,]+/, '')
    .replace(/^\d{4}-\d{2}-\d{2}[t ](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(?:z|[+-]\d{2}:?\d{2})?$/, '$1').replace(/^\d{4}-\d{2}-\d{2}[t ]/, '')
    .replace(/^(?:(?:at|around|about|approximately|roughly|maybe|probably|by|~)\s*)+/, '')
    .replace(/\s*(?:-|–|to|or)\s*\d.*$/, '') // "07:30-08:00": the first
    .replace(/[\s,]+(?:tomorrow|today|sharp|on [a-z]+day|or so)(?=\s|$)/g, '')
    .replace(/^(\d{1,2})\s*o['’]?\s*clock\b/, '$1:00')
    .replace(/\s*(?:in the )?morning$/, ' am').replace(/\s*(?:in the )?(?:afternoon|evening)$/, ' pm')
    .replace(/^(\d{1,2}:\d{2})\s*(?:h|hs|hrs|hours)$/, '$1').trim();
  if (/^(?:noon|midday)$/.test(s)) return { h: 12, m: 0 };
  if (/^(?:midnight|24:00)$/.test(s)) return { h: 0, m: 0 };
  // "07:30 am" is fine, "19:30 pm" is 19:30
  return parseClockTime(s) || parseClockTime(s.replace(/\s*[ap]m$/, '')) || roundHour(v, s) || onlyTimeIn(s);
}

/** "around 8", "tomorrow at 7": an hour with words that make it a time. A bare "7" stays unread. */
function roundHour(given, s) {
  return /\b(?:at|around|about|by|approximately|roughly|tomorrow)\b/i.test(String(given)) && /^\d{1,2}$/.test(s) && Number(s) < 24 ? { h: Number(s), m: 0 } : null;
}

/** The one clock time in a longer answer: "07:30, with the alarm". */
function onlyTimeIn(s) {
  const times = s.match(/\b\d{1,2}(?:[:.h]\d{2}(?:\s*[ap]\.?m\b)?|\s*[ap]\.?m\b)/g) || [];
  return times.length === 1 ? parseClockTime(times[0]) : null;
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

/** Whether the wake-up time is one of today that has passed: its next one is too far away to be believed.
 * @param {string|null} wakeText @param {Date} now @param {string} tz */
export function hasPassed(wakeText, now, tz) {
  const t = parseClockTime(wakeText);
  return t !== null && (nextWallTime(t, now, tz).getTime() - now.getTime()) / 1000 > MAX_SLEEP_S;
}

const truthy = (v) => v === true || /^(true|yes|y|asleep|sleeping|napping|dozing)$/i.test(String(v).trim());
const falsy = (v) => v === false || /^(false|no|n|awake|not sleeping)$/i.test(String(v).trim());
/** The reading's "asleep" key: true, false, or undefined for anything else, as if it was left out. */
export const readAsleep = (v) => (truthy(v) ? true : falsy(v) ? false : undefined);

/**
 * The answer to the sleep question: {"sleeping":true,"wake_at":"07:30"} or {"sleeping":false}.
 * Returns { ok, sleeping, wakeAt } or { ok: false, error }. A sleeping Kin without a usable time is asked once more, but
 * the answer still says it sleeps (`asleep`).
 */
/** @returns {{ ok: true, sleeping: boolean, wakeAt: string|null } | (Failure & { asleep?: boolean })} */
export function parseSleepAnswer(text) {
  const parsed = parseAnswerObject(text);
  if (!parsed.ok) return parsed;
  const answer = parsed.value;
  const key = Object.keys(answer).find((k) => /^(sleeping|asleep|is_?sleeping)$/i.test(k));
  if (!key) return { ok: false, error: 'The answer does not say whether the Kin is asleep.' };
  if (falsy(answer[key])) return { ok: true, sleeping: false, wakeAt: null };
  if (!truthy(answer[key])) return { ok: false, error: '"sleeping" must be true or false.' };
  const wakeKey = Object.keys(answer).find((k) => /^(?:wak(?:e|ing)(?:up)?(?:at|time)?|until|alarm)$/i.test(k.replace(/[\s_-]+/g, '')));
  const t = wakeKey ? parseWakeTime(answer[wakeKey]) : null;
  if (!t) return { ok: false, asleep: true, error: 'The answer does not give a wake-up time as HH:MM.' };
  return { ok: true, sleeping: true, wakeAt: clockText(t.h, t.m) };
}

// Whole answers only: "I don't remember the house, but I was flying" is a dream.
const DREAM_TAIL = '(?: (?:at all|tonight|last night|this time))*';
const NO_DREAM = new RegExp(String.raw`^(?:none|nothing|no dreams?|n\/?a|unknown|-+`
  + String.raw`|(?:no dreams?|nothing)(?: that)?(?: i can| i)? (?:remember(?:ed)?|recall(?:ed)?)`
  + String.raw`|(?:i )?(?:do not|don['’]t|can['’]?t|can ?not|could not|couldn['’]t|did not|didn['’]t)(?: really| actually)? (?:remember|recall|dream|have)`
  + String.raw`(?: (?:anything|any|it|a|my|the|dreams?|dreaming|dreamt|dreamed|of|about|from|what|if|whether|i|was|had|much|specific|details|that|this|morning|at all|tonight|last night))*`
  + String.raw`|(?:i |there )?(?:had|have|was|were) no dreams?(?: that i(?: can)? (?:remember|recall))?${DREAM_TAIL}`
  + String.raw`|(?:i )?slept(?: [a-z]+){0,3}? (?:without|with no|and had no|and did(?: not|n['’]t))(?: any| a)? dream(?:s|ing)?${DREAM_TAIL}(?: and woke(?: up)? [a-z]+)?`
  + String.raw`|(?:i )?(?:have not|haven['’]t)(?: even)? (?:slept|dreamt|dreamed|fallen asleep|woken up)(?: yet)?${DREAM_TAIL}`
  + String.raw`|(?:i(?:['’]m| am| was)? )?(?:still )?awake(?: all night)?`
  + String.raw`|(?:i(?:['’]m| am) )?(?:still (?:asleep|sleeping)|not awake(?: yet)?)|(?:a )?dreamless (?:sleep|night))?$`, 'i');

const NOT_DREAMT = /\bdreamless(?: (?:sleep|night|slumber|rest))?$|^(?:not|none|nothing) that i (?:can |could )?(?:remember|recall)$|^(?:(?:honestly|actually|well|sorry) )?(?:i )?(?:do not|don['’]t) (?:think|believe) i (?:dreamt|dreamed|had (?:a|any) dreams?|was dreaming)|\btoo \S+(?: asleep)? (?:to|for) (?:dream|any dreams?)|^(?:there (?:was|were) |i had |had |with |just )?no dreams?(?: (?:at all|tonight|last night|this time|that i.*))?$|^(?:i )?(?:did not|didn['’]t|never) (?:really |actually |even )?dream(?:ed|t)?(?: (?:at all|tonight|last night|anything|of anything|about anything|this time))?$/i;
// What is said beside it when there was no dream: "I slept like a rock".
const SLEPT_WELL = /^(?:my )?(?:love|dear|darling|babe|baby|honey|sorry|honestly)$|^(?:(?:i|it|my|the|just|only|so|a|very|really) )*(?:slept|sleep|night|rested|woke|was (?:a )?(?:deep|peaceful|quiet|long|dark|black|blank|too)|deep|deeply|soundly|peaceful(?:ly)?|darkness|dark|blank|nothing|like a (?:rock|log|baby))\b/i;

/** Every part of the answer says that there was no dream, or only how well the Kin slept. */
function saysNoDream(summary) {
  const whole = trimEndPunctuation(summary);
  if (NO_DREAM.test(whole)) return true;
  const parts = whole.split(/\s*[.;,!–—]\s*|\s+(?:and|but|so|because)\s+/i).filter(Boolean);
  const denies = (part) => NO_DREAM.test(part) || NOT_DREAMT.test(part);
  return parts.some(denies) && parts.every((part) => denies(part) || SLEPT_WELL.test(part));
}

/** @type {Array<[string, RegExp]>} */
const AMOUNTS = [
  ['nothing', /^(?:nothing|none|almost nothing|not much|barely anything)\b/], ['most', /^(?:most|almost all|nearly all|almost everything)\b/],
  ['all', /^(?:all|everything)\b/], ['little', /^(?:(?:only |just )?(?:a |very )?(?:little|bit)|barely|hardly)\b/],
];
const amountOf = (remembered) => AMOUNTS.find(([, words]) => words.test(remembered))?.[0] || 'some';

/**
 * The answer to the dream question: {"dream":"…","remembered":"all|most|some|little|nothing"}.
 * @returns {Dream | Failure}
 */
export function parseDreamAnswer(text) {
  const p = parseAnswerObject(text);
  if (!p.ok) return p;
  const { dream, remembered, found } = dreamFields(p.value);
  if (!found) return { ok: false, error: 'The answer does not mention a dream.' };
  if (typeof dream !== 'string') return { ok: false, error: '"dream" must be a text.' };
  if (DREAM_FORMAT.test(dream)) return { ok: false, error: 'The Kin copied the format from the question instead of telling a dream.' };
  const summary = clipWords(cleanString(dreamAlone(dream), 1000), 240).replace(/^["“]|["”]$/g, '');
  if (saysNoDream(summary)) return { ok: true, dream: null, remembered: 'nothing' };
  return { ok: true, dream: summary, remembered: amountOf(remembered) };
}

const DREAM_FORMAT = /^\s*(?:<[^<>]*>\s*$|<?(?:a )?short summary of the dream\b)/i;

// The app's own note (dreamFact) repeated as a dream: only the dream inside it counts.
const DREAM_NOTE = /^\s*["“]?While (?:you|I) slept,? (?:you|I) dreamt:?\s*["“]?/i;
function dreamAlone(text) {
  let s = text;
  while (DREAM_NOTE.test(s)) s = s.replace(DREAM_NOTE, '').replace(/["”]?\.?\s*Now that (?:you are|I am|I['’]m) awake\b.*$/is, '');
  return s;
}

/** The dream and how much of it is remembered, under the keys a Kin uses for them. */
function dreamFields(given) {
  const o = Object.fromEntries(Object.entries(given).map(([key, value]) => [key.trim().toLowerCase().replace(/^(?:my|the)[\s_]+|[\s_]+summary$/g, ''), value]));
  // A generic summary beside other scene fields could describe the whole card.
  const onlyDreamFields = Object.keys(o).every((key) => ['summary', 'remembered', 'remember'].includes(key));
  const dream = Object.prototype.hasOwnProperty.call(o, 'dream') ? (o.dream ?? '') : (onlyDreamFields ? o.summary ?? '' : '');
  const found = !Object.keys(o).length || onlyDreamFields || 'dream' in o || 'remembered' in o;
  return { found, dream, remembered: String(o.remembered ?? o.remember ?? '').trim().toLowerCase() };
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
