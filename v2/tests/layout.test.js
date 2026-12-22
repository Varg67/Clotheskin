// The layout of the code: a module is a folder of src/core/, and it can be read and tested without the others.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { posix } from 'node:path';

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
