// The rules of the notes to the Kin, written a second time from docs/modules/communication.md and the stories in
// docs/guides/cenarios-comunicacao.md. It imports nothing of the app, not even a key or a limit.
//
// A note of scene.json is { text, until, sure, failed }, under its Kin and its key. A step is what a start should do with one:
// { do, kinId, key, text, hours }.
import { MINUTE, quarterOf } from './model.mjs';

export const [SLEEP, DREAM] = ['clotheskin.sleep', 'clotheskin.dream'];
export const KEYS = [SLEEP, DREAM];
export const HOUR = 60 * MINUTE;
export const LONGEST_HOURS = 168;
export const LONGEST_TEXT = 1000;
export const [TELL, TAKE_BACK, FORGET] = ['tell', 'takeBack', 'forget'];

/** Minutes to the next try after the first, the second and every later failure in a row, from the quarter hour of the start. */
const WAITS = [15, 30, 60];
export const LONGEST_WAIT = WAITS.at(-1);
/** How much later than at Kindroid a note may end in scene.json: the next start after its end must see that it is over. */
export const END_LATER = 5 * MINUTE;
/** An end that is later than the wanted hours allow, by more than this, was written by a clock that was ahead. */
export const END_BELIEVED = HOUR;

/** Whether Kindroid and the app take a note: one line that says something, of a length and for a time within the limits. */
export function isGoodNote(key, note) {
  const { text, hours } = note ?? {};
  const isText = typeof text === 'string' && text.trim() !== '' && text.length <= LONGEST_TEXT && !/[\r\n]/.test(text);
  return KEYS.includes(key) && isText && typeof hours === 'number' && hours > 0 && hours <= LONGEST_HOURS;
}

/** Whether a step must wait at `t` because the same call failed before. Another text is another call. */
function isWaiting(step, note, t) {
  const { failed } = note ?? {};
  if (!failed || failed.do !== step.do || (step.do === TELL && step.text !== note.text)) return false;
  const at = Date.parse(failed.at);
  return at > t && at <= t + LONGEST_WAIT * MINUTE; // a later one was written by a clock that was wrong
}

const isOver = (note, t) => Date.parse(note.until) <= t;
/** Whether the end that is written down can be right, for a note that is wanted for so many `hours` at `t`. */
export const isBelieved = (note, { hours }, t) => Date.parse(note.until) <= t + hours * HOUR + END_BELIEVED;
/** The same text is in place, and that is known. */
const isTold = (note, step, t) => Boolean(note?.sure) && note.text === step.text && !isOver(note, t) && isBelieved(note, step, t);

/**
 * What a module `given` something wants: the good notes, and the keys of which nobody knows it. That is a key with a mistake, or
 * each one when it gave no notes by key: it broke, or gave a list, a text, a promise or nothing.
 */
export function wishesIn(given) {
  if (Object.prototype.toString.call(given) !== '[object Object]') return { good: {}, unknown: KEYS };
  const [good, bad] = [true, false].map((isGood) => Object.entries(given).filter(([key, note]) => isGoodNote(key, note) === isGood));
  return { good: Object.fromEntries(good), unknown: bad.map(([key]) => key) };
}

/**
 * The steps of one Kin at `t`, takebacks first, with the wanted notes that count and what is `told` in scene.json. A note of an
 * `unknown` key stays until it ends.
 */
export function stepsFor(wanted, told, t, unknown = []) {
  const unwanted = Object.entries(told).filter(([key, note]) => !wanted[key] && (isOver(note, t) || !unknown.includes(key)));
  const old = unwanted.map(([key, note]) => ({ do: isOver(note, t) ? FORGET : TAKE_BACK, key }));
  const wishes = Object.entries(wanted).map(([key, note]) => ({ do: TELL, key, ...note }));
  return [...old, ...wishes.filter((step) => !isTold(told[step.key], step, t))].filter((step) => !isWaiting(step, told[step.key], t));
}

/**
 * Everything that a start at `t` should do: first for the Kins that are not chosen any more. `wanted` is what the module gives,
 * its mistakes too, and `null` when it breaks. While it is paused nothing is told or taken back from the chosen Kin.
 */
export function stepsOf({ run, kin, wanted, told, t }) {
  const { good, unknown } = run === 'running' ? wishesIn(wanted) : { good: {}, unknown: [] };
  const others = Object.keys(told).filter((kinId) => kinId !== kin);
  const ofKin = (kinId, wishes, open) => stepsFor(wishes, told[kinId] ?? {}, t, open).map((step) => ({ kinId, ...step }));
  const ofChosen = kin === null ? [] : ofKin(kin, good, unknown).filter((step) => run !== 'paused' || step.do === FORGET);
  return [...others.flatMap((kinId) => ofKin(kinId, {})), ...ofChosen];
}

/** Whether a step comes before the question of a start that sends: only what is taken back from the chosen Kin. */
export const isBeforeQuestion = (step, kin) => step.do === TAKE_BACK && step.kinId === kin;
/** The longest that a question goes out later for these steps, with every read, save and call for them. */
export const LATER_MAX = 8000;

/** When to try again after a failure at `t`: how many there were in a row, and the time. */
function failedAgain(step, note, t) {
  const isSame = note?.failed?.do === step.do && (step.do === TAKE_BACK || note.text === step.text);
  const times = isSame ? note.failed.times + 1 : 1;
  return { do: step.do, times, at: new Date(quarterOf(t) + (WAITS[times - 1] ?? LONGEST_WAIT) * MINUTE).toISOString() };
}

/**
 * What scene.json must hold of a note after its step, or null when nothing. `call` is what became of the call: { end: 'ok' |
 * 'failed' | 'cut', at, endedAt }, or undefined for a step without one. `until` is the first and the last time that is right, in ms.
 */
export function noteAfter(step, note, call) {
  if (step.do === FORGET || (step.do === TAKE_BACK && call.end === 'ok')) return null;
  const failed = call.end === 'failed' ? failedAgain(step, note, call.endedAt ?? call.at) : undefined;
  if (step.do === TAKE_BACK) return { text: note.text, until: [note.until, note.until].map(Date.parse), sure: false, failed };
  const ends = call.at + step.hours * HOUR;
  if (call.end === 'ok') return { text: step.text, until: [ends, ends + END_LATER], sure: true };
  const longest = Math.max(ends, note ? Date.parse(note.until) : 0); // the old one may still be there instead
  return { text: step.text, until: [longest, longest + END_LATER], sure: false, failed };
}

/** What is wrong with a note of scene.json, by what noteAfter() says of it, or null. After a run that was cut off `failed` is open. */
export function wrongNote(note, right, isCut) {
  if (!note || !right) return note || right ? `it holds ${JSON.stringify(note)}, right is ${JSON.stringify(right)}` : null;
  const until = Date.parse(note.until);
  const isSame = note.text === right.text && note.sure === right.sure && until >= right.until[0] && until <= right.until[1];
  const isFailed = isCut || JSON.stringify(note.failed) === JSON.stringify(right.failed);
  return isSame && isFailed ? null : `it holds ${JSON.stringify(note)}, right is ${JSON.stringify(right)}`;
}

/**
 * What always holds between what the Kins know at `t`, by the `drawers` of the battery, and scene.json: every fact is written
 * down, with an end that is not too early, and what is called sure is there. Whether the app must know that a Kin forgets when it
 * is detached is open in the documents. Returns what is wrong, or null.
 */
export function wrongBelief(drawers, told, t) {
  const facts = drawers.at(t);
  for (const { kinId, key, until } of facts) {
    const note = told[kinId]?.[key];
    if (!note) return `${kinId} still knows ${key}, and that is written nowhere`;
    const ends = new Date(until).toISOString();
    if (note.until < ends) return `${kinId} knows ${key} until ${ends}, and ${note.until} is written`;
  }
  const written = Object.entries(told).flatMap(([kinId, notes]) => Object.entries(notes).map(([key, note]) => ({ kinId, key, ...note })));
  const isThere = ({ kinId, key, text }) => facts.some((fact) => fact.kinId === kinId && fact.key === key && fact.text === text);
  const missing = written.find((note) => note.sure && !isThere(note) && Date.parse(note.until) > t + END_LATER);
  return drawers.isKept && missing ? `${missing.kinId} does not know ${missing.key}, and it is called sure` : null;
}
