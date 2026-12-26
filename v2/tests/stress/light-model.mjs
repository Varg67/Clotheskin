// The rules of the traffic light, written a second time from docs/modules/connection.md. The rule of the safety lock is in
// model.mjs, and like that file this one imports nothing of the app. The names of the reasons are in part the document's ("problem")
// and in part the app's; what the person reads for each is what counts.
export const SLOW_READ = 2000; // up to and with this it is quick, ms
export const SLOW_REPLY = 30000;

export const LOCK = 'Safety pause';
/** After each sentence of the lock, unless the chosen Kin is known to be gone: then Play cannot begin. */
export const SOONER = 'To try sooner, press Play.';
/** For a chosen Kin that is not on the whole list while others are, or not in the group while the record knows that it is gone. */
export const GONE = 'The chosen Kin was detached or deleted. Choose another, or attach it again in the app\'s settings.';
/** When the panel was opened from a group chat without the chosen Kin, and what follows while all is well. */
export const GROUP = 'This panel was opened from a group chat and only sees the Kins of that group that use this app. The chosen Kin is not one of them.';
export const GOES_ON = ' The sends go on as usual.';
/** When the list of Kins never came. */
export const NO_LIST = 'Kindroid did not give the list of Kins. The panel asks again every minute.';
/** The next send when its start did not come. */
export const NEXT_START = 'at the next start';
/** While the readings fail and the planned time is long past: the title, the next send, and the sentence with the last good reading. */
export const NO_ANSWER = 'No answer';
export const NOT_KNOWN = 'not known';
export const [UNREAD, NOT_NEEDED] = ['The panel could not read anything since', 'The app does not need this panel.'];
/** What the status, its sentence and the next send say while the readings fail and the planned time is more than 5 minutes past. */
export function isRightBlind({ title, sentence, next, countdown }, { isLocked, readAt }) {
  const since = sentence.match(new RegExp(`${UNREAD} (?:yesterday )?(\\d\\d:\\d\\d)\\. ${NOT_NEEDED}$`))?.[1];
  const isAlone = sentence.startsWith(UNREAD);
  return next === NOT_KNOWN && countdown === '' && readAt.includes(since) && (isLocked ? title === LOCK && !isAlone : title === NO_ANSWER && isAlone);
}
/** A group without any Kin of the app, while none was ever chosen. */
export const [EMPTY_GROUP, EMPTY_LIST] = [
  'Nothing is sent. No Kin of this group uses this app. Open the app from Apps to choose one.', 'None in this group'];
export const NO_ACCESS = 'Kindroid did not let the app ask. Check what the app is allowed to do, in the app\'s settings in Kindroid.';
/** What the light is called for a reason, where it has a name of its own. */
export const TITLES = {
  good: ['Connection good'],
  panel_lost: ['This panel is offline'],
  slow_read: ['This panel is slow'],
  slow_reply: ['The Kin is slow'],
  not_saved: ['A choice was not saved'],
  damaged: ['The record is damaged'],
  no_start: ['No sign of a start'],
  not_attached: ['Kin not attached'],
  locked: [LOCK],
};

/** Every yellow thing that is so, the one that is named first. */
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
  if (isRunning && isLocked) return ['red', ['locked']];
  if (isAttached === false) return ['red', ['not_attached']];
  // Paused or stopped there is no light, whatever the record says. A save that failed is not in the record.
  if (!isRunning) return saveFailed ? ['yellow', ['not_saved']] : ['none', ['off']];
  const yellow = yellowOf(facts);
  if (yellow.length === 0) return lastSend ? ['green', ['good']] : ['none', ['no_send']];
  const isEither = !lastSend && String(yellow) === 'slow_read'; // a slow read, or nothing sent yet
  return isEither ? null : ['yellow', yellow.slice(0, 1)];
}

const isMissed = ({ result }) => result === 'missed'; // never went out, so it neither failed nor worked
const isReply = ({ result }) => ['ok', 'discarded'].includes(result);

/**
 * Whether the sends go on as usual: the app runs, nothing failed, no lock holds, it does not rest, and the newest
 * send in the log got a reply. */
export function isUsual({ isRunning, isLocked, isResting, isDamaged, isStartMissing, lastSend, log }) {
  const newest = log.find((entry) => !isMissed(entry));
  const isHeld = isLocked || isResting;
  const isRight = !isDamaged && !isStartMissing && (!lastSend || lastSend.ok);
  return isRunning && !isHeld && isRight && newest !== undefined && isReply(newest);
}

/** Whether the log knows that the chosen Kin is not attached: the last of the failures in a row that only a person can mend. */
export function isKnownGone({ log }) {
  const sends = log.filter((entry) => !isMissed(entry));
  const reply = sends.findIndex(isReply);
  const failures = reply < 0 ? sends : sends.slice(0, reply);
  return failures.find(({ result }) => ['denied', 'no_kin'].includes(result))?.result === 'no_kin';
}

/** The sends of the running count in the log, newest first. */
export const countedSends = ({ since }, { log }) => log.filter((entry) => !isMissed(entry) && (since === null || entry.slot >= since));
