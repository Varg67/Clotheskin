// Runs the real entry with Kindroid's CLI in KIN_MOCK mode. The CLI supplies an attached Kin and records the
// Workshop outcome, while each smoke run gets fresh settings and status files in an isolated temporary directory.
//   curl -fsSO https://downloads.kinusercontent.com/workshop/kin.mjs
//   npm run try                       # a scheduled reading
//   npm run try -- action             # the screen's Update status action
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTION, SETTINGS_FILE } from '../src/core/state.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const bin = resolve(process.env.KIN_BIN || 'kin.mjs');
const mode = process.argv[2] || 'schedule';
const answer = process.env.KIN_MOCK_ASK ?? JSON.stringify({
  location: 'in the kitchen', pose: 'standing at the counter', action: 'making coffee',
  topwear: ['a grey hoodie'], bottomwear: ['black leggings'],
});

/** A zero process exit only means the entry terminated. `kin end` is the Workshop outcome. */
function runOutcome(transcript) {
  const calls = transcript.split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const endings = calls.filter(({ method, path }) => method === 'POST' && path === '/runs/mock:end');
  if (endings.length !== 1) throw new Error(`Expected one kin end, found ${endings.length}.`);
  return JSON.parse(endings[0].body);
}

function smokeTest(directory) {
  const log = join(directory, 'calls.jsonl');
  const env = { ...process.env, KIN_BIN: bin, KIN_MOCK: log, KIN_MOCK_ASK: answer, KIN_RUN: 'mock', KIN_PROGRAM: 'mock' };
  const cli = /\.m?js$/.test(bin) ? [process.execPath, bin] : [bin];
  function call(args, input = '') {
    const [command, ...prefix] = cli;
    return execFileSync(command, [...prefix, ...args], { cwd: root, env, input, encoding: 'utf8', timeout: 30000 });
  }

  // The official mock is free to change its fixture IDs. Ask it for one rather than baking an ID into the event.
  const kinId = call(['kins']).trim().split(/\s+/, 1)[0];
  if (!kinId) throw new Error('The CLI mock did not return an attached Kin.');
  const event = mode === 'action'
    ? { trigger: 'action', action: ACTION, input: { kin: kinId, op: 'read' } }
    : { trigger: 'schedule' };
  if (mode === 'schedule') call(['files', 'put', SETTINGS_FILE], JSON.stringify({ kinId, autoState: 'running' }));

  const result = spawnSync(process.execPath, ['main.js'], {
    cwd: root, input: JSON.stringify(event), encoding: 'utf8', env, timeout: 125000,
  });
  console.log(`trigger: ${JSON.stringify(event)}\nprocess exit code: ${result.status}`);
  if (result.stderr?.trim()) console.log(`stderr:\n${result.stderr.trim()}`);
  if (result.error) throw result.error;

  const transcript = readFileSync(log, 'utf8');
  const { outcome, summary } = runOutcome(transcript);
  console.log(`Workshop outcome: ${outcome}${summary ? ` (${summary})` : ''}\nkin calls:\n${transcript.trimEnd()}`);
  return result.status === 0 && outcome === 'done' ? 0 : 1;
}

if (!['action', 'schedule'].includes(mode)) {
  console.error('Usage: npm run try -- [schedule|action]');
  process.exitCode = 2;
} else if (!existsSync(bin)) {
  console.error(`No CLI at ${bin}. Download it first: curl -fsSO https://downloads.kinusercontent.com/workshop/kin.mjs`);
  process.exitCode = 2;
} else {
  const directory = mkdtempSync(join(tmpdir(), 'clotheskin-try-'));
  try {
    process.exitCode = smokeTest(directory);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'The smoke run failed.');
    process.exitCode = 1;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
