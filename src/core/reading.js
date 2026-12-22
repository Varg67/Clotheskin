// Merge fresh scene evidence with the last reading. Sleep decisions consume the fresh answer separately.
import { NOT_DESCRIBED } from './constants.js';
import { isPostureChange, motionConflicts, samePlace } from './phrases.js';
import { confirmedAwake, fallsAsleep, looksAsleep, maySleepOn } from './sleep.js';
import { READING_FIELDS, said } from './state.js';
import { describeDoing, trimEndPunctuation } from './text.js';
/** @import { ReadingMotion, StoredReading } from './state.js' */

/** "Sleeping" and "drifting off to sleep" leave the card together. */
const saysSleep = (doing) => looksAsleep(doing) || fallsAsleep(doing);

function activityMatches(action, ended) {
  if (!action || !ended) return false;
  const a = action.toLowerCase();
  const b = ended.toLowerCase();
  return a === b || a.startsWith(b + ' ') || b.startsWith(a + ' ');
}

/** Apply an explicit end to a legacy sentence without assigning old prose to either structured field. */
function retireLegacyActivity(reading, ended, hasFreshDoing) {
  if (!ended || hasFreshDoing || !said('doing', reading.doing)) return;
  const parts = trimEndPunctuation(reading.doing).split(', ');
  if (!activityMatches(parts[parts.length - 1], ended)) return;
  parts.pop();
  reading.doing = parts.length ? parts.join(', ') + '.' : NOT_DESCRIBED.doing;
  if (!parts.length) delete reading.seen.doing;
}

/** @returns {ReadingMotion|null} */
function carryMotion(fresh, previous, at) {
  if (!previous && !fresh.pose && !fresh.action) return null;
  const old = previous || { pose: null, action: null, poseAt: null, actionAt: null };
  const action = fresh.action || carryAction(fresh, old.action);
  const pose = fresh.pose || carryPose(old.pose, fresh);
  return {
    pose,
    action,
    poseAt: pose && (fresh.pose ? at : old.poseAt),
    actionAt: action && (fresh.action ? at : old.actionAt),
  };
}

/** Explicit movement and waking evidence retire incompatible parts of a retained posture. */
function carryPose(pose, { action, endedPose }) {
  if (pose && endedPose && pose.toLowerCase().startsWith(endedPose)) return null;
  if (!pose || !action) return pose;
  if (motionConflicts(pose, action)) return null;
  if (saysSleep(pose) && !saysSleep(action)) return withoutSleep(pose);
  return pose;
}

/** Leaving a posture ("no longer lying down"), or doing something in it, also ends sleeping in it. */
const hasEnded = (action, { endedAction, endedPose, awakeInPose }) => activityMatches(action, endedAction)
  || Boolean((endedPose || awakeInPose) && saysSleep(action));

function carryAction(fresh, action) {
  if (!action || hasEnded(action, fresh)) return null;
  if (!fresh.pose) return action;
  if (isPostureChange(action) || motionConflicts(fresh.pose, action)) return null;
  // A fresh posture that indicates sleep or is incompatible with it supersedes an older sleep or wake claim.
  const freshSleeping = looksAsleep(fresh.pose);
  const awakePosture = !freshSleeping && !maySleepOn(fresh.pose);
  if ((freshSleeping && !looksAsleep(action)) || (awakePosture && saysSleep(action))) return null;
  return action;
}

function applyMotion(reading, motion) {
  reading.motion = motion;
  reading.doing = describeDoing(motion);
  const seen = [motion.poseAt, motion.actionAt].filter(Boolean).sort()[0];
  // The card renders a combined sentence, so its marker cannot imply that both parts were seen just now.
  if (seen) reading.seen.doing = seen;
  else delete reading.seen.doing;
}

function carryField(reading, field, previous, keepOlderTime) {
  const observed = said(field, reading[field]);
  if (observed) reading.seen[field] = reading.at;
  if (!previous || !said(field, previous[field])) return;
  if (!observed) reading[field] = previous[field];
  if (!observed || keepOlderTime) reading.seen[field] = previous.seen[field] || previous.at || reading.at;
}

function changedLocation(reading, previous, fresh) {
  if (fresh.excludedLocation && samePlace(reading.location, fresh.excludedLocation)) {
    reading.location = NOT_DESCRIBED.location;
    delete reading.seen.location;
    return true;
  }
  return previous && said('location', previous.location) && said('location', fresh.location) && !samePlace(previous.location, fresh.location);
}

function retireOldMotion(reading, fresh) {
  if (said('doing', fresh.doing)) return;
  reading.doing = NOT_DESCRIBED.doing;
  delete reading.seen.doing;
}

/** Preserve omitted observations with their original timestamps. Structured motion is only carried within a scene.
 * @param {any} fresh
 * @param {StoredReading|null} prev
 * @param {Date} now
 * @param {boolean} [asleep] A tracked night keeps its sleeping motion even if the place is reworded.
 * @returns {StoredReading}
 */
export function carryOver(fresh, prev, now, asleep = false) {
  const at = now.toISOString();
  const { endedAction, endedPose, awakeInPose, excludedLocation, partialOutfit, pose, action, ...fields } = fresh;
  const reading = { ...fields, at, seen: {} };
  if (prev?.wardrobe && !fields.wardrobe) reading.wardrobe = prev.wardrobe;
  for (const field of READING_FIELDS) carryField(reading, field, prev, field === 'outfit' && partialOutfit);
  // Pose and action belong to the place where they were seen: leaving it retires them until the Kin describes new ones.
  const moved = changedLocation(reading, prev, { location: fields.location, excludedLocation });
  if (moved && !asleep) retireOldMotion(reading, fresh);
  const motion = carryMotion({ pose, action, endedAction, endedPose, awakeInPose }, moved ? null : prev?.motion, at);
  if (motion) applyMotion(reading, motion);
  else retireLegacyActivity(reading, endedAction, said('doing', fresh.doing));
  return reading;
}

/** Whether the words describe a Kin that is up ("standing", "making coffee"), and not one on its way to sleep.
 * @param {{ pose?: string|null, action?: string|null }} words */
export const isUp = ({ pose, action }) => Boolean((pose && ['lying down', 'sitting'].every((low) => motionConflicts(low, pose)))
  || (action && motionConflicts('lying down', action)));

/** The Kin said it sleeps with the key and not in words: "saying goodnight" becomes "sleeping", in a pose for sleep.
 * @param {StoredReading|null} reading @returns {StoredReading|null} */
export function showSleepReading(reading) {
  if (!reading || looksAsleep(reading.doing)) return reading;
  const pose = reading.motion?.pose && maySleepOn(reading.motion.pose) ? reading.motion.pose : null;
  const asleep = { ...reading, seen: { ...reading.seen } };
  applyMotion(asleep, { pose, action: 'sleeping', poseAt: pose && reading.motion?.poseAt, actionAt: reading.at });
  return asleep;
}

/** A denied sleep claim preserves independent movement evidence and records the confirmed state. */
/** @param {StoredReading|null} reading @returns {StoredReading|null} */
export function retractSleepReading(reading) {
  if (!reading) return null;
  const awake = confirmedAwake(reading.doing);
  const { motion } = reading;
  if (!motion) return { ...reading, doing: awake };
  const pose = withoutSleep(motion.pose);
  const action = withoutSleep(motion.action);
  const fresh = {
    pose,
    action: action ? `${trimEndPunctuation(action)}, awake` : 'awake',
    poseAt: pose ? motion.poseAt : null,
    actionAt: reading.at,
  };
  const adjusted = { ...reading, seen: { ...reading.seen } };
  applyMotion(adjusted, fresh);
  return adjusted;
}

const withoutSleep = (part) => part && (saysSleep(part) ? confirmedAwake(part).replace(/(?:, )?awake\.$/i, '') || null : part);
