// Settings, a record and times for the tests of the clock.
import { readState } from '../../src/core/clock/records.js';
import { isDue, nextSlot } from '../../src/core/clock/schedule.js';
import { joined, readChosenKin, readInterval, readRun } from '../../src/core/clock/settings.js';

export const at = (time) => `2026-12-22T${time.length === 5 ? `${time}:00` : time}.000Z`;
/** The settings of an app that runs. One time for `since` or `changedAt` is that of the run; two are given as a list. */
export function settings({ since = at('09:50'), changedAt = null, ...fields } = {}) {
  const both = (time) => (Array.isArray(time) ? time : [time, null]);
  const nothing = joined({ run: readRun(null), interval: readInterval(null), chosenKin: readChosenKin(null) });
  return { ...nothing, run: 'running', kinId: 'k1', since: both(since), changedAt: both(changedAt), ...fields };
}
export const state = (fields) => ({ ...readState(null), ...fields });
export const next = (s, st, time) => nextSlot(s, st, new Date(at(time)));
export const due = (s, st, time) => isDue(s, st, new Date(at(time)));
