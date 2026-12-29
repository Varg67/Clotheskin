// The real `node main.js` and the official `kin` under load: many starts in a row, files at their largest, and a container
// that takes ten seconds to start while the Kin never answers. Time and memory must not grow, no file may stay behind, and
// every run must end in its time. The slow container is waited for in real time: it takes nearly two minutes.
//   node v2/tests/stress/app-load.mjs [--starts 1000]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { FILES } from '../../src/core/saved.js';
import { SCHEDULE, officialKin, openHome } from './app-process.mjs';
import { DREAMT } from './dream-model.mjs';
import { LOG_LENGTH, MINUTE, Model, QUARTER, quarterOf } from './model.mjs';
import { inParallel } from './parallel.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { FAULTS, openPlatform } from './platform.mjs';
import { TEXT_MAX } from './reading.mjs';
import { DREAMING, SLEEP_FILE, sleepFile, sleepsIn, topicOf } from './sleep-model.mjs';
import { KINS, PRIVATE, loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1, starts: 160 }); // the default is a sample: a thousand take minutes
const app = await loadApp(part.app);

const LANES = 4;
const SLOWER = 2; // the last starts against the first ones: how much is still chance
const BIGGER = 1.2;
const RUN_MAX = 2 * MINUTE; // Kindroid ends the run then, and it counts from the start of the container
const SLOW_CONTAINER = 10000;
const [KIN] = KINS;
const KIN_TEST = { trigger: 'action', action: 'test_kin', input: { kinId: KIN.id } };

const replyTo = (say) => ({ question }) => {
  if (topicOf(question) === DREAMING) return JSON.stringify({ dreamed: 'yes', dream: say });
  if (question.includes('"upper"')) return JSON.stringify({ same_outfit: 'no', upper: say, lower: say, shoes: say, accessories: say });
  return JSON.stringify({ same_place: 'no', place: say, action: say, asleep: 'no' });
};
const choices = (now) => new Model({ run: 'running', every: 15, since: quarterOf(now) - 1 }).files(); // Play was just before
const middle = (numbers) => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)];
const megabytes = (kilobytes) => Math.round(kilobytes / 1024);
const totals = { starts: 0, questions: 0, 'runs with the largest files': 0, 'runs in a slow container': 0 };
const more = { 'MB at the most': 0, 'ms for a usual start': 0 };

/** One run, with what it took: { code, said, ms, memory }, the memory in KB. */
async function measured(home, platform, { t = Date.now(), event = SCHEDULE, env = {} } = {}) {
  const report = join(home.folder, 'memory');
  const startedAt = Date.now();
  const run = await home.run(part.app, { event, env: { ...platform.envOf('load'), STRESS_SHIFT_MS: t - startedAt, STRESS_REPORT: report, ...env } });
  const memory = Number(readFileSync(report, 'utf8'));
  more['MB at the most'] = Math.max(more['MB at the most'], megabytes(memory));
  return { ...run, ms: Date.now() - startedAt, memory };
}

/** Saves as fast as they come: what the limit of a save a second does is the matter of faults.mjs. */
function withoutLimit() {
  let now = 0;
  return () => { now += MINUTE; return now; };
}

// Many starts in a row, each with a send

async function lane(seed) {
  const wrong = (what) => part.note(seed, what);
  const home = openHome(officialKin());
  const first = quarterOf(Date.now()) + chance(seed).below(96) * QUARTER;
  const platform = await openPlatform({ files: choices(first), kins: KINS });
  Object.assign(platform, { reply: replyTo(`${PRIVATE} garden`), now: withoutLimit() });
  const runs = [];
  for (let n = 0; n < Math.ceil(part.starts / LANES); n += 1) {
    runs.push(await measured(home, platform, { t: first + n * QUARTER + 1000 }));
    const { log, lastSlot } = app.readState(platform.files.get(FILES.STATE));
    if (runs.at(-1).code !== 0 || lastSlot !== iso(first + n * QUARTER) || log[0].result !== 'ok') wrong(`start ${n + 1} went wrong: ${runs.at(-1).said}`);
    if (log.length !== Math.min(n + 1, LOG_LENGTH)) wrong(`a log of ${log.length} after ${n + 1} sends`);
  }
  const quarter = Math.ceil(runs.length / 4);
  for (const [name, most] of [['ms', SLOWER], ['memory', BIGGER]]) {
    const [early, late] = [runs.slice(0, quarter), runs.slice(-quarter)].map((some) => middle(some.map((run) => run[name])));
    if (late > early * most) wrong(`${name} went from ${early} to ${late}`);
  }
  if (home.leftovers().length) wrong(`temporary files stay behind: ${home.leftovers()}`);
  totals.starts += runs.length;
  totals.questions += platform.calls.filter(({ call }) => call === 'ask').length;
  more['ms for a usual start'] = Math.max(more['ms for a usual start'], middle(runs.map(({ ms }) => ms)));
  platform.close();
  home.remove();
}

// Files at their largest: a long reply, a full log, and a place, an outfit and a sleep with a dream of very many Kins. The chosen one
// wakes up from a night, so it is asked for its dream, and one start later for the outfit

const MANY_KINS = 1000;
const LONG = 'word '.repeat(20000); // 100 KB, far more than a Kin writes

function largestFiles(now) {
  const slots = Array.from({ length: LOG_LENGTH }, (_, i) => iso(quarterOf(now) - (i + 1) * QUARTER));
  const seen = { since: slots[0], checkedAt: slots[0], status: 'confirmed' };
  const ids = [KIN.id, ...Array.from({ length: MANY_KINS }, (_, i) => `kin-${i}`)];
  const byKin = (of) => Object.fromEntries(ids.map((id) => [id, { ...of, ...seen }]));
  const say = 'x'.repeat(200);
  const asleep = {
    ...seen, isAsleep: true, since: iso(quarterOf(now) - 8 * 60 * MINUTE), until: null, wakeAt: null, wakeQuestions: 0,
    isOutfitAsked: false, dream: null, dreamQuestions: 0, earlierDream: null,
  };
  const awake = { ...asleep, isAsleep: false, until: slots[0], dream: { said: DREAMT, text: 'x'.repeat(TEXT_MAX) } };
  return {
    ...choices(now),
    [FILES.STATE]: JSON.stringify({
      v: 1, lastSlot: slots[0], reply: { kinId: KIN.id, at: slots[0], ms: 75000, text: LONG }, log: slots.map((slot) => ({ slot, at: slot, ms: 75000, result: 'interrupted', kinId: KIN.id })),
    }),
    [FILES.PLACE]: JSON.stringify({ v: 1, places: byKin({ place: say, action: say, actionAt: slots[0] }) }),
    [FILES.OUTFIT]: JSON.stringify({ v: 1, outfits: byKin({ upper: say, lower: say, shoes: say, accessories: say }) }),
    [SLEEP_FILE]: sleepFile(Object.fromEntries(ids.map((id) => [id, id === KIN.id ? asleep : awake]))),
  };
}

/** The start after the one with the dream asks for the outfit. */
async function outfitAfter(home, platform, { t, wrong }) {
  const next = await measured(home, platform, { t });
  const { outfits } = JSON.parse(platform.files.get(FILES.OUTFIT));
  if (next.code !== 0 || outfits[KIN.id].upper !== 'garden') wrong(`the outfit was not asked one start later: ${next.said}`);
}

async function largest() {
  const wrong = (what) => part.note(part.seed, `with the largest files: ${what}`);
  const now = quarterOf(Date.now()) + QUARTER;
  const home = openHome(officialKin());
  const platform = await openPlatform({ files: largestFiles(now), kins: KINS });
  Object.assign(platform, { reply: (body) => `${replyTo('garden')(body)}${LONG}`, now: withoutLimit() });
  const run = await measured(home, platform, { t: now + 1000 });
  const dreamt = platform.calls.filter(({ call, body }) => call === 'ask' && topicOf(body.question) === DREAMING).length;
  const [place, outfit] = [FILES.PLACE, FILES.OUTFIT].map((name) => JSON.parse(platform.files.get(name)));
  const sleeps = sleepsIn(platform.files.get(SLEEP_FILE));
  const { log, lastSlot } = app.readState(platform.files.get(FILES.STATE));
  if (run.code !== 0 || lastSlot !== iso(now) || log[0].result !== 'ok') wrong(`the send went wrong: ${JSON.stringify(log[0])} ${run.said}`);
  if (Object.keys(place.places).length !== MANY_KINS + 1 || Object.keys(outfit.outfits).length !== MANY_KINS + 1) wrong('other Kins were lost');
  if (Object.keys(sleeps).length !== MANY_KINS + 1 || sleeps[KIN.id].isAsleep) wrong(`the sleep of ${Object.keys(sleeps).length} Kins, or it did not wake up`);
  const { dream } = sleeps[KIN.id];
  if (dreamt !== 1 || dream?.text !== 'garden') wrong(`${dreamt} questions about the dream, and ${JSON.stringify(dream)} is saved`);
  await outfitAfter(home, platform, { t: now + QUARTER + 1000, wrong });
  if (home.leftovers().length) wrong(`temporary files stay behind: ${home.leftovers()}`);
  totals['runs with the largest files'] += 1;
  platform.close();
  home.remove();
}

// A container that starts slowly, and a Kin that never answers: the longest that a run can take

/** `inside`: the wait is part of the process, so the app can count it. `outside`: it was over before the process began. */
const SLOW = [
  { name: 'a send, slow inside', inside: SLOW_CONTAINER, most: RUN_MAX },
  { name: 'a send, slow outside', outside: SLOW_CONTAINER, most: RUN_MAX },
  { name: 'a test with the Kin, slow inside', inside: SLOW_CONTAINER, most: MINUTE, event: KIN_TEST },
];

async function slow({ name, inside = 0, outside = 0, most, event }) {
  const wrong = (what) => part.note(part.seed, `${name}: ${what}`);
  const home = openHome(officialKin());
  const platform = await openPlatform({ files: choices(Date.now()), kins: KINS });
  platform.fault = ({ call }) => (call === 'ask' ? FAULTS.never : null);
  await pause(outside);
  const run = await measured(home, platform, { event, env: { STRESS_START_MS: inside } });
  if (run.ms + outside > most) wrong(`it took ${run.ms + outside} ms, and may take ${most}`);
  const end = platform.calls.findLast(({ call }) => call === 'end');
  if (run.code !== 0 || !end) wrong(`it had no end: ${run.code} ${run.said}`);
  if (event && JSON.parse(end.body.summary).result !== 'slow') wrong(`the test says ${end.body.summary}`);
  if (!event && app.readState(platform.files.get(FILES.STATE)).log[0]?.result !== 'slow') wrong('the send is not noted as slow');
  if (home.leftovers().length) wrong(`temporary files stay behind: ${home.leftovers()}`);
  totals['runs in a slow container'] += 1;
  platform.close();
  home.remove();
}

const lanes = Array.from({ length: LANES }, (_, i) => () => lane(part.seed + i));
const work = [...SLOW.map((one) => () => slow(one)), largest, ...lanes];
await inParallel(work, (one) => one().catch((error) => part.note(part.seed, `it threw ${error.stack}`)), work.length);
part.finish(totals, more);
