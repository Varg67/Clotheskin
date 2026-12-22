// The files of the app. Reading or writing the same again is harmless, so a failure is tried once more.
import { DamagedFile } from '../src/core/saved.js';
import { LAST_READ_MS, LAST_SAVE_MS } from './limits.js';
import { twice } from './twice.js';

// `until`: the latest start of a second try.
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
