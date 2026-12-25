// Runs parts of the battery side by side, one for each processor.
import { execFile } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { MINUTE } from './model.mjs';

const LONGEST_MS = 10 * MINUTE;

/** Runs `node` with these words. `ok` is false when it found something wrong, failed or did not end. */
export const runNode = (words, longestMs = LONGEST_MS) => new Promise((resolve) => {
  execFile(process.execPath, words.map(String), { timeout: longestMs }, (error, out, errors) => {
    resolve({ ok: !error, said: out + errors + (error?.killed ? '  it did not end\n' : '') });
  });
});

/** Runs a part in a process of its own. */
export const runPart = (script, args, longestMs) => runNode([join(import.meta.dirname, script), ...args], longestMs);

/** `workers`: more than one for each processor pays off where the work mostly waits. */
export async function inParallel(items, work, workers = availableParallelism()) {
  const waiting = [...items];
  const worker = async () => { while (waiting.length) await work(waiting.shift()); };
  await Promise.all(Array.from({ length: workers }, worker));
}
