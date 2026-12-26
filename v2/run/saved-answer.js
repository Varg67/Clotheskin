// A question about something the app saves of each Kin, like its place or its outfit: made with what is saved, and what the
// reply does to it. What differs between them is in `about`.
import { closedPrompt, readCheck } from '../src/core/communication/ask.js';
import { directed } from '../src/core/communication/directive.js';
import { savedByKin } from './saved-by-kin.js';

/**
 * @param {{ path: string, damagedPath: string, key: string, read: (text: string|null) => object,
 *   question: (last: object|null) => object, after: (last: object|null, said: object, at: string) => object|null,
 *   howItWent?: (reply: string|null, fields: object) => string }} about
 *   the file (saved-by-kin.js), the question, and what an answer does. `howItWent`: only for a file that holds `lastQuestion`
 *   too, by Kin: what is noted there of the question
 * @param {{ kinId: string, tz: string|null, fileText: () => string|null|undefined, readAgain?: () => Promise<string|null> }} what
 */
export function savedAnswer(about, { tz, ...what }, io) {
  const { key, question, after, howItWent } = about;
  const file = savedByKin(about, what, io);
  let fields = {}; // of the question that was made
  const said = (reply) => readCheck(reply ?? '', fields);

  return {
    /**
     * The question for the Kin. Without the file it goes without what is saved.
     * @param {{ name?: string }} kin
     */
    question({ name }) {
      const closed = directed(question(file.last()), { name, tz, now: io.now() });
      fields = closed.fields;
      return closedPrompt(closed);
    },
    /** What a reply says, by field. */
    said,
    /** Saves what the reply says; null when none came. It never throws. */
    keep(reply) {
      const at = io.now().toISOString();
      return file.keep((last) => ({
        [key]: after(last, said(reply), at),
        ...(howItWent && { lastQuestion: howItWent(reply, fields) }),
      }));
    },
  };
}
