// The stress battery of the clock and of its connection: some ten minutes, and exit code 1 when any part finds something
// wrong.
//   node v2/tests/stress/run.mjs [--against <git revision> [--explain lock]] [--seed <number>]
// `--against` compares with an older version too, `--explain` names what was changed on purpose since then. `--seed` gives
// other days than the usual ones. The parts that need the official `kin` find it with KIN_CLI.
import { parseArgs } from 'node:util';
import { inParallel, runPart } from './parallel.mjs';

const { values } = parseArgs({ options: { against: { type: 'string' }, explain: { type: 'string' }, seed: { type: 'string', default: '1' } } });
const seed = Number(values.seed);

const CHAOS = { parts: 4, worlds: 285 }; // 5,000 days in all
const PARTS = [
  ['mutants.mjs'],
  ['rules.mjs', '--worlds', 200],
  ['rules.mjs', '--worlds', 150, '--outfit'],
  ['rules.mjs', '--quiet', '--worlds', 4, '--days', 200],
  ...Array.from({ length: CHAOS.parts }, (_, i) => ['chaos.mjs', '--worlds', CHAOS.worlds, '--seed', seed + i * CHAOS.worlds]),
  ['stories.mjs'],
  ['kill.mjs', '--worlds', 60],
  ['panel-day.mjs', '--day', 'newYear'],
  ['panel-day.mjs', '--day', 'autumn'],
  ['panel-day.mjs', '--day', 'spring'],
  ['panel-storm.mjs'],
  ['panel-stories.mjs'],
  ['panel-tests.mjs'],
  ['panel-light.mjs'],
  ['light.mjs'],
  ['fuzz.mjs', '--files', 1000000],
  ['grid.mjs'],
  ['zones.mjs'],
];
if (values.against) PARTS.push(['regress.mjs', '--worlds', 300, '--against', values.against, ...(values.explain ? ['--explain', values.explain] : [])]);

/** These go by the real clock and start many processes, so they come last, and only two at a time. */
const REAL_TIME = [['network.mjs']];
const WITH_KIN = [
  ...['question', 'before', 'after', 'outfit', 'test'].map((calls) => ['faults.mjs', '--calls', calls]),
  ['app-load.mjs'], ['e2e.mjs'],
];
if (process.env.KIN_CLI) REAL_TIME.push(...WITH_KIN);

const WITHOUT_CHANCE = ['mutants.mjs', 'grid.mjs', 'faults.mjs', 'light.mjs', 'panel-stories.mjs']; // these take no seed
const nameOf = (words) => words.join(' ');

const failed = [];
const startedAt = Date.now();
async function run([script, ...args]) {
  const isSeeded = WITHOUT_CHANCE.includes(script) || args.includes('--seed');
  const { ok, said } = await runPart(script, isSeeded ? args : [...args, '--seed', seed]);
  if (!ok) failed.push(nameOf([script, ...args]));
  console.log(`${ok ? 'ok    ' : 'FAILED'} ${nameOf([script, ...args])}\n${said.trimEnd()}`);
}
await inParallel(PARTS, run);
await inParallel(REAL_TIME, run, 2);

if (!values.against) console.log('left out: the comparison with an older version (--against <git revision>)');
if (!process.env.KIN_CLI) for (const words of WITH_KIN) console.log(`left out: ${nameOf(words)}, that needs the official kin.mjs (KIN_CLI)`);
console.log(`${PARTS.length + REAL_TIME.length} parts, ${failed.length} failed, ${Math.round((Date.now() - startedAt) / 1000)} s`);
for (const name of failed) console.log(`  FAILED ${name}`);
process.exitCode = failed.length ? 1 : 0;
