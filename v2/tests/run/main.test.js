// The real entry, started as Kindroid starts it: `node main.js` with a `kin` command on the PATH.
// With KIN_CLI=/path/to/the/official/kin.mjs the last test also runs it against that, in its mock mode.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEST_ACTION } from '../../src/core/connection/config.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const fakeKin = fileURLToPath(new URL('../helpers/fake-kin.mjs', import.meta.url));
const manifest = JSON.parse(readFileSync(join(root, 'kin.json'), 'utf8'));
const EVENT = '{"trigger":"schedule","cron":"*/15 * * * *"}';
/** The three files of the choices, for a Kin that is asked every 15 minutes. */
const choicesFor = (kinId, state = 'running') => ({
  'run.json': JSON.stringify({ v: 1, run: state, since: '2026-01-01T00:00:00.000Z' }),
  'interval.json': JSON.stringify({ v: 1, intervalMin: 15 }),
  'chosen-kin.json': JSON.stringify({ v: 1, kinId }),
});
const PLAYING = choicesFor('k1');
const writeAll = (files, pathOf) => { for (const [name, text] of Object.entries(files)) if (text) writeFileSync(pathOf(name), text); };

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

function run({ choices = PLAYING, state, scene, sleep, fail = {}, env, input, script = fakeKin } = {}) {
  const dir = folderWith(script);
  chmodSync(fakeKin, 0o755);
  writeFileSync(join(dir, 'fail.json'), JSON.stringify(fail));
  writeAll({ ...choices, 'state.json': state, 'scene.json': scene, 'sleep.json': sleep }, (name) => join(dir, 'files', name));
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
    const r = run({ choices: {}, input });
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

test('a run that comes to its end while the watchdog is ending it says nothing more', () => {
  // The question hangs for less than the first end does, so its answer arrives in between.
  const r = run({ fail: { ask: { hang: 3000, code: 0 }, end: { hang: 3000, code: 0 } }, env: { CLOCK_WATCHDOG_MS: '2000' } });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.ends.map((end) => end[1]), ['--failed']);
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
  const r = run({ choices: {}, scene: JSON.stringify({ v: 1, told: { k1: { 'clotheskin.sleep': note } } }) });
  assert.deepEqual(r.calls.filter((c) => c[0] === 'tell'), [['tell', '--kin', 'k1', '--key', 'clotheskin.sleep', '--ttl', '0']]);
  assert.deepEqual(r.scene, { v: 1, told: {} });
  assert.deepEqual(r.ends, [['end', 'Sending is off.']]);
});

test('the sleep from the real entry: the hour is asked after a yes, and a sleep that is over is told', () => {
  const asleep = run({ env: { FAKE_ANSWER: '{"place":"bed","asleep":"yes","wake_at":"unknown"}' } });
  const questions = asleep.calls.filter((c) => c[0] === 'ask').map((c) => c.at(-1));
  assert.equal(questions.length, 2);
  assert.match(questions[1], /At what time will you wake up\?/);
  assert.equal(asleep.count('sleep.json'), 3, 'read once, and saved after each question');
  const ago = (hours) => new Date(Date.now() - hours * 3600000).toISOString();
  const over = { isAsleep: false, status: 'confirmed', checkedAt: ago(1), since: ago(9), until: ago(1), wakeAt: null, wakeQuestions: 0, isOutfitAsked: false,
    dream: null, dreamQuestions: 0, earlierDream: null };
  const awake = run({ sleep: JSON.stringify({ v: 1, sleeps: { k1: over } }), env: { FAKE_ANSWER: '{"place":"bed","asleep":"no"}' } });
  const [told, ...others] = awake.calls.filter((c) => c[0] === 'tell');
  assert.deepEqual([told.slice(0, -1), others], [['tell', '--kin', 'k1', '--key', 'clotheskin.sleep', '--ttl', '12'], []]);
  assert.match(told.at(-1), /^Your last sleep was from about \d\d:\d\d to about \d\d:\d\d\.$/);
});

test('the dream from the real entry: asked at the first no after a night, saved with the sleep, and told at the next start', () => {
  const ago = (hours) => new Date(Date.now() - hours * 3600000).toISOString();
  const night = { isAsleep: true, status: 'confirmed', checkedAt: ago(4), since: ago(9), until: null, wakeAt: null, wakeQuestions: 1, isOutfitAsked: true, dream: null,
    dreamQuestions: 0, earlierDream: null };
  const answer = '{"place":"bed","asleep":"no","dreamed":"yes","dream":"PRIVATE beach"}';
  const awake = run({ sleep: JSON.stringify({ v: 1, sleeps: { k1: night } }), env: { FAKE_ANSWER: answer } });
  const questions = awake.calls.filter((c) => c[0] === 'ask');
  assert.equal(questions.length, 2);
  assert.match(questions[1].at(-1), /You slept from about \d\d:\d\d to about \d\d:\d\d\.\nDo you remember a dream from this sleep\?/);
  assert.equal(questions[1].includes('--no-chat'), false);
  assert.equal(awake.count('sleep.json'), 3, 'read once, and saved after each question');
  const over = { ...night, isAsleep: false, until: ago(1), checkedAt: ago(1), dream: { said: 'yes', text: 'PRIVATE beach' }, dreamQuestions: 1 };
  const next = run({ sleep: JSON.stringify({ v: 1, sleeps: { k1: over } }), env: { FAKE_ANSWER: answer } });
  const told = next.calls.filter((c) => c[0] === 'tell').map((c) => [c[c.indexOf('--key') + 1], c.at(-1)]);
  assert.deepEqual(told.map(([key]) => key).sort(), ['clotheskin.dream', 'clotheskin.sleep']);
  assert.equal(Object.fromEntries(told)['clotheskin.dream'], 'Earlier, while you slept, you dreamed this: PRIVATE beach.');
});

test('the manifest asks for what the app uses and nothing else', () => {
  assert.deepEqual(manifest.triggers, [{ on: 'schedule', cron: '*/15 * * * *', tz: 'user' }]);
  assert.deepEqual(manifest.grants, ['kin:read', 'chat:read:2']);
  assert.equal(manifest.run.timeout, '2m');
  assert.deepEqual(manifest.actions.map(({ name, by, confirm, input }) => ({ name, by, confirm, input })), [
    { name: TEST_ACTION, by: ['user'], confirm: undefined, input: { type: 'object', properties: { kinId: { type: 'string' } }, required: ['kinId'] } },
  ]);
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
  writeAll(choicesFor('kin-a'), file);
  const sent = runMain(dir, env);
  assert.equal(sent.status, 0, sent.stderr);
  assert.equal(JSON.parse(readFileSync(file('state.json'), 'utf8')).reply.text, 'Reading in the café.');
  assert.equal(ends().length, 2);
  assert.equal(ends()[1].summary, 'The Kin replied.');
});

const TESTING = JSON.stringify({ trigger: 'action', action: 'test_kin', input: { kinId: 'k1' }, kin: 'k2' });

test('the test with the Kin asks once, outside the chat, and touches no file: running, paused, stopped, damaged or never set', () => {
  const sent = run();
  const states = [undefined, JSON.stringify(sent.state), JSON.stringify({ ...sent.state, sending: { slot: '2026-01-01T00:00:00.000Z', at: '2026-01-01T00:01:00.000Z', kinId: 'k1' } }), '{"v":1,'];
  const damaged = Object.fromEntries(Object.keys(PLAYING).map((name) => [name, '{"v":1,']));
  [PLAYING, choicesFor('k1', 'paused'), choicesFor('k1', 'stopped'), damaged, {}].forEach((choices, index) => {
    const dir = folderWith(fakeKin);
    const files = { ...choices, 'state.json': states[index % states.length], 'scene.json': '{"v":1,"told":{"k1":{}}}' };
    writeFileSync(join(dir, 'fail.json'), '{}');
    writeAll(files, (name) => join(dir, 'files', name));
    const result = runMain(dir, { FAKE_KIN: dir, FAKE_ANSWER: '{"ready":"yes"}' }, TESTING);
    assert.equal(result.status, 0, result.stderr);
    for (const [name, text] of Object.entries(files)) {
      const path = join(dir, 'files', name);
      assert.equal(existsSync(path) ? readFileSync(path, 'utf8') : undefined, text ?? undefined, name);
    }
    const calls = readFileSync(join(dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line));
    assert.deepEqual(calls.map((call) => call[0]), ['kins', 'ask', 'end'], 'no file is even read');
    assert.deepEqual(calls[1].slice(0, 4), ['ask', '--no-chat', '--kin', 'k1']);
    assert.match(calls[2][1], /^\{"result":"ok","ms":\d+,"ready":true\}$/);
  });
});

test('the test with the Kin always ends once, with a result the panel can read', () => {
  const cases = [
    [{ env: { FAKE_ANSWER: 'PRIVATE We are out.' } }, 'ok'], [{ fail: { ask: { stderr: 'kin: 403 PRIVATE', code: 1 } } }, 'denied'],
    [{ fail: { kins: { stderr: 'kin: could not reach the platform (PRIVATE)', code: 75 } } }, 'connection'],
    [{ fail: { ask: { hang: true } }, env: { CLOCK_WATCHDOG_MS: '2500' } }, 'slow'],
    [{ input: '{"trigger":"action","action":"test_kin"}' }, 'no_kin'], [{ input: '{"trigger":"action","action":"test_kin","input":{"kinId":7}}' }, 'no_kin'],
  ];
  for (const [world, expected] of cases) {
    const r = run({ input: TESTING, ...world });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.ends.length, 1);
    assert.equal(r.ends[0].length, 2, 'the test did its work, whatever it found');
    const { result, ready } = JSON.parse(r.ends[0][1]);
    assert.deepEqual([result, ready], [expected, false]);
    assert.equal(r.state, null);
  }
});

test('whatever else starts a run is a normal start, also when stdin says nothing or never closes', async () => {
  for (const input of ['', 'not json', '[]', 'null', '{"trigger":', '{"trigger":"wake"}', '{"trigger":"action","action":"other"}', '{"action":"test_kin"}']) {
    const r = run({ input });
    assert.deepEqual(r.ends, [['end', 'The Kin replied.']], input);
    assert.deepEqual(r.calls.find((c) => c[0] === 'ask').slice(0, 3), ['ask', '--kin', 'k1']);
  }
  for (const written of ['', '{"trigger":', EVENT, TESTING]) {
    const dir = folderWith(fakeKin);
    writeFileSync(join(dir, 'fail.json'), '{}');
    writeAll(PLAYING, (name) => join(dir, 'files', name));
    const child = spawn(process.execPath, ['main.js'], {
      cwd: root, env: { PATH: `${join(dir, 'bin')}${delimiter}${process.env.PATH}`, TMPDIR: join(dir, 'tmp'), FAKE_KIN: dir }, stdio: ['pipe', 'ignore', 'ignore'],
    });
    child.stdin.write(written);
    const code = await new Promise((resolve) => { child.once('exit', resolve); setTimeout(() => child.kill(), 15000).unref(); });
    assert.equal(code, 0, `${written}: it ends although stdin stays open`);
    assert.equal(existsSync(join(dir, 'files', 'state.json')), written !== TESTING);
  }
});

test('the official kin.mjs knows the flag of the test', { skip: official ? false : 'set KIN_CLI to its path' }, () => {
  const dir = folderWith(null);
  writeFileSync(join(dir, 'bin', 'kin'), `#!/bin/sh\nexec "${process.execPath}" "${official}" "$@"\n`, { mode: 0o755 });
  const log = join(dir, 'log.jsonl');
  const r = runMain(dir, { KIN_MOCK: log, KIN_MOCK_ASK: '{"ready":"yes"}' }, TESTING.replace('k1', 'kin-a'));
  assert.equal(r.status, 0, r.stderr);
  const calls = readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  const asked = JSON.parse(calls.find((call) => call.path === '/kin/ask').body);
  assert.deepEqual([asked.noChat, asked.kin], [true, 'kin-a']);
  const { summary } = JSON.parse(calls.find((call) => call.path.endsWith(':end')).body);
  assert.deepEqual({ ...JSON.parse(summary), ms: 0 }, { result: 'ok', ms: 0, ready: true });
});

test('the outfit from the real entry: asked after the reply, with the chat, and saved', { skip: official ? false : 'set KIN_CLI to its path' }, () => {
  const dir = folderWith(null);
  writeFileSync(join(dir, 'bin', 'kin'), `#!/bin/sh\nexec "${process.execPath}" "${official}" "$@"\n`, { mode: 0o755 });
  const log = join(dir, 'log.jsonl');
  mkdirSync(`${log}.files`);
  const file = (name) => join(`${log}.files`, encodeURIComponent(`/files/data/mock/${name}`));
  writeAll(choicesFor('kin-a'), file);
  const r = runMain(dir, { KIN_MOCK: log, KIN_MOCK_ASK: '{"upper":"PRIVATE robe","lower":"one-piece","shoes":"none","accessories":"none"}' });
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /PRIVATE/);
  const calls = readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  const asked = calls.filter((call) => call.path === '/kin/ask').map((call) => JSON.parse(call.body));
  assert.equal(asked.length, 2);
  assert.match(asked[1].question, /\nWhat are you wearing now\?\n/);
  assert.deepEqual([asked[1].kin, asked[1].noChat], ['kin-a', undefined]);
  assert.equal(JSON.parse(readFileSync(file('outfit.json'), 'utf8')).outfits['kin-a'].upper, 'PRIVATE robe');
  assert.equal(JSON.parse(calls.at(-1).body).summary, 'The Kin replied.');
});

test('place and action from the real entry: they come with the clock, and a file that hangs does not hold it back', () => {
  const env = { FAKE_ANSWER: '{"place":"PRIVATE café","action":"PRIVATE reading"}' };
  const good = run({ env });
  assert.equal(good.status, 0, good.stderr);
  const question = good.calls.find((c) => c[0] === 'ask').at(-1).split('\n');
  assert.match(question[1], /^You are PRIVATE name\. /);
  assert.match(question[2], /^It is \w+day, \d\d:\d\d\.$/);
  const puts = good.calls.filter((c) => c[1] === 'put').map((c) => c[2]);
  assert.deepEqual(puts.slice(0, 3), ['state.json', 'state.json', 'place.json']);

  const startedAt = Date.now();
  const hanging = run({ env, fail: { 'get place.json': { hang: true } } });
  assert.deepEqual(hanging.ends, [['end', 'The Kin replied.']], hanging.stderr);
  assert.equal(hanging.calls.some((c) => c[2]?.startsWith('place') && c[1] === 'put'), false);
  assert.ok(Date.now() - startedAt < 20000);
});

test('the official kin.mjs: a reply without same_place and same_outfit counts by what the Kin wrote', { skip: official ? false : 'set KIN_CLI to its path' }, () => {
  const before = { since: '2026-01-01T00:00:00.000Z', checkedAt: '2026-01-01T09:00:00.000Z', status: 'unconfirmed' };
  const saved = {
    'place.json': JSON.stringify({ v: 1, places: { 'kin-a': { place: 'PRIVATE kitchen', ...before, action: null, actionAt: null } } }),
    'outfit.json': JSON.stringify({ v: 1, outfits: { 'kin-a': { upper: 'PRIVATE robe', lower: 'jeans', shoes: 'boots', accessories: null, ...before } } }),
  };
  const after = (reply) => {
    const dir = folderWith(null);
    // The question does not wait for place.json. So the list of Kins, which it needs, comes when no other call is open: each has a folder.
    const last = '[ "$1" = kins ] && while [ "$(ls "$TMPDIR" | wc -l)" -gt 1 ]; do sleep 0.02; done';
    writeFileSync(join(dir, 'bin', 'kin'), `#!/bin/sh\n${last}\nexec "${process.execPath}" "${official}" "$@"\n`, { mode: 0o755 });
    const log = join(dir, 'log.jsonl');
    mkdirSync(`${log}.files`);
    const file = (name) => join(`${log}.files`, encodeURIComponent(`/files/data/mock/${name}`));
    writeAll({ ...choicesFor('kin-a'), ...saved }, file);
    const r = runMain(dir, { KIN_MOCK: log, KIN_MOCK_ASK: JSON.stringify(reply) });
    assert.equal(r.status, 0, r.stderr);
    const calls = readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
    assert.doesNotMatch(r.stderr + JSON.stringify(calls.filter((call) => call.path.endsWith(':end'))), /PRIVATE/);
    const asked = calls.filter((call) => call.path === '/kin/ask').map((call) => JSON.parse(call.body).question);
    assert.deepEqual(asked.map((question) => /"(same_\w+)"/.exec(question)?.[1]), ['same_place', 'same_outfit']);
    const read = (name, key) => JSON.parse(readFileSync(file(name), 'utf8'))[key]['kin-a'];
    return { place: read('place.json', 'places'), outfit: read('outfit.json', 'outfits') };
  };
  const other = after({ place: 'PRIVATE office', action: 'answering emails', upper: 'PRIVATE shirt', lower: 'jeans' });
  assert.deepEqual([other.place.place, other.place.action, other.place.status], ['PRIVATE office', 'answering emails', 'confirmed']);
  assert.deepEqual([other.outfit.upper, other.outfit.lower, other.outfit.shoes, other.outfit.status], ['PRIVATE shirt', 'jeans', null, 'confirmed']);
  assert.ok(other.place.since > before.checkedAt && other.outfit.since > before.checkedAt);
  const same = after({ place: 'Private kitchen.', action: 'cooking', upper: 'PRIVATE ROBE', lower: 'jeans' });
  assert.deepEqual([same.place.place, same.place.since, same.place.status], ['PRIVATE kitchen', before.since, 'confirmed']);
  assert.deepEqual([same.outfit.upper, same.outfit.shoes, same.outfit.since, same.outfit.status], ['PRIVATE robe', 'boots', before.since, 'confirmed']);
  const unclear = after({ same_place: 'unknown', place: 'PRIVATE office', same_outfit: 'unknown', upper: 'PRIVATE shirt', lower: 'jeans' });
  assert.deepEqual([unclear.place.place, unclear.place.status, unclear.outfit.upper, unclear.outfit.status], ['PRIVATE kitchen', 'unconfirmed', 'PRIVATE robe', 'unconfirmed']);
});
