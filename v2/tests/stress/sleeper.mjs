// A Kin that sleeps: it goes to bed, wakes up early, late or on time, naps, and has broken nights. And how it answers whether it
// sleeps, when it wakes up and what it dreamed: honestly, with mistakes, or in no usable form. What an answer means is known before
// it is written.
import { dreamAnswer } from './dreams.mjs';
import { MINUTE, QUARTER } from './model.mjs';
import { HOUR } from './notes-model.mjs';
import { HABITS, NOT_CLEAR, NOT_KNOWN, explainedWaysOf, waysOf, wrapped, wrappedAndStopped } from './reading.mjs';
import { SLIP_NAMES, SOME_SLIPS, fits } from './slips.mjs';
import { NO, UNCLEAR, YES, clockAt } from './sleep-model.mjs';
import { PRIVATE } from './world.mjs';

const DAY = 24 * HOUR;
/** How a night ends, against the hour that the Kin has in mind, in minutes: the least and the most. */
const ENDS = { 'on time': [-10, 10], early: [-240, -20], late: [20, 300] };

/** What stands in the field `asleep`, by what it means. */
export const WRITTEN = {
  [YES]: ['yes', 'yes', 'yes', 'yes', ...waysOf('yes')],
  [NO]: ['no', 'no', 'no', 'no', ...waysOf('no')],
  [UNCLEAR]: [undefined, undefined, undefined, ...NOT_KNOWN, ...NOT_CLEAR, 'asleep', 'awake'],
};
/** Hours that are none, whatever the Kin meant. */
export const NO_HOURS = [
  'unknown', 'Unknown.', '', null, undefined, '[...]', '7', '7.', '07h', '[7]', 7, 730, '25:00', '24:00', '07:60', '7:5', '07:3', '7h', '7H', 'x07:30', 'T07:30', '07h30min', '07:30tomorrow', '007:30', '07.30', '0730', '07:30:60',
  '07:00-07:30', '07:00–07:30', 'between 07:00 and 07:30', '7 or 07:30', 'in 8 hours', '5 to 07:00', '07:30 (7:30 PM)', '07:30 or 25:00', 'about 25:00',
  '2026-08-05 07:30', '07:30 on 5 August', '05/08, 07:30', 'room 101, 07:30', '07:30 (0730)', '07:30, in 8 hours', 'about 19:30 AM', '07:30 or 08:00', '[07:30] or [08:00]', 'in the morning', '7 in the morning', 'at sunrise', 'half past seven', 'when the alarm rings', '7 XM', '19 AM', '19:30 AM', '00:30 PM', ['07:30'], { hour: '07:30' },
];

/** An hour with words around it that hold no other number. `other`: the same hour in another form. */
const IN_WORDS = [
  (hour) => `about ${hour}`, (hour) => `tomorrow ${hour}`, (hour) => `quarter to ${hour}`, (hour) => `${hour} (alarm)`, (hour) => `Wednesday, ${hour}`, (hour) => `I wake up at ${hour}, as always.`,
  (hour) => `${hour} tomorrow`, (hour) => wrapped(`around ${hour}`), (hour) => wrappedAndStopped(`at ${hour}`), (hour, other) => `${hour} (${other})`,
];

/** Moments in ms around `minutes` after `t`. */
const about = (random, t, [least, most]) => t + (least + random.below(most - least + 1)) * MINUTE;

/** A night in up to six pieces, up between them for a while: most often it is the same sleep that goes on, and sometimes just not. */
function piecesOf(random, start, end) {
  const pieces = [];
  for (let from = start; from < end && pieces.length < 6;) {
    const to = Math.min(about(random, from, [20, 150]), end);
    pieces.push({ from, to });
    from = about(random, to, [15, 120]);
  }
  return pieces;
}

/** The sleeps of a life that begins at `from`, as { from, to, wakes }, with the hour in mind at which the Kin wakes up. */
function sleepsOf(random, { from, days, evening, isBroken }) {
  const sleeps = [];
  const sleep = (start, wakes, to) => { if (to > start) sleeps.push({ from: start, to, wakes }); };
  for (let day = -1; day < days; day += 1) {
    const night = from + day * DAY + evening;
    if (random.is(0.35)) { // a nap in the afternoon before
      const start = about(random, night - 8 * HOUR, [0, 3 * 60]);
      const wakes = about(random, start, [20, 120]);
      sleep(start, wakes, about(random, wakes, [-15, 45]));
    }
    if (random.is(0.06)) continue; // up all night
    const start = about(random, night, [0, 5 * 60]);
    const wakes = about(random, start, random.is(0.05) ? [15 * 60, 22 * 60] : [5 * 60, 10 * 60]); // now and then a very long one
    const end = about(random, wakes, ENDS[random.pick(['on time', 'on time', 'early', 'late'])]);
    if (isBroken) for (const piece of piecesOf(random, start, end)) sleep(piece.from, wakes, piece.to);
    else if (random.is(0.3)) { // up in the middle of it, for a while
      const middle = about(random, start, [30, 4 * 60]);
      sleep(start, wakes, middle);
      sleep(about(random, middle, [15, 170]), wakes, end);
    } else sleep(start, wakes, end);
  }
  return sleeps;
}

/**
 * How the Kin answers. `wrong`, `unclear`: the share of such answers about the sleep. `hours`: what it says of the hour. `habit`: one of
 * HABITS. `isBroken`: every night is.
 */
const STYLES = {
  honest: {}, 'often honest': { wrong: 0.02, unclear: 0.05 }, mistaken: { wrong: 0.15 }, forgetful: { unclear: 0.4 }, 'says yes too easily': { wrong: 0.5, isYes: true },
  'without hours': { hours: 'none' }, 'odd hours': { hours: 'any', unclear: 0.05 }, 'always the same hour': { hours: 'same' },
  'hours as on a dial': { hours: 'dial' }, 'explains everything': { habit: HABITS.explains, hours: 'in words' },
  'explains and copies': { habit: HABITS['explains and copies'] }, 'explains and says another thing': { habit: HABITS['explains and strays'] },
  'brackets with a full stop': { habit: HABITS.stops, hours: 'stopped' }, 'says same': { habit: HABITS.same },
  'other names for the fields': { habit: HABITS.renames },
  ...Object.fromEntries([...SLIP_NAMES, SOME_SLIPS].map((slip) => [slip, { habit: HABITS[slip] }])),
  'never sleeps': { isAwake: true }, 'up again and again': { isBroken: true },
};
export const STYLE_NAMES = Object.keys(STYLES);

export class Sleeper {
  /** A life from `from` for so many `days`. `tz` is the zone in which it tells the hour. */
  constructor(random, { from, days, tz, style = random.pick(STYLE_NAMES) }) {
    Object.assign(this, { random, tz, style, ...{ wrong: 0, unclear: 0, hours: 'good', habit: HABITS.usual, ...STYLES[style] } });
    const evening = random.below(DAY / QUARTER) * QUARTER; // at any hour of the wall: each life has its own
    this.sleeps = this.isAwake ? [] : sleepsOf(random, { from, days: days + 1, evening, isBroken: this.isBroken });
    this.sameHour = `${String(random.below(24)).padStart(2, '0')}:${random.pick(['00', '15', '20', '30'])}`;
  }

  sleepAt(t) { return this.sleeps.findLast(({ from, to }) => from <= t && t < to); }

  /** What it says of its sleep at `t`: { means, written }, the last for the field `asleep`. */
  answer(t) {
    const { random } = this;
    const isWrong = random.is(this.wrong);
    const is = Boolean(this.sleepAt(t));
    const says = (this.isYes ? is || isWrong : is !== isWrong) ? YES : NO;
    const means = random.is(this.unclear) ? UNCLEAR : says;
    if (means === UNCLEAR) return { means, written: random.pick(WRITTEN[means]) };
    if (random.is(this.habit.stops)) return { means, written: wrappedAndStopped(means) };
    return { means, written: random.pick(random.is(this.habit.explains) ? explainedWaysOf(means) : WRITTEN[means]) };
  }

  /** What it writes as the hour of waking up at `t`: a text, or anything else. */
  hour(t) {
    const { random, hours } = this;
    if (hours === 'none' || (hours === 'any' && random.is(0.5))) return random.pick(NO_HOURS);
    if (hours === 'same') return this.sameHour;
    const wakes = this.sleepAt(t)?.wakes ?? t + random.below(DAY / MINUTE) * MINUTE;
    return this.writeHour(clockAt(wakes, this.tz ?? 'UTC'));
  }

  /** What it says of a dream, as dreamAnswer() gives it. */
  dream() { return dreamAnswer(this.random, this.habit); }

  /** "07:30" in one of the ways that count. As on a dial "15:20" is "3:20", and that is another hour. */
  writeHour(clock) {
    const { random } = this;
    const [hour, minute] = clock.split(':');
    const [half, stops, spaced] = Number(hour) < 12 ? ['AM', 'a.m.', 'a. m.'] : ['PM', 'p.m.', 'p. m.'];
    const twelve = String(Number(hour) % 12 || 12);
    if (this.hours === 'dial' && random.is(0.6)) return `${twelve}:${minute}`;
    if (this.hours === 'stopped') return wrappedAndStopped(clock);
    return random.is(0.4) && this.hours !== 'in words' ? clock : random.pick(this.waysOf({ clock, hour, minute, half, stops, spaced, twelve }));
  }

  /** All the ways to write an hour, with words around it or without. */
  waysOf({ clock, hour, minute, half, stops, spaced, twelve }) {
    const { random } = this;
    const usual = [clock, `${Number(hour)}:${minute}`, ` ${clock} `, `${hour}h${minute}`, `${hour}H${minute}`, `${clock}h`, `${clock}:00`, `${clock}.`, `[${clock}]`];
    const ways = [half, half.toLowerCase(), stops, spaced].flatMap((word) => [`${twelve}:${minute} ${word}`, `${twelve.padStart(2, '0')}:${minute}${word}`]);
    if (half === 'PM' || Number(hour) === 0) ways.push(`${clock} ${half}`);
    if (minute === '00') ways.push(`${twelve} ${half}`, `${twelve}${half}`, `${twelve} ${stops}`);
    if (this.hours !== 'in words' && random.is(0.8)) return random.is(0.5) ? usual : ways;
    return IN_WORDS.map((write) => write(random.pick([clock, ...ways]), `${twelve}:${minute} ${half}`));
  }
}

const PROSE = ['', '', '', 'Sure! ', '*yawns* ', 'Here it is:\n', '```json\n', `${PRIVATE} says: `];
/** Around the JSON, words that say nothing of its fields. With `slips` in it only those beside which it can be read. */
export function inWords(random, json, slips = null) {
  for (;;) {
    const [before, after] = [random.pick(PROSE), random.pick(['', '', '\n```', ' Good night!', '  '])];
    if (!slips || fits(slips, before, after)) return `${before}${json}${after}`;
  }
}
