// After a send in which the Kin said that it sleeps: at what time it wakes up. What that does is decided in src/core/sleep/.
import { readAnswer } from '../src/core/communication/ask.js';
import { wakeQuestion } from '../src/core/sleep/question.js';
import { replyTo } from './follow-up.js';

/** Asks once, when there is time, and saves the answer. It never throws: a question without a reply waits for the next send. */
export async function checkWakeTime({ kinId, tz, sleep }, io) {
  const question = /** @type {{ fields: Record<string, 'text'> }} */ (wakeQuestion());
  const reply = await replyTo(question, { kinId, tz }, io);
  if (reply !== null) await sleep.keepWakeTime(readAnswer(reply, question.fields).wake_at);
}
