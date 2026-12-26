// Asks the Kin one question. How a question is written and an answer is read is in src/core/communication/ask.js.
import { classify } from '../src/core/clock/failures.js';
import { RESULT } from '../src/core/clock/records.js';
import { readAnswer } from '../src/core/communication/ask.js';
import { STATUS } from '../src/core/kindroid.js';
import { ASK, ASK_AGAIN_MS, LAST_ASK_MS, QUICK_FAILURE_MS } from './limits.js';
import { isBrief, twice } from './twice.js';

const failureOf = (fields) => Object.assign(new Error('the send failed'), fields);

/** Whether there is time for a question after the clock's own. */
export const hasTimeToAsk = (io) => io.elapsed() <= LAST_ASK_MS;

/** A question is asked again only after a quick failure of the connection or the server. */
const askTwice = (attempt, io, limits) => twice(attempt, io, {
  until: limits.UNTIL_MS - limits.MIN_MS,
  waitMs: ASK_AGAIN_MS,
  when: (failure, tookMs) => isBrief(failure) && failure.status !== STATUS.TOO_MANY && tookMs < QUICK_FAILURE_MS,
});

/**
 * Asks the Kin. Returns { result, ms, text }; `ms` is the time of the last call made. With the `fields` of a closed
 * question it returns them too; a reply that is not the JSON is no failure, only all of them unknown.
 * @param {{ kinId: string|null, question: string|((kin: { id: string, name?: string }) => string),
 *   fields?: Record<string, string[]|'text'>, noChat?: boolean, once?: boolean, ready?: () => Promise<void>, limits?: typeof ASK }} what
 *   `question`: the text, or what makes it once the Kin is known. `noChat`: the Kin answers without the recent chat. `once`: no second try.
 *   `ready`: what the question waits for once the Kin is known
 */
export async function ask({ kinId, question, fields, noChat = false, once = false, ready = async () => {}, limits = ASK }, io) {
  const attempts = once ? (attempt) => attempt() : (attempt) => askTwice(attempt, io, limits);
  let startedAt = io.elapsed();
  const took = () => Math.round(io.elapsed() - startedAt);
  try {
    const kins = await attempts(() => { startedAt = io.elapsed(); return io.kin.kins(); });
    const kin = kins.find(({ id }) => id === kinId);
    if (!kin) throw failureOf({ noKin: true });
    await ready();
    const prompt = typeof question === 'function' ? question(kin) : question;
    const text = await attempts(() => {
      startedAt = io.elapsed();
      const timeoutMs = Math.min(limits.MAX_MS, limits.UNTIL_MS - startedAt);
      if (timeoutMs < limits.MIN_MS) throw failureOf({ timedOut: true });
      return io.kin.ask(kinId, prompt, timeoutMs, { noChat });
    });
    if (!text) throw failureOf({ empty: true });
    return { result: RESULT.OK, ms: took(), text, ...(fields && { fields: readAnswer(text, fields) }) };
  } catch (/** @type {any} */ failure) {
    return { result: classify(failure), ms: took(), text: null, ...(fields && { fields: null }) };
  }
}
