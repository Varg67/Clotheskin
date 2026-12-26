// How the panel writes times of day and lengths of time.
import { HOUR_MS, MINUTE_MS, SECOND_MS } from '../core/time.js';
import { DAY_MS } from './config.js';

const HOUR_MIN = HOUR_MS / MINUTE_MS;
const MINUTE_S = MINUTE_MS / SECOND_MS;

/** Dates and times in the zone the app runs in; an unknown zone falls back to the one of this device. */
export function timesIn(zone) {
  const format = (options) => {
    try { return new Intl.DateTimeFormat('en-GB', { timeZone: zone || undefined, ...options }); } catch {
      return new Intl.DateTimeFormat('en-GB', options);
    }
  };
  const full = format({ weekday: 'long', day: 'numeric', month: 'long' });
  const day = format({ day: 'numeric', month: 'short' });
  const clock = format({ hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const seconds = (at) => clock.format(new Date(at));
  const time = (at) => seconds(at).slice(0, 'HH:MM'.length);
  const withDay = (at) => `${day.format(new Date(at))}, ${time(at)}`;
  return {
    asked: zone,
    zone: clock.resolvedOptions().timeZone,
    date: (at) => full.format(new Date(at)),
    seconds,
    time,
    /** 10:15 today, "21 Dec, 10:15" on another day. */
    when: (at, now) => (day.format(new Date(at)) === day.format(new Date(now)) ? time(at) : withDay(at)),
    /** The same, but the day is left out while the time is less than 24 hours away: for a night, that is always on two days. */
    near: (at, now) => (Math.abs(new Date(at).getTime() - new Date(now).getTime()) < DAY_MS ? time(at) : withDay(at)),
  };
}

export const everyText = (minutes) => (minutes === HOUR_MIN ? '1 hour' : `${minutes} minutes`);
/** A length in ms that is a whole number of minutes. */
export const minutesText = (ms) => everyText(ms / MINUTE_MS);
/** The same under the slider, where there is little room. */
export const tickText = (minutes) => (minutes === HOUR_MIN ? '1 h' : String(minutes));

/** The time that is left, with the seconds only within the last hour. */
export function countdownText(ms) {
  if (ms <= 0) return 'due now';
  const seconds = Math.ceil(ms / SECOND_MS);
  if (seconds < MINUTE_S) return `in ${seconds} s`;
  const minutes = Math.floor(seconds / MINUTE_S);
  if (minutes >= HOUR_MIN) return `in ${Math.floor(minutes / HOUR_MIN)} h ${String(minutes % HOUR_MIN).padStart(2, '0')} min`;
  return `in ${minutes} min ${String(seconds % MINUTE_S).padStart(2, '0')} s`;
}

export const took = (ms) => `${Math.max(1, Math.round(ms / SECOND_MS))} s`;
