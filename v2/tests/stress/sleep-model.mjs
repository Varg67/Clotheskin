// The rules of the sleep, written a second time from docs/modules/sleep.md, with the messages of sleep.md, place.md, outfit.md and
// dream.md word for word. What the Kin dreamed has its rules in dream-model.mjs. It imports nothing of the app, not even a name of a
// file or a limit.
//
// A record here is what sleep.json holds of one Kin, with its times in ms. `slot` is the quarter hour of a send: by it, and not by
// the moment of the reply, goes everything that is "now" or "still to come".
import { countingDream, dreamNote, isDreamDue, isSameDream } from './dream-model.mjs';
import { MINUTE, QUARTER, quarterOf } from './model.mjs';
import { DREAM, HOUR, SLEEP } from './notes-model.mjs';
import { unwrapped } from './reading.mjs';

export const SLEEP_FILE = 'sleep.json';
export const SLEEP_COPY = 'sleep.damaged.json';
/** What a start waits for sleep.json, longer than for its other files. */
export const WAIT_MAX = 2000;
/** A rest is never longer, and an hour of waking up that is as far away or further is not used. */
export const REST_MAX = 12 * HOUR;
export const QUESTIONS_MAX = 3;

const COUNTS_FOR = 12 * HOUR;
const NOTE_HOURS = 12;
const SAME_SLEEP = 90 * MINUTE;
const AHEAD = QUARTER;
const DAY = 24 * HOUR;
const HALF_DAY = DAY / 2;
const TIMES = ['checkedAt', 'since', 'until', 'wakeAt'];
export const FIELDS = ['isAsleep', 'status', ...TIMES, 'wakeQuestions', 'isOutfitAsked', 'dream', 'dreamQuestions', 'earlierDream'].sort();

export const [YES, NO, UNCLEAR] = ['yes', 'no', 'no clear answer'];
export const [PLACE, OUTFIT, WAKING, DREAMING, NOTHING] = ['place', 'outfit', 'hour of waking up', 'dream', 'nothing'];

/** What a question is about. */
export function topicOf(question) {
  if (question.includes('At what time will you wake up?')) return WAKING;
  if (question.includes('Do you remember a dream from this sleep?')) return DREAMING;
  return question.includes('What are you wearing') ? OUTFIT : PLACE;
}

// The clock on the wall

const walls = new Map(); // making a format takes long
const formatOf = (tz) => {
  if (!walls.has(tz)) walls.set(tz, new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }));
  return walls.get(tz);
};

/** What the wall shows at `t`, as { weekday, hour, minute }, all texts. */
const wallAt = (t, tz) => Object.fromEntries(formatOf(tz).formatToParts(t).map(({ type, value }) => [type, value]));

/** "23:15". */
export function clockAt(t, tz) {
  const { hour, minute } = wallAt(t, tz);
  return `${hour}:${minute}`;
}
const minutesOf = (hour, minute) => Number(hour) * 60 + Number(minute);
const wallMinutes = (t, tz) => minutesOf(...clockAt(t, tz).split(':'));
/** From one time on the wall to a later one, in ms and less than a day. */
const ahead = (from, to) => (((to - from) * MINUTE) % DAY + DAY) % DAY;

/** The first moment after `t` in which the wall shows these `minutes` of a day, or skips them. */
function nextShown(t, minutes, tz) {
  let shown = wallMinutes(quarterOf(t), tz);
  for (let quarter = quarterOf(t); ; quarter += QUARTER) {
    const until = shown + QUARTER / MINUTE; // on the wall, without a change
    const at = quarter + ahead(shown, minutes);
    if (at < quarter + QUARTER && at > t) return at;
    shown = wallMinutes(quarter + QUARTER, tz);
    const skipped = ahead(until, shown);
    if (skipped < HALF_DAY && ahead(until, minutes) < skipped) return quarter + QUARTER;
  }
}

/** The hour of the day that this one is with AM or PM behind it, "A" or "P", or null when they contradict each other. */
function halfDay(hour, half) {
  if (hour >= 1 && hour <= 12) return (hour % 12) + (half === 'P' ? 12 : 0);
  return (hour > 12) === (half === 'P') ? hour : null;
}

/** Every number in a text that may be a time: with its minutes and seconds, and AM or PM behind it. Nothing else is joined to it. */
const NUMBERS = /(?<![\p{L}\d:.])(\d{1,2})(?:[:h](\d\d)(?::(\d\d))?h?)?(?: ?(am|pm|[ap]\. ?m\.))?(?![\p{L}\d:])/giu;

/** One of these as minutes of the day, or null when no clock shows that. The hour alone counts only with AM or PM behind it. */
function minutesIn([, hour, minute, second = '0', half]) {
  if ((minute === undefined && half === undefined) || Number(hour) >= 24 || Number(minute ?? 0) >= 60 || Number(second) >= 60) return null;
  const said = half ? halfDay(Number(hour), half[0].toUpperCase()) : Number(hour);
  return said === null ? null : minutesOf(said, minute ?? 0);
}

/**
 * The hour that a text says: minutes of the day, or null when it says none. It must name one time, in one form or in more, and hold
 * no other number. The words around it are not read.
 */
export function hourIn(text) {
  if (typeof text !== 'string') return null;
  const all = unwrapped(text);
  if (/\d/.test(all.replace(NUMBERS, ''))) return null;
  const times = new Set([...all.matchAll(NUMBERS)].map(minutesIn));
  return times.size === 1 ? [...times][0] : null;
}

/**
 * When the Kin wakes up by what it wrote: the time in ms, or null when it cannot be used. Of an hour that daylight saving shows
 * twice it is the first that is still to come.
 */
export function wakingTime(text, slot, tz) {
  const minutes = hourIn(text);
  if (minutes === null) return null;
  const at = nextShown(slot, minutes, tz);
  return at - slot < REST_MAX ? at : null;
}

// What is saved

/** Whether a record still counts in this quarter hour. */
export function isCounted(record, slot) {
  if (!record || record.checkedAt > slot + AHEAD) return false;
  return slot < Math.max(record.checkedAt, record.wakeAt ?? 0) + COUNTS_FOR;
}

const counted = (record, slot) => (isCounted(record, slot) ? record : null);
export const isSleeping = (record, slot) => Boolean(counted(record, slot)?.isAsleep);
const NEVER_SLEPT = {
  since: null, until: null, wakeAt: null, wakeQuestions: 0, isOutfitAsked: false, dream: null, dreamQuestions: 0, earlierDream: null,
};

function fellAsleep(last, slot) {
  const now = { isAsleep: true, status: 'confirmed', checkedAt: slot };
  const goesOn = Boolean(last?.since) && slot - last.until <= SAME_SLEEP;
  if (!goesOn) return { ...now, ...NEVER_SLEPT, since: slot, earlierDream: countingDream(last, slot) };
  return { ...last, ...now, until: null, wakeAt: stillToCome(last.wakeAt, slot), isOutfitAsked: false }; // it was up, and may have changed
}

function wokeUp(last, slot) {
  const now = { isAsleep: false, status: 'confirmed', checkedAt: slot };
  if (!last?.isAsleep) return { ...NEVER_SLEPT, ...last, ...now };
  const hasWoken = last.wakeAt > last.checkedAt && last.wakeAt <= slot;
  return { ...last, ...now, until: Math.max(last.since, hasWoken ? last.wakeAt : slot) };
}

/** An hour of waking up that is over when the Kin still sleeps was wrong. */
const stillToCome = (wakeAt, slot) => (wakeAt > slot ? wakeAt : null);

/** What is saved after an answer in this quarter hour. Null when nothing is known. */
export function afterAnswer(saved, said, slot) {
  const last = counted(saved, slot);
  if (said === YES && !last?.isAsleep) return fellAsleep(last, slot);
  if (said === YES) return { ...last, status: 'confirmed', checkedAt: slot, wakeAt: stillToCome(last.wakeAt, slot) };
  if (said === NO) return wokeUp(last, slot);
  return last && { ...last, status: 'unconfirmed' };
}

/** After the question about the hour of waking up, which got the reply `written`: it counts, whatever it says, also when it is empty. */
export const afterWaking = (record, written, { slot, tz }) => (
  { ...record, wakeQuestions: record.wakeQuestions + 1, wakeAt: wakingTime(written, slot, tz) });

const hasHour = (record, slot) => record.wakeAt !== null && record.wakeAt > slot;

/** Until when the app rests after an answer, or null. `before`: what was saved before that send. */
export function restAfter(before, said, { slot, tz }) {
  if (said !== YES || tz === null || !isSleeping(before, slot) || !hasHour(before, slot)) return null;
  return quarterOf(before.wakeAt + QUARTER - 1);
}

/** The one question that follows a reply, with what is saved after it. */
export function followsAfter(record, said, { slot, tz }) {
  if (said === UNCLEAR) return record?.isAsleep ? NOTHING : OUTFIT;
  if (said === NO) return isDreamDue(record, slot) ? DREAMING : OUTFIT;
  if (tz !== null && !hasHour(record, slot) && record.wakeQuestions < QUESTIONS_MAX) return WAKING;
  return record.isOutfitAsked ? NOTHING : OUTFIT;
}

/** What is saved together with the answer when this question is about to follow it: it counts, also when no reply comes. */
export function countedFor(record, follow) {
  if (follow === DREAMING) return { ...record, dreamQuestions: record.dreamQuestions + 1 };
  return follow === OUTFIT && record?.isAsleep ? { ...record, isOutfitAsked: true } : record;
}

/** The same when sleep.json could not be read. */
export const followsUnread = (said) => (said === YES ? NOTHING : OUTFIT);
/** The same when `record` could not be saved: then the next send asks for the dream. */
export function followsUnsaved(record, said, start) {
  if (said === YES) return NOTHING;
  return said === NO ? OUTFIT : followsAfter(record, said, start);
}

/** What the Kin should know of its last sleep, or null. Without a zone nobody can write its hours. */
function sleepNote({ since, until }, { t, tz }) {
  if (tz === null || t >= until + NOTE_HOURS * HOUR) return null;
  return { text: `Your last sleep was from about ${clockAt(since, tz)} to about ${clockAt(until, tz)}.`, hours: NOTE_HOURS };
}

/** What the Kin should know at `t`, by key. A note belongs to a moment and to no send, so it does not go by a quarter hour. */
export function notesAt(saved, { t, tz }) {
  const record = counted(saved, t);
  if (!record || record.isAsleep || record.since === null || record.until === null) return {};
  const [sleep, dream] = [sleepNote(record, { t, tz }), dreamNote(record, t)];
  return { ...(sleep && { [SLEEP]: sleep }), ...(dream && { [DREAM]: dream }) };
}

// The questions, word for word

const DIRECTIVE = 'DIRECTIVE: private app check, not a chat message. It must not affect the scene: do not act, speak or narrate.';
const MANNER = 'Be factual, concise and consistent with the scene and your routine. English only.';
const whoIs = (name) => (name ? `You are ${name}. ${MANNER}` : MANNER);

function timeIs(t, tz) {
  if (tz === null) return '';
  const { weekday, hour, minute } = wallAt(t, tz);
  return `It is ${weekday}, ${hour}:${minute}.`;
}

/** What the question about the place says of the saved sleep: '' for nothing. */
export function sleepSentence(saved, { slot, tz }) {
  if (tz === null || !isSleeping(saved, slot)) return '';
  const { since, wakeAt } = saved;
  return `Your saved sleep: asleep since ${clockAt(since, tz)}${wakeAt === null ? '' : `, waking up at ${clockAt(wakeAt, tz)}`}.`;
}

/** `place` is the saved one, or null. `sentence` that of sleepSentence(). */
export function placeQuestion({ name, place, sentence }, t, tz) {
  const known = [timeIs(t, tz), place && `Your saved place: ${place}.`, sentence].filter(Boolean).join(' ');
  return [
    DIRECTIVE, whoIs(name), ...(known ? [known] : []),
    'Where are you now, what are you doing, and are you asleep?',
    '- In a scene: where it is now.',
    '- No scene: you decide, as your routine and the hour make likely.',
    '- Asleep: yes if you are sleeping, or went to sleep and would still be asleep at this hour. No if you are only resting.',
    '- Cannot tell: unknown.',
    ...(place ? ['Still in the saved place: answer yes in same_place and copy it.'] : []),
    'Replace each [...] with one of its options or a short text. Answer only with the JSON on one line.',
    `{${place ? '"same_place":"[yes|no|unknown]",' : ''}"place":"[...]","action":"[...]","asleep":"[yes|no|unknown]"}`,
  ].join('\n');
}

/** `outfit` is the saved one in words, or null. */
export function outfitQuestion({ name, outfit }, t, tz) {
  const known = [timeIs(t, tz), outfit && `Your saved outfit: ${outfit}.`].filter(Boolean).join(' ');
  return [
    DIRECTIVE, whoIs(name), ...(known ? [known] : []),
    'What are you wearing now?',
    '- In a scene: what you are wearing in it now.',
    '- No scene: you decide, as your routine and the hour make likely.',
    '- Cannot tell: unknown.',
    '- If you wear none, write none.',
    '- One piece covering both, like a dress: write it in upper, and write one piece in lower.',
    ...(outfit ? ['Still exactly the saved outfit: answer yes and copy it. Any item added, removed or changed: no, and name every item in full, also those that stayed.'] : []),
    `Replace each [...] with ${outfit ? 'one of its options or ' : ''}a short text. Answer only with the JSON on one line.`,
    `{${outfit ? '"same_outfit":"[yes|no|unknown]",' : ''}"upper":"[...]","lower":"[...]","shoes":"[...]","accessories":"[...]"}`,
  ].join('\n');
}

export function wakingQuestion({ name }, t, tz) {
  return [
    DIRECTIVE, whoIs(name), `${timeIs(t, tz)} You are asleep.`,
    'At what time will you wake up?',
    '- The scene set a time or an alarm: that time.',
    '- If not: you decide, as your routine makes likely.',
    '- Cannot tell: unknown.',
    'Write the time as HH:MM, 24-hour.',
    'Replace each [...] with a short text. Answer only with the JSON on one line.',
    '{"wake_at":"[...]"}',
  ].join('\n');
}

/** `record`: the sleep that is over. */
export function dreamQuestion({ name, record }, t, tz) {
  const hours = tz === null ? [] : [`${timeIs(t, tz)} You slept from about ${clockAt(record.since, tz)} to about ${clockAt(record.until, tz)}.`];
  return [
    DIRECTIVE, whoIs(name), ...hours,
    'Do you remember a dream from this sleep?',
    '- The scene told of one: that dream.',
    '- If not: you decide, as your mood and your recent days make likely. Many nights leave no dream.',
    '- Cannot tell: unknown.',
    'In dream, write what happened in it: first person, past tense, at most 25 words. If there was none, write none.',
    'Replace each [...] with one of its options or a short text. Answer only with the JSON on one line.',
    '{"dreamed":"[yes|no|unknown]","dream":"[...]"}',
  ].join('\n');
}

// The file

const msOf = (time) => (time === null ? null : Date.parse(time));

const isWhole = (sleep) => typeof sleep.isAsleep === 'boolean' && FIELDS.every((name) => name in sleep);

/** What sleep.json holds, by Kin and as it is written: {} without a file, and null when it is damaged, as when a field is missing. */
export function sleepsIn(text) {
  if (text === null) return {};
  try {
    const { v, sleeps } = JSON.parse(text);
    return v === 1 && Object.values(sleeps).every(isWhole) ? sleeps : null;
  } catch { return null; }
}

/** The end of the sleep of an earlier dream in another form, if there is one. */
const withEnd = (dream, write) => (dream ? { ...dream, until: write(dream.until) } : dream);

/** A record as it is written, with its times in ms. */
export const recordOf = (written) => written && {
  ...written, ...Object.fromEntries(TIMES.map((name) => [name, msOf(written[name])])), earlierDream: withEnd(written.earlierDream, msOf),
};

/** The file with these records, by Kin. */
export function sleepFile(records) {
  const isoOf = (time) => (time === null ? null : new Date(time).toISOString());
  const written = (record) => ({
    ...record, ...Object.fromEntries(TIMES.map((name) => [name, isoOf(record[name])])), earlierDream: withEnd(record.earlierDream, isoOf),
  });
  return JSON.stringify({ v: 1, sleeps: Object.fromEntries(Object.entries(records).map(([kin, record]) => [kin, written(record)])) });
}

/**
 * Whether one field is right. What no rule needs any more is open: the hour of waking up of a sleep that is over, and what belongs
 * to a sleep that is not known.
 */
function isRight(name, found, right, slot) {
  const [is, should] = [found[name], right[name]];
  if (['dream', 'earlierDream'].includes(name)) return isSameDream(is, should);
  if (is === should) return true;
  if (name === 'wakeAt') return is === null && should <= slot && !right.isAsleep;
  return right.since === null && ['wakeQuestions', 'isOutfitAsked'].includes(name);
}

/**
 * What is wrong with what is `written` of a Kin after a send in this quarter hour, or null. `rights`: the
 * records that are right. One that does not count is like none.
 */
export function wrongRecord(written, rights, slot) {
  const found = recordOf(written ?? null);
  const isSame = (right) => {
    if (!isCounted(right, slot)) return !isCounted(found, slot);
    if (Object.keys(written ?? {}).sort().join() !== FIELDS.join()) return false;
    return FIELDS.every((name) => isRight(name, found, right, slot));
  };
  if (rights.some(isSame)) return null;
  const said = rights.map((right) => JSON.stringify(right && JSON.parse(sleepFile({ right })).sleeps.right)).join(' or ');
  return `${SLEEP_FILE} holds ${JSON.stringify(written ?? null)}, the rules say ${said}`;
}
