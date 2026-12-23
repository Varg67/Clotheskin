// The test with the Kin: one question outside the chat, to see whether the way works and how long it takes. It reads and
// writes no file, so the clock never knows of it. The panel gets the result as the summary of the action.
import { PROBLEM } from '../src/core/clock/failures.js';
import { closedPrompt } from '../src/core/communication/ask.js';
import { TEST_QUESTION } from '../src/core/connection/question.js';
import { ask } from './ask-kin.js';
import { TEST, WATCHDOG_TEST_MS } from './limits.js';

/** A test that found a problem did its work, so the run itself is ok. Never what the Kin wrote. */
const ending = ({ result, ms, ready }) => ({ ok: true, message: JSON.stringify({ result, ms, ready }) });

/** What the watchdog says of a test that hangs. */
export const HANGING_TEST = ending({ result: PROBLEM.SLOW, ms: WATCHDOG_TEST_MS, ready: false });

/** Tests the way to one Kin and returns how `kin end` should tell it. */
export async function testKin(kinId, io) {
  const { fields } = TEST_QUESTION;
  const answer = await ask({ kinId, question: closedPrompt(TEST_QUESTION), fields, noChat: true, limits: TEST }, io);
  return ending({ result: answer.result, ms: answer.ms, ready: Boolean(answer.fields?.ready) });
}
