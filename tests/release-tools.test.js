import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { renderPrompt } from '../scripts/build-install.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const fakeCli = fileURLToPath(new URL('./support/smoke-kin-cli.mjs', import.meta.url));

test('the install prompt discovers, versions and hashes files from the requested commit', (t) => {
  const repository = mkdtempSync(join(tmpdir(), 'clotheskin-install-test-'));
  t.after(() => rmSync(repository, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: repository, encoding: 'utf8' });
  const write = (path, bytes) => {
    const file = join(repository, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
  };

  git('init', '-q');
  const historical = "import { APP_VERSION } from './src/core/constants.js';\nconsole.log(APP_VERSION, 'café');\n";
  write('main.js', historical);
  write('src/core/constants.js', "export const APP_VERSION = '0.6.0';\n");
  write('kin.json', JSON.stringify({
    run: { entry: 'node main.js', timeout: '1m' }, screens: [{ slot: 'panel', entry: 'screen/index.html' }],
    triggers: [{ on: 'schedule', cron: '*/30 * * * *' }],
  }));
  write('package.json', '{}');
  write('package-lock.json', '{}');
  write('screen/index.html', '<script src="app.js"></script>');
  write('screen/app.js', '// historical screen marker\n');
  write('sample/historical.json', '{}');
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '--no-gpg-sign', '-qm', 'historical fixture');
  const commit = git('rev-parse', 'HEAD').trim();
  write('main.js', "import './only-in-worktree.js';\n");
  write('src/core/constants.js', "export const APP_VERSION = '9.0.0';\n");
  write('screen/app.js', '// later screen marker\n');
  rmSync(join(repository, 'sample/historical.json'));
  write('sample/later.json', '{}');
  git('add', '-A');

  const prompt = renderPrompt(commit, repository);
  assert.ok(prompt.includes(`Clotheskin 0.6.0, commit ${commit}`));
  assert.ok(prompt.includes(`https://raw.githubusercontent.com/Varg67/Clotheskin/${commit}/kin.json`));
  assert.ok(prompt.includes('`1m` e `*/30 * * * *`'));
  const sha = createHash('sha256').update(historical).digest('hex');
  assert.ok(prompt.includes(`| \`main.js\` | 2 | ${[...historical].length} | \`${sha}\` |`));
  assert.match(prompt, /preserve existing app data/i);
  assert.match(prompt, /historical screen marker/);
  assert.match(prompt, /sample\/historical\.json/);
  assert.match(prompt, /\| `package-lock\.json` \|/);
  assert.doesNotMatch(prompt, /later screen marker|sample\/later\.json|only-in-worktree|9\.0\.0/);
});

function smoke(mode, answer) {
  const env = { ...process.env, KIN_BIN: fakeCli };
  delete env.KIN_MOCK_ASK;
  if (answer !== undefined) env.KIN_MOCK_ASK = answer;
  return spawnSync(process.execPath, ['scripts/try-run.mjs', mode], { cwd: root, env, encoding: 'utf8', timeout: 20000 });
}

test('the smoke runner performs actual readings using the mock-supplied Kin for an action and a schedule', () => {
  for (const mode of ['schedule', 'action']) {
    const result = smoke(mode);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Workshop outcome: done \(Status updated\.\)/);
    assert.match(result.stdout, /"method":"POST","path":"\/kin\/ask"/);
    assert.match(result.stdout, /"method":"PUT","path":"\/files\/status\.json"/);
    if (mode === 'action') assert.match(result.stdout, /"kin":"fixture-kin"/);
  }
});

test('the smoke runner fails if kin end records an error even when the entry exits zero', () => {
  const result = smoke('action', 'not a usable answer');
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /process exit code: 0/);
  assert.match(result.stdout, /Workshop outcome: failed/);
});
