// Every time zone, over ten years: a quarter hour is a quarter hour there, and the times that the panel shows and the Kin is
// told are the ones of the `date` command (GNU, so this part needs Linux). Node and the system each have their own table of
// zones. Where the two disagree there is nothing to compare the app with: such a zone is left out and named.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { directed } from '../../src/core/communication/directive.js';
import { timesIn } from '../../src/screen/times.js';
import { MINUTE, QUARTER, quarterOf } from './model.mjs';
import { chance, iso, openPart } from './part.mjs';

const part = openPart({ seed: 1 });
const random = chance(part.seed);
const [FROM, TO] = [Date.parse('2026-01-01T00:00:00Z'), Date.parse('2036-01-01T00:00:00Z')];
const STEP = 7 * 24 * 60 * MINUTE + QUARTER; // every week, and another time of the day
const SAMPLES = 12;

const all = Intl.supportedValuesOf('timeZone');
const known = all.filter((zone) => existsSync(join('/usr/share/zoneinfo', zone))); // `date` takes an unknown name for UTC

/** The first quarter hour that is none on the clocks of a zone, or null. */
function oddQuarter(times) {
  for (let t = FROM; t < TO; t += STEP) if (Number(times.time(quarterOf(t)).slice(3)) % 15 !== 0) return times.time(quarterOf(t));
  return null;
}

const system = (zone, moments, format) => execFileSync('date', ['-f', '-', `+${format}`], {
  input: moments.map((t) => `@${t / 1000}`).join('\n'), env: { ...process.env, TZ: zone, LC_ALL: 'C' }, encoding: 'utf8',
}).trim().split('\n').map((line) => line.split('|'));

const weeks = Array.from({ length: Math.floor((TO - FROM) / STEP) }, (_, i) => FROM + i * STEP);

/** Whether Node, asked without the app, and the system know the same offset from UTC at all these moments. */
function haveSameTable(zone, moments) {
  const node = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' });
  const offset = (t) => node.formatToParts(t).find(({ type }) => type === 'timeZoneName').value.slice('GMT'.length) || '+00:00';
  return system(zone, moments, '%:z').every(([right], i) => right === offset(moments[i]));
}

const disagree = [];
for (const zone of known) {
  const times = timesIn(zone);
  const odd = oddQuarter(times);
  if (odd) part.note(part.seed, `${zone}: a quarter hour is ${odd} there`);
  const moments = Array.from({ length: SAMPLES }, () => FROM + random.below((TO - FROM) / 1000) * 1000);
  if (!haveSameTable(zone, [...weeks, ...moments])) {
    disagree.push(zone);
    continue;
  }
  system(zone, moments, '%H:%M:%S|%A %-d %B|%A, %H:%M').forEach(([clock, date, told], i) => {
    const { lines } = directed({ topic: 'x', saved: null, lines: [], still: '', fields: {} }, { tz: zone, now: new Date(moments[i]) });
    const shown = [times.seconds(moments[i]), times.date(moments[i]).replace(',', ''), lines.at(-1)];
    const right = [clock, date, `It is ${told}.`];
    if (shown.join() !== right.join()) part.note(part.seed, `${zone} at ${iso(moments[i])}: the app says ${shown}, the system ${right}`);
  });
}
const compared = known.length - disagree.length;
part.finish({ zones: compared, moments: compared * SAMPLES }, {
  'names left out, which this system does not have': all.length - known.length,
  [`left out, because Node and this system disagree about them (${disagree.join(', ') || 'none'})`]: disagree.length,
});
