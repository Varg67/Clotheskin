// The script that joins the sources of the panel into one file, run on a copy of them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const v2 = fileURLToPath(new URL('../..', import.meta.url));

/** The end of a build with some lines more in two sources: { status, stderr, built }. */
function build(inPlace, inOutfit) {
  const copy = mkdtempSync(join(tmpdir(), 'build-screen-'));
  try {
    for (const path of ['src', 'scripts']) cpSync(join(v2, path), join(copy, path), { recursive: true });
    cpSync(join(v2, 'package.json'), join(copy, 'package.json'));
    mkdirSync(join(copy, 'screen'));
    appendFileSync(join(copy, 'src/core/place/place.js'), inPlace);
    appendFileSync(join(copy, 'src/core/outfit/outfit.js'), inOutfit);
    const { status, stderr } = spawnSync(process.execPath, [join(copy, 'scripts/build-screen.mjs')], { encoding: 'utf8' });
    return { status, stderr, built: status === 0 ? readFileSync(join(copy, 'screen/app.js'), 'utf8') : null };
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}

test('without a repeated name it builds the file of the app', () => {
  const { status, built } = build('', '');
  assert.equal(status, 0);
  assert.equal(built, readFileSync(join(v2, 'screen/app.js'), 'utf8'));
  assert.equal(build('function one() {\n  const x = 1;\n  return x;\n}\n', 'function other() {\n  const x = 2;\n  return x;\n}\n').status, 0, 'a name inside a function is its own');
});

test('a name that two sources declare stops the build, and is named with both files', () => {
  const pairs = [
    ['function namedTwice() {}\n', 'function namedTwice() {}\n'], ['export function namedTwice() {}\n', 'async function namedTwice() {}\n'], ['const namedTwice = 1;\n', 'export function namedTwice() {}\n'],
    ['export const namedTwice = 1;\n', 'const namedTwice = 2;\n'],
  ];
  for (const pair of pairs) {
    const { status, stderr } = build(...pair);
    assert.notEqual(status, 0, pair.join());
    assert.match(stderr, /core\/outfit\/outfit\.js: 'namedTwice' has already been declared, in core\/place\/place\.js/);
  }
});
