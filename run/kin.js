// The `kin` command inside a run (Kindroid guide: "Inside a run the kin command is already there"). This is the only
// file that knows how it is called; run/program.js gets these functions and never spawns anything itself, so the
// same program logic also runs in the dev harness with a fake Kin.
//
// Lessons from the guide and from published programs (Aurora Alert, Bunny & Fox BBS):
//  - output is read as UTF-8 text in one piece (execFile with encoding), so a character is never split between chunks;
//  - stdin is closed at once, so a subcommand never waits for input; `files put` gets the body there (Kin Bank, Planner);
//  - a missing file is "kin: 404 ..." on stderr (Kin Bank and Planner check /^kin: 404\b/);
//  - failures expose a fixed category only; stderr and command arguments can contain private data;
//  - `kin files get` of a missing file is "not found" (null), any other failure is an error: the caller must then
//    not write over the file it could not read.
import { execFile } from 'node:child_process';
import { serviceProblem } from '../src/core/schedule.js';
import { oneLine } from '../src/core/text.js';

// kin end takes up to 4,000 characters, shown in the chat and given back to the Kin when an action started the run.
// Clotheskin's line is a status, so it is kept short on purpose.
const END_LIMIT = 500;

class KinError extends Error {
  constructor(message, missingFile, rateLimited, unanswered) {
    super(message);
    this.missingFile = missingFile;
    this.rateLimited = rateLimited;
    this.unanswered = unanswered; // a server failure or a lost connection: the call may have been carried out
  }
}

// Only kin's own "404" means "no such file" (as Bunny & Fox BBS checks): "storage node not found" is a failure,
// and reading it as "empty" would write over the real file.
const NOT_FOUND = /^kin:\s*404\b/im;

/**
 * The kin command as functions. `bin` is `kin` inside a run; KIN_BIN=/path/kin.mjs runs the downloadable kin.mjs
 * with node (with KIN_MOCK set, as the guide describes, every call is recorded and answered without touching anything).
 */
export function createKin({ bin = process.env.KIN_BIN || 'kin', defaultTimeoutMs = 30000 } = {}) {
  const viaNode = bin.endsWith('.mjs') || bin.endsWith('.js');

  /**
   * @param {string[]} args
   * @param {{ timeoutMs?: number, input?: string|null }} [options] input: what kin reads on stdin (`files put` takes the body there)
   * @returns {Promise<string>}
   */
  function call(args, { timeoutMs = defaultTimeoutMs, input = null } = {}) {
    const cmd = viaNode ? process.execPath : bin;
    const argv = viaNode ? [bin, ...args] : args;
    return new Promise((resolve, reject) => {
      const child = execFile(cmd, argv, { encoding: 'utf8', timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
        if (!err) { resolve(stdout); return; }
        const missingFile = typeof err.code === 'number' && args[0] === 'files' && args[1] === 'get' && NOT_FOUND.test(stderr);
        const rateLimited = err.code === 75 && /^kin:\s*429\b/im.test(stderr);
        const unanswered = err.code === 75 && !rateLimited; // kin.mjs: 75 is a 5xx, a 429 or no connection
        const reason = err.code === 'ENOENT' ? 'the kin command was not found' : serviceProblem(err.killed ? 'timeout' : stderr);
        reject(new KinError(reason, missingFile, rateLimited, unanswered));
      });
      child.stdin?.on('error', () => {}); // kin may exit before reading stdin
      child.stdin?.end(input == null ? undefined : input); // `kin files put <path>` reads the body here
    });
  }

  return {
    /**
     * Asks the Kin (grant kin:read; with chat:read:<days> it sees its recent chat). Returns the answer text.
     * @param {string} prompt
     * @param {{ kin?: string, timeoutMs?: number }} [options]
     */
    ask(prompt, { kin, timeoutMs = 90000 } = {}) {
      return call(['ask', ...(kin ? ['--kin', kin] : []), prompt], { timeoutMs });
    },
    /**
     * Tells the Kin a plain fact (rarely). `ttl` in hours; `reachOut` lets the Kin bring it up by itself.
     * @param {string} fact
     * @param {{ kin?: string, key?: string, ttl?: number, reachOut?: boolean, timeoutMs?: number }} [options]
     */
    async tell(fact, { kin, key, ttl, reachOut = false, timeoutMs } = {}) {
      const args = ['tell', ...(kin ? ['--kin', kin] : []), ...(key ? ['--key', key] : []), ...(ttl ? ['--ttl', String(ttl)] : []), ...(reachOut ? ['--reach-out', 'soon'] : []), fact];
      await call(args, timeoutMs ? { timeoutMs } : {});
    },
    /**
     * Takes back what was told under `key`. The CLI wants `--ttl 0` with its key, and no text.
     * @param {{ kin: string, key: string, timeoutMs?: number }} options
     */
    async takeBack({ kin, key, timeoutMs }) {
      await call(['tell', '--kin', kin, '--key', key, '--ttl', '0'], timeoutMs ? { timeoutMs } : {});
    },
    /** A file of the program's folder as text, or null when it does not exist yet. Any other failure throws. */
    async get(path) {
      try {
        return await call(['files', 'get', path]);
      } catch (e) {
        if (e instanceof KinError && e.missingFile) return null; // kin ran and said 404
        throw e;
      }
    },
    /** Saves text as a file of the program's folder: `kin files put <path>` with the body on stdin (as Kin Bank and Planner do). */
    async put(path, text) {
      await call(['files', 'put', path], { input: String(text) });
    },
    /** The Kins attached to the program: [{ id, name }] (kin kins prints one per line: id, a tab, the name). */
    async kins() {
      const out = await call(['kins']);
      return out.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
        const [id, ...name] = l.split(/\t|\s+/);
        return { id, name: name.join(' ').trim() || id };
      });
    },
    /** Ends the run: the one line the screen (or a Kin that used an action) gets back. */
    async end(message, { failed = false } = {}) {
      let line = oneLine(message, END_LIMIT);
      if (line.startsWith('-')) line = oneLine(`Clotheskin: ${line}`, END_LIMIT); // never read as an option
      await call(['end', ...(failed ? ['--failed'] : []), line], { timeoutMs: 15000 });
    },
  };
}
