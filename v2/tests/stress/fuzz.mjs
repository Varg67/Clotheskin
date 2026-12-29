// The three files of the choices and state.json with random changes: each is valid or said to be damaged, and a valid one, however odd,
// gives a next send that is a quarter hour and not far away. sleep.json is changed in the same way, and a whole start goes over it.
import { DREAMT, NO_DREAM, UNKNOWN } from './dream-model.mjs';
import { MINUTE, Model, QUARTER, REST_BLOCKED_MAX, BLOCKED_MAX, quarterOf } from './model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { TEXT_MAX } from './reading.mjs';
import { DREAMING, FIELDS, PLACE, SLEEP_FILE, sleepsIn, topicOf } from './sleep-model.mjs';
import { KINS, PRIVATE, createWorld, loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1, files: 400000, sleeps: 6000 });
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
  reply: { kinId: 'k1', at: iso(NOW), ms: 5, text: 'a' }, log: [{ slot: iso(NOW), at: iso(NOW), ms: 3, result: 'ok', kinId: 'k1' }],
};
const HOLDS_TIME = new Set(['since', 'until', 'checkedAt', 'wakeAt', 'changedAt', 'lastStartAt', 'lastSlot', 'retrySlot', 'restUntil', 'slot', 'at']);

/** Changes one value of an object, or of one inside it; most times to another time where a time belongs. */
function changeOne(value) {
  const key = random.pick([...Object.keys(value), ...(random.is(0.05) ? ['extra'] : [])]);
  const inner = Array.isArray(value[key]) ? value[key][0] : value[key];
  if (inner && typeof inner === 'object' && random.is(0.6)) changeOne(inner);
  else if (key === 'sending' && random.is(0.6)) value[key] = { slot: random.pick(TIMES), at: random.pick(TIMES), kinId: random.pick(['k1', 'k1', null, 1]) };
  else if (key === 'said') value[key] = random.pick([DREAMT, NO_DREAM, UNKNOWN, null, 1]); // a yes without a dream, or a no with one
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

/** An entry of the log without its Kin is as damaged as one without any other field. A missed send has none, and says so. */
const namesItsKin = ({ kinId }) => kinId === null || typeof kinId === 'string';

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
    if (!state.log.every(namesItsKin)) part.note(part.seed, `a send without its Kin is no damage: ${texts.at(-1)}`);
  } catch (error) {
    part.note(part.seed, `${error}: ${texts.join(' and ')}`);
  }
}

// sleep.json, with a night in it that is over or not, and a dream or none

const NIGHT = {
  isAsleep: true, status: 'confirmed', checkedAt: iso(NOW - QUARTER), since: iso(NOW - 8 * 60 * MINUTE), until: null, wakeAt: null, wakeQuestions: 1,
  isOutfitAsked: true, dream: null, dreamQuestions: 0, earlierDream: null,
};
const OVER = { ...NIGHT, isAsleep: false, until: iso(NOW - 60 * MINUTE) };
const EARLIER = { text: `${PRIVATE} fell`, until: iso(NOW - 6 * 60 * MINUTE) };
const NIGHTS = [
  NIGHT, OVER, { ...OVER, dreamQuestions: 3 }, { ...OVER, dream: { said: DREAMT, text: `${PRIVATE} fell` } }, { ...OVER, dream: { said: NO_DREAM, text: null } },
  { ...OVER, since: iso(NOW - 2 * 60 * MINUTE), earlierDream: EARLIER },
];
const REPLY = { [PLACE]: { place: 'bed', action: 'resting', asleep: 'no' }, [DREAMING]: { dreamed: 'yes', dream: `${PRIVATE} was flying` } };
const CLOCK = new Model({ run: 'running', since: NOW - 60 * MINUTE });

const isCount = (n) => Number.isInteger(n) && n >= 0;

const isEarlierDream = (dream) => dream === null || (typeof dream.text === 'string' && !Number.isNaN(Date.parse(dream.until)));

/** What is wrong with what the app saved of the Kin after a no, or null. */
function wrongSleep(sleep) {
  if (!sleep || !FIELDS.every((name) => name in sleep) || !isCount(sleep.dreamQuestions)) return `the fields ${JSON.stringify(sleep)}`;
  const { isAsleep, dream, earlierDream } = sleep;
  if (isAsleep) return 'it is still asleep after a no';
  if (!isEarlierDream(earlierDream)) return `the earlier dream ${JSON.stringify(earlierDream)}`;
  if (dream === null || ([NO_DREAM, UNKNOWN].includes(dream.said) && dream.text === null)) return null;
  return dream.said === DREAMT && typeof dream.text === 'string' && [...dream.text].length <= TEXT_MAX ? null : `the dream ${JSON.stringify(dream)}`;
}

const sleeps = { 'starts with a changed sleep.json': 0, 'of them with a dream asked': 0, 'files of a sleep started over': 0 };
async function startOver(text) {
  const world = createWorld(app, { t: NOW + MINUTE, tz: 'UTC', isWhole: true });
  world.save({ ...CLOCK.files(), [SLEEP_FILE]: text });
  world.onAsk = (n, question) => ({ text: JSON.stringify(REPLY[topicOf(question)] ?? {}) });
  const end = await world.start();
  const topics = world.asks.map(({ question }) => topicOf(question));
  sleeps['starts with a changed sleep.json'] += 1;
  sleeps['of them with a dream asked'] += topics.includes(DREAMING);
  sleeps['files of a sleep started over'] += world.files.has(app.FILES.SLEEP_DAMAGED);
  if (!end?.ok || topics[0] !== PLACE || topics.length !== 2) return `it ended with ${JSON.stringify(end)} after the questions ${topics}`;
  if (JSON.stringify([end, world.lines]).includes(PRIVATE)) return 'private text in a log';
  return wrongSleep(sleepsIn(world.files.get(SLEEP_FILE))?.[KINS[0].id]);
}
/** Any change, or a night of which one or two times alone are others, so that it can still be read. */
function changedNight() {
  const night = { ...random.pick(NIGHTS) };
  const inFile = (sleep) => ({ v: 1, sleeps: { [KINS[0].id]: sleep } });
  if (random.is(0.4)) return changed(inFile(night));
  for (let times = 1 + random.below(2); times > 0; times -= 1) night[random.pick(['checkedAt', 'since', 'until', 'wakeAt'])] = random.pick(TIMES);
  return JSON.stringify(inFile(night));
}
for (let n = 0; n < part.sleeps; n += 1) {
  const text = changedNight();
  const wrong = await startOver(text).catch((error) => `it threw ${error.stack}`);
  if (wrong) part.note(part.seed, `${wrong}: ${text}`);
}
// a night without one of its fields is damaged
for (const name of FIELDS) {
  const before = sleeps['files of a sleep started over'];
  const text = JSON.stringify({ v: 1, sleeps: { [KINS[0].id]: { ...OVER, [name]: undefined } } });
  const wrong = await startOver(text).catch((error) => `it threw ${error.stack}`);
  if (wrong || sleeps['files of a sleep started over'] === before) part.note(part.seed, `without ${name}: ${wrong ?? 'it is no damage'}`);
}
part.finish({ files: part.files, valid, ...sleeps });
