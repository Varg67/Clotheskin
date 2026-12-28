// What the Kin should know in this start, as the modules want it. They are asked once, and their mistakes end here.
import { KEYS } from '../src/core/communication/config.js';
import { isGoodNote } from '../src/core/communication/notes.js';
import { dreamNote } from '../src/core/dream/question.js';
import { sleepNote } from '../src/core/sleep/question.js';
import { sleepNow } from '../src/core/sleep/sleep.js';

/** `notes` by key; and the keys of which it is `unknown` whether they are wanted: what was told under them stays until it ends. */
export const NOTHING_WANTED = { notes: {}, unknown: [] };

/** The notes by key, or an error when it is anything else: a list, a text, or a promise, that comes too late. */
function notesOf(found) {
  if (found instanceof Promise) found.catch(() => {}); // nobody waits for it, and a refusal would end the run
  if (![Object.prototype, null].includes(Object.getPrototypeOf(found))) throw new TypeError('these are no notes by key');
  return Object.entries(found);
}

/** What `make` gives, or a note that is none when it fails: readWanted refuses that one, and it stops no other. */
function madeApart(make) {
  try { return make(); } catch { return {}; }
}

/**
 * All that the chosen Kin should know now: that it slept, once it woke up, and what it dreamed. It throws when nobody knows.
 * @param {{ kinId: string, now: Date, tz: string|null, sleepOf: (kinId: string) => object|null }} known
 *   `sleepOf`: what is saved of a Kin's sleep. It throws when that cannot be known
 */
export function wantedNotes({ kinId, now, tz, sleepOf }) {
  const sleep = sleepNow(sleepOf(kinId), now);
  const notes = { [KEYS.SLEEP]: madeApart(() => sleepNote(sleep, { now, tz })), [KEYS.DREAM]: madeApart(() => dreamNote(sleep, now)) };
  return Object.fromEntries(Object.entries(notes).filter(([, note]) => note !== null));
}

/** Asks for the notes. It never throws: when that fails, everything is unknown, and a bad note stops no other. */
export function readWanted(give, log) {
  let entries;
  try { entries = notesOf(give()); } catch {
    log('refused: the notes could not be made');
    return { notes: {}, unknown: Object.values(KEYS) };
  }
  const unknown = entries.filter((entry) => !isGoodNote(entry)).map(([key]) => key);
  for (const key of unknown) log(`refused a note outside the limits: ${key}`);
  return { notes: Object.fromEntries(entries.filter(isGoodNote)), unknown };
}
