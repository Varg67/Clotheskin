// The `kin` command inside a run, with a stand-in for it: what each way to fail becomes, and that nothing it printed gets out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import fsPromises from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { kin } from '../../run/kin.js';
import { PROBLEM, classify } from '../../src/core/clock/failures.js';

const { PATH } = process.env;
const fakeKin = fileURLToPath(new URL('../helpers/fake-kin.mjs', import.meta.url));
chmodSync(fakeKin, 0o755);

/** Makes `kin` the stand-in, with these plans for how it fails. Returns its folder. */
function standIn(fail = {}, { script = fakeKin } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'kin-test-'));
  for (const name of ['bin', 'files', 'tmp']) mkdirSync(join(dir, name));
  if (script) symlinkSync(script, join(dir, 'bin', 'kin'));
  writeFileSync(join(dir, 'fail.json'), JSON.stringify(fail));
  Object.assign(process.env, { FAKE_KIN: dir, TMPDIR: join(dir, 'tmp'), PATH: `${join(dir, 'bin')}${delimiter}${PATH}` });
  return dir;
}
const callsOf = (dir) => readFileSync(join(dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line));

/** How asking fails, as the problem of the clock. Nothing of what `kin` printed may be in the failure. */
async function problemOf(plan, options) {
  const dir = standIn({ ask: plan }, options);
  const failure = await kin.ask('k1', 'Q', plan?.hang ? 300 : 5000).then(() => assert.fail('it did not fail'), (error) => error);
  assert.doesNotMatch(`${failure.message} ${failure.stack} ${JSON.stringify(failure)}`, /PRIVATE/);
  assert.deepEqual(readdirSync(join(dir, 'tmp')), [], 'no temporary files left');
  return classify(failure);
}

// What Node prints when the official kin does not catch an error. These come from trying it against a server that fails.
const CUT = `node:internal/deps/undici/undici:11612
            fetchParams.controller.controller.error(new TypeError("terminated", {
                                                    ^

TypeError: terminated
    at Fetch.onAborted (node:internal/deps/undici/undici:11612:53)
    at TCP.<anonymous> (node:net:347:12) {
  [cause]: SocketError: other side closed
`;
const notJson = (body) => `<anonymous_script>:1\n${body}\n\n\nSyntaxError: Unexpected end of JSON input\n    at JSON.parse (<anonymous>)\n`;

test('an answer cut in the middle is a lost connection', async () => {
  assert.equal(await problemOf({ stderr: CUT, code: 1 }), PROBLEM.CONNECTION);
});

test('any other end without a status is not: a crash, an answer that is not JSON, or no kin command', async () => {
  const others = [
    notJson('{"text":"PRI'), notJson('TypeError: terminated'), notJson('PRIVATE TypeError: terminated'),
    'TypeError: PRIVATE is not a function\n    at file:///kin.mjs:1:1\n', 'kin: PRIVATE usage', '',
  ];
  for (const stderr of others) assert.equal(await problemOf({ stderr, code: 1 }), PROBLEM.FAILED, stderr);
  assert.equal(await problemOf(null, { script: null }), PROBLEM.FAILED, 'no kin command');
});

test('a status that kin tells, no connection, and a call that takes too long', async () => {
  assert.equal(await problemOf({ stderr: 'kin: 403 PRIVATE', code: 1 }), PROBLEM.DENIED);
  assert.equal(await problemOf({ stderr: 'kin: 503 PRIVATE', code: 75 }), PROBLEM.UPDATING);
  assert.equal(await problemOf({ stderr: 'kin: could not reach the platform (PRIVATE)', code: 75 }), PROBLEM.CONNECTION);
  assert.equal(await problemOf({ hang: true }), PROBLEM.SLOW);
});

test('a file that is not there is null, any other failure of a read throws', async () => {
  standIn();
  assert.equal(await kin.read('state.json'), null);
  await kin.write('state.json', '{"PRIVATE":"é"}');
  assert.equal(await kin.read('state.json'), '{"PRIVATE":"é"}');
  standIn({ get: { stderr: CUT, code: 1 } });
  await assert.rejects(kin.read('state.json'), { offline: true, status: null });
});

test('a fact is told under its key, and taken back', async () => {
  const dir = standIn();
  await kin.tell('k1', 'clotheskin.outfit', 'PRIVATE fact', 24);
  await kin.takeBack('k1', 'clotheskin.outfit');
  const start = ['tell', '--kin', 'k1', '--key', 'clotheskin.outfit', '--ttl'];
  assert.deepEqual(callsOf(dir), [[...start, '24', 'PRIVATE fact'], [...start, '0']]);
});

test('a save and a take-back get only the time they are given', async () => {
  const dir = standIn({ put: { hang: true }, tell: { hang: true } });
  const startedAt = Date.now();
  await assert.rejects(kin.write('scene.json', '{}', 300), { timedOut: true });
  await assert.rejects(kin.takeBack('k1', 'clotheskin.outfit', 300), { timedOut: true });
  assert.ok(Date.now() - startedAt < 4000);
  assert.deepEqual(readdirSync(join(dir, 'tmp')), []);
});

test('temporary files that cannot be removed do not cost the answer', async (t) => {
  standIn();
  const refused = t.mock.method(fsPromises, 'rm', () => Promise.reject(new Error('PRIVATE path')));
  syncBuiltinESMExports(); // so that kin.js sees it too
  t.after(() => { refused.mock.restore(); syncBuiltinESMExports(); });
  assert.equal(await kin.ask('k1', 'Q', 5000), 'No café, lendo “um livro”.');
  assert.equal(refused.mock.callCount(), 1);
});
