// The stress battery of the clock, its connection, the notes to the Kin and its sleep: a little more than an hour, and exit code 1
// when any part finds something wrong.
//   node v2/tests/stress/run.mjs [--against <git revision> [--explain notes|files|lock|sleep]] [--seed <number>]
// `--against` compares with an older version too, `--explain` names what was changed on purpose since then. `--seed` gives
// other days than the usual ones. The parts that need the official `kin` find it with KIN_CLI, and those in WebKit and
// Firefox find them in the folder ENGINES_PATH, where Playwright has put them.
import { parseArgs } from 'node:util';
import { ENGINES, hasEngine } from './browser.mjs';
import { MINUTE } from './model.mjs';
import { inParallel, runPart } from './parallel.mjs';

const { values } = parseArgs({ options: { against: { type: 'string' }, explain: { type: 'string' }, seed: { type: 'string', default: '1' } } });
const seed = Number(values.seed);

const CHAOS = { parts: 4, worlds: 285 }; // 5,000 days in all
/**
 * The groups of mutants.mjs, each in so many shares that none takes more than some 18 minutes beside three others.
 * `panel` needs the official `kin`.
 */
const BROKEN = { clock: 1, outfit: 1, connection: 1, notes: 3, prompts: 1, sleep: 5, cards: 2, regress: 2 };
const LONGEST_MUTANTS_MS = 30 * MINUTE; // each broken copy is judged by whole parts
const mutantsOf = (group, shares = 1) => Array.from({ length: shares }, (_, i) => (
  ['mutants.mjs', '--group', group, ...(shares > 1 ? ['--share', i + 1, '--of', shares] : [])]));
const PARTS = [
  ...Object.entries(BROKEN).flatMap(([group, shares]) => mutantsOf(group, shares)),
  ['rules.mjs', '--worlds', 200],
  ['rules.mjs', '--worlds', 150, '--outfit'],
  ['rules.mjs', '--quiet', '--worlds', 4, '--days', 200],
  ...Array.from({ length: CHAOS.parts }, (_, i) => ['chaos.mjs', '--worlds', CHAOS.worlds, '--seed', seed + i * CHAOS.worlds]),
  ['stories.mjs'],
  ['sleep.mjs', '--worlds', 800],
  ['sleep-answers.mjs', '--worlds', 600],
  ...['usual', 'broken', 'still asleep'].map((night) => ['sleep-night.mjs', '--night', night]),
  ['sleep-zones.mjs'],
  ['chaos.mjs', '--sleep', '--worlds', 1300],
  ['notes.mjs', '--worlds', 200],
  ['notes-chaos.mjs', '--worlds', 1000],
  ['notes-chaos.mjs', '--worlds', 1000, '--clock', 'wrong'],
  ['notes-quiet.mjs', '--worlds', 6],
  ['notes-cost.mjs', '--worlds', 500],
  ['notes-cost.mjs', '--worlds', 200, '--calls', 'usual'],
  ['notes-grid.mjs'],
  ['prompts.mjs'],
  ['kill.mjs', '--worlds', 130],
  ['panel-day.mjs', '--day', 'newYear'],
  ['panel-day.mjs', '--day', 'autumn'],
  ['panel-day.mjs', '--day', 'spring'],
  ['panel-storm.mjs'],
  ['panel-asleep.mjs'],
  ['panel-play.mjs'],
  ['panel-stories.mjs'],
  ...['right', 'slow', 'fast'].map((phone) => ['panel-clock.mjs', '--phone', phone]),
  ['panel-tests.mjs'],
  ['panel-light.mjs'],
  ['light.mjs'],
  ['browsers.mjs'],
  ['unused.mjs'],
  ['fuzz.mjs', '--files', 1000000],
  ['grid.mjs'],
  ['zones.mjs'],
];
if (values.against) PARTS.push(['regress.mjs', '--worlds', 300, '--against', values.against, ...(values.explain ? ['--explain', values.explain] : [])]);

/** The panel in the engines of other phones. The rest of the parts needs what only Chromium has, or does not touch the panel. */
const IN_OTHERS = ENGINES.filter((engine) => engine !== 'chromium').flatMap((engine) => (
  ['browsers.mjs', 'panel-asleep.mjs', 'panel-play.mjs', 'panel-stories.mjs', 'panel-clock.mjs', 'panel-tests.mjs', 'panel-light.mjs'].map((script) => [script, '--engine', engine])
));
const canRun = ([, , engine]) => hasEngine(engine);
PARTS.push(...IN_OTHERS.filter(canRun));

/** These go by the real clock and start many processes, so they come last, and only two at a time. */
const REAL_TIME = [['network.mjs'], ...ENGINES.filter(hasEngine).map((engine) => ['panel-row.mjs', '--engine', engine])];
const WITH_KIN = [
  ...['question', 'before', 'after', 'notes', 'outfit', 'test', 'sleep', 'hour'].map((calls) => ['faults.mjs', '--calls', calls]),
  ['app-load.mjs'], ['notes-load.mjs'], ['e2e.mjs'], ['e2e.mjs', '--notes', '--worlds', 2], ['e2e.mjs', '--sleep', '--worlds', 2], ...mutantsOf('panel'),
];
if (process.env.KIN_CLI) REAL_TIME.push(...WITH_KIN);

/** These measure how quick the panel and the browser are, so nothing runs beside them. */
const ALONE = [['load.mjs'], ...ENGINES.filter(hasEngine).map((engine) => ['panel-close.mjs', '--engine', engine])];

// These take no seed.
const WITHOUT_CHANCE = [
  'mutants.mjs', 'grid.mjs', 'notes-grid.mjs', 'notes-load.mjs', 'faults.mjs', 'light.mjs', 'panel-stories.mjs', 'panel-clock.mjs', 'panel-close.mjs', 'browsers.mjs',
  'unused.mjs', 'load.mjs', 'sleep-night.mjs',
];
const nameOf = (words) => words.join(' ');

const secondsSince = (moment) => Math.round((Date.now() - moment) / 1000);

const failed = [];
const startedAt = Date.now();
async function run([script, ...args]) {
  const isSeeded = WITHOUT_CHANCE.includes(script) || args.includes('--seed');
  const beganAt = Date.now();
  const { ok, said } = await runPart(script, isSeeded ? args : [...args, '--seed', seed], script === 'mutants.mjs' ? LONGEST_MUTANTS_MS : undefined);
  if (!ok) failed.push(nameOf([script, ...args]));
  console.log(`${ok ? 'ok    ' : 'FAILED'} ${nameOf([script, ...args])} (${secondsSince(beganAt)} s)\n${said.trimEnd()}`);
}
await inParallel(PARTS, run);
await inParallel(REAL_TIME, run, 2);
await inParallel(ALONE, run, 1);

if (!values.against) console.log('left out: the comparison with an older version (--against <git revision>)');
if (!process.env.KIN_CLI) for (const words of WITH_KIN) console.log(`left out: ${nameOf(words)}, that needs the official kin.mjs (KIN_CLI)`);
for (const words of IN_OTHERS.filter((one) => !canRun(one))) console.log(`left out: ${nameOf(words)}, that needs this engine (ENGINES_PATH)`);
console.log(`${PARTS.length + REAL_TIME.length + ALONE.length} parts, ${failed.length} failed, ${secondsSince(startedAt)} s`);
for (const name of failed) console.log(`  FAILED ${name}`);
process.exitCode = failed.length ? 1 : 0;
