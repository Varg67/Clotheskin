// The rules of the traffic light and of the safety lock, written a second time from docs/modules/connection.md and
// clock.md. Like model.mjs it imports nothing of the app. The names of the reasons are in part the document's ("problem")
// and in part the app's; what the person reads for each is what counts.
export const SLOW_READ = 2000; // up to and with this it is quick, ms
export const SLOW_REPLY = 30000;
const LOCKS_AFTER = 3; // failures in a row
export const LOCKS_AT_ONCE = ['denied', 'no_kin'];

export const LOCK = 'Safety pause';
/** What the light is called for a reason, where it has a name of its own. A lock may name the Kin that is not attached. */
export const TITLES = {
  good: ['Connection good'],
  panel_lost: ['This panel is offline'],
  slow_read: ['This panel is slow'],
  slow_reply: ['The Kin is slow'],
  not_saved: ['A choice was not saved'],
  damaged: ['The record is damaged'],
  no_start: ['No sign of a start'],
  not_attached: ['Kin not attached', LOCK],
  locked: [LOCK],
};

/** Every yellow thing that is so. Which one is named when there are several is not said. */
const yellowOf = ({ panel, saveFailed, isDamaged, isStartMissing, lastSend }) => [
  [saveFailed, 'not_saved'],
  [isDamaged, 'damaged'],
  [isStartMissing, 'no_start'],
  [lastSend && !lastSend.ok, lastSend?.problem],
  [lastSend?.ok && lastSend.ms > SLOW_REPLY, 'slow_reply'],
  [panel.ms > SLOW_READ, 'slow_read'],
].filter(([isSo]) => isSo).map(([, reason]) => reason);

/** What the document says: [light, the reasons that are right], or null where it leaves it open. */
export function rightLight(facts) {
  const { panel, isRunning, isAttached, saveFailed, isLocked, lastSend } = facts;
  if (!panel) return ['none', ['unknown']];
  if (!panel.ok) return ['red', ['panel_lost']];
  if (isAttached === false) return ['red', ['not_attached']];
  // Paused or stopped there is no light, whatever the record says. A save that failed is not in the record.
  if (!isRunning) return saveFailed ? ['yellow', ['not_saved']] : ['none', ['off']];
  if (isLocked) return ['red', ['locked']];
  const yellow = yellowOf(facts);
  if (yellow.length === 0) return lastSend ? ['green', ['good']] : ['none', ['no_send']];
  const isEither = !lastSend && String(yellow) === 'slow_read'; // a slow read, or nothing sent yet
  return isEither ? null : ['yellow', yellow];
}

const hasReplied = ({ result }) => ['ok', 'discarded'].includes(result);
const isMissed = ({ result }) => result === 'missed'; // never went out, so it neither failed nor worked

/** The sends of the running count in the log, newest first. */
export const countedSends = ({ since }, { log }) => log.filter((entry) => !isMissed(entry) && (since === null || entry.slot >= since));

/** Whether the record of a clock holds the safety lock, for the count that is running. */
export function isLockedBy(settings, state) {
  const sends = countedSends(settings, state);
  const reply = sends.findIndex(hasReplied);
  const failed = reply < 0 ? sends : sends.slice(0, reply);
  return failed.length > 0 && (state.failures >= LOCKS_AFTER || failed.some(({ result }) => LOCKS_AT_ONCE.includes(result)));
}
