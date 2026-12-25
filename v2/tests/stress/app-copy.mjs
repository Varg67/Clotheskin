// A copy of the app in a folder of its own, with changes in its source: for a rule that is broken, or a module that is not there.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runNode } from './parallel.mjs';

/** The place in main.js where sleep and dream will give their notes, and a module that wants what the run finds in STRESS_NOTES. */
const MODULE = ['main.js', 'runProgram(io, undefined, checkOutfit)', "runProgram(io, () => JSON.parse(process.env.STRESS_NOTES ?? '{}'), checkOutfit)"];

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

/** The app with a module that wants notes. What it wants is given to a run by `notesEnv`. */
export const withModule = (app) => copyOf(app, [MODULE]);
export const notesEnv = (wanted) => ({ STRESS_NOTES: JSON.stringify(wanted) });
