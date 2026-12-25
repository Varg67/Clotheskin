// The `kin` command inside a run. The only file that starts it; everything else gets these functions.
import { spawn } from 'node:child_process';
import { mkdtemp, open, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { STATUS } from '../src/core/kindroid.js';
import { SECOND_MS } from '../src/core/time.js';
import { CALL_MAX_MS, RETRY_AFTER_MAX_MS, RETRY_MARGIN_MS } from './limits.js';

const EXIT_TRY_LATER = 75; // for a 429, a 5xx, or no connection at all

/** An answer that broke off: the official kin does not catch that, so Node prints it. No line of an answer looks like both. */
const CUT_ANSWER = /^TypeError: terminated\r?\n {4}at /m;

/** Why a call failed, in the form classify() reads. It never carries what `kin` printed: that can be private. */
class KinFailure extends Error {
  constructor({ timedOut = false, exitCode = null, stderr = '' }) {
    super('a kin call failed');
    const status = /^kin: (\d{3})\b/m.exec(stderr)?.[1];
    this.timedOut = timedOut;
    this.status = status ? Number(status) : null;
    this.offline = !status && (exitCode === EXIT_TRY_LATER || CUT_ANSWER.test(stderr));
    const seconds = /\bRetry-After:\s*(\d+)/i.exec(stderr)?.[1] ?? 1;
    this.retryAfterMs = Math.min(RETRY_AFTER_MAX_MS, Number(seconds) * SECOND_MS + RETRY_MARGIN_MS);
  }
}

function finished(child, timeoutMs) {
  return new Promise((resolve, reject) => {
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    child.once('error', (error) => { clearTimeout(timer); reject(error); }); // there is no kin command
    child.once('exit', (exitCode) => { clearTimeout(timer); resolve({ exitCode, timedOut }); });
  });
}

/** Runs `kin` and returns what it printed. Its output goes through files: a pipe can lose the end of it (seen in KiStates). */
async function call(args, { timeoutMs = CALL_MAX_MS, input = '' } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'clotheskin-clock-'));
  const path = (name) => join(dir, name);
  const files = [];
  try {
    await writeFile(path('in'), input);
    files.push(await open(path('in'), 'r'), await open(path('out'), 'w'), await open(path('err'), 'w'));
    const child = spawn('kin', args, { stdio: files.map((file) => file.fd) });
    const { exitCode, timedOut } = await finished(child, timeoutMs).catch(() => ({ exitCode: null, timedOut: false }));
    if (exitCode !== 0) throw new KinFailure({ timedOut, exitCode, stderr: await readFile(path('err'), 'utf8') });
    return await readFile(path('out'), 'utf8');
  } finally {
    await Promise.allSettled(files.map((file) => file.close()));
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

export const kin = {
  /** A file of the app as text, or null when it is not there yet. Any other failure throws. */
  async read(path) {
    try {
      return await call(['files', 'get', path]);
    } catch (/** @type {any} */ failure) {
      if (failure.status === STATUS.NOT_FOUND) return null;
      throw failure;
    }
  },
  async write(path, text, timeoutMs = CALL_MAX_MS) {
    await call(['files', 'put', path], { input: text, timeoutMs });
  },
  /** The Kins attached to the app: their id and name. */
  async kins() {
    return JSON.parse(await call(['kins', '--json'])).map(({ id, name }) => ({ id, name }));
  },
  /** Asks the Kin and returns its reply, which can be empty. With `noChat` it answers without the recent chat. */
  async ask(kinId, question, timeoutMs, { noChat = false } = {}) {
    const reply = (await call(['ask', ...(noChat ? ['--no-chat'] : []), '--kin', kinId, question], { timeoutMs })).trim();
    return reply === 'undefined' || reply === 'null' ? '' : reply; // what kin prints for an answer without text
  },
  /** Tells the Kin a fact for some hours. The same key replaces what was told under it. */
  async tell(kinId, key, text, hours) {
    await call(['tell', '--kin', kinId, '--key', key, '--ttl', String(hours), text]);
  },
  /** Takes back what was told under a key. */
  async takeBack(kinId, key, timeoutMs = CALL_MAX_MS) {
    await call(['tell', '--kin', kinId, '--key', key, '--ttl', '0'], { timeoutMs });
  },
  async end(message, ok) {
    await call(['end', ...(ok ? [] : ['--failed']), message]);
  },
};
