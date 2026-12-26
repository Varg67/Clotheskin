// The three files of the choices and state.json with random changes: each is valid or said to be damaged, and a valid one, however odd,
// gives a next send that is a quarter hour and not far away.
import { MINUTE, Model, QUARTER, REST_BLOCKED_MAX, BLOCKED_MAX, quarterOf } from './model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1, files: 400000 });
const app = await loadApp(part.app);
const random = chance(part.seed);
const NOW = Date.parse('2026-08-01T10:00:00Z');

const FAR = ['+010000-01-01T00:00:00.000Z', '+275760-09-13T00:00:00.000Z', '-000001-01-01T00:00:00.000Z', '9999-01-01T00:00:00.000Z'];
const AROUND = [-7 * 24 * 60, -60, -15, 0, 15, 30, 60, 75, 90, 12 * 60, 13 * 60, 7 * 24 * 60]; // minutes from now
const TIMES = [null, ...FAR, ...AROUND.map((minutes) => iso(NOW + minutes * MINUTE))];
/** New ones every time: a later change may go into the list or the object. */
const odd = () => [null, undefined, NaN, 0, -1, 1, 1.5, 1e21, '', 'x', 'running', 'stopped', 'ok', 'offline', 'connection', true, [], {},
  '2026-08-01', '2026-08-01T10:00:00+03:00', iso(NOW + 1)];
const BROKEN = ['', '"', '}', '\\', '\u0000'];

const CHOICES = Object.values(new Model({ run: 'running', since: NOW - 60 * MINUTE }).files()).map((text) => JSON.parse(text));
const STATE = {
  v: 1, version: '2', tz: 'UTC', lastStartAt: iso(NOW), sending: null, lastSlot: iso(NOW - 30 * MINUTE), failures: 1, retrySlot: iso(NOW + QUARTER), restUntil: iso(NOW + 7 * 60 * MINUTE), problem: 'connection',
  reply: { kinId: 'k1', at: iso(NOW), ms: 5, text: 'a' }, log: [{ slot: iso(NOW), at: iso(NOW), ms: 3, result: 'ok' }],
};
const HOLDS_TIME = new Set(['since', 'changedAt', 'lastStartAt', 'lastSlot', 'retrySlot', 'restUntil', 'slot', 'at']);

/** Changes one value of an object, or of one inside it; most times to another time where a time belongs. */
function changeOne(value) {
  const key = random.pick([...Object.keys(value), ...(random.is(0.05) ? ['extra'] : [])]);
  const inner = Array.isArray(value[key]) ? value[key][0] : value[key];
  if (inner && typeof inner === 'object' && random.is(0.6)) changeOne(inner);
  else if (key === 'sending' && random.is(0.6)) value[key] = { slot: random.pick(TIMES), at: random.pick(TIMES), kinId: random.pick(['k1', 'k1', null, 1]) };
  else if (random.is(0.05)) delete value[key];
  else value[key] = random.pick(HOLDS_TIME.has(key) && random.is(0.8) ? TIMES : odd());
}

function changed(original) {
  const value = JSON.parse(JSON.stringify(original));
  for (let n = 1 + random.below(3); n > 0; n -= 1) changeOne(value);
  const text = JSON.stringify(value);
  if (!random.is(0.1)) return text;
  const at = random.below(text.length);
  return text.slice(0, at) + random.pick(BROKEN) + text.slice(at + random.below(4));
}

/** The contents, or null when the file is said to be damaged. Any other error is thrown. */
function opened(read, text) {
  try {
    return read(text);
  } catch (error) {
    if (error instanceof app.DamagedFile) return null;
    throw error;
  }
}

/** What the clock makes of files that are not damaged. */
function check(settings, state) {
  const closed = app.closeCutOff(state);
  const now = new Date(NOW + random.below(150 * MINUTE));
  const isDue = app.isDue(settings, closed, now);
  const next = app.nextSlot(settings, closed, now);
  const missed = app.missedSends(settings, closed, now);
  if (typeof isDue !== 'boolean') return 'it cannot say whether a send is due';
  if (isDue && closed.lastSlot === iso(quarterOf(Number(now)))) return 'it sends twice in a quarter hour';
  if (!Number.isSafeInteger(missed) || missed < 0) return `${missed} missed sends`;
  if (next === null) return settings.run === 'running' ? 'nothing is planned' : null;
  if (iso(Date.parse(next)) !== next || Date.parse(next) % QUARTER !== 0) return `the next send is at ${next}`;
  const minutes = (Date.parse(next) - now) / MINUTE;
  const isResting = next === closed.restUntil;
  return minutes > (isResting ? REST_BLOCKED_MAX : BLOCKED_MAX) ? `the next send is ${minutes} minutes away` : null;
}

let valid = 0;
const READERS = [app.readRun, app.readInterval, app.readChosenKin, app.readState];
const SAVED = [...CHOICES, STATE];
for (let n = 0; n < part.files; n += SAVED.length) {
  const texts = SAVED.map(changed);
  try {
    const contents = READERS.map((read, i) => opened(read, texts[i]));
    valid += contents.filter((one) => one !== null).length;
    const [run, interval, chosenKin, state] = contents.map((one, i) => one ?? READERS[i](JSON.stringify(SAVED[i])));
    const wrong = check(app.joined({ run, interval, chosenKin }), state);
    if (wrong) part.note(part.seed, `${wrong}: ${texts.join(' and ')}`);
  } catch (error) {
    part.note(part.seed, `${error}: ${texts.join(' and ')}`);
  }
}
part.finish({ files: part.files, valid });
