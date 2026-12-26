// The files of the app. Reading or writing the same again is harmless, so a failure is tried once more.
import { DamagedFile } from '../src/core/saved.js';
import { LAST_READ_MS, LAST_SAVE_MS } from './limits.js';
import { twice } from './twice.js';

// `until`: the latest start of a second try.
export const read = (io, path, until = LAST_READ_MS) => twice(() => io.kin.read(path), io, { until, when: () => true });
export const write = (io, path, text, until = LAST_SAVE_MS) => twice(() => io.kin.write(path, text), io, { until });

/**
 * Begins to read a file beside what the app does before its question. `fileText()` is undefined until it came. When that fails
 * (`failed` is called) or takes too long, `readAgain()` reads it for the answer.
 */
export function readEarly(io, path, failed = () => {}) {
  let text;
  let isOver = false;
  const reading = io.kin.read(path).then((found) => { text = found; }, failed).finally(() => { isOver = true; });
  return {
    /** Waits until the first reading is over, whatever came of it, but not longer than this. */
    async ready(maxMs) { if (!isOver) await Promise.race([reading, io.wait(maxMs)]); },
    fileText: () => text,
    async readAgain() {
      if (io.elapsed() > LAST_READ_MS) throw new Error('no time');
      return read(io, path);
    },
  };
}

/** The contents of a file, or null when it is damaged. */
export function openFile(readFile, text) {
  try {
    return readFile(text);
  } catch (error) {
    if (error instanceof DamagedFile) return null;
    throw error;
  }
}
