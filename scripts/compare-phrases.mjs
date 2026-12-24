// Runs every phrase of tests/phrases/corpus.json through the whole app twice, in an earlier revision and in the working
// tree, and prints each answer whose result changed. A changed line is a question, not a failure: somebody has to say
// whether it is better or worse. Usage: npm run compare -- <git ref> [--all]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const [ref, ...flags] = process.argv.slice(2);
const LISTS = new Set(['topwear', 'bottomwear', 'bags', 'clothing']);
const NIGHT = '2026-11-20T23:10:00-03:00';
const BED = { location: 'in bed', pose: 'lying in bed', action: 'sleeping' };

async function load(base) {
  const from = (path) => import(pathToFileURL(join(base, path)).href);
  const [{ runProgram }, { fakeKindroid }, { ACTION }] = await Promise.all(
    [from('run/program.js'), from('tests/support/fake-kindroid.js'), from('src/core/state.js')]);
  /** The Kin's entry after a series of readings, `gap` minutes apart. */
  return async function play(readings, { sleep = { sleeping: false }, dream = 'none', gap = 60, now = '2026-11-20T10:00:00-03:00', wake = false } = {}) {
    const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', intervalS: 900, tellDream: true }, now });
    const set = (kind, value) => k.answers[kind].splice(0, Infinity, JSON.stringify(value));
    const press = (op) => runProgram({ event: { trigger: 'action', action: ACTION, input: { kin: 'k1', op } }, kin: k.kin, clock: k.clock, retryAfterMs: 0 });
    set('sleep', sleep);
    set('dream', { dream, remembered: 'some' });
    for (const reading of readings) { set('reading', reading); await press('read'); k.advance(gap); }
    if (wake) await press('wake');
    return k.entry();
  };
}

/** The card's five sentences in one line, "–" for one that says nothing was described. */
const card = ({ reading }) => (reading ? ['location', 'doing', 'outfit', 'hair', 'makeup']
  .map((field) => (!reading[field] || / described in the recent chat\.$/.test(reading[field]) ? '–' : reading[field])).join(' | ') : 'nothing read');

/** Every case: [group, what was answered, how to run it, what to show]. */
function cases(corpus) {
  const night = { now: NIGHT, sleep: { sleeping: true, wake_at: '07:30' }, gap: 30 };
  return [
    ...Object.entries(corpus.phrases).flatMap(([field, values]) => values.map((value) => [field, value,
      (play) => play([{ [field]: LISTS.has(field) ? [value] : value }]), card])),
    ...corpus.sequences.map((readings) => ['sequence', readings.map((one) => JSON.stringify(one)).join(' > '), (play) => play(readings), card]),
    ...corpus.states.map((state) => ['starts a night', state, (play) => play([{ location: 'in bed', pose: state }], night),
      (entry) => (entry.sleep ? 'asleep' : 'awake')]),
    ...corpus.states.map((state) => ['keeps a night', state, (play) => play([BED, { location: 'in bed', pose: state }], night),
      (entry) => (entry.sleep ? 'asleep' : 'awake')]),
    ...corpus.dreams.map((dream) => ['dream', dream, (play) => play([BED], { ...night, dream, wake: true }), (entry) => entry.dream?.dream ?? 'no dream']),
    ...corpus.wakeTimes.map((time) => ['wake-up time', time, (play) => play([BED], { ...night, sleep: { sleeping: true, wake_at: time } }),
      (entry) => entry.sleep?.wakeAt ?? 'no time']),
  ];
}

async function result([, , run, show], play) {
  try { return show(await run(play)); } catch (e) { return `failed: ${/** @type {Error} */ (e).message}`; }
}

async function main() {
  if (!ref || ref.startsWith('-')) throw new Error('Name the earlier revision: npm run compare -- <git ref> [--all]');
  const commit = execFileSync('git', ['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`], { cwd: root, encoding: 'utf8' }).trim();
  const folder = mkdtempSync(join(tmpdir(), 'clotheskin-compare-'));
  try {
    const archive = execFileSync('git', ['archive', commit, 'package.json', 'run', 'src', 'tests/support'], { cwd: root, maxBuffer: 1e8 });
    execFileSync('tar', ['-x', '-C', folder], { input: archive });
    const [before, now] = [await load(folder), await load(root)];
    const all = cases(JSON.parse(readFileSync(join(root, 'tests/phrases/corpus.json'), 'utf8')));
    let changed = 0;
    for (const one of all) {
      const [old, current] = [await result(one, before), await result(one, now)];
      if (old !== current) changed += 1;
      if (old !== current) console.log(`CHANGED  ${one[0]}: ${one[1]}\n  before: ${old}\n  now:    ${current}`);
      else if (flags.includes('--all')) console.log(`same     ${one[0]}: ${one[1]}\n  now:    ${current}`);
    }
    console.log(`${changed} of ${all.length} results differ from ${commit.slice(0, 7)}.`);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
