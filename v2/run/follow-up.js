// A question about the sleep that follows a send: asked once, and what became of it.
import { PROBLEM } from '../src/core/clock/failures.js';
import { RESULT } from '../src/core/clock/records.js';
import { closedPrompt } from '../src/core/communication/ask.js';
import { directed } from '../src/core/communication/directive.js';
import { ask } from './ask-kin.js';
import { hasChangedMind } from './changed-mind.js';

/**
 * The reply of the Kin, or null: none came, there was no time to ask, or the person chose something else meanwhile. An empty
 * reply is one too, for it did get through. It never throws.
 * @param {any} question for the directive, as a module makes it
 * @param {{ kinId: string, tz: string|null }} answered the Kin that replied to the send
 */
export async function replyTo(question, { kinId, tz }, io) {
  const prompt = (/** @type {{ name?: string }} */ { name }) => closedPrompt(directed(question, { name, tz, now: io.now() }));
  const { result, text } = await ask({ kinId, question: prompt, once: true }, io);
  const hasReply = result === RESULT.OK || result === PROBLEM.EMPTY;
  return hasReply && !await hasChangedMind(kinId, io) ? text ?? '' : null;
}
