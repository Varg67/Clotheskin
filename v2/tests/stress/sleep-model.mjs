// The rules of the sleep, written a second time from docs/modules/sleep.md, with the messages of sleep.md and place.md word for
// word. It imports nothing of the app, not even a name of a file or a limit.
//
// A record here is what sleep.json holds of one Kin, with its times in ms. `slot` is the quarter hour of a send: by it, and not by
// the moment of the reply, goes everything that is "now" or "still to come". Where the documents leave something open there is a
// list with every reading of them, and the app may do any of these.
import { MINUTE, QUARTER, quarterOf } from './model.mjs';
import { HOUR } from './notes-model.mjs';

export const SLEEP_FILE = 'sleep.json';
export const SLEEP_COPY = 'sleep.damaged.json';
/** What a start waits for sleep.json, longer than for its other files. */
export const WAIT_MAX = 2000;
/** A rest is never longer, and an hour of waking up that is as far away or further is not used. */
export const REST_MAX = 14 * HOUR;
export const QUESTIONS_MAX = 3;

const COUNTS_FOR = 12 * HOUR;
const NOTE_HOURS = 12;
const SAME_SLEEP = 90 * MINUTE;
const AHEAD = QUARTER;
const DAY = 24 * HOUR;
const HALF_DAY = DAY / 2;
const TWICE_WITHIN = 3 * HOUR; // an hour that the clock shows again so soon is one that daylight saving repeats
const TIMES = ['checkedAt', 'since', 'until', 'awakeSince', 'wakeAt'];
const FIELDS = ['isAsleep', 'status', ...TIMES, 'wakeQuestions', 'isOutfitAsked'].sort();

export const [YES, NO, UNCLEAR] = ['yes', 'no', 'no clear answer'];
export const [PLACE, OUTFIT, WAKING, NOTHING] = ['place', 'outfit', 'hour of waking up', 'nothing'];

/** What a question is about. */
export function topicOf(question) {
  if (question.includes('At what time will you wake up?')) return WAKING;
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

/** The hour of the day that this one is with AM or PM behind it, or null when they contradict each other. */
function halfDay(hour, half) {
  if (hour >= 1 && hour <= 12) return (hour % 12) + (half === 'PM' ? 12 : 0);
  return (hour > 12) === (half === 'PM') ? hour : null;
}

/**
 * The hour that a text says: minutes of the day, or null when it says none. AM or PM must not contradict it. A list, for it is open
 * whether AM and PM count in small letters or without a space before them.
 */
function hoursIn(text) {
  const [, hour, minute, space, half] = /^(\d{1,2}):([0-5]\d)(?:(\s*)([AP]M))?$/i.exec(typeof text === 'string' ? text.trim() : '') ?? [];
  if (hour === undefined || Number(hour) >= 24) return [null];
  if (!half) return [minutesOf(hour, minute)];
  const said = halfDay(Number(hour), half.toUpperCase());
  const minutes = said === null ? null : minutesOf(said, minute);
  return space === ' ' && half === half.toUpperCase() ? [minutes] : [minutes, null];
}

/**
 * When the Kin wakes up by what it wrote: the time in ms, or null when it cannot be used. More than one when it is open. That is
 * also an hour which daylight saving shows twice, when the first of the two is over.
 */
export function wakingTimes(text, slot, tz) {
  const times = hoursIn(text).flatMap((minutes) => {
    if (minutes === null) return [null];
    const at = nextShown(slot, minutes, tz);
    const isSecond = nextShown(at - TWICE_WITHIN, minutes, tz) < at;
    return [at - slot < REST_MAX ? at : null, ...(isSecond ? [null] : [])];
  });
  return [...new Set(times)];
}

// What is saved

/** Whether a record still counts in this quarter hour. */
export function isCounted(record, slot) {
  if (!record || record.checkedAt > slot + AHEAD) return false;
  return slot < Math.max(record.checkedAt, record.wakeAt ?? 0) + COUNTS_FOR;
}

const counted = (record, slot) => (isCounted(record, slot) ? record : null);
export const isSleeping = (record, slot) => Boolean(counted(record, slot)?.isAsleep);
const NEVER_SLEPT = { since: null, until: null, awakeSince: null, wakeAt: null, wakeQuestions: 0, isOutfitAsked: false };

function fellAsleep(last, slot) {
  const now = { isAsleep: true, status: 'confirmed', checkedAt: slot };
  const goesOn = Boolean(last?.since) && slot - last.awakeSince <= SAME_SLEEP;
  if (!goesOn) return { ...now, ...NEVER_SLEPT, since: slot };
  return { ...last, ...now, until: null, awakeSince: null, wakeAt: stillToCome(last.wakeAt, slot) };
}

function wokeUp(last, slot) {
  const now = { isAsleep: false, status: 'confirmed', checkedAt: slot };
  if (!last?.isAsleep) return { ...NEVER_SLEPT, ...last, ...now };
  const hasWoken = last.wakeAt > last.checkedAt && last.wakeAt <= slot;
  return { ...last, ...now, until: Math.max(last.since, hasWoken ? last.wakeAt : slot), awakeSince: slot };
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

/**
 * After the question about the hour of waking up, which got the reply `written`. An empty reply may count or not. A reply that is
 * `thrownAway` changes the hour in no case, and whether it counts is open.
 */
export function afterWaking(record, written, { slot, tz, isEmpty, isThrownAway }) {
  const asked = { ...record, wakeQuestions: record.wakeQuestions + 1 };
  if (isEmpty || isThrownAway) return [record, asked];
  return wakingTimes(written, slot, tz).map((wakeAt) => ({ ...asked, wakeAt }));
}

const hasHour = (record, slot) => record.wakeAt !== null && record.wakeAt > slot;

/** Until when the app rests after an answer, or null. `before`: what was saved before that send. */
export function restAfter(before, said, { slot, tz }) {
  if (said !== YES || tz === null || !isSleeping(before, slot) || !hasHour(before, slot)) return null;
  return quarterOf(before.wakeAt + QUARTER - 1);
}

/** The one question that follows a reply, with what is saved after it. */
export function followsAfter(record, said, { slot, tz }) {
  if (said === UNCLEAR) return record?.isAsleep ? NOTHING : OUTFIT;
  if (said === NO) return OUTFIT;
  if (tz !== null && !hasHour(record, slot) && record.wakeQuestions < QUESTIONS_MAX) return WAKING;
  return record.isOutfitAsked ? NOTHING : OUTFIT;
}

/** The same when sleep.json could not be read. Without a clear answer it is open: nobody knows whether the Kin is saved as asleep. */
export const followsUnread = (said) => ({ [YES]: [NOTHING], [NO]: [OUTFIT], [UNCLEAR]: [NOTHING, OUTFIT] })[said];

/** What the Kin should know now, or null. */
export function noteAt(saved, { slot, tz }) {
  const record = counted(saved, slot);
  if (!record || record.isAsleep || record.since === null || record.until === null || tz === null) return null;
  if (slot >= record.until + NOTE_HOURS * HOUR) return null;
  return { text: `You slept from about ${clockAt(record.since, tz)} to about ${clockAt(record.until, tz)}.`, hours: NOTE_HOURS };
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
    ...(place ? ['Still in the saved place: answer yes and copy it.'] : []),
    'Replace each [...] with one of its options or a short text. Answer only with the JSON on one line.',
    `{${place ? '"same_place":"[yes|no|unknown]",' : ''}"place":"[...]","action":"[...]","asleep":"[yes|no|unknown]"}`,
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

// The file

const msOf = (time) => (time === null ? null : Date.parse(time));

/** What sleep.json holds, by Kin and as it is written: {} without a file, and null when it is damaged. */
export function sleepsIn(text) {
  if (text === null) return {};
  try {
    const { v, sleeps } = JSON.parse(text);
    return v === 1 && Object.values(sleeps).every(({ isAsleep }) => typeof isAsleep === 'boolean') ? sleeps : null;
  } catch { return null; }
}

/** A record as it is written, with its times in ms. */
export const recordOf = (written) => written && { ...written, ...Object.fromEntries(TIMES.map((name) => [name, msOf(written[name])])) };

/** The file with these records, by Kin. */
export function sleepFile(records) {
  const isoOf = (time) => (time === null ? null : new Date(time).toISOString());
  const written = (record) => ({ ...record, ...Object.fromEntries(TIMES.map((name) => [name, isoOf(record[name])])) });
  return JSON.stringify({ v: 1, sleeps: Object.fromEntries(Object.entries(records).map(([kin, record]) => [kin, written(record)])) });
}

/**
 * Whether one field is right. What no rule needs any more is open: the hour of waking up of a sleep that is over, and what belongs
 * to a sleep that is not known.
 */
function isRight(name, found, right, { slot, end }) {
  const [is, should] = [found[name], right[name]];
  if (is === should) return true;
  if (name === 'checkedAt') return should === slot && is >= slot && is <= end; // the send or the reply: it is not said
  if (name === 'wakeAt') return is === null && should <= slot && !right.isAsleep;
  if (name === 'awakeSince') return right.isAsleep || right.since === null;
  return right.since === null && ['wakeQuestions', 'isOutfitAsked'].includes(name);
}

/**
 * What is wrong with what is `written` of a Kin after a send in this quarter hour that was over at `end`, or null. `rights`: the
 * records that are right. One that does not count is like none.
 */
export function wrongRecord(written, rights, { slot, end }) {
  const found = recordOf(written ?? null);
  const isSame = (right) => {
    if (!isCounted(right, slot)) return !isCounted(found, slot);
    if (Object.keys(found ?? {}).sort().join() !== FIELDS.join()) return false;
    return FIELDS.every((name) => isRight(name, found, right, { slot, end }));
  };
  if (rights.some(isSame)) return null;
  const said = rights.map((right) => JSON.stringify(right && JSON.parse(sleepFile({ right })).sleeps.right)).join(' or ');
  return `${SLEEP_FILE} holds ${JSON.stringify(written ?? null)}, the rules say ${said}`;
}
