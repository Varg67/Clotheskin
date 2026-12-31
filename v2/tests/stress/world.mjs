// A Kindroid in memory for the battery: files, two Kins, and a clock that jumps from start to start. It takes the app
// from any folder, so that another version or a broken copy can be tried. A start can be ended at any call, as Kindroid
// does when it stops a container.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SAVE_EVERY_MS } from '../../src/core/kindroid.js';
import { FILES } from '../../src/core/saved.js';
import { CALL_MAX_MS } from '../../run/limits.js';
import { virtualTime } from '../helpers/virtual-time.js';
import { Drawers } from './drawers.mjs';

const REPLY_MS = 4000;
const CALL_MS = 300;
export const PROCESS_MS = 500; // from the start of the process to the first line of the app
/** In what the Kin is called and says, and in raw errors: it may never appear in a log line or in `kin end`. */
export const PRIVATE = 'PRIVATE';
export const KINS = [{ id: 'k1', name: `${PRIVATE} Isa` }, { id: 'k2', name: `${PRIVATE} Bo` }];

/** Whether this is a time zone. Kindroid does not always tell one. */
export const isUsable = (tz) => { try { return Boolean(tz && new Intl.DateTimeFormat('en', { timeZone: tz })); } catch { return false; } };

/**
 * What main.js gives runProgram() beside the calls of `kin`: { wantedNotes, afterSend }. They are read from its text, for importing
 * main.js would start a run.
 */
async function givenIn(folder) {
  const text = readFileSync(join(folder, 'main.js'), 'utf8');
  const [, given] = /runProgram\(io, (.+)\)[,;]\n/.exec(text) ?? [];
  if (!given) throw new Error('main.js does not hold runProgram(io, ...) on a line any more');
  const imports = text.split('\n').filter((line) => /^import .* from '\.\//.test(line))
    .map((line) => line.replace(/'(\.\/.*)'/, (all, path) => JSON.stringify(pathToFileURL(join(folder, path)).href)));
  const module = `${imports.join('\n')}\nexport const given = [${given}];`;
  const { given: [wantedNotes, afterSend] } = await import(`data:text/javascript,${encodeURIComponent(module)}`);
  return { wantedNotes, afterSend };
}

/** The parts of the app in a folder. The outfit and the safety lock are not in every version. */
export async function loadApp(folder) {
  const load = (path) => import(pathToFileURL(join(folder, path)).href);
  const ifThere = (path) => load(path).catch((error) => { if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error; return {}; });
  return {
    ...await load('src/core/clock/failures.js'), ...await load('run/program.js'), ...await load('run/test-kin.js'), ...await load('src/core/clock/schedule.js'), ...await load('src/core/clock/records.js'),
    ...await ifThere('src/core/clock/settings.js'), // the older versions have one file, that regress.mjs makes for them
    ...await load('src/core/communication/ask.js'), ...await load('src/core/communication/notes.js'), ...await load('src/core/saved.js'), ...await load('src/core/outfit/outfit.js'),
    given: await givenIn(folder),
  };
}

/** What the person chose, from a Map of files. Throws when one of the three is damaged. */
export function settingsIn(app, files) {
  const [run, interval, chosenKin] = [FILES.RUN, FILES.INTERVAL, FILES.CHOSEN_KIN].map((path) => files.get(path) ?? null);
  return app.joined({ run: app.readRun(run), interval: app.readInterval(interval), chosenKin: app.readChosenKin(chosenKin) });
}

/** A failed call of `kin`. */
export const failure = (fields) => Object.assign(new Error(`${PRIVATE} raw error`), { timedOut: false, offline: false, status: null, retryAfterMs: SAVE_EVERY_MS, ...fields });

/** Notes a call of a start in `world.calls`, and finds the plan that the part has for it. */
function noted(world, { call, path, text }) {
  const n = world.calls.filter((one) => one.call === call && one.path === path).length + 1;
  const plan = { ms: world.callMs, extra: 0, ...world.plan(call, path, n) };
  const one = { call, path, text, at: world.t, endedAt: Infinity, end: 'cut', isDone: false };
  world.calls.push(one);
  return { one, plan };
}

/** The calls of one start. `life.end()` ends it where it is: no call answers any more, and what was under way does nothing. */
function kinOf(world, life, takes) {
  const never = () => new Promise(() => {});
  const die = () => { life.end(); return never(); };

  async function step(call, path, effect, { timeoutMs = CALL_MAX_MS, text } = {}) {
    if (life.isOver) return never();
    const { one, plan: { kill, ms, fails, lands, gives, extra } } = noted(world, { call, path, text });
    if (kill === 'before') return die();
    const wrong = ms > timeoutMs ? failure({ timedOut: true }) : fails;
    await takes(Math.min(ms, timeoutMs) + extra);
    Object.assign(one, { endedAt: world.t, ...(wrong && { end: 'failed', failure: wrong }) });
    if (wrong && !lands) throw wrong;
    const result = gives ?? effect();
    one.isDone = true;
    if (kill === 'after') return die();
    if (wrong) throw wrong; // it did land
    return Object.assign(one, { end: 'ok', result }).result;
  }

  async function ask(kinId, question, timeoutMs) {
    if (life.isOver) return never();
    const one = { kinId, question, timeoutMs, at: world.t, startedAt: life.startedAt, endedAt: Infinity, end: 'cut' };
    world.asks.push(one);
    world.asked += 1;
    const { kill, ms = REPLY_MS, fails, text = `${PRIVATE} reply` } = world.onAsk(world.asked, question) ?? {};
    if (kill === 'before') return die();
    await takes(Math.min(ms, timeoutMs));
    one.endedAt = world.t;
    world.during(question);
    if (kill === 'after' && ms <= timeoutMs) return die();
    const wrong = ms > timeoutMs ? failure({ timedOut: true }) : fails;
    if (wrong) throw Object.assign(one, { end: 'failed', failure: wrong }).failure;
    return Object.assign(one, { end: 'ok', text }).text;
  }

  /**
   * A call about a note, that is in `world.notes` from its beginning. `end`: `ok`, `failed` with
   * its `failure`, or `cut` when the run ended in it.
   */
  async function note(fields, timeoutMs) {
    if (life.isOver) return never();
    const one = { ...fields, at: world.t, startedAt: life.startedAt, end: 'cut' };
    world.notes.push(one);
    const receive = () => {
      const status = world.drawers.receive(one, world.t - world.skew);
      if (status >= 400) throw failure({ status });
    };
    try {
      await step(one.hours ? 'tell' : 'takeBack', one.key, receive, { timeoutMs });
      one.end = 'ok';
    } catch (error) {
      Object.assign(one, { end: 'failed', failure: error, endedAt: world.t });
      throw error;
    }
    return undefined;
  }

  const kins = () => { world.tries += 1; return step('kins', '', () => world.kins.map((kin) => ({ ...kin }))); };
  return {
    ask, kins,
    kinIds: async () => (await kins()).map(({ id }) => id), // older versions
    read: (path) => step('read', path, () => world.files.get(path) ?? null),
    write: (path, text, timeoutMs) => step('write', path, () => { world.files.set(path, text); world.writes.push({ path, text }); }, { timeoutMs, text }),
    tell: (kinId, key, text, hours) => note({ kinId, key, text, hours }),
    takeBack: (kinId, key, timeoutMs) => note({ kinId, key, hours: 0 }, timeoutMs),
  };
}

/**
 * A world at the moment `t`. What a part changes to make trouble:
 * `plan(call, path, n)` for the nth such call of a start: { fails, lands (fails after it worked), kill: 'before'|'after', ms,
 *   gives (what it returns instead), extra (ms that it takes longer, whatever came of it) }.
 *   With more `ms` than the call may take it fails too, as one that got no answer
 * `onAsk(n, question)` for the nth question of a start: { text, ms, fails, kill }
 * `during(question)` is what the person does while the Kin replies.
 * `beforeWait()` comes before a second try. What it throws takes the place of that try.
 * `calls` holds each call of the last start but the questions, with its `end` as in `notes`, and whether it `isDone` at Kindroid.
 * `skew`: how far the clock that the app sees is ahead of the right one, by which the notes end.
 * `wantedNotes()` is a module that wants notes in place of those of the app. `drawers` holds what the Kins were told, and
 *   `notes` the calls for it.
 * `isWhole`: with the modules that main.js gives the app, which want notes and ask what follows a send. Without them there is the
 *   clock alone, with the question about the place.
 */
export function createWorld(app, { t, tz = 'America/Sao_Paulo', isWhole = false }) {
  const { wantedNotes, afterSend } = isWhole ? app.given : {};
  if (isWhole && !afterSend) throw new Error('main.js gives runProgram() nothing that follows a send');
  const world = {
    t, tz, kins: KINS, callMs: CALL_MS, files: new Map(), skew: 0, wantedNotes: undefined, drawers: new Drawers(), notes: [],
    plan: () => ({}), onAsk: () => ({}), during: () => {}, beforeWait: () => {},
    asks: [], writes: [], lines: [],
    calls: [], asked: 0, tries: 0, // of this start: its calls, its questions, and how often it asked for the list of Kins
  };
  const save = (files) => { for (const [path, text] of Object.entries(files)) world.files.set(path, text); };
  /** One run of the app, `what` of it: how it told `kin end`, or null when it was ended before that. Nothing goes on after it. */
  async function run(what) {
    const time = virtualTime(world);
    const life = { startedAt: world.t, isOver: false };
    const over = new Promise((resolve) => { life.end = () => { life.isOver = true; time.stop(); resolve(null); }; });
    Object.assign(world, { calls: [], asked: 0, tries: 0 });
    world.drawers.attach(world.kins.map(({ id }) => id));
    const io = {
      kin: kinOf(world, life, time.takes), tz: world.tz, now: () => new Date(world.t), elapsed: () => world.t - life.startedAt + PROCESS_MS,
      wait: async (ms) => { world.beforeWait(); await time.takes(ms); }, log: (line) => world.lines.push(line),
    };
    return Promise.race([what(io), over]).finally(() => life.end());
  }
  return Object.assign(world, {
    save,
    start: () => run((io) => app.runProgram(io, world.wantedNotes ?? wantedNotes, afterSend)),
    /** The test with the Kin, as the button of the panel starts it. */
    testKin: (kinId) => run((io) => app.testKin(kinId, io)),
  });
}
