// Notes: the few facts the Kin is told (`kin tell`). Each has a key, a drawer at Kindroid that holds one fact until it
// ends, is replaced or is taken back.
import { TELL_HOURS, TELL_LENGTH } from '../kindroid.js';
import { everyValue, hasShape, isCount, isIso, isOneOf, isText, read } from '../saved.js';
import { HOUR_MS } from '../time.js';
import { plainLine } from './ask.js';
import { KEYS, NOTE_END_SPARE_MS, NOTE_STEP, NOTE_WAIT_MAX_MS } from './config.js';

const isFailed = hasShape({ do: isOneOf([NOTE_STEP.TELL, NOTE_STEP.TAKE_BACK]), times: isCount, at: isIso });
const isNote = hasShape({ text: isText, until: isIso, sure: isOneOf([true, false]), failed: (v) => v === undefined || isFailed(v) });

/**
 * scene.json as text (null: no file yet). Throws DamagedFile. `told` holds, for each Kin and key, what Kindroid may
 * have in place: { text, until, sure, failed }. `sure` is false while the outcome of the last call is not known, and
 * `failed` says which call failed, how many times in a row, and when to try it again.
 */
export function readScene(text) {
  return read(text, { v: 1, told: {} }, hasShape({ v: isOneOf([1]), told: everyValue(everyValue(isNote)) }));
}

/** The scene after a damaged file: any note may still be in place with the selected Kin, for as long as one can last. */
export function restartScene(kinId, now) {
  const note = { text: 'not known', until: new Date(now.getTime() + TELL_HOURS * HOUR_MS).toISOString(), sure: false };
  const scene = readScene(null);
  return kinId === null ? scene : { ...scene, told: { [kinId]: Object.fromEntries(Object.values(KEYS).map((key) => [key, note])) } };
}

function checkNote(key, note) {
  const { text, hours } = note ?? {};
  const isLine = isText(text) && plainLine(text) !== '' && !/[\p{Cc}\u2028\u2029]/u.test(text) && text.length <= TELL_LENGTH;
  if (!Object.values(KEYS).includes(key) || !isLine || !(typeof hours === 'number' && hours > 0 && hours <= TELL_HOURS)) {
    throw new TypeError(`the note for ${key} is outside the limits`);
  }
}

/** Whether a [key, note] is within the limits: the run leaves out one that is not, so that it stops no other. */
export function isGoodNote([key, note]) {
  try { checkNote(key, note); } catch { return false; }
  return true;
}

/** Whether a step is the call that failed last. A wait belongs to its text: another text is a new call. */
export const isSameCall = (last, step) => last?.failed?.do === step.do && (step.do === NOTE_STEP.TAKE_BACK || step.text === last.text);

/**
 * What to do now for one Kin, takebacks first. A note outside the limits is a mistake of the module, and throws.
 * @param {Record<string, { text: string, hours: number }>} wanted by key
 * @param {Record<string, { text: string, until: string, sure: boolean, failed?: { do: string, times: number, at: string } }>} told by key
 * @param {Date} now
 * @param {string[]} [unknown] the keys of which nobody knows whether they are wanted: what was told stays until it ends
 */
export function planNotes(wanted, told, now, unknown = []) {
  for (const [key, note] of Object.entries(wanted)) checkNote(key, note);
  const hasEnded = (note) => note.until <= now.toISOString();
  const over = Object.keys(told).filter((key) => !wanted[key] && (hasEnded(told[key]) || !unknown.includes(key)))
    .map((key) => ({ do: hasEnded(told[key]) ? NOTE_STEP.FORGET : NOTE_STEP.TAKE_BACK, key }));
  const asSteps = Object.entries(wanted).map(([key, { text, hours }]) => ({ do: NOTE_STEP.TELL, key, text: plainLine(text), hours }));
  const latestEnd = (hours) => new Date(now.getTime() + hours * HOUR_MS + NOTE_END_SPARE_MS).toISOString();
  const isInPlace = (last, step) => last.sure && last.text === step.text && !hasEnded(last) && last.until <= latestEnd(step.hours);
  const tells = asSteps.filter((step) => !(told[step.key] && isInPlace(told[step.key], step)));
  // After a failure only the same call waits, and never longer than the longest wait.
  const latest = new Date(now.getTime() + NOTE_WAIT_MAX_MS).toISOString();
  const isWaiting = (last, step) => isSameCall(last, step) && last.failed.at > now.toISOString() && last.failed.at <= latest;
  return [...over, ...tells].filter((step) => !isWaiting(told[step.key], step));
}
