// When the next question goes out. Pure, with no Node and no browser in it: the run (run/) and the panel (screen/) both
// decide with these functions, so what the panel promises is what the run does.
//
// Every time is an ISO string in UTC, exactly as Date.toISOString() writes it, so times compare as text. A quarter
// hour is the same instant in every time zone of today, so daylight saving changes nothing here.
import { MINUTE_MS } from '../time.js';
import { AHEAD_MAX, RUN, SLOT_MIN, SLOT_MS, WAITS } from './config.js';

export const plus = (iso, minutes) => new Date(new Date(iso).getTime() + minutes * MINUTE_MS).toISOString();

/** The quarter hour a moment (a Date or an ISO string) belongs to, as an ISO string. */
export function slotOf(date) {
  return new Date(Math.floor(new Date(date).getTime() / SLOT_MS) * SLOT_MS).toISOString();
}
const slotAfter = (iso) => plus(slotOf(iso), SLOT_MIN);
const later = (a, b) => (b !== null && b > a ? b : a);

/**
 * The quarter hour of the next send, or null when nothing is planned. In the past it is overdue. This is the only
 * rule: the run sends by it and the panel shows it. `now` (a Date) only tells which saved times cannot be right.
 */
export function nextSlot(settings, state, now) {
  if (settings.run !== RUN.RUNNING) return null;
  const slot = slotOf(now);
  const believed = (iso, minutes) => (iso !== null && iso <= plus(now, minutes) ? iso : null);
  const since = believed(settings.since, AHEAD_MAX);
  const changedAt = believed(settings.changedAt, AHEAD_MAX);
  const lastSlot = believed(state.lastSlot, AHEAD_MAX);
  const retrySlot = believed(state.retrySlot, AHEAD_MAX + Math.max(...WAITS)); // no wait is longer

  let next;
  if (lastSlot !== null && (since === null || lastSlot > since)) {
    next = retrySlot ?? plus(lastSlot, settings.intervalMin);
  } else {
    next = since === null ? slot : slotAfter(since);
    if (state.lastSlot !== lastSlot) next = later(next, slot); // when the last send is unknown, nothing is overdue
  }
  return later(next, changedAt && slotAfter(changedAt)); // what a pause or the old interval left behind is not overdue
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
