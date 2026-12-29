// After a send in which the Kin said that it is awake again: what it dreamed. When that is asked and what a reply saves is
// decided in src/core/dream/.
import { isReadable, readCheck } from '../src/core/communication/ask.js';
import { dreamOf } from '../src/core/dream/dream.js';
import { dreamQuestion } from '../src/core/dream/question.js';
import { replyTo } from './follow-up.js';

/** Asks once, when there is time, and saves the answer. It never throws: without a reply that can be read, the next send asks again. */
export async function checkDream({ kinId, tz, sleep }, io) {
  const question = /** @type {{ fields: Record<string, string[]|'text'> }} */ (dreamQuestion(sleep.last(), tz));
  const reply = await replyTo(question, { kinId, tz }, io);
  if (reply === null || !isReadable(reply, question.fields)) return;
  const { dreamed, dream } = readCheck(reply, question.fields);
  await sleep.keepDream(dreamOf({ dreamed, dream }));
}
