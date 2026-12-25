// What the panel concludes from the saved files at this moment. The sentences about it are in texts.js.
import { RUN, SLOT_MS } from '../core/clock/config.js';
import { PROBLEM } from '../core/clock/failures.js';
import { RESULT, closeCutOff, isLocked } from '../core/clock/records.js';
import { countedSince, isNewCount, nextSlot, slotOf } from '../core/clock/schedule.js';
import { TEST_GAP_MS, TEST_MARGIN_MS } from '../core/connection/config.js';
import { readCheck } from '../core/communication/ask.js';
import { LEFT_OUT, YES_OR_NO } from '../core/field.js';
import { START_DELAY_MS } from '../core/kindroid.js';
import { placeAfter } from '../core/place/place.js';
import { placeQuestion } from '../core/place/question.js';
import { CUT_OFF_MS, LATE_MS, RUN_ENDS_MS } from './config.js';

/**
 * Kindroid's time at a moment of this phone, in ms, as far as the panel knows it: corrected by what the starts show
 * (aheadBy), and never before the last start that was saved. All saved times are judged by it.
 */
export function kindroidTime(moment, { state, ahead }) {
  const lastStart = state && state.lastStartAt ? Date.parse(state.lastStartAt) : 0;
  return Math.max(moment - ahead, lastStart);
}

/** The run's record as it stands now: a send that is out for too long was cut off, even before the next run notes it. */
export function stateNow(state, { readAt, now, ahead }) {
  if (!state || !state.sending) return state;
  const end = Date.parse(state.sending.at) + CUT_OFF_MS;
  // Only a record read after that time can tell.
  return kindroidTime(Math.min(readAt, now), { state, ahead }) < end ? state : closeCutOff(state);
}

/** The next send as ISO time, or null. A record that cannot be read says nothing about it. */
export function nextSend(view) {
  const { settings, state, now } = view;
  if (!settings || !state) return null;
  const known = state.sending ? { ...state, retrySlot: null } : state; // that try is the one that is out now
  const time = kindroidTime(now, view);
  const next = nextSlot(settings, known, new Date(time));
  const soon = new Date(time + SLOT_MS);
  // Without a saved time to believe, the rule gives the quarter hour of now, whatever it is: the send goes at the next start.
  const isAnyStart = next !== null && next === slotOf(time) && next !== nextSlot(settings, known, soon);
  return isAnyStart ? slotOf(soon) : next;
}

/** Whether a record read long after the planned time still shows no start. */
export function hasNoSign(view, next) {
  const limit = Date.parse(next) + LATE_MS;
  return kindroidTime(view.now, view) > limit && kindroidTime(view.readAt, view) >= limit;
}

/** Whether nobody can tell what became of the planned send: its time is long past, and the readings fail. */
export const isUnknown = (view, next) => view.readFailed && next !== null && kindroidTime(view.now, view) > Date.parse(next) + LATE_MS;

/** The sends of this count, newest first: the log since Play after Stop, or since this Kin was chosen. */
export function sendsSince(view) {
  const { settings, state, now } = view;
  if (!settings || !state) return [];
  const since = countedSince(settings, new Date(kindroidTime(now, view)));
  return state.log.filter(({ slot, result }) => result !== RESULT.MISSED && (since === null || slot >= since));
}

// All that the question of a send may ask; `same_place` is in it only when a place was saved (core/communication/directive.js).
const ASKED = /** @type {Record<string, string[]|'text'>} */ ({ same_place: YES_OR_NO, ...placeQuestion(null).fields });

/** The last reply of this Kin and what it says: { reply, said }, `said` null when nothing in it could be read. Or null. */
function lastReply({ state, kinId }) {
  const reply = state && state.reply;
  if (!reply || reply.kinId !== kinId) return null;
  const { same_place, place, action } = readCheck(reply.text, ASKED);
  const isEmpty = [same_place, place, action].every((value) => value === null || value === LEFT_OUT);
  return { reply, said: isEmpty ? null : { same_place, place, action } };
}

/** The last reply of this Kin when nothing in it could be read, or null: what was read is in the card of the place. */
export function unreadReply(view) {
  const last = lastReply(view);
  return last && !last.said ? last.reply : null;
}

/**
 * The last reply when place.json (a KinFile) does not hold what it says, or null. The run saves the place after the
 * reply, so only a reading from after the end of that run can tell.
 */
export function unsavedReply(view, { byKin, readAt }) {
  const last = lastReply(view);
  if (!last || !last.said || !byKin) return null;
  const { reply, said } = last;
  const endsAt = Math.min(Date.parse(view.state.lastStartAt), Date.parse(reply.at)) + RUN_ENDS_MS;
  if (kindroidTime(readAt, view) < endsAt) return null;
  const saved = byKin[view.kinId] ?? null;
  if (saved && [saved.checkedAt, saved.actionAt].some((at) => at !== null && at >= reply.at)) return null;
  const right = placeAfter(saved, said, reply.at);
  return right === null || JSON.stringify(right) === JSON.stringify(saved) ? null : reply;
}

/** The one in the middle, by size. */
export const middle = (numbers) => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)];

/** Whether the failures of the record belong to the count that runs now, and not to one before the last Play or another Kin. */
const isSameCount = (view) => !isNewCount(view.settings, view.state, new Date(kindroidTime(view.now, view)));

/** Whether the safety lock stops the usual sends now. */
export function isHeld(view) {
  const { settings, state } = view;
  return Boolean(settings && state) && settings.run === RUN.RUNNING && isLocked(state) && isSameCount(view);
}

/** Whether the chosen Kin is not on the list of a group: from there nobody knows whether it is attached. */
export const isOutsideGroup = ({ kins, isGroup, kinId, kin }) => Boolean(kins && isGroup && kinId) && !kin;

/** Whether there is known to be no Kin to ask: the chosen one is not on the whole list, or none was chosen. */
export const isGone = (view) => Boolean(view.kins) && !view.kin && !isOutsideGroup(view);

/** What stands between the question and the Kin now. The list of attached Kins is newer than what the run noted. */
export function problemNow(view) {
  if (isGone(view)) return PROBLEM.NO_KIN;
  return isSameCount(view) ? view.state.problem : null;
}

const gotReply = ({ result }) => result === RESULT.OK || result === RESULT.DISCARDED;

/**
 * Whether the sends go on, as far as the panel knows: the app runs, nothing failed, no lock holds, and the newest send, of
 * any count, got a reply.
 */
export function goesOn(view) {
  const { settings, isRunSaved, state } = view;
  if (!settings || settings.run !== RUN.RUNNING || !isRunSaved || !state || isHeld(view) || problemNow(view)) return false;
  const newest = state.log.find(({ result }) => result !== RESULT.MISSED);
  if (!newest || !gotReply(newest)) return false;
  return kindroidTime(view.now, view) <= Date.parse(nextSend(view)) + LATE_MS;
}

/** The last send since the count began. */
function lastSendOf(view) {
  const [last] = sendsSince(view);
  if (!last) return null;
  const ok = gotReply(last);
  const problem = Object.values(PROBLEM).includes(last.result) ? last.result : PROBLEM.FAILED;
  return { ok, ms: last.ms, problem: ok ? null : problem };
}

/** What the traffic light decides with. */
export function factsOf(view) {
  const { settings, state, kins, isGroup, kinId, kin, ping, readAt, failed } = view;
  const next = nextSend(view);
  const isStartMissing = next !== null && hasNoSign(view, next);
  const lastSend = isStartMissing ? null : lastSendOf(view); // after that, the last send says nothing about now
  // With several Kins and none chosen yet, nothing is wrong. The list of a group cannot tell that one is missing.
  const isAttached = kins && (kin || (!isGroup && (kinId || !kins.length))) ? Boolean(kin) : null;
  return {
    panel: ping,
    saveFailed: Boolean(failed),
    isRunning: Boolean(settings) && settings.run === RUN.RUNNING,
    isAttached,
    isLocked: isHeld(view),
    isDamaged: state === null && readAt !== null,
    isStartMissing,
    lastSend,
  };
}

/**
 * How far the clock of this phone is ahead of Kindroid's, in ms, or below 0 behind it. A start tells it that was read at
 * `seenAt` and was not in the record at `missingAt` (null: nothing was read before), both by the phone. That gives only
 * bounds: `ahead`, what was thought until now, stays when it is within them. So it stays 0 for a clock that is right.
 */
export function aheadBy(startAt, { missingAt, seenAt, ahead }) {
  const least = missingAt === null ? -Infinity : missingAt - Date.parse(startAt);
  const most = seenAt - Date.parse(startAt);
  if (least > most) return 0; // the phone's clock was set meanwhile
  const known = Math.max(least, Math.min(ahead, most));
  return known > 0 && known < TEST_MARGIN_MS ? 0 : known; // so little is no proof: a start is saved a moment after it began
}

/**
 * Until when the Kin test stays closed, in ms by the phone, or null. Kindroid skips a start while a test runs. The start
 * looked at is the last one that may be near by either clock. The record shows only the starts that saved something.
 */
export function closedUntil({ state, now, ahead }) {
  const start = slotOf(now - Math.min(0, ahead) + TEST_GAP_MS);
  if (state && state.lastStartAt >= start) return null;
  const end = Date.parse(start) + START_DELAY_MS + TEST_MARGIN_MS + Math.max(0, ahead);
  return now < end ? end : null;
}
