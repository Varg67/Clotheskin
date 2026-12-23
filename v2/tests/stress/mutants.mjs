// The battery itself: one rule of the clock is broken at a time, in a copy of the app, and a part must notice.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inParallel, runPart } from './parallel.mjs';
import { APP, openPart } from './part.mjs';

const part = openPart();
const SCHEDULE = 'src/core/clock/schedule.js';
const CONFIG = 'src/core/clock/config.js';
const RECORDS = 'src/core/clock/records.js';
const FAILURES = 'src/core/clock/failures.js';
const SEND = 'run/send.js';

/** A file, what stands there once, and what it becomes. This one breaks nothing, so nobody may object to it. */
const NONE = [SCHEDULE, 'retrySlot ?? plus', 'retrySlot ?? plus'];
const MUTANTS = [
  [SCHEDULE, 'state.lastSlot <= since', 'state.lastSlot < since'],
  [SCHEDULE, 'if (settings.run !== RUN.RUNNING) return null;', 'if (settings.run === RUN.STOPPED) return null;'],
  [SCHEDULE, 'retrySlot ?? plus', 'null ?? plus'],
  [SCHEDULE, 'return later(next, changedAt && slotAfter(changedAt));', 'return next;'],
  [SCHEDULE, 'next <= slot && state', 'next < slot && state'],
  [SCHEDULE, '&& state.lastSlot !== slot', ''],
  [SCHEDULE, 'slotAfter(since)', 'slotOf(since)'],
  [SCHEDULE, 'Math.floor(new Date(date)', 'Math.round(new Date(date)'],
  [SCHEDULE, 'b > a ? b : a', 'b > a ? a : b'],
  [CONFIG, 'WAITS = [15, 30, 60]', 'WAITS = [15, 30, 45]'],
  [CONFIG, 'WAITS_UPDATING = [30, 60]', 'WAITS_UPDATING = [15, 60]'],
  [CONFIG, 'WAITS_DENIED = [60]', 'WAITS_DENIED = [30]'],
  [CONFIG, 'LOG_LENGTH = 24', 'LOG_LENGTH = 25'],
  [CONFIG, 'AHEAD_MAX = 15', 'AHEAD_MAX = 9000'],
  [FAILURES, 'waits[Math.min(failures, waits.length) - 1]', 'waits[0]'],
  [FAILURES, '[STATUS.BAD_GATEWAY]: PROBLEM.UPDATING', '[STATUS.BAD_GATEWAY]: PROBLEM.BUSY'],
  [RECORDS, 'failures: 0, retrySlot: null, problem: null });', 'retrySlot: null, problem: null });'],
  [RECORDS, 'if (state.sending === null) return state;', 'return state;'],
  ['src/core/saved.js', ' && /^\\d{4}-/.test(v)', ''],
  ['run/program.js', 'isNewCount(settings, state, now) ? withoutFailures(state) : state', 'state'],
  [SEND, 'replied && await hasChangedMind(settings.kinId, io) ? RESULT.DISCARDED : answer.result', 'answer.result'],
  [SEND, 'lastSlot: slot, sending: { slot, at }', 'sending: { slot, at }'],
  [SEND, '  await save({ ...state, lastSlot: slot, sending: { slot, at } });\n', ''],
  ['run/changed-mind.js', '|| settings.kinId !== kinId', ''],
];
/** The first one that notices is enough. */
const JUDGES = [['grid.mjs'], ['fuzz.mjs', '--files', 40000], ['rules.mjs', '--worlds', 12, '--days', 4], ['chaos.mjs', '--worlds', 20]];

/** The part that notices, or null. */
async function noticedBy([file, right, broken]) {
  const folder = mkdtempSync(join(tmpdir(), 'clotheskin-mutant-'));
  try {
    for (const name of ['run', 'src', 'package.json']) cpSync(join(APP, name), join(folder, name), { recursive: true });
    const path = join(folder, file);
    const source = readFileSync(path, 'utf8');
    if (source.split(right).length !== 2) throw new Error(`${file} does not hold this once any more: ${right}`);
    writeFileSync(path, source.replace(right, () => broken));
    for (const [script, ...args] of JUDGES) if (!(await runPart(script, [...args, '--app', folder])).ok) return script;
    return null;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const counts = {};
const objection = await noticedBy(NONE);
if (objection) part.note(part.seed, `${objection} objects to a copy in which nothing is broken`);
await inParallel(objection ? [] : MUTANTS, async (mutant) => {
  const judge = await noticedBy(mutant).catch(({ message }) => message);
  if (judge?.endsWith('.mjs')) counts[`by ${judge}`] = (counts[`by ${judge}`] ?? 0) + 1;
  else part.note(part.seed, judge ?? `nobody noticed: ${mutant.join(' -> ')}`);
});
part.finish({ 'broken rules': MUTANTS.length, ...counts });
