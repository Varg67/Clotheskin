// The stress battery of the clock, its connection, the notes to the Kin, its sleep and its dreams, its place and its clothes: some three
// and a half hours, and exit code 1 when any part finds something wrong.
//   node v2/tests/stress/run.mjs [--against <git revision> [--explain notes|files|lock|sleep|dream|fixes|review]]
//     [--seed <number>] [--block 1 --of 2] [--list]
// `--block 1 --of 2` runs one half of the parts, less than two hours on four processors, and `--block 2 --of 2` the other: together they
// have every part once. Give both the same other options. `--list` only names the parts.
// `--against` compares with an older version too, `--explain` names what was changed on purpose since then. `--seed` gives
// other days than the usual ones. The parts that need the official `kin` find it with KIN_CLI, and those in WebKit and
// Firefox find them in the folder ENGINES_PATH, where Playwright has put them.
import { parseArgs } from 'node:util';
import { ENGINES, hasEngine } from './browser.mjs';
import { MINUTE } from './model.mjs';
import { inParallel, runPart } from './parallel.mjs';

const { values } = parseArgs({ options: {
  against: { type: 'string' }, explain: { type: 'string' }, seed: { type: 'string', default: '1' },
  block: { type: 'string', default: '1' }, of: { type: 'string', default: '1' }, list: { type: 'boolean', default: false },
} });
const [seed, block, blocks] = [values.seed, values.block, values.of].map(Number);
if (!Number.isInteger(blocks) || !Number.isInteger(block) || block < 1 || block > blocks) throw new Error(`there is no block ${values.block} of ${values.of}`);

const CHAOS = { parts: 4, worlds: 285 }; // 5,000 days in all
const REPLIES = { parts: 4, each: 75000 }; // all at once would take longer than a part may, beside three others
const WEEKS = { parts: 2, worlds: 400 }; // of sleep: all at once would take longer than a part may, beside three others
/**
 * The groups of mutants.mjs, each in so many shares that none takes more than some 20 minutes beside three others.
 * `panel` needs the official `kin`.
 */
const BROKEN = {
  clock: 2, outfit: 1, clothes: 2, connection: 1, notes: 4, prompts: 8, sleep: 16, dream: 12, cards: 2, 'clothes-cards': 3, 'dream-cards': 1,
  regress: 3, 'dream-regress': 1, 'fixes-regress': 1, 'review-regress': 1,
};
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
  ...Array.from({ length: WEEKS.parts }, (_, i) => ['sleep.mjs', '--worlds', WEEKS.worlds, '--seed', seed + i * WEEKS.worlds]),
  ['sleep-answers.mjs', '--worlds', 600],
  ...['usual', 'broken', 'still asleep', 'two halves', 'a nap'].map((night) => ['sleep-night.mjs', '--night', night]),
  ['sleep-zones.mjs'],
  ['chaos.mjs', '--sleep', '--worlds', 1300],
  ['clothes.mjs', '--worlds', 400],
  ['clothes.mjs', '--quiet', '--worlds', 15, '--days', 120],
  ['clothes.mjs', '--kins', 100, '--kind', 'writes very much', '--worlds', 6, '--days', 40],
  ...['a day', 'an evening'].map((day) => ['clothes-faults.mjs', '--day', day]),
  ['clothes-chaos.mjs', '--worlds', 1500],
  ['notes.mjs', '--worlds', 200],
  ['notes-chaos.mjs', '--worlds', 1000],
  ['notes-chaos.mjs', '--worlds', 1000, '--clock', 'wrong'],
  ['notes-quiet.mjs', '--worlds', 6],
  ['notes-cost.mjs', '--worlds', 500],
  ['notes-cost.mjs', '--worlds', 200, '--calls', 'usual'],
  ['notes-grid.mjs'],
  ...Array.from({ length: REPLIES.parts }, (_, i) => ['prompts.mjs', '--replies', REPLIES.each, '--seed', seed + i]),
  ['kill.mjs'],
  ['panel-day.mjs', '--day', 'newYear'],
  ['panel-day.mjs', '--day', 'autumn'],
  ['panel-day.mjs', '--day', 'spring'],
  ['panel-storm.mjs'],
  ['panel-asleep.mjs'],
  ['panel-play.mjs'],
  ['panel-stories.mjs'],
  ['panel-clothes.mjs'],
  ['panel-cards.mjs'],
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
  [
    ['browsers.mjs'], ['panel-asleep.mjs'], ['panel-play.mjs'], ['panel-stories.mjs'], ['panel-clothes.mjs'],
    ...[1, 2, 3].map((share) => ['panel-cards.mjs', '--share', share, '--of', 3]), // the slowest: whole it could take longer than a part may
    ['panel-clock.mjs'], ['panel-tests.mjs'], ['panel-light.mjs'],
  ].map(([script, ...args]) => [script, '--engine', engine, ...args])
));
const canRun = ([, , engine]) => hasEngine(engine);
PARTS.push(...IN_OTHERS.filter(canRun));

/** These go by the real clock and start many processes, so they come last, and only two at a time. */
const REAL_TIME = [['network.mjs'], ...ENGINES.filter(hasEngine).map((engine) => ['panel-row.mjs', '--engine', engine])];
const WITH_KIN = [
  ...['question', 'before', 'after', 'notes', 'outfit', 'test', 'sleep', 'hour', 'dream'].map((calls) => ['faults.mjs', '--calls', calls]),
  ['notes-both.mjs'], ['app-load.mjs'], ['notes-load.mjs'], ['e2e.mjs'], ['e2e.mjs', '--notes', '--worlds', 2], ['e2e.mjs', '--sleep', '--worlds', 2], ...mutantsOf('panel'),
];
if (process.env.KIN_CLI) REAL_TIME.push(...WITH_KIN);

/** These measure how quick the panel and the browser are, so nothing runs beside them. */
const ALONE = [['load.mjs'], ...ENGINES.filter(hasEngine).map((engine) => ['panel-close.mjs', '--engine', engine])];

// These take no seed.
const WITHOUT_CHANCE = [
  'mutants.mjs', 'grid.mjs', 'notes-grid.mjs', 'notes-both.mjs', 'notes-load.mjs', 'faults.mjs', 'light.mjs', 'panel-stories.mjs', 'panel-clock.mjs', 'panel-close.mjs', 'browsers.mjs',
  'unused.mjs', 'load.mjs', 'sleep-night.mjs', 'clothes-faults.mjs', 'panel-clothes.mjs', 'panel-cards.mjs',
];
const nameOf = (words) => words.join(' ');

/** The lists in the order in which they run, each with how many parts go side by side: one for each processor when it does not say. */
const LISTS = [[PARTS], [REAL_TIME, 2], [ALONE, 1]];
/** Every so-manieth part of each list, so that the long ones and those that run alone are shared out too. */
const inBlock = (list, n) => list.filter((_, i) => i % blocks === n - 1);
/** Whether the blocks together have every part of the whole battery, and each of them once. */
function areWhole() {
  const names = (lists) => lists.flat().map(nameOf).sort().join('\n');
  const all = LISTS.map(([list]) => list);
  const shared = Array.from({ length: blocks }, (_, i) => all.flatMap((list) => inBlock(list, i + 1)));
  return names(shared) === names(all) && new Set(all.flat().map(nameOf)).size === all.flat().length;
}
if (!areWhole()) throw new Error('the blocks together are not the whole battery, or a part is in it twice');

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
const BLOCK = `block ${block} of ${blocks}`;
const mine = LISTS.map(([list, workers]) => [inBlock(list, block), workers]);
const count = mine.flatMap(([list]) => list).length;
if (values.list) {
  for (const words of mine.flatMap(([list]) => list)) console.log(nameOf(words));
  process.exit();
}
console.log(`${BLOCK}: ${count} parts`);
for (const [list, workers] of mine) await inParallel(list, run, workers);

if (!values.against) console.log('left out: the comparison with an older version (--against <git revision>)');
if (!process.env.KIN_CLI) for (const words of WITH_KIN) console.log(`left out: ${nameOf(words)}, that needs the official kin.mjs (KIN_CLI)`);
for (const words of IN_OTHERS.filter((one) => !canRun(one))) console.log(`left out: ${nameOf(words)}, that needs this engine (ENGINES_PATH)`);
console.log(`${BLOCK}: ${count} parts, ${failed.length} failed, ${secondsSince(startedAt)} s`);
for (const name of failed) console.log(`  FAILED ${name}`);
process.exitCode = failed.length ? 1 : 0;
