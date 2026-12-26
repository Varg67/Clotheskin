// When the next question goes out. Pure, with no Node and no browser in it: the run (run/) and the panel (screen/) both
// decide with these functions, so what the panel promises is what the run does.
//
// Every time is an ISO string in UTC, exactly as Date.toISOString() writes it, so times compare as text. A quarter
// hour is the same instant in every time zone of today, so daylight saving changes nothing here.
import { MINUTE_MS } from '../time.js';
import { AHEAD_MAX, LOCKED_WAIT, REST_MAX, RUN, SLOT_MIN, SLOT_MS } from './config.js';

export const plus = (iso, minutes) => new Date(new Date(iso).getTime() + minutes * MINUTE_MS).toISOString();

/** The quarter hour a moment (a Date or an ISO string) belongs to, as an ISO string. */
export function slotOf(date) {
  return new Date(Math.floor(new Date(date).getTime() / SLOT_MS) * SLOT_MS).toISOString();
}

/** The first quarter hour at or after a moment. */
export function slotFrom(iso) {
  const slot = slotOf(iso);
  return slot < iso ? plus(slot, SLOT_MIN) : slot;
}
const slotAfter = (iso) => plus(slotOf(iso), SLOT_MIN);
const later = (a, b) => (b !== null && b > a ? b : a);

/** A saved time, or null when it is so far ahead that a clock that was wrong wrote it. */
const believed = (iso, now, minutes = AHEAD_MAX) => (iso !== null && iso <= plus(now, minutes) ? iso : null);
/** The latest of the saved times that can be right, or null: one from a wrong clock never hides a good one. */
const latest = (times, now) => times.filter((iso) => believed(iso, now) !== null).sort().at(-1) ?? null;

/** When the count that runs now began: the last Play after Stop, or the choice of another Kin. Null when nobody knows. */
export const countedSince = (settings, now) => latest(settings.since, now);

/**
 * Whether the count that runs now has no send yet: the last one was before another Kin or a Play after Stop. Its failures
 * and its waiting are over. A pause starts no new count.
 */
export function isNewCount(settings, state, now) {
  const since = countedSince(settings, now);
  return since !== null && state.lastSlot !== null && state.lastSlot <= since;
}

/** Until when nothing is asked, or null. A new count ends a rest; a pause and the slider keep it. */
const restOf = (settings, state, now) => (
  isNewCount(settings, state, now) ? null : believed(state.restUntil, now, AHEAD_MAX + REST_MAX));

/**
 * The quarter hour of the next send, or null when nothing is planned. In the past it is overdue. This is the only
 * rule: the run sends by it and the panel shows it. `now` (a Date) only tells which saved times cannot be right.
 */
export function nextSlot(settings, state, now) {
  if (settings.run !== RUN.RUNNING) return null;
  const slot = slotOf(now);
  const since = countedSince(settings, now);
  const changedAt = latest(settings.changedAt, now);
  const lastSlot = believed(state.lastSlot, now);
  const retrySlot = believed(state.retrySlot, now, AHEAD_MAX + LOCKED_WAIT); // no wait is longer

  let next;
  if (lastSlot !== null && !isNewCount(settings, state, now)) {
    next = retrySlot ?? restOf(settings, state, now) ?? plus(lastSlot, settings.intervalMin);
  } else {
    next = since === null ? slot : slotAfter(since);
    if (state.lastSlot !== lastSlot) next = later(next, slot); // when the last send is unknown, nothing is overdue
  }
  return later(next, changedAt && slotAfter(changedAt)); // what a pause or the old interval left behind is not overdue
}

/** Whether the app rests now: it runs, and asks nothing until `state.restUntil`. */
export function isResting(settings, state, now) {
  const until = restOf(settings, state, now);
  const next = nextSlot(settings, state, now);
  return until !== null && next !== null && now.toISOString() < until && until <= next;
}

/** Whether a run that starts at `now` sends. */
export function isDue(settings, state, now) {
  const slot = slotOf(now);
  const next = nextSlot(settings, state, now);
  return next !== null && next <= slot && state.lastSlot !== slot;
}

/** How many sends were lost before this one, because the app was not started. The overdue one itself is not lost. */
export function missedSends(settings, state, now) {
  const next = nextSlot(settings, state, now);
  const lateMs = next === null ? 0 : Date.parse(slotOf(now)) - Date.parse(next);
  return Math.max(0, Math.floor(lateMs / (settings.intervalMin * MINUTE_MS)));
}
