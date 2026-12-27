// The real `node main.js` in a process of its own, as Kindroid starts it, with a `kin` command on its path.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { QUARTER } from './model.mjs';

export const SCHEDULE = { trigger: 'schedule', cron: '*/15 * * * *' };
export const TIME_ZONE = 'America/Sao_Paulo';
const LITTLE_MS = 100; // a timer can end a moment too early
const PRELOAD = pathToFileURL(join(import.meta.dirname, 'preload.mjs')).href;

/**
 * Waits for the next quarter hour when less than `ms` of this one is left. What the app must do depends on the quarter hour
 * in which it starts, so starts by the real clock that are judged together must all belong to one.
 */
export async function inOneQuarter(ms) {
  const left = QUARTER - (Date.now() % QUARTER);
  if (left < ms) await pause(left + LITTLE_MS);
}

/** The official command, or an error when nobody said where it is. */
export function officialKin() {
  if (!process.env.KIN_CLI) throw new Error('set KIN_CLI to the path of the official kin.mjs');
  return process.env.KIN_CLI;
}

/** A folder in which `kin` is the given script. `leftovers()` are the temporary files that the runs left behind. */
export function openHome(script) {
  const folder = mkdtempSync(join(tmpdir(), 'clotheskin-stress-'));
  const [bin, tmp] = ['bin', 'tmp'].map((name) => join(folder, name));
  [bin, tmp].forEach((path) => mkdirSync(path));
  writeFileSync(join(bin, 'kin'), `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`, { mode: 0o755 });
  return {
    folder,
    leftovers: () => readdirSync(tmp),
    remove: () => rmSync(folder, { recursive: true, force: true }),
    /**
     * One run of the app in the folder `app`. It gets no variable of this process, so no key and no address either. It is
     * killed when the promise `killed` is kept.
     * @returns {Promise<{ code: number|null, isKilled: boolean, said: string }>} `said` is what it logged
     */
    run: (app, { env, event = SCHEDULE, killed }) => new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['main.js'], {
        cwd: app, stdio: ['pipe', 'ignore', 'pipe'],
        env: { PATH: [bin, process.env.PATH].join(delimiter), TMPDIR: tmp, TZ: TIME_ZONE, NODE_OPTIONS: `--import=${PRELOAD}`, ...env },
      });
      let said = '';
      child.stderr.on('data', (text) => { said += text; });
      child.stdin.on('error', () => {}); // it was killed before it could read
      child.stdin.end(JSON.stringify(event));
      killed?.then(() => child.kill('SIGKILL'));
      child.on('error', reject);
      child.on('close', (code, signal) => resolve({ code, isKilled: signal !== null, said }));
    }),
  };
}
