// The real entry, started as Kindroid starts it: `node main.js` with a `kin` command on the PATH.
// With KIN_CLI=/path/to/the/official/kin.mjs the last test also runs it against that, in its mock mode.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const fakeKin = fileURLToPath(new URL('../helpers/fake-kin.mjs', import.meta.url));
const manifest = JSON.parse(readFileSync(join(root, 'kin.json'), 'utf8'));
const EVENT = '{"trigger":"schedule","cron":"*/15 * * * *"}';
const PLAYING = JSON.stringify({ v: 1, kinId: 'k1', run: 'running', intervalMin: 15, since: '2026-01-01T00:00:00.000Z' });

/** A folder with a `kin` command in it that is the given script. */
function folderWith(script) {
  const dir = mkdtempSync(join(tmpdir(), 'clock-test-'));
  mkdirSync(join(dir, 'bin'));
  mkdirSync(join(dir, 'tmp'));
  mkdirSync(join(dir, 'files'));
  if (script) symlinkSync(script, join(dir, 'bin', 'kin'));
  return dir;
}

function runMain(dir, env = {}, input = EVENT) {
  const [command, entry] = manifest.run.entry.split(' ');
  assert.equal(command, 'node');
  return spawnSync(process.execPath, [entry], {
    cwd: root, input, encoding: 'utf8', timeout: 30000,
    env: { PATH: `${join(dir, 'bin')}${delimiter}${process.env.PATH}`, TMPDIR: join(dir, 'tmp'), TZ: 'America/Sao_Paulo', ...env },
  });
}

function run({ settings = PLAYING, state, scene, fail = {}, env, input, script = fakeKin } = {}) {
  const dir = folderWith(script);
  chmodSync(fakeKin, 0o755);
  writeFileSync(join(dir, 'fail.json'), JSON.stringify(fail));
  if (settings) writeFileSync(join(dir, 'files', 'settings.json'), settings);
  if (state) writeFileSync(join(dir, 'files', 'state.json'), state);
  if (scene) writeFileSync(join(dir, 'files', 'scene.json'), scene);
  const result = runMain(dir, { FAKE_KIN: dir, ...env }, input);
  const callsPath = join(dir, 'calls.jsonl');
  const calls = existsSync(callsPath) ? readFileSync(callsPath, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : [];
  const saved = join(dir, 'files', 'state.json');
  assert.doesNotMatch(result.stderr + JSON.stringify(calls.filter((c) => c[0] === 'end')), /PRIVATE|café/, 'nothing private in what it says');
  return {
    ...result, calls, leftovers: readdirSync(join(dir, 'tmp')), scene: scene && JSON.parse(readFileSync(join(dir, 'files', 'scene.json'), 'utf8')), state: existsSync(saved) ? JSON.parse(readFileSync(saved, 'utf8')) : null,
    ends: calls.filter((c) => c[0] === 'end'), count: (name) => calls.filter((c) => c.includes(name)).length,
  };
}

test('a send from the real entry: asks the Kin, keeps the reply letter for letter, ends once', () => {
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.ends, [['end', 'The Kin replied.']]);
  assert.equal(r.state.reply.text, 'No café, lendo “um livro”.');
  assert.equal(r.state.tz, 'America/Sao_Paulo');
  assert.deepEqual(r.leftovers, [], 'no temporary files left');
  assert.deepEqual(r.calls.find((c) => c[0] === 'ask').slice(0, 3), ['ask', '--kin', 'k1']);
});

test('no settings yet, or a strange event: ends well and asks nothing', () => {
  for (const input of [EVENT, '', 'not json']) {
    const r = run({ settings: null, input });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.ends, [['end', 'Sending is off.']]);
    assert.equal(r.count('ask'), 0);
  }
});

test('what kin says about a failure becomes the right problem', () => {
  const cases = [
    ['ask', { stderr: 'kin: 503 PRIVATE', code: 75 }, 'updating', 2], ['ask', { stderr: 'kin: 429 PRIVATE', code: 75 }, 'busy', 1],
    ['ask', { stderr: 'kin: could not reach the platform (PRIVATE)', code: 75 }, 'connection', 2],
    ['ask', { stderr: 'kin: 403 PRIVATE', code: 1 }, 'denied', 1], ['ask', { stderr: 'PRIVATE 503', code: 1 }, 'failed', 1],
    ['kins', { stderr: 'kin: 403 PRIVATE', code: 1 }, 'denied', 0],
  ];
  for (const [command, plan, problem, asks] of cases) {
    const r = run({ fail: { [command]: plan } });
    assert.equal(r.state.problem, problem, plan.stderr);
    assert.equal(r.count('ask'), asks);
    assert.equal(r.ends[0][1], '--failed');
  }
  for (const FAKE_ANSWER of ['', '   ', 'undefined', 'null']) assert.equal(run({ env: { FAKE_ANSWER } }).state.problem, 'empty');
});

test('a write refused for a moment is tried once more', () => {
  const refused = { stderr: 'kin: 429 Too many writes. Retry-After: 1', code: 75 };
  const once = run({ fail: { put: { ...refused, times: 1 } } });
  assert.equal(once.state.reply.text, 'No café, lendo “um livro”.');
  const always = run({ fail: { put: refused } });
  assert.equal(always.count('put'), 2);
  assert.equal(always.count('ask'), 0);
  assert.equal(always.ends[0][1], '--failed');
});

test('one lost connection on a save or on the end is mended, one refusal is not repeated', () => {
  const lost = { stderr: 'kin: could not reach the platform (PRIVATE)', code: 75, times: 1 };
  for (const command of ['put', 'end']) {
    const r = run({ fail: { [command]: lost } });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.state.reply.text, 'No café, lendo “um livro”.');
    assert.deepEqual(r.ends.at(-1), ['end', 'The Kin replied.']);
    assert.equal(r.ends.length, command === 'end' ? 2 : 1);
  }
  const refused = run({ fail: { end: { stderr: 'kin: 409 PRIVATE', code: 1 } } });
  assert.equal(refused.ends.length, 1);
  assert.equal(refused.status, 1);
});

test('a read that fails is not an empty file, also when it only sounds like one', () => {
  for (const stderr of ['kin: 500 storage 404 not found', 'storage not found']) {
    const r = run({ fail: { get: { stderr, code: 1 } } });
    assert.equal(r.count('put'), 0);
    assert.equal(r.ends[0][1], '--failed');
  }
});

test('a run that hangs is ended by the app itself, and the next one notes it', () => {
  const r = run({ fail: { ask: { hang: true } }, env: { CLOCK_WATCHDOG_MS: '2500' } });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.ends, [['end', '--failed', 'The run took too long and was ended. It tries again at the next start.']]);
  assert.ok(r.state.sending);
  const next = run({ state: JSON.stringify(r.state) });
  assert.ok(next.state.log.some((entry) => entry.result === 'interrupted'));
  assert.equal(next.state.sending, null);
});

test('kin end failing, or no kin command at all: exit code 1 and one plain line', () => {
  const failed = run({ fail: { end: { stderr: 'kin: 500 PRIVATE', code: 75 } } });
  assert.equal(failed.status, 1);
  const without = run({ script: null });
  assert.equal(without.status, 1);
  assert.equal(without.stderr, '[clock] the files could not be read or saved\n[clock] kin end failed\n');
});

test('notes on the command line: what a stopped app left is taken back', () => {
  const note = { text: 'x', until: '2999-01-01T00:00:00.000Z', sure: true };
  const r = run({ settings: null, scene: JSON.stringify({ v: 1, told: { k1: { 'clotheskin.sleep': note } } }) });
  assert.deepEqual(r.calls.filter((c) => c[0] === 'tell'), [['tell', '--kin', 'k1', '--key', 'clotheskin.sleep', '--ttl', '0']]);
  assert.deepEqual(r.scene, { v: 1, told: {} });
  assert.deepEqual(r.ends, [['end', 'Sending is off.']]);
});

test('the manifest asks for what the app uses and nothing else', () => {
  assert.deepEqual(manifest.triggers, [{ on: 'schedule', cron: '*/15 * * * *', tz: 'user' }]);
  assert.deepEqual(manifest.grants, ['kin:read', 'chat:read:2']);
  assert.equal(manifest.run.timeout, '2m');
  assert.equal(manifest.actions, undefined);
  assert.ok(manifest.name.length <= 40 && manifest.purpose.length <= 200);
});

const official = process.env.KIN_CLI;
test('the official kin.mjs in mock mode', { skip: official ? false : 'set KIN_CLI to its path' }, () => {
  const dir = folderWith(null);
  writeFileSync(join(dir, 'bin', 'kin'), `#!/bin/sh\nexec "${process.execPath}" "${official}" "$@"\n`, { mode: 0o755 });
  const log = join(dir, 'log.jsonl');
  const env = { KIN_MOCK: log, KIN_MOCK_ASK: 'Reading in the café.' };
  mkdirSync(`${log}.files`);
  const file = (name) => join(`${log}.files`, encodeURIComponent(`/files/data/mock/${name}`));
  const ends = () => readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line)).filter((call) => call.path.endsWith(':end')).map((call) => JSON.parse(call.body));

  assert.equal(runMain(dir, env).status, 0);
  writeFileSync(file('settings.json'), PLAYING.replace('k1', 'kin-a'));
  const sent = runMain(dir, env);
  assert.equal(sent.status, 0, sent.stderr);
  assert.equal(JSON.parse(readFileSync(file('state.json'), 'utf8')).reply.text, 'Reading in the café.');
  assert.equal(ends().length, 2);
  assert.equal(ends()[1].summary, 'The Kin replied.');
});
