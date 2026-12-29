// The two notes that the app wants by itself, the one of a sleep and the one of its dream, while one of them fails in every known
// way: the real `node main.js` and the official `kin`, over HTTP with a platform on this computer. The other must be told, or taken
// back, all the same, the question goes out, and the next start does what is left. By docs/modules/communication.md, sleep.md and
// dream.md. faults.mjs does the same with a pretend module and every call of the notes; here nothing pretends but the platform.
import { FILES } from '../../src/core/saved.js';
import { SCHEDULE, TIME_ZONE, inOneQuarter, officialKin, openHome } from './app-process.mjs';
import { DREAMT } from './dream-model.mjs';
import { checkNotes } from './faults-notes.mjs';
import { Model, QUARTER, quarterOf } from './model.mjs';
import { DREAM, HOUR, SLEEP, TAKE_BACK, TELL } from './notes-model.mjs';
import { inParallel } from './parallel.mjs';
import { APP, iso, openPart } from './part.mjs';
import { FAULTS, openPlatform } from './platform.mjs';
import { NO, PLACE, SLEEP_FILE, YES, notesAt, sleepFile, topicOf } from './sleep-model.mjs';
import { KINS, PRIVATE, createWorld, loadApp } from './world.mjs';

const part = openPart({ app: APP, only: 'all' }, { shown: 60 });
const app = await loadApp(part.app);
const home = openHome(officialKin());
const AT_ONCE = 8; // most of a run is waiting
const ROOM_MS = 60000; // for a run in its quarter hour
const [{ id: KIN }] = KINS;
const KEYS = [SLEEP, DREAM];
const LEFT = 20; // hours that the notes of the night before still have

const REFUSED = ['400', '401', '403', '404', '408', '429', '500', '502', '503', '504', 'reset', 'never'];
const ANSWERED = ['cut', 'empty', 'half', 'garbage', 'huge', 'slow']; // the call worked, whatever its answer looks like
const HOW = [...REFUSED, 'lost', ...ANSWERED];

/** The Kin slept a night, woke up an hour ago and told its dream. While it `isAsleep` again both notes about that go. */
function recordAt(now, isAsleep) {
  const until = quarterOf(now) - HOUR;
  const text = `${PRIVATE} was flying`;
  const night = { since: until - 8 * HOUR, until, wakeAt: null, isAsleep: false, dream: { said: DREAMT, text } };
  const again = { since: quarterOf(now) - QUARTER, until: null, wakeAt: quarterOf(now) + 5 * HOUR, isAsleep: true, dream: null };
  const both = { status: 'confirmed', checkedAt: quarterOf(now) - QUARTER, wakeQuestions: 1, isOutfitAsked: true };
  if (isAsleep) return { ...both, ...again, dreamQuestions: 0, earlierDream: { text, until } };
  return { ...both, ...night, dreamQuestions: 1, earlierDream: null };
}

const replyTo = (isAsleep) => ({ question }) => JSON.stringify(topicOf(question) === PLACE
  ? { same_place: 'no', place: `${PRIVATE} bedroom`, action: 'resting', asleep: isAsleep ? YES : NO }
  : { same_outfit: 'no', upper: 'a shirt', lower: 'jeans', shoes: 'none', accessories: 'none' });

/** The platform before a run. `told`: the notes that the Kin has of the night before. */
async function platformAt(now, told) {
  const isAsleep = told !== null;
  const written = Object.entries(told ?? {}).map(([key, { text }]) => [key, { text, until: iso(now + LEFT * HOUR), sure: true }]);
  const last = iso(quarterOf(now) - QUARTER);
  const platform = await openPlatform({
    files: {
      ...new Model({ run: 'running', every: 15, since: now - 24 * HOUR }).files(),
      [FILES.STATE]: JSON.stringify({ v: 1, lastSlot: last, log: [{ slot: last, at: last, ms: 5000, result: 'ok', kinId: KIN }] }),
      [SLEEP_FILE]: sleepFile({ [KIN]: recordAt(now, isAsleep) }),
      ...(told && { [FILES.SCENE]: JSON.stringify({ v: 1, told: { [KIN]: Object.fromEntries(written) } }) }),
    },
    kins: KINS,
  });
  platform.drawers.attach(KINS.map(({ id }) => id));
  for (const [key, { text }] of written) platform.drawers.receive({ kinId: KIN, key, text, hours: LEFT + 1 }, now - HOUR);
  platform.reply = replyTo(isAsleep);
  return platform;
}

/** What the Kin knows after the run, when the call for the note under `key` went wrong in this way. */
function rightOf(what, key, how) {
  const other = KEYS.filter((one) => one !== key);
  const isDone = !REFUSED.includes(how);
  const failed = ANSWERED.includes(how) ? null : { do: what, key };
  if (what === TELL) return { knows: isDone ? KEYS : other, failed };
  return { knows: isDone ? [] : [key], failed };
}

const totals = { runs: 0, 'notes that went wrong': 0 };

/** The next start, with everything well: the Kin knows both, or none. */
async function checkNext(platform, { what, now, wanted }, same) {
  const world = createWorld(app, { t: quarterOf(now) + QUARTER, tz: TIME_ZONE, isWhole: true });
  const onAsk = (n, question) => ({ text: platform.reply({ question }) });
  Object.assign(world, { files: new Map(platform.files), drawers: platform.drawers, onAsk });
  await world.start();
  const known = world.drawers.at(world.t).map(({ key, text }) => [key, text]).sort();
  same('what the Kin knows after the next start', JSON.stringify(known), JSON.stringify(what === TELL ? wanted : []));
}

async function oneRun(what, key, how) {
  const name = `${what} ${key}, ${how}`;
  const said = new Set();
  const same = (of, is, should) => { if (String(is) !== String(should)) said.add(`${of}: ${is}, right is ${should}`); };
  await inOneQuarter(ROOM_MS);
  const now = Date.now();
  const notes = notesAt(recordAt(now, false), { t: now, tz: TIME_ZONE });
  const wanted = Object.entries(notes).map(([one, { text }]) => [one, text]).sort();
  const platform = await platformAt(now, what === TELL ? null : notes);
  let hits = 0;
  platform.fault = ({ call, body }) => {
    if (call !== 'tell' || body.key !== key) return null;
    hits += 1;
    return FAULTS[how];
  };
  const right = rightOf(what, key, how);
  try {
    const run = await home.run(part.app, { env: platform.envOf('both'), event: SCHEDULE });
    same('the exit code', run.code, 0);
    if (run.said.includes(PRIVATE)) said.add(`private text in the log: ${run.said}`);
    if (hits === 0) said.add('nothing called for this note');
    checkNotes(platform, { ...right, copied: false }, now, same);
    for (const { key: one, text } of platform.drawers.at(Date.now())) same(`the text of ${one}`, text, notes[one]?.text);
    same('questions of the clock', platform.calls.filter(({ call, body }) => call === 'ask' && topicOf(body.question) === PLACE).length, 1);
    await checkNext(platform, { what, now, wanted }, same);
  } catch (error) {
    said.add(`it threw ${error.stack}`);
  }
  platform.close();
  totals.runs += 1;
  totals['notes that went wrong'] += Math.min(1, hits);
  if (said.size) part.note(null, `${name}: ${[...said].join('; ')}`);
}

const runs = [TELL, TAKE_BACK].flatMap((what) => KEYS.flatMap((key) => HOW.map((how) => [what, key, how])))
  .filter(([what, key, how]) => part.only === 'all' || part.only === `${what} ${key}, ${how}`);
await inParallel(runs, (run) => oneRun(...run), AT_ONCE);
home.remove();
part.finish(totals);
