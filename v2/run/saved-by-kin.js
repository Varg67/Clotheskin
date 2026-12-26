// A file that holds something of each Kin, by its id, in one send: what it holds at the question, and what an answer changes.
import { openFile, write } from './files.js';
import { LAST_SAVE_MS } from './limits.js';

async function save(path, text, io) {
  if (io.elapsed() > LAST_SAVE_MS) throw new Error('no time');
  await write(io, path, text);
}

/**
 * @param {{ path: string, damagedPath: string, key: string, read: (text: string|null) => object }} about
 *   the file, the name in it under which something is saved by Kin, and how it is read
 * @param {{ kinId: string, fileText: () => string|null|undefined, readAgain?: () => Promise<string|null> }} what
 *   `fileText`: the file at the moment of the question; null when there is none yet, undefined when it could not be read.
 *   `readAgain`: reads it for the answer then; needed only where the question does not wait for the file
 */
export function savedByKin({ path, damagedPath, key, read }, { kinId, fileText, readAgain }, io) {
  let file = null; // as the question knew it: a text that arrives later was not in it
  const opened = (text) => {
    const saved = openFile(read, text);
    return { text, saved, last: saved?.[key][kinId] ?? null };
  };

  return {
    /** What is saved of the Kin, for the question: null also without the file. */
    last() {
      const text = fileText();
      file = text === undefined ? null : opened(text);
      return file?.last ?? null;
    },
    /**
     * Saves what `change` makes of it: by its name in the file, what the Kin has there now; null leaves it as it was. Returns
     * whether the file holds that now, and never throws. A file that cannot be read is not overwritten, a damaged one is copied.
     * @param {(last: object|null) => Record<string, unknown>} change
     */
    async keep(change) {
      try {
        file ??= opened(await (/** @type {() => Promise<string|null>} */ (readAgain))());
        const { text, saved, last } = file;
        const before = saved ?? read(null);
        const news = Object.entries(change(last)).filter(([, value]) => value !== null);
        const changed = JSON.stringify(news.reduce((all, [name, value]) => ({ ...all, [name]: { ...all[name], [kinId]: value } }), before));
        if (changed !== (text ?? JSON.stringify(before))) {
          if (!saved) await save(damagedPath, text, io);
          await save(path, changed, io);
          file = opened(changed);
        }
        return true;
      } catch {
        io.log(`${path} was not saved`);
        return false;
      }
    },
  };
}
