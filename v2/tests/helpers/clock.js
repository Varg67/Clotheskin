// Settings, a record and times for the tests of the clock.
import { readSettings, readState } from '../../src/core/clock/records.js';
import { isDue, nextSlot } from '../../src/core/clock/schedule.js';

export const at = (time) => `2026-12-22T${time.length === 5 ? `${time}:00` : time}.000Z`;
export const settings = (fields) => ({ ...readSettings(null), run: 'running', kinId: 'k1', since: at('09:50'), ...fields });
export const state = (fields) => ({ ...readState(null), ...fields });
export const next = (s, st, time) => nextSlot(s, st, new Date(at(time)));
export const due = (s, st, time) => isDue(s, st, new Date(at(time)));
