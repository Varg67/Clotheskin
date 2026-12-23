// What the panel concludes from the saved files at this moment. The sentences about it are in texts.js.
import { RUN, SLOT_MS } from '../core/clock/config.js';
import { PROBLEM } from '../core/clock/failures.js';
import { RESULT, closeCutOff, isLocked } from '../core/clock/records.js';
import { isNewCount, nextSlot, slotOf } from '../core/clock/schedule.js';
import { TEST_GAP_MS, TEST_MARGIN_MS } from '../core/connection/config.js';
import { readAnswer } from '../core/communication/ask.js';
import { YES_OR_NO } from '../core/field.js';
import { START_DELAY_MS } from '../core/kindroid.js';
import { placeQuestion } from '../core/place/question.js';
import { CUT_OFF_MS, LATE_MS } from './config.js';

/** The run's record as it stands now: a send that is out for too long was cut off, even before the next run notes it. */
export function stateNow(state, { readAt, now }) {
  if (!state || !state.sending) return state;
  const end = Date.parse(state.sending.at) + CUT_OFF_MS;
  return Math.min(readAt, now) < end ? state : closeCutOff(state); // only a record read after that time can tell
}

/** The time that the saved times are judged by: Kindroid's last start, for a phone that is behind it. */
const latest = ({ state, now }) => Math.max(now, state.lastStartAt ? Date.parse(state.lastStartAt) : 0);

/** The next send as ISO time, or null. A record that cannot be read says nothing about it. */
export function nextSend({ settings, state, now }) {
  if (!settings || !state) return null;
  const known = state.sending ? { ...state, retrySlot: null } : state; // that try is the one that is out now
  const time = latest({ state, now });
  const next = nextSlot(settings, known, new Date(time));
  const soon = new Date(time + SLOT_MS);
  // Without a saved time to believe, the rule gives the quarter hour of now, whatever it is: the send goes at the next start.
  const isAnyStart = next !== null && next === slotOf(time) && next !== nextSlot(settings, known, soon);
  return isAnyStart ? slotOf(soon) : next;
}

/** Whether a record read long after the planned time still shows no start. */
export function hasNoSign({ readAt, now }, next) {
  const limit = Date.parse(next) + LATE_MS;
  return now > limit && readAt >= limit;
}

/** The sends of this count, newest first: the log since Play after Stop, or since this Kin was chosen. */
export function sendsSince({ settings, state }) {
  const isCounted = ({ slot, result }) => result !== RESULT.MISSED && (settings.since === null || slot >= settings.since);
  return settings && state ? state.log.filter(isCounted) : [];
}

// All that the question of a send may ask; `same_place` is in it only when a place was saved (core/communication/directive.js).
const ASKED = /** @type {Record<string, string[]|'text'>} */ ({ same_place: YES_OR_NO, ...placeQuestion(null).fields });

/** The last reply of this Kin when nothing in it could be read, or null: what was read is in the card of the place. */
export function unreadReply({ state, kinId }) {
  const reply = state && state.reply;
  if (!reply || reply.kinId !== kinId) return null;
  return Object.values(readAnswer(reply.text, ASKED)).every((said) => said === null) ? reply : null;
}

/** The one in the middle, by size. */
export const middle = (numbers) => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)];

/** Whether the failures of the record belong to the count that runs now, and not to one before the last Play or another Kin. */
const isSameCount = ({ settings, state, now }) => !isNewCount(settings, state, new Date(latest({ state, now })));

/** Whether the safety lock stops the usual sends now. */
export function isHeld(view) {
  const { settings, state } = view;
  return Boolean(settings && state) && settings.run === RUN.RUNNING && isLocked(state) && isSameCount(view);
}

/** What stands between the question and the Kin now. The list of attached Kins is newer than what the run noted. */
export function problemNow(view) {
  const { state, kins, kin } = view;
  if (kins && !kin) return PROBLEM.NO_KIN;
  return isSameCount(view) ? state.problem : null;
}

/** The last send since the count began. */
function lastSendOf(view) {
  const [last] = sendsSince(view);
  if (!last) return null;
  const ok = last.result === RESULT.OK || last.result === RESULT.DISCARDED;
  const problem = Object.values(PROBLEM).includes(last.result) ? last.result : PROBLEM.FAILED;
  return { ok, ms: last.ms, problem: ok ? null : problem };
}

/** What the traffic light decides with. */
export function factsOf(view) {
  const { settings, state, kins, kinId, kin, ping, readAt, saveFailed } = view;
  const next = nextSend(view);
  const isStartMissing = next !== null && hasNoSign(view, next);
  const lastSend = isStartMissing ? null : lastSendOf(view); // after that, the last send says nothing about now
  // With several Kins and none chosen yet, nothing is wrong.
  const isAttached = kins && (kin || kinId || !kins.length) ? Boolean(kin) : null;
  return {
    panel: ping,
    saveFailed,
    isRunning: Boolean(settings) && settings.run === RUN.RUNNING,
    isAttached,
    isLocked: isHeld(view),
    isDamaged: state === null && readAt !== null,
    isStartMissing,
    lastSend,
  };
}

/**
 * How far the clock of this phone is ahead of Kindroid's, in ms, as far as a start shows it that was not in the record at
 * `missingAt` and was read at `seenAt`, both by the phone. Below 0 it is behind. 0 when the two agree or cannot be told
 * apart: most often only a phone that is fast by minutes shows.
 */
export function aheadBy(startAt, { missingAt, seenAt }) {
  const least = missingAt - Date.parse(startAt);
  const most = seenAt - Date.parse(startAt);
  if (least > most) return 0; // the phone's clock was set meanwhile
  return Math.max(least, Math.min(0, most));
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
