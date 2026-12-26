// A copy of the app in a folder of its own, with changes in its source: for a rule that is broken, or a module that is not there.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runNode } from './parallel.mjs';

/** A change is a file, what stands there once, and what it becomes. The panel is built again when the change is a part of it. */
export async function copyOf(app, changes) {
  const folder = mkdtempSync(join(tmpdir(), 'clotheskin-mutant-'));
  const remove = () => rmSync(folder, { recursive: true, force: true });
  try {
    cpSync(app, folder, { recursive: true });
    for (const [file, right, changed] of changes) {
      const path = join(folder, file);
      const source = readFileSync(path, 'utf8');
      if (source.split(right).length !== 2) throw new Error(`${file} does not hold this once any more: ${right}`);
      writeFileSync(path, source.replace(right, () => changed));
    }
    if (changes.some(([file]) => file.startsWith('src/'))) await runNode([join(folder, 'scripts/build-screen.mjs')]);
  } catch (error) {
    remove();
    throw error;
  }
  return { folder, remove };
}

/** The place in main.js where the app is given what wants its notes. */
const WANTED = /runProgram\(io, \w+,/;
const FROM_ENV = "runProgram(io, () => JSON.parse(process.env.STRESS_NOTES ?? '{}'),";

/** The app with another module that wants notes, in place of its own. What it wants is given to a run by `notesEnv`. */
export function withModule(app) {
  const [given] = WANTED.exec(readFileSync(join(app, 'main.js'), 'utf8')) ?? [];
  if (!given) throw new Error('main.js does not say any more what wants the notes');
  return copyOf(app, [['main.js', given, FROM_ENV]]);
}
export const notesEnv = (wanted) => ({ STRESS_NOTES: JSON.stringify(wanted) });
