// Notes: the few facts the Kin is told (`kin tell`). Each has a key, a drawer at Kindroid that holds one fact until it
// ends, is replaced or is taken back.
import { hasShape, isIso, isObject, isOneOf, isText, read } from '../saved.js';

/** The only things the Kin is told: the owner's decision. */
export const KEYS = { SLEEP: 'clotheskin.sleep', DREAM: 'clotheskin.dream' };

const TEXT_MAX = 1000;
const HOURS_MAX = 168;

const everyValue = (check) => (v) => isObject(v) && Object.values(v).every(check);
const isNote = hasShape({ text: isText, until: isIso, sure: isOneOf([true, false]) });

/**
 * scene.json as text (null: no file yet). Throws DamagedFile. `told` holds, for each Kin and key, what Kindroid may
 * have in place: { text, until, sure }. `sure` is false while the outcome of the last call is not known.
 */
export function readScene(text) {
  return read(text, { v: 1, told: {} }, hasShape({ v: isOneOf([1]), told: everyValue(everyValue(isNote)) }));
}

function checkNote(key, { text, hours }) {
  const isLine = isText(text) && text.trim() !== '' && !/[\p{Cc}\u2028\u2029]/u.test(text) && text.length <= TEXT_MAX;
  if (!Object.values(KEYS).includes(key) || !isLine || !(typeof hours === 'number' && hours > 0 && hours <= HOURS_MAX)) {
    throw new TypeError(`the note for ${key} is outside the limits`);
  }
}

/**
 * What to do now for one Kin, takebacks first.
 * @param {Record<string, { text: string, hours: number }>} wanted by key
 * @param {Record<string, { text: string, until: string, sure: boolean }>} told by key
 * @param {Date} now
 */
export function planNotes(wanted, told, now) {
  const hasEnded = (note) => note.until <= now.toISOString();
  const over = Object.keys(told).filter((key) => !wanted[key]).map((key) => ({ do: hasEnded(told[key]) ? 'forget' : 'takeBack', key }));
  const tells = Object.entries(wanted).filter(([key, note]) => {
    checkNote(key, note);
    const last = told[key];
    return !(last && last.sure && last.text === note.text && !hasEnded(last));
  }).map(([key, { text, hours }]) => ({ do: 'tell', key, text, hours }));
  return [...over, ...tells];
}
