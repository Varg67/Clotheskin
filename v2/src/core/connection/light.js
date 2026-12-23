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

/** Both ways work: the slow one tells. */
const worse = (reading, sending) => (reading.light === YELLOW ? reading : sending);

/**
 * The app's way to the Kin, while it sends.
 * @param {{ isDamaged?: boolean, isStartMissing?: boolean, lastSend: { ok: boolean, ms: number, problem: string|null }|null,
 *   failures: number }} facts
 */
function lightOfApp({ isDamaged, isStartMissing, lastSend, failures }) {
  if (isDamaged) return show(YELLOW, REASON.DAMAGED);
  if (isStartMissing) return show(YELLOW, REASON.NO_START);
  if (!lastSend) return show(NONE, REASON.NO_SEND);
  return lastSend.ok ? lightOfReply(lastSend.ms) : lightOfProblem(lastSend.problem, failures);
}

/**
 * The light for what the panel knows, as { light, reason }: the reason is one of REASON or a problem of the clock.
 * @param {{ panel: { ok: boolean, ms: number }|null, saveFailed?: boolean, isRunning: boolean, isAttached: boolean|null,
 *   isDamaged?: boolean, isStartMissing?: boolean,
 *   lastSend: { ok: boolean, ms: number, problem: string|null }|null, failures: number }} facts
 *   `panel` is its last reading, `saveFailed` tells that no save worked since one failed, `isAttached` is null until the
 *   list of Kins came, `isDamaged` is about the record of the clock, and `lastSend` is null when nothing was sent since
 *   Play
 */
export function lightOf({ panel, saveFailed, isRunning, isAttached, ...app }) {
  if (!panel) return show(NONE, REASON.UNKNOWN);
  const reading = lightOfRead(panel);
  if (reading.light === RED) return reading;
  if (isAttached === false) return show(RED, REASON.NOT_ATTACHED);
  const sending = isRunning ? lightOfApp(app) : show(NONE, REASON.OFF);
  if (saveFailed && sending.light !== RED) return show(YELLOW, REASON.NOT_SAVED);
  return sending.light === GREEN ? worse(reading, sending) : sending;
}
