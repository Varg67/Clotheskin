// A question about something the app saves of each Kin, like its place or its outfit: made with what is saved, and what the
// reply does to it. What differs between them is in `about`.
import { closedPrompt, readAnswer } from '../src/core/communication/ask.js';
import { directed } from '../src/core/communication/directive.js';
import { openFile, write } from './files.js';
import { LAST_SAVE_MS } from './limits.js';

async function save(path, text, io) {
  if (io.elapsed() > LAST_SAVE_MS) throw new Error('no time');
  await write(io, path, text);
}

const notRead = () => Promise.reject(new Error('the file was not read'));

/**
 * @param {{ path: string, damagedPath: string, key: string, read: (text: string|null) => object,
 *   question: (last: object|null) => object, after: (last: object|null, said: object, at: string) => object|null }} about
 *   the file, the name in it that holds what is saved by Kin, how it is read, the question, and what an answer does
 * @param {{ kinId: string, tz: string|null, fileText: () => string|null|undefined, readAgain?: () => Promise<string|null> }} what
 *   `fileText`: the file at the moment of the question; null when there is none yet, undefined when it could not be read.
 *   `readAgain`: reads it for the answer then; needed only where the question does not wait for the file
 */
export function savedAnswer({ path, damagedPath, key, read, question, after }, { kinId, tz, fileText, readAgain = notRead }, io) {
  let asked = null; // what the question was made with: a file that arrives later was not in it

  const opened = (text) => {
    const saved = openFile(read, text);
    return { text, saved, last: saved?.[key][kinId] ?? null };
  };

  return {
    /**
     * The question for the Kin. Without the file it goes without what is saved.
     * @param {{ name?: string }} kin
     */
    question({ name }) {
      const text = fileText();
      const file = text === undefined ? null : opened(text);
      const closed = directed(question(file?.last ?? null), { name, tz, now: io.now() });
      asked = { file, fields: closed.fields };
      return closedPrompt(closed);
    },
    /** Saves what the reply says. It never throws. A file that cannot be read is not overwritten, a damaged one is copied. */
    async keep(reply) {
      const at = io.now().toISOString();
      try {
        const { text, saved, last } = asked.file ?? opened(await readAgain());
        const now = after(last, readAnswer(reply, asked.fields), at);
        const before = saved ?? read(null);
        const changed = JSON.stringify(now ? { ...before, [key]: { ...before[key], [kinId]: now } } : before);
        if (changed === (text ?? JSON.stringify(before))) return;
        if (!saved) await save(damagedPath, text, io);
        await save(path, changed, io);
      } catch {
        io.log(`${path} was not saved`);
      }
    },
  };
}
