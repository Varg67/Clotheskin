// After a send in which the Kin said that it sleeps: at what time it wakes up. What that does is decided in src/core/sleep/.
import { PROBLEM } from '../src/core/clock/failures.js';
import { RESULT } from '../src/core/clock/records.js';
import { closedPrompt } from '../src/core/communication/ask.js';
import { directed } from '../src/core/communication/directive.js';
import { wakeQuestion } from '../src/core/sleep/question.js';
import { ask } from './ask-kin.js';
import { hasChangedMind } from './changed-mind.js';

/** Asks once, when there is time, and saves the answer. It never throws: a question without a reply waits for the next send. */
export async function checkWakeTime({ kinId, tz, sleep }, io) {
  const wake = /** @type {{ lines: string[], fields: Record<string, 'text'> }} */ (wakeQuestion());
  const question = (/** @type {{ name?: string }} */ { name }) => closedPrompt(directed(wake, { name, tz, now: io.now() }));
  const { result, fields } = await ask({ kinId, question, fields: wake.fields, once: true }, io);
  const hasReply = result === RESULT.OK || result === PROBLEM.EMPTY; // an empty reply did get through
  if (hasReply && !await hasChangedMind(kinId, io)) await sleep.keepWakeTime(fields?.wake_at ?? null);
}
