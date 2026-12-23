// The traffic light: how the connection is. It shows, and decides nothing about sending.
import { LIGHT, NEEDS_PERSON, REASON, SLOW_READ_MS, SLOW_REPLY_MS } from './config.js';

const { GREEN, YELLOW, RED, NONE } = LIGHT;
const show = (light, reason) => ({ light, reason });

/** One reading by the panel, or its connection test. `ms` is the time it took. */
export function lightOfRead({ ok, ms }) {
  if (!ok) return show(RED, REASON.PANEL_LOST);
  return ms > SLOW_READ_MS ? show(YELLOW, REASON.SLOW_READ) : show(GREEN, REASON.GOOD);
}

const lightOfReply = (ms) => (ms > SLOW_REPLY_MS ? show(YELLOW, REASON.SLOW_REPLY) : show(GREEN, REASON.GOOD));

/** The result of the test with the Kin: the summary of run/test-kin.js. */
export function lightOfTest({ result, ms, ready }) {
  if (result !== 'ok') return show(NEEDS_PERSON.includes(result) ? RED : YELLOW, result);
  return ready ? lightOfReply(ms) : show(YELLOW, REASON.NOT_READY);
}

/** Both ways work: the slow one tells. */
const worse = (reading, sending) => (reading.light === YELLOW ? reading : sending);

/**
 * The app's way to the Kin, while it sends and is not locked.
 * @param {{ isDamaged?: boolean, isStartMissing?: boolean, lastSend: { ok: boolean, ms: number, problem: string|null }|null }} facts
 */
function lightOfApp({ isDamaged, isStartMissing, lastSend }) {
  if (isDamaged) return show(YELLOW, REASON.DAMAGED);
  if (isStartMissing) return show(YELLOW, REASON.NO_START);
  if (!lastSend) return show(NONE, REASON.NO_SEND);
  return lastSend.ok ? lightOfReply(lastSend.ms) : show(YELLOW, lastSend.problem);
}

/**
 * The light for what the panel knows, as { light, reason }: the reason is one of REASON or a problem of the clock.
 * @param {{ panel: { ok: boolean, ms: number }|null, saveFailed?: boolean, isRunning: boolean, isAttached: boolean|null,
 *   isLocked?: boolean, isDamaged?: boolean, isStartMissing?: boolean,
 *   lastSend: { ok: boolean, ms: number, problem: string|null }|null }} facts
 *   `panel` is its last reading, `saveFailed` tells that no save worked since one failed, `isAttached` is null until the
 *   list of Kins came, `isLocked` is what the clock says of its safety lock in the running count, `isDamaged` is about the
 *   record of the clock, and `lastSend` is null when nothing was sent since Play
 */
export function lightOf({ panel, saveFailed, isRunning, isAttached, isLocked, ...app }) {
  if (!panel) return show(NONE, REASON.UNKNOWN);
  const reading = lightOfRead(panel);
  if (reading.light === RED) return reading;
  if (isRunning && isLocked) return show(RED, REASON.LOCKED);
  if (isAttached === false) return show(RED, REASON.NOT_ATTACHED);
  if (saveFailed) return show(YELLOW, REASON.NOT_SAVED);
  if (!isRunning) return show(NONE, REASON.OFF);
  const sending = lightOfApp(app);
  return sending.light === GREEN ? worse(reading, sending) : sending;
}
