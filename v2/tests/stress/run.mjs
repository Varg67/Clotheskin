// The stress battery of the clock: a few minutes, and exit code 1 when any part finds something wrong.
//   node v2/tests/stress/run.mjs [--against <git revision>] [--seed <number>]
// `--against` compares with an older version too. `--seed` gives other days than the usual ones.
import { parseArgs } from 'node:util';
import { inParallel, runPart } from './parallel.mjs';

const { values } = parseArgs({ options: { against: { type: 'string' }, seed: { type: 'string', default: '1' } } });

const PARTS = [
  ['mutants.mjs'],
  ['rules.mjs', '--worlds', 200],
  ['rules.mjs', '--worlds', 150, '--outfit'],
  ['rules.mjs', '--quiet', '--worlds', 4, '--days', 200],
  ['chaos.mjs', '--worlds', 250],
  ['kill.mjs', '--worlds', 60],
  ['panel-day.mjs', '--day', 'newYear'],
  ['panel-day.mjs', '--day', 'autumn'],
  ['panel-day.mjs', '--day', 'spring'],
  ['panel-storm.mjs'],
  ['fuzz.mjs', '--files', 1000000],
  ['grid.mjs'],
  ['zones.mjs'],
];
if (values.against) PARTS.push(['regress.mjs', '--worlds', 300, '--against', values.against]);

const WITHOUT_CHANCE = ['mutants.mjs', 'grid.mjs']; // these take no seed

let failed = 0;
const startedAt = Date.now();
await inParallel(PARTS, async ([script, ...args]) => {
  const { ok, said } = await runPart(script, WITHOUT_CHANCE.includes(script) ? args : [...args, '--seed', values.seed]);
  failed += !ok;
  console.log(`${ok ? 'ok    ' : 'FAILED'} ${[script, ...args].join(' ')}\n${said.trimEnd()}`);
});
if (!values.against) console.log('left out: the comparison with an older version (--against <git revision>)');
console.log(`${PARTS.length} parts, ${failed} failed, ${Math.round((Date.now() - startedAt) / 1000)} s`);
process.exitCode = failed ? 1 : 0;
