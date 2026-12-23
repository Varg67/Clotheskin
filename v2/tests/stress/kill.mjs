// The real `node main.js` in a process of its own, killed at any moment, and then started again: the record is whole, the
// send that was cut off is noted, and nothing private is said.
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FILES } from '../../src/core/saved.js';
import { Model } from './model.mjs';
import { APP, chance, openPart } from './part.mjs';
import { PRIVATE, loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 100 }); // a world here is one pair of processes
const { RESULT, readState } = await loadApp(part.app);
const AT_ONCE = 3;
const LONGEST_MS = 1100; // a whole run with the stand-in for `kin` takes less
const CHILDREN_END_MS = 250; // a `kin` that was running still ends by itself
const FAKE_KIN = fileURLToPath(new URL('../helpers/fake-kin.mjs', import.meta.url));
const SETTINGS = new Model({ run: 'running', every: 15, since: Date.parse('2026-01-01T00:00:00Z') }).file();
chmodSync(FAKE_KIN, 0o755);

const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

function run(folder, killAfterMs) {
  const env = {
    PATH: `${join(folder, 'bin')}${delimiter}${process.env.PATH}`, TMPDIR: join(folder, 'tmp'), TZ: 'America/Sao_Paulo',
    FAKE_KIN: folder, FAKE_ANSWER: `${PRIVATE} at home`,
  };
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['main.js'], { cwd: part.app, env, stdio: ['pipe', 'ignore', 'pipe'] });
    let said = '';
    child.stderr.on('data', (text) => { said += text; });
    child.stdin.on('error', () => {}); // it was killed before it could read
    child.stdin.end('{"trigger":"schedule"}');
    const timer = killAfterMs === null ? null : setTimeout(() => child.kill('SIGKILL'), killAfterMs);
    child.on('exit', (code, signal) => { clearTimeout(timer); resolve({ code, isKilled: signal !== null, said }); });
  });
}

const totals = { killed: 0, 'during a send': 0 };

async function pair(seed, folder) {
  const wrong = (what) => part.note(seed, what);
  ['bin', 'tmp', 'files'].forEach((name) => mkdirSync(join(folder, name)));
  symlinkSync(FAKE_KIN, join(folder, 'bin', 'kin'));
  writeFileSync(join(folder, 'fail.json'), '{}');
  writeFileSync(join(folder, 'files', FILES.SETTINGS), SETTINGS);
  const path = join(folder, 'files', FILES.STATE);
  const record = () => readState(existsSync(path) ? readFileSync(path, 'utf8') : null); // throws when it is damaged

  const first = await run(folder, chance(seed).below(LONGEST_MS));
  await pause(CHILDREN_END_MS);
  const isCut = record().sending !== null;
  const second = await run(folder, null);
  const { sending, log } = record();
  totals.killed += first.isKilled;
  totals['during a send'] += isCut;
  if (second.code !== 0) wrong(`the second start ended with ${second.code}: ${second.said}`);
  if (sending || log.length === 0) wrong(`after the second start: ${JSON.stringify({ sending, log })}`);
  if (isCut && !log.some(({ result }) => result === RESULT.INTERRUPTED)) wrong('the send that was cut off is not in the log');
  const ends = readFileSync(join(folder, 'calls.jsonl'), 'utf8').split('\n').filter((line) => line.startsWith('["end"'));
  if ([first.said, second.said, JSON.stringify(log), ...ends].join().includes(PRIVATE)) wrong('private text in a log or in kin end');
}

let next = part.seed;
async function work() {
  while (next < part.seed + part.worlds) {
    const seed = next;
    next += 1;
    const folder = mkdtempSync(join(tmpdir(), 'clotheskin-kill-'));
    await pair(seed, folder).catch((error) => part.note(seed, `it threw ${error.stack}`));
    rmSync(folder, { recursive: true, force: true });
  }
}
await Promise.all(Array.from({ length: AT_ONCE }, work));
part.finish({ pairs: part.worlds, killed: totals.killed }, { 'during a send': totals['during a send'] });
