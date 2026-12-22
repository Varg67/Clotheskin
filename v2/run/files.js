// The files of the app. Reading or writing the same again is harmless, so a failure is tried once more.
import { DamagedFile } from '../src/core/saved.js';
import { twice } from './twice.js';

// The latest start of a second try, counted from the start of the process. A call takes at most 8 s (kin.js), and
// main.js ends a run that is still going at 100 s: a read leaves room for a save after it.
const LAST_READ_MS = 83000;
const LAST_SAVE_MS = 91000;

export const read = (io, path, until = LAST_READ_MS) => twice(() => io.kin.read(path), io, { until, when: () => true });
export const write = (io, path, text, until = LAST_SAVE_MS) => twice(() => io.kin.write(path, text), io, { until });

/** The contents of a file, or null when it is damaged. */
export function openFile(readFile, text) {
  try {
    return readFile(text);
  } catch (error) {
    if (error instanceof DamagedFile) return null;
    throw error;
  }
}
