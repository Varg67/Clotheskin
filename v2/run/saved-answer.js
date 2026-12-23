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

/**
 * @param {{ path: string, damagedPath: string, key: string, read: (text: string|null) => object,
 *   question: (last: object|null) => object, after: (last: object|null, said: object, at: string) => object|null }} about
 *   the file, the name in it that holds what is saved by Kin, how it is read, the question, and what an answer does
 * @param {{ kinId: string, tz: string|null, fileText: () => string|null|undefined }} what
 *   `fileText`: the file at the moment of the question; null when there is none yet, undefined when it could not be read
 */
export function savedAnswer({ path, damagedPath, key, read, question, after }, { kinId, tz, fileText }, io) {
  let asked = null; // what the question was made with: a file that arrives later was not in it

  return {
    /**
     * The question for the Kin. Without the file it goes without what is saved.
     * @param {{ name?: string }} kin
     */
    question({ name }) {
      const text = fileText();
      const saved = text === undefined ? null : openFile(read, text);
      const last = saved?.[key][kinId] ?? null;
      const closed = directed(question(last), { name, tz, now: io.now() });
      asked = { text, saved, last, fields: closed.fields };
      return closedPrompt(closed);
    },
    /** Saves what the reply says. It never throws. A file that was not read is not overwritten, a damaged one is copied. */
    async keep(reply) {
      const { text, saved, last, fields } = asked;
      if (text === undefined) return;
      const now = after(last, readAnswer(reply, fields), io.now().toISOString());
      const before = saved ?? read(null);
      const changed = JSON.stringify(now ? { ...before, [key]: { ...before[key], [kinId]: now } } : before);
      if (changed === (text ?? JSON.stringify(before))) return;
      try {
        if (!saved) await save(damagedPath, text, io);
        await save(path, changed, io);
      } catch {
        io.log(`${path} was not saved`);
      }
    },
  };
}
