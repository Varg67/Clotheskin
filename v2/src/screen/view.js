// What the panel concludes from the saved files at this moment. The sentences about it are in texts.js.
import { SLOT_MS } from '../core/clock/config.js';
import { PROBLEM } from '../core/clock/failures.js';
import { closeCutOff } from '../core/clock/records.js';
import { nextSlot, slotOf } from '../core/clock/schedule.js';
import { CUT_OFF_MS } from './config.js';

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

/** What stands between the question and the Kin now. The list of attached Kins is newer than what the run noted. */
export function problemNow({ settings, state, kins, kin }) {
  if (kins && !kin) return PROBLEM.NO_KIN;
  // A problem from before the last Play or the choice of this Kin is over: nothing is being tried again.
  const over = state.lastSlot === null || (settings.since !== null && state.lastSlot < settings.since);
  if (over || (state.problem === PROBLEM.NO_KIN && kin)) return null;
  return state.problem;
}
