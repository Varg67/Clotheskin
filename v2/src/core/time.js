export const SECOND_MS = 1000;
export const MINUTE_MS = 60 * SECOND_MS;
export const HOUR_MS = 60 * MINUTE_MS;

/**
 * What the clock on the wall shows at a moment (a Date, an ISO string or ms) in a time zone: { weekday, time }, in English and
 * as HH:MM. Null instead of that function when the zone is not known.
 */
export function wallClock(tz) {
  if (!tz) return null;
  let format;
  try {
    format = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  } catch {
    return null;
  }
  return (moment) => {
    const { weekday, hour, minute } = Object.fromEntries(format.formatToParts(new Date(moment)).map(({ type, value }) => [type, value]));
    return { weekday, time: `${hour}:${minute}` };
  };
}
