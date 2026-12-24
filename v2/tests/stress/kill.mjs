// The real `node main.js`, killed at any moment, and then started again. A send: the record is whole, and the send that was
// cut off is noted. A try of the safety lock: the lock still holds, for another hour. A test with the Kin: no file knows
// of it. Nothing private is ever said.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FILES } from '../../src/core/saved.js';
import { SCHEDULE, openHome } from './app-process.mjs';
import { LOCKED_WAIT, MINUTE, Model, QUARTER, quarterOf } from './model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { KINS, PRIVATE, loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 100 }); // a world here is one pair of processes
const app = await loadApp(part.app);
const { RESULT, readState } = app;
const AT_ONCE = 3;
const LONGEST_MS = 5000; // a whole run with the stand-in for `kin` takes less
const CALL_MS = 80; // about what one of its calls takes
const CHILDREN_END_MS = 250; // a `kin` that was running still ends by itself
const FAKE_KIN = fileURLToPath(new URL('../helpers/fake-kin.mjs', import.meta.url));
const CHOICES = new Model({ run: 'running', every: 15, since: Date.parse('2026-01-01T00:00:00Z') }).files();
const KIN_TEST = { trigger: 'action', action: 'test_kin', input: { kinId: KINS[0].id } };

const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** The record of an app that is locked and whose next try is due. */
function lockedRecord() {
  const model = new Model();
  const first = quarterOf(Date.now()) - 9 * QUARTER;
  const slots = [first, first + QUARTER, first + 3 * QUARTER];
  slots.forEach((slot) => model.failed(slot, 'other'));
  const log = slots.map((slot) => ({ slot: iso(slot), at: iso(slot), ms: 3000, result: 'connection' })).reverse();
  return JSON.stringify({ v: 1, lastSlot: iso(slots.at(-1)), failures: model.failures, retrySlot: iso(model.retry), problem: 'connection', log });
}

/**
 * What is killed: up to which of its calls of `kin`, with which record it begins, what starts it, and what must hold after
 * the next normal start when it was cut off.
 */
const KINDS = {
  send: { calls: 11 },
  'try of the lock': {
    calls: 11,
    record: lockedRecord(),
    check: ({ after, questions, wrong }) => {
      if (!app.isLocked) wrong('the app has no isLocked() in src/core/clock/');
      else if (!app.isLocked(after)) wrong('a try that was cut off ended the lock');
      const minutes = (Date.parse(after.retrySlot) - Date.parse(after.lastSlot)) / MINUTE;
      if (minutes !== LOCKED_WAIT || after.failures !== 4) wrong(`the next try is after ${minutes} minutes, with ${after.failures} failures`);
      if (questions > 1) wrong(`${questions} questions in an hour of the lock`);
    },
  },
  'test with the Kin': { calls: 3, record: lockedRecord(), event: KIN_TEST, isTest: true },
};
const NAMES = Object.keys(KINDS);
const totals = { killed: 0, ...Object.fromEntries(NAMES.map((name) => [name, 0])) };

/** The files and the calls of the runs in a home. */
function openLog(home) {
  const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null);
  const calls = () => (read(join(home.folder, 'calls.jsonl')) ?? '').split('\n').slice(0, -1).map((line) => JSON.parse(line));
  return {
    file: (name) => read(join(home.folder, 'files', name)),
    calls,
    /** A moment of a run: up to `CALL_MS` after its nth call began. Zero is before the first. */
    moment: async ({ n, ms }) => {
      const until = Date.now() + LONGEST_MS;
      while (calls().length < n && Date.now() < until) await pause(5);
      await pause(ms);
    },
  };
}

function prepare(home, record) {
  mkdirSync(join(home.folder, 'files'));
  writeFileSync(join(home.folder, 'fail.json'), '{}');
  const files = { ...CHOICES, ...(record && { [FILES.STATE]: record }) };
  for (const [path, text] of Object.entries(files)) writeFileSync(join(home.folder, 'files', path), text);
}

/** What must hold after the normal start that follows. */
function checkSecond({ isCut, second, after, check }, calls, wrong) {
  const isClockAsk = ([call, ...words]) => call === 'ask' && !words.at(-1).includes('What are you wearing');
  if (second.code !== 0) wrong(`the second start ended with ${second.code}: ${second.said}`);
  if (after.sending || after.log.length === 0) wrong(`after the second start: ${JSON.stringify({ sending: after.sending, log: after.log })}`);
  if (isCut && !after.log.some(({ result }) => result === RESULT.INTERRUPTED)) wrong('the send that was cut off is not in the log');
  if (isCut) check({ after, questions: calls.filter(isClockAsk).length, wrong });
}

async function pair(seed, home) {
  const random = chance(seed);
  const name = NAMES[seed % NAMES.length];
  const { record = null, event = SCHEDULE, calls, isTest = false, check = () => {} } = KINDS[name];
  const wrong = (what) => part.note(seed, `${name}: ${what}`);
  const log = openLog(home);
  prepare(home, record);
  const env = { FAKE_KIN: home.folder, FAKE_ANSWER: `${PRIVATE} at home` };

  const first = await home.run(part.app, { env, event, killed: log.moment({ n: random.below(calls + 1), ms: random.below(CALL_MS) }) });
  await pause(CHILDREN_END_MS);
  if (isTest && log.file(FILES.STATE) !== record) wrong('it changed state.json');
  const isCut = readState(log.file(FILES.STATE)).sending !== null; // throws when it is damaged
  totals.killed += first.isKilled;
  totals[name] += isTest ? first.isKilled : isCut;

  const second = await home.run(part.app, { env });
  const after = readState(log.file(FILES.STATE));
  checkSecond({ isCut, second, after, check }, log.calls(), wrong);
  const ends = log.calls().filter(([call]) => call === 'end');
  if (JSON.stringify([first.said, second.said, after.log, ends]).includes(PRIVATE)) wrong('private text in a log or in kin end');
}

let next = part.seed;
async function work() {
  while (next < part.seed + part.worlds) {
    const seed = next;
    next += 1;
    const home = openHome(FAKE_KIN);
    await pair(seed, home).catch((error) => part.note(seed, `it threw ${error.stack}`));
    home.remove();
  }
}
await Promise.all(Array.from({ length: AT_ONCE }, work));
const { killed, ...cutOff } = totals;
part.finish({ pairs: part.worlds, killed }, Object.fromEntries(Object.entries(cutOff).map(([name, times]) => [`cut off in a ${name}`, times])));
