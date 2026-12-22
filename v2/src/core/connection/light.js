// The traffic light: how the connection is. It shows, and decides nothing about sending.
import { LIGHT, NEEDS_PERSON, REASON, RED_AFTER, SLOW_READ_MS, SLOW_REPLY_MS } from './config.js';

const { GREEN, YELLOW, RED, NONE } = LIGHT;
const show = (light, reason) => ({ light, reason });

/** One reading by the panel, or its connection test. `ms` is the time it took. */
export function lightOfRead({ ok, ms }) {
  if (!ok) return show(RED, REASON.PANEL_LOST);
  return ms > SLOW_READ_MS ? show(YELLOW, REASON.SLOW_READ) : show(GREEN, REASON.GOOD);
}

const lightOfProblem = (problem, failures) => show(NEEDS_PERSON.includes(problem) || failures >= RED_AFTER ? RED : YELLOW, problem);
const lightOfReply = (ms) => (ms > SLOW_REPLY_MS ? show(YELLOW, REASON.SLOW_REPLY) : show(GREEN, REASON.GOOD));

/** The result of the test with the Kin: the summary of run/test-kin.js. */
export function lightOfTest({ result, ms, ready }) {
  if (result !== 'ok') return lightOfProblem(result, 1);
  return ready ? lightOfReply(ms) : show(YELLOW, REASON.NOT_READY);
}

/**
 * The light for what the panel knows, as { light, reason }: the reason is one of REASON or a problem of the clock.
 * @param {{ panel: { ok: boolean, ms: number }|null, isRunning: boolean, isAttached: boolean|null,
 *   lastSend: { ok: boolean, ms: number, problem: string|null }|null, failures: number }} facts
 *   `panel` is its last reading, `isAttached` is null until the list of Kins came, and `lastSend` is null when nothing
 *   was sent since Play
 */
export function lightOf({ panel, isRunning, isAttached, lastSend, failures }) {
  if (!panel) return show(NONE, REASON.UNKNOWN);
  const reading = lightOfRead(panel);
  if (reading.light === RED) return reading;
  if (isAttached === false) return show(RED, REASON.NOT_ATTACHED);
  if (!isRunning) return show(NONE, REASON.OFF);
  if (!lastSend) return show(NONE, REASON.NO_SEND);
  if (!lastSend.ok) return lightOfProblem(lastSend.problem, failures);
  return reading.light === YELLOW ? reading : lightOfReply(lastSend.ms);
}
