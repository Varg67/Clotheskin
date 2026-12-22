// The layout of the code: a module is a folder of src/core/, and it can be read and tested without the others. Every
// value has one home, and nothing is exported for nobody.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';
import { RUN } from '../src/core/clock/config.js';
import { KEYS, NOTE_STEP } from '../src/core/communication/config.js';
import { FILES } from '../src/core/saved.js';

const core = new URL('../src/core/', import.meta.url);
const files = readdirSync(core, { recursive: true }).map((path) => path.replaceAll('\\', '/')).filter((path) => path.endsWith('.js'));

/** What a file of the core imports, as paths in src/core/. */
function importsOf(path) {
  const code = readFileSync(new URL(path, core), 'utf8');
  const found = [...code.matchAll(/\bfrom\s*'([^']+)'|\bimport\s*\(?\s*'([^']+)'/g)].map((match) => match[1] ?? match[2]);
  return found.map((from) => (from.startsWith('.') ? posix.join(posix.dirname(path), from) : from));
}
/** The module a file belongs to, or null for a file that every module may use. */
const moduleOf = (path) => (path.includes('/') ? path.split('/')[0] : null);

test('the core imports only the core, and a module nothing from another module', () => {
  assert.ok(files.includes('clock/records.js') && importsOf('clock/records.js').includes('saved.js'), 'it looks at the real files');
  for (const path of files) for (const imported of importsOf(path)) {
    assert.ok(files.includes(imported), `${path} imports ${imported}, which is not in src/core/`);
    assert.ok([null, moduleOf(path)].includes(moduleOf(imported)), `${path} imports ${imported}, of another module`);
  }
});

const v2 = new URL('../', import.meta.url);
const scripts = (folder) => readdirSync(new URL(folder, v2), { recursive: true })
  .map((path) => folder + path.replaceAll('\\', '/')).filter((path) => path.endsWith('.js'));
/** The code of the app by path, without its tests and the generated screen/app.js. */
const app = new Map(['main.js', ...scripts('run/'), ...scripts('src/')].map((path) => [path, readFileSync(new URL(path, v2), 'utf8')]));

const IMPORT = /^import\s*\{[^}]*\}\s*from\s*'([^']+)';$/gm;
const withoutComments = (code) => code.replace(/^\s*(\/\/|\/?\*).*$/gm, '');

test('an import has one form, so that every check here sees it', () => {
  for (const [path, code] of app) {
    assert.doesNotMatch(withoutComments(code).replace(IMPORT, ''), /\bimport\b|\brequire\b|\bfrom\s*['"`]/, `${path}: only import { a } from '...';`);
  }
});

test('the run and the panel use the core, never each other', () => {
  for (const [path, code] of app) for (const [, from] of code.matchAll(IMPORT)) {
    if (!from.startsWith('.')) continue; // a part of Node
    const other = path.startsWith('src/screen/') ? /^(run\/|main\.js)/ : /^src\/screen\//;
    assert.doesNotMatch(posix.join(posix.dirname(path), from), other, `${path} imports ${from}`);
  }
});

test('a constant has one name and one home', () => {
  const homes = new Map();
  for (const [path, code] of app) for (const [, name] of code.matchAll(/^(?:export )?const ([A-Z][A-Z0-9_]*) =/gm)) {
    assert.ok(!homes.has(name), `${name} is in ${homes.get(name)} and again in ${path}`);
    homes.set(name, path);
  }
  assert.ok(homes.size > 20, 'it looks at the real files');
});

test('a state, a file name and a key are written only at home', () => {
  const homes = [['src/core/clock/config.js', RUN], ['src/core/saved.js', FILES], ['src/core/communication/config.js', KEYS],
    ['src/core/communication/config.js', { TAKE_BACK: NOTE_STEP.TAKE_BACK, FORGET: NOTE_STEP.FORGET }]]; // 'tell' is also a command of kin
  for (const [home, names] of homes) for (const value of Object.values(names)) {
    const word = value.replaceAll('.', '\\.');
    const written = new RegExp(`(['"\`])${word}\\1|[{,]\\s*${word}\\s*:`); // as a text, or as the name of a field
    assert.deepEqual([...app.keys()].filter((path) => written.test(app.get(path))), [home], value);
  }
});

// Exported without a user in the app, each for a reason. One that gets a user leaves this list.
const WITHOUT_USER = [
  'run/limits.js RUN_MAX_MS', // compared with kin.json
  'src/core/communication/ask.js TEXT', // waits for the first module that asks for a text
  'src/core/connection/config.js START_DELAY_MS', // these five wait for the panel's traffic light and tests
  'src/core/connection/config.js TEST_GAP_MS',
  'src/core/connection/light.js lightOf',
  'src/core/connection/light.js lightOfRead',
  'src/core/connection/light.js lightOfTest',
  'src/screen/main.js start', // called by the script that build-screen.mjs makes
];

test('everything that is exported is used by another file of the app', () => {
  const used = new Set([...app].flatMap(([path, code]) => [...code.matchAll(/^import\s*\{([^}]*)\}\s*from\s*'(\.[^']+)'/gm)]
    .flatMap(([, names, from]) => names.split(',').map((name) => `${posix.join(posix.dirname(path), from)} ${name.trim().split(' as ')[0]}`))));
  const exported = [...app].flatMap(([path, code]) => [...code.matchAll(/^export\s+(?:async\s+)?(?:function|const|let|class)\s+([\w$]+)/gm)]
    .map(([, name]) => `${path} ${name}`));
  assert.equal(exported.length, [...app.values()].join('\n').match(/^export\b/gm).length, 'no other form of export');
  assert.deepEqual(exported.filter((name) => !used.has(name)).sort(), WITHOUT_USER);
});
