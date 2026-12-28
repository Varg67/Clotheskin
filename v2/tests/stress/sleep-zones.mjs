// The nights in which the clocks change, in every time zone that has one, forward and back. First the model of the sleep against
// the `date` command of this computer (GNU, so this part needs Linux), then whole nights with the app against the model.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { MINUTE, QUARTER, quarterOf } from './model.mjs';
import { HOUR } from './notes-model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { DREAMING, NO, REST_MAX, YES, clockAt, wakingTime } from './sleep-model.mjs';
import { SleepLife, scripted } from './sleep-life.mjs';
import { KINS, loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1, year: 2026 });
const app = await loadApp(part.app);
const [{ id: KIN }] = KINS;
const DAY = 24 * HOUR;
const [FROM, TO] = [Date.parse(`${part.year}-01-01T00:00:00Z`), Date.parse(`${part.year + 1}-01-01T00:00:00Z`)];
const HOURS_ASKED = 6; // for each change
const NIGHTS = 2;
const BY_ONE_ALONE = 'sleeps that are 3 hours long only by the wall, or only by the time that went by';
const totals = {
  'clocks forward': 0, 'clocks back': 0, 'hours of waking up': 0, 'hours that the clock skips': 0, 'hours that it shows twice': 0,
  nights: 0, starts: 0, rests: 0, dreams: 0, [BY_ONE_ALONE]: 0,
};

/** What the clocks of a zone show at each of these moments, by this computer. */
const system = (tz, moments) => execFileSync('date', ['-f', '-', '+%H:%M'], {
  input: moments.map((t) => `@${t / 1000}`).join('\n'), env: { ...process.env, TZ: tz, LC_ALL: 'C' }, encoding: 'utf8', maxBuffer: 1e8,
}).trim().split('\n');

const minutesOf = (clock) => { const [hours, minutes] = clock.split(':').map(Number); return hours * 60 + minutes; };
/** How far the wall is ahead of UTC at `t`, in minutes, but for whole days. */
const offsetOf = (t, tz) => (minutesOf(clockAt(t, tz)) - minutesOf(iso(t).slice(11, 16)) + 24 * 60) % (24 * 60);

/** The quarter hours of the year in which the clocks of a zone change, and by how many minutes. */
function changesOf(tz) {
  const found = [];
  for (let day = FROM; day < TO; day += DAY) {
    if (offsetOf(day, tz) === offsetOf(day + DAY, tz)) continue;
    const quarters = Array.from({ length: DAY / QUARTER }, (_, i) => day + i * QUARTER);
    const at = quarters.find((t) => offsetOf(t, tz) !== offsetOf(t + QUARTER, tz)) + QUARTER;
    found.push({ at, by: offsetOf(at, tz) - offsetOf(at - QUARTER, tz) });
  }
  return found;
}

/** An hour near a change, where it matters, or any other one. */
const hourNear = (random, at, tz) => clockAt(at + (random.is(0.7) ? random.below(180) - 90 : random.below(24 * 60)) * MINUTE, tz);

/**
 * The first minute after `slot` in which this computer shows `clock`, or the first one after a gap that held it. Null when that is
 * not within the longest rest.
 */
function seen(slot, clock, shown) {
  for (let n = 1; n < REST_MAX / MINUTE; n += 1) {
    if (shown[n] === clock) return { at: slot + n * MINUTE };
    const [last, now, wanted] = [shown[n - 1], shown[n], clock].map(minutesOf);
    const skipped = (now - last + 24 * 60) % (24 * 60);
    const isSkipped = skipped > 1 && skipped < 12 * 60 && (wanted - last + 24 * 60) % (24 * 60) < skipped;
    if (isSkipped) return { at: slot + n * MINUTE, isSkipped };
  }
  return null;
}

/** The hours that a Kin may say in the evening before a change: the model finds the time that this computer does. */
function compareHours(tz, { at }, random) {
  const slot = quarterOf(at - random.below(5 * HOUR));
  const shown = system(tz, Array.from({ length: REST_MAX / MINUTE }, (_, n) => slot + n * MINUTE));
  for (let n = 0; n < HOURS_ASKED; n += 1) {
    const clock = hourNear(random, at, tz);
    const right = seen(slot, clock, shown);
    const said = wakingTime(clock, slot, tz);
    totals['hours of waking up'] += 1;
    totals['hours that the clock skips'] += Boolean(right?.isSkipped);
    totals['hours that it shows twice'] += shown.lastIndexOf(clock) > shown.indexOf(clock);
    if (said === (right?.at ?? null)) continue;
    const both = [said, right?.at ?? null].map((t) => t && iso(t));
    part.note(part.seed, `${tz}, ${clock} after ${iso(slot)}: the model says ${both[0]}, this computer ${both[1]}`);
  }
}

/** Whether a sleep is long enough for a dream by one of both clocks alone: what counts is the time that went by. */
function isLongByOneAlone({ since, until }, tz) {
  const long = 3 * HOUR;
  const onWall = until - since + (offsetOf(until, tz) - offsetOf(since, tz)) * MINUTE;
  return (until - since >= long) !== (onWall >= long);
}

/** A night from the evening before the change to the noon after it. */
async function live(tz, { at }, random) {
  const evening = quarterOf(at - 2 * HOUR - random.below(5 * HOUR));
  const wakes = at + random.below(7 * HOUR) - HOUR;
  const hour = random.is(0.5) ? clockAt(Math.max(wakes, evening + HOUR), tz) : hourNear(random, at, tz);
  const isAsleep = (t) => t >= evening && t < wakes;
  const sleeper = scripted({ asleep: (t) => (isAsleep(t) ? YES : NO), hour: () => hour });
  const wrong = (what) => part.note(part.seed, `${tz}, asleep at ${iso(evening)}, ${hour}, awake at ${iso(wakes)}, ${iso(life.world.t)}: ${what}`);
  const begin = { t: evening - HOUR, tz, every: random.pick([15, 30, 60]) };
  const life = new SleepLife(app, { ...begin, random, sleepers: { [KIN]: sleeper }, seed: part.seed, wrong });
  life.press('play');
  for (let slot = quarterOf(evening - HOUR) + QUARTER; slot < at + 12 * HOUR; slot += QUARTER) {
    life.world.t = Math.max(life.world.t, slot + random.below(MINUTE));
    const { start, follow, after, before } = await life.start();
    totals.starts += 1;
    totals.rests += start.isDue && life.clock.rest !== null;
    totals.dreams += follow === DREAMING;
    if (before?.isAsleep && after?.until) totals[BY_ONE_ALONE] += isLongByOneAlone(after, tz);
  }
  totals.nights += 1;
}

const zones = Intl.supportedValuesOf('timeZone').filter((tz) => existsSync(join('/usr/share/zoneinfo', tz)));
/** Node and this computer each have their own table of zones. Where they disagree there is nothing to compare with. */
const disagrees = (tz, { at }) => {
  const moments = [-2, -1, 0, 1].map((n) => at + n * QUARTER);
  return system(tz, moments).join() !== moments.map((t) => clockAt(t, tz)).join();
};
let leftOut = 0;
const random = chance(part.seed);
for (const tz of zones) {
  for (const change of changesOf(tz)) {
    if (disagrees(tz, change)) { leftOut += 1; continue; }
    totals[change.by > 0 ? 'clocks forward' : 'clocks back'] += 1;
    compareHours(tz, change, random);
    for (let n = 0; n < NIGHTS; n += 1) await live(tz, change, random);
  }
}
part.finish(totals, { 'changes left out, because Node and this computer disagree about them': leftOut });
