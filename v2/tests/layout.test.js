// The layout of the code: a module is a folder of src/core/, and it can be read and tested without the others. Every
// value has one home, and nothing is exported for nobody.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';
import { RUN } from '../src/core/clock/config.js';
import { KEYS } from '../src/core/communication/config.js';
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

test('a state, a file name and a key are written only at home', () => {
  const homes = [['src/core/clock/config.js', RUN], ['src/core/saved.js', FILES], ['src/core/communication/config.js', KEYS]];
  for (const [home, names] of homes) for (const value of Object.values(names)) {
    const word = value.replaceAll('.', '\\.');
    const written = new RegExp(`(['"\`])${word}\\1|[{,]\\s*${word}\\s*:`); // as a text, or as the name of a field
    assert.deepEqual([...app.keys()].filter((path) => written.test(app.get(path))), [home], value);
  }
});

// Exported without a user in the app, each for a reason. One that gets a user leaves this list.
const WITHOUT_USER = [
  'run/limits.js RUN_MAX_MS', // compared with kin.json
  'src/core/communication/ask.js TEXT', // these two wait for the first module with a closed question
  'src/core/communication/ask.js closedPrompt',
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
