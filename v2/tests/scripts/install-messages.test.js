// The messages that install Clotheskin 2, made from the real files in a repository of its own. Nothing here reaches GitHub.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const v2 = fileURLToPath(new URL('../..', import.meta.url));
const folder = mkdtempSync(join(tmpdir(), 'install-test-'));
after(() => rmSync(folder, { recursive: true, force: true }));
const temporary = () => mkdtempSync(join(folder, 'part-'));

const repository = temporary();
const at = (path) => join(repository, 'v2', path);
const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@localhost', '-c', 'commit.gpgsign=false', ...args], { cwd: repository, encoding: 'utf8' }).trim();
/** Saves the repository as a commit, and says that GitHub has it. */
function pushed() {
  git('add', '-A');
  git('commit', '-qm', 'x');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  return git('rev-parse', 'HEAD');
}
const script = (...args) => spawnSync(process.execPath, [at('scripts/install-messages.mjs'), ...args], { encoding: 'utf8' });
/** What it prints, as { before, messages: [{ message, answer }] }. */
function printed(...args) {
  const { stdout, stderr, status } = script(...args);
  assert.equal(status, 0, stderr);
  const [before, ...parts] = stdout.split(/^===== .*\n/m);
  return { before, messages: parts.map((part) => part.split('\n--> ')).map(([message, answer]) => ({ message, answer })) };
}
const pathsIn = (text) => text.split('\n').filter((line) => /^[\w./-]+\.(js|json|html|css)$/.test(line));

git('init', '-q');
for (const path of ['kin.json', 'package.json', 'main.js', 'run', 'src', 'screen', 'scripts']) cpSync(join(v2, path), at(path), { recursive: true });
// The version before this one had two files more.
const main = readFileSync(at('main.js'), 'utf8');
writeFileSync(at('main.js'), `import { old } from './run/old.js';\n${main}`);
writeFileSync(at('run/old.js'), "import { older } from '../src/core/older.js';\nexport const old = older;\n");
writeFileSync(at('src/core/older.js'), 'export const older = 1;\n');
const installed = pushed();
writeFileSync(at('main.js'), main); // what nobody imports any more may still be in the repository
const commit = pushed();

const first = printed();
const update = printed('--update', installed);
const list = pathsIn(first.messages[1].message);

test('the list is all that the app needs: it starts from these files alone, and the panel finds its own', () => {
  const [project, home] = [temporary(), temporary()];
  for (const path of list) {
    mkdirSync(dirname(join(project, path)), { recursive: true });
    cpSync(at(path), join(project, path));
  }
  mkdirSync(join(home, 'bin'));
  mkdirSync(join(home, 'files'));
  writeFileSync(join(home, 'fail.json'), '{}');
  symlinkSync(join(v2, 'tests/helpers/fake-kin.mjs'), join(home, 'bin/kin'));
  const env = { PATH: `${join(home, 'bin')}${delimiter}${process.env.PATH}`, TMPDIR: home, FAKE_KIN: home };
  const { status, stderr } = spawnSync(process.execPath, ['main.js'], { cwd: project, env, input: '{}', encoding: 'utf8' });
  assert.equal(status, 0, stderr);
  assert.match(readFileSync(join(home, 'calls.jsonl'), 'utf8'), /"end"/);
  const { run, screens } = JSON.parse(readFileSync(at('kin.json'), 'utf8'));
  for (const entry of [run.entry.split(' ')[1], ...screens.map((screen) => screen.entry), 'screen/app.js', 'screen/clock.css']) assert.ok(list.includes(entry), entry);
});

test('and nothing more: each file of the run is imported by another', () => {
  const code = list.filter((path) => path.endsWith('.js') && !path.startsWith('screen/'));
  const imported = code.flatMap((path) => [...readFileSync(at(path), 'utf8').matchAll(/ from '(\.[^']+)'/g)].map(([, from]) => posix.join(posix.dirname(path), from)));
  assert.deepEqual(code.filter((path) => !imported.includes(path)), ['main.js']);
  assert.equal(new Set(list).size, list.length);
});

test('one pattern of the address, with the v2 folder that no path in the project has', () => {
  for (const { messages: [, { message }] } of [first, update]) {
    const address = `https://raw.githubusercontent.com/Varg67/Clotheskin/${commit}/v2/`;
    assert.deepEqual(message.match(/https:\S+/g), [address, `${address}run/kin.js.`], 'the pattern and one example');
    assert.ok(list.includes('run/kin.js'));
    assert.doesNotMatch(message, /[<>]/, 'Kindroid may take these out');
    assert.ok(pathsIn(message).every((path) => !path.startsWith('v2/')));
  }
});

test('every file has its checksum, or is asked for one that only the person can compare', () => {
  const { message, answer } = first.messages[2];
  const given = new Map([...message.matchAll(/^([0-9a-f]{64}) {2}(\S+)$/gm)].map(([, sum, path]) => [path, sum]));
  const asked = list.filter((path) => !given.has(path));
  const sumOf = (path) => createHash('sha256').update(readFileSync(at(path))).digest('hex');
  for (const [path, sum] of given) assert.equal(sum, sumOf(path), path);
  assert.deepEqual(asked, ['main.js', 'screen/app.js']);
  for (const path of asked) {
    assert.ok(message.includes(path) && answer.includes(`- ${path}: ${sumOf(path).slice(0, 8)}\n`), path);
    assert.ok(!message.includes(sumOf(path).slice(0, 8)), `${path}: the agent must not see it`);
  }
  assert.match(answer, new RegExp(`^Resposta certa: ${given.size} arquivos iguais`));
});

test('the first installation is a new app, after Stop in the old one, and a copy that stopped half way goes on', () => {
  const [place, copy, , submit] = first.messages;
  assert.match(first.before, /Clotheskin antigo e aperte Stop/);
  assert.match(place.answer, /kin\.json com o nome Clotheskin 2, uma cópia parou no meio\. Siga para a mensagem 2/);
  assert.match(submit.message, /as a new, separate app named Clotheskin 2, under a new short name such as clotheskin-2\./);
  assert.match(submit.message, /If that short name already belongs to one of my apps, stop, submit nothing and tell me\./);
  assert.match(submit.message, /If I already have another app named Clotheskin 2, stop/, 'another: this project has the name too');
  assert.match(submit.answer, /aperte Allow[^]*em Kins, marque o seu Kin/);
  assert.doesNotMatch(copy.message, /delete/i);
});

test('an update goes in the same chat, only over Clotheskin 2, and never makes another app', () => {
  const [place, copy, , submit] = update.messages;
  assert.match(update.before, /MESMO chat/);
  assert.doesNotMatch(update.before, /Stop/);
  assert.match(place.answer, /se não tem kin\.json, pare/);
  assert.match(copy.message, /no kin\.json, or one with any other name than Clotheskin 2, stop/);
  assert.match(submit.message, /as a change to my existing app Clotheskin 2, under the short name it already has/);
  assert.match(submit.message, /check that the app now in use under that short name is named Clotheskin 2\. If it is not, stop, submit nothing and tell me\./);
  assert.match(submit.message, /Never submit it as a new app or under a new short name/);
  assert.match(submit.answer, /already live\), não há Allow para apertar: siga para o passo 3\.\n3\. /);
});

test('only what is committed is sent, and never under the short name of the old app', () => {
  for (const { messages: [, , , { message, answer }] } of [first, update]) {
    assert.match(message, /^\s*Commit all the files of this project first: [^]*nothing is left uncommitted\. Then submit that commit/);
    assert.match(answer, /Se for só clotheskin, [^]*não aperte Allow e me mostre/);
  }
  const { name } = JSON.parse(readFileSync(at('package.json'), 'utf8'));
  assert.ok(first.messages[3].message.includes(`such as ${name}.`), 'the name in package.json says the same');
});

test('the person keeps the commit at the end, and an update says which one it starts from', () => {
  const ownLine = (text) => text.split('\n').filter((line) => /^[0-9a-f]{40}$/.test(line));
  for (const { messages: [, , , { answer }] } of [first, update]) {
    assert.deepEqual(ownLine(answer), [commit]);
    assert.match(answer, /Guarde o nome curto e este número/, 'an update compares both');
  }
  assert.deepEqual([ownLine(first.before), ownLine(update.before)], [[], [installed]]);
});

test('an update deletes what the new version no longer has, and keeps what the app saved', () => {
  const { message } = update.messages[1];
  const [copied, deleted] = message.split('Then delete').map(pathsIn);
  assert.deepEqual([copied, deleted], [list, ['run/old.js', 'src/core/older.js']]);
  assert.match(message, /The app's saved data is not in this project\. Do not touch it\./);
  assert.doesNotMatch(printed('--update', commit).messages[1].message, /delete/i);
});

test('a commit that is not on GitHub is refused, also as the installed one', () => {
  git('commit', '-q', '--allow-empty', '-m', 'not pushed');
  for (const args of [[], ['--update', 'HEAD', commit]]) {
    const { status, stdout, stderr } = script(...args);
    assert.deepEqual([status, stdout], [1, '']);
    assert.match(stderr, /is not on GitHub yet: push it first/);
  }
  assert.equal(script(commit).status, 0);
});
