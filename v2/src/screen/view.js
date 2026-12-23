// What the panel concludes from the saved files at this moment. The sentences about it are in texts.js.
import { RUN, SLOT_MS } from '../core/clock/config.js';
import { PROBLEM } from '../core/clock/failures.js';
import { RESULT, closeCutOff } from '../core/clock/records.js';
import { nextSlot, slotOf } from '../core/clock/schedule.js';
import { START_DELAY_MS, TEST_GAP_MS } from '../core/connection/config.js';
import { CUT_OFF_MS, LATE_MS } from './config.js';

/** The run's record as it stands now: a send that is out for too long was cut off, even before the next run notes it. */
export function stateNow(state, { readAt, now }) {
  if (!state || !state.sending) return state;
  const end = Date.parse(state.sending.at) + CUT_OFF_MS;
  return Math.min(readAt, now) < end ? state : closeCutOff(state); // only a record read after that time can tell
}

/** The next send as ISO time, or null. A record that cannot be read says nothing about it. */
export function nextSend({ settings, state, now }) {
  if (!settings || !state) return null;
  const known = state.sending ? { ...state, retrySlot: null } : state; // that try is the one that is out now
  const next = nextSlot(settings, known, new Date(now));
  const soon = new Date(now + SLOT_MS);
  // Without a saved time to believe, the rule gives the quarter hour of `now`, whatever it is: the send goes at the next start.
  const isAnyStart = next !== null && next === slotOf(now) && next !== nextSlot(settings, known, soon);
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

/** The one in the middle, by size. */
export const middle = (numbers) => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)];

/** What stands between the question and the Kin now. The list of attached Kins is newer than what the run noted. */
export function problemNow({ settings, state, kins, kin }) {
  if (kins && !kin) return PROBLEM.NO_KIN;
  // A problem from before the last Play or the choice of this Kin is over: nothing is being tried again.
  const over = state.lastSlot === null || (settings.since !== null && state.lastSlot < settings.since);
  if (over || (state.problem === PROBLEM.NO_KIN && kin)) return null;
  return state.problem;
}

/** The last send since the count began. A start that never came makes it say nothing about now. */
function lastSendOf(view) {
  const { state, kin } = view;
  const next = nextSend(view);
  if (next && hasNoSign(view, next)) return null;
  const [last] = sendsSince(view);
  if (!last || (state.problem === PROBLEM.NO_KIN && kin)) return null; // attached again since then
  const ok = last.result === RESULT.OK || last.result === RESULT.DISCARDED;
  const problem = Object.values(PROBLEM).includes(last.result) ? last.result : PROBLEM.FAILED;
  return { ok, ms: last.ms, problem: ok ? null : problem };
}

/** What the traffic light decides with. */
export function factsOf(view) {
  const { settings, state, kins, kinId, kin, ping } = view;
  const lastSend = lastSendOf(view);
  const hasFailed = lastSend !== null && !lastSend.ok;
  // With several Kins and none chosen yet, nothing is wrong.
  const isAttached = kins && (kin || kinId || !kins.length) ? Boolean(kin) : null;
  return {
    panel: ping,
    isRunning: Boolean(settings) && settings.run === RUN.RUNNING,
    isAttached,
    lastSend,
    failures: hasFailed ? state.failures : 0,
    retryAt: hasFailed ? nextSend(view) : null,
  };
}

/**
 * Until when the Kin test stays closed, in ms, or null. Kindroid skips a start while a test runs, and a start comes up
 * to START_DELAY_MS after its quarter hour. The record shows only the starts that saved something.
 */
export function closedUntil({ state, now }) {
  const slot = Date.parse(slotOf(now));
  const wasSeen = Boolean(state && state.lastStartAt) && Date.parse(state.lastStartAt) >= slot;
  if (now < slot + START_DELAY_MS && !wasSeen) return slot + START_DELAY_MS;
  return now >= slot + SLOT_MS - TEST_GAP_MS ? slot + SLOT_MS + START_DELAY_MS : null;
}
