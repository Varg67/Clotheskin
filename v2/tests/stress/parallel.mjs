// Runs parts of the battery side by side, one for each processor.
import { execFile } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { MINUTE } from './model.mjs';

const LONGEST_MS = 10 * MINUTE;

/** Runs a part in a process of its own. `ok` is false when it found something wrong, failed or did not end. */
export const runPart = (script, args) => new Promise((resolve) => {
  execFile(process.execPath, [join(import.meta.dirname, script), ...args.map(String)], { timeout: LONGEST_MS }, (error, out, errors) => {
    resolve({ ok: !error, said: out + errors + (error?.killed ? `  ${script} did not end\n` : '') });
  });
});

export async function inParallel(items, work, atOnce = availableParallelism()) {
  const waiting = [...items];
  const worker = async () => { while (waiting.length) await work(waiting.shift()); };
  await Promise.all(Array.from({ length: atOnce }, worker));
}
