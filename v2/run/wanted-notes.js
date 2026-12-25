// What a module wants the Kin to know in this start. It is asked once, and its mistakes end here.
import { KEYS } from '../src/core/communication/config.js';
import { isGoodNote } from '../src/core/communication/notes.js';

/** `notes` by key; and the keys of which it is `unknown` whether they are wanted: what was told under them stays until it ends. */
export const NOTHING_WANTED = { notes: {}, unknown: [] };

/** The notes by key, or an error when it is anything else: a list, a text, or a promise, that comes too late. */
function notesOf(found) {
  if (found instanceof Promise) found.catch(() => {}); // nobody waits for it, and a refusal would end the run
  if (![Object.prototype, null].includes(Object.getPrototypeOf(found))) throw new TypeError('these are no notes by key');
  return Object.entries(found);
}

/** Asks the module. It never throws: when the module fails, everything is unknown, and a bad note stops no other. */
export function readWanted(wantedNotes, log) {
  let entries;
  try { entries = notesOf(wantedNotes()); } catch {
    log('refused: the notes could not be made');
    return { notes: {}, unknown: Object.values(KEYS) };
  }
  const unknown = entries.filter((entry) => !isGoodNote(entry)).map(([key]) => key);
  for (const key of unknown) log(`refused a note outside the limits: ${key}`);
  return { notes: Object.fromEntries(entries.filter(isGoodNote)), unknown };
}
