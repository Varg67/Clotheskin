// The real panel joined to the real run, for hours that pass in a minute: every minute its clock must show what the `date`
// command says, and its next send and countdown what the rules say. The hours cross midnight or a change of the clocks.
/* global document */
import { execFileSync } from 'node:child_process';
import { START_DELAY_MS } from '../../src/core/kindroid.js';
import { FILES } from '../../src/core/saved.js';
import { openPanel, readChoice } from './browser.mjs';
import { EVERY, MINUTE, Model, QUARTER, quarterOf } from './model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { createWorld, loadApp } from './world.mjs';

const DAYS = {
  newYear: { tz: 'America/Sao_Paulo', from: '2027-01-01T01:33:20Z' },
  autumn: { tz: 'America/New_York', from: '2026-11-01T04:10:00Z' },
  spring: { tz: 'Europe/London', from: '2027-03-27T23:10:00Z' },
};
const part = openPart({ app: APP, seed: 1, day: Object.keys(DAYS), hours: 3 });
const { tz, from } = DAYS[part.day];
const app = await loadApp(part.app);
const random = chance(part.seed);
const wrong = (t, what) => part.note(part.seed, `${iso(t)} ${what}`);
const SETTLED_MS = 125000; // the panel has read the record again by then
const DASH = '\u2014';

let t = Date.parse(from);
const world = createWorld(app, { t, tz });
const model = new Model();
model.play(t - MINUTE);
const files = { ...model.files(), [FILES.STATE]: JSON.stringify({ ...app.readState(null), tz }) };
world.files.set(FILES.STATE, files[FILES.STATE]);
const panel = await openPanel(part.app, { t, files, onError: (message) => wrong(t, `an error in the page: ${message}`) });
const pass = async (ms) => { await panel.pass(ms); t += ms; };

const read = async () => ({
  ...await readChoice(panel),
  ...await panel.frame.evaluate(() => {
    const text = (id) => document.getElementById(id).textContent;
    const angle = (id) => parseFloat(document.getElementById(id).style.getPropertyValue('--angle'));
    return {
      time: text('time') + text('seconds'), date: text('date'), next: text('next'), countdown: text('countdown'),
      hands: ['hour-hand', 'minute-hand', 'second-hand'].map(angle),
    };
  }),
});
const countElements = () => panel.frame.evaluate(() => document.querySelectorAll('*').length);

/** One start of the app, with the files of the panel. */
async function start() {
  world.t = t;
  world.save(await panel.choices());
  const isDue = model.isDue(t);
  if (isDue) { model.began(t); model.replied(); }
  const before = world.asks.length;
  await world.start();
  if ((world.asks.length > before) !== isDue) wrong(t, `a send is due: the rules say ${isDue}`);
  await panel.setFile(FILES.STATE, world.files.get(FILES.STATE));
}

async function press() {
  const what = random.pick(['play', 'play', 'play', 'pause', 'stop', 'slide', 'slide']);
  if (what !== 'slide') {
    await panel.tap(what);
    if (what !== 'play' || model.run !== 'running') model[what](t);
    return;
  }
  const step = random.pick([-1, 1]);
  await panel.slide(step > 0 ? 'ArrowRight' : 'ArrowLeft');
  const every = EVERY[EVERY.indexOf(model.every) + step];
  if (every) model.slide(every, t);
}

/** `date` in the zone, for all moments at once. */
const system = (moments) => execFileSync('date', ['-f', '-', '+%H:%M:%S|%A %-d %B|%H:%M|%-d %b'], {
  input: moments.map((moment) => `@${Math.floor(moment / 1000)}`).join('\n'), env: { ...process.env, TZ: tz, LC_ALL: 'C' }, encoding: 'utf8',
}).trim().split('\n').map((line) => line.split('|'));

function countdownTo(ms) {
  const seconds = Math.ceil(ms / 1000);
  if (seconds >= 3600) return `in ${Math.floor(seconds / 3600)} h ${String(Math.floor(seconds / 60) % 60).padStart(2, '0')} min`;
  return seconds < 60 ? `in ${seconds} s` : `in ${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, '0')} s`;
}

/** The hands, in degrees, for a time as hh:mm:ss. */
function handsAt(clock) {
  const [h, m, s] = clock.split(':').map(Number);
  return [(h % 12) * 30 + m / 2, m * 6 + s / 10, s * 6];
}

function compare({ at, shown, chosen, next, isSettled }, [clock, date, , day], [, , nextClock, nextDay]) {
  const same = (name, said, right) => { if (said !== right) wrong(at, `${name}: it shows ${said}, right is ${right}`); };
  same('time', `${shown.date.replace(',', '')} ${shown.time}`, `${date} ${clock}`);
  const right = handsAt(clock);
  if (shown.hands.some((angle, i) => !(Math.abs(angle - right[i]) < 0.01))) wrong(at, `hands: ${shown.hands}, right is ${right}`);
  same('choice', `${shown.run} ${shown.every}`, chosen);
  if (!isSettled) return;
  if (next === null) { same('next send', shown.next, DASH); return; }
  same('next send', shown.next, nextDay === day ? nextClock : `${nextDay}, ${nextClock}`);
  if (next > at) same('countdown', shown.countdown, countdownTo(next - at));
}

const rows = [];
await pass(3000); // the panel reads its files
const elements = await countElements();
const end = t + part.hours * 60 * MINUTE;
const nextStart = () => quarterOf(t) + QUARTER + random.below(START_DELAY_MS);
let due = nextStart();
let startedAt = 0;
while (t < end) {
  await pass(Math.min(MINUTE, due - t));
  if (t === due) {
    await start();
    startedAt = t;
    due = nextStart();
  } else {
    if (random.is(0.05)) {
      await press();
      await pass(Math.min(2000, due - t)); // it saves
    }
    rows.push({ at: t, shown: await read(), chosen: `${model.run} ${model.every}`, next: model.next(), isSettled: t - startedAt > SETTLED_MS });
  }
}
const grown = await countElements() - elements;
if (grown > 80) wrong(t, `the page grew by ${grown} elements`);
await panel.close();
const [now, next] = [system(rows.map(({ at }) => at)), system(rows.map((row) => row.next ?? 0))];
rows.forEach((row, i) => compare(row, now[i], next[i]));
part.finish({ hours: part.hours, sends: world.asks.length, readings: rows.length });
