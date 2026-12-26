// A Kindroid in memory with a clock of its own: files, one Kin, and starts every quarter hour. Days pass in milliseconds.
import { CALL_MAX_MS } from '../../run/limits.js';
import { runProgram } from '../../run/program.js';
import { readState } from '../../src/core/clock/records.js';
import { joined, readChosenKin, readInterval, readRun } from '../../src/core/clock/settings.js';
import { readScene } from '../../src/core/communication/notes.js';
import { virtualTime } from './virtual-time.js';

const MINUTE = 60000;
export const failure = (fields) => Object.assign(new Error('PRIVATE raw error'), { timedOut: false, offline: false, status: null, retryAfterMs: 1100, ...fields });
export const OFFLINE = failure({ offline: true });
export const status = (code) => failure({ status: code });

/** The files of what the person chooses, before the first choice; only the Kin is there. */
const CHOICES = {
  'run.json': { v: 1, run: 'stopped', since: null, changedAt: null },
  'interval.json': { v: 1, intervalMin: 30, changedAt: null },
  'chosen-kin.json': { v: 1, kinId: 'k1', since: null },
};

export const CHOICE_FILES = Object.keys(CHOICES);
/** What every start reads. */
export const IDLE_READS = [...CHOICE_FILES, 'state.json', 'sleep.json', 'scene.json'];

/** Saves what is chosen, each kind in its own file. A time goes with the button, or else with the Kin or the slider it came with. */
function choose(files, { run, intervalMin, kinId, since, changedAt }) {
  const ofKin = kinId !== undefined && run === undefined;
  const ofSlider = intervalMin !== undefined && run === undefined;
  const chosen = {
    'run.json': { run, since: ofKin ? undefined : since, changedAt: ofSlider ? undefined : changedAt },
    'interval.json': { intervalMin, changedAt: ofSlider ? changedAt : undefined },
    'chosen-kin.json': { kinId, since: ofKin ? since : undefined },
  };
  for (const [path, fields] of Object.entries(chosen)) {
    const saved = files.has(path) ? JSON.parse(files.get(path)) : CHOICES[path];
    const changed = Object.entries(fields).filter(([, value]) => value !== undefined);
    files.set(path, JSON.stringify({ ...saved, ...Object.fromEntries(changed) }));
  }
}

function fakeKin(world, takes) {
  const check = async (call, path, timeoutMs = CALL_MAX_MS) => {
    const ms = world.hangs(call, path, timeoutMs) ? Infinity : world.callMsOf(call, path);
    await takes(Math.min(ms, timeoutMs));
    if (ms > timeoutMs) throw failure({ timedOut: true });
    fail(call, path);
  };
  const fail = (call, path) => {
    const problem = world.broken(call, path);
    if (problem) throw problem;
  };
  return {
    async read(path) {
      world.reads.push(path);
      await check('read', path);
      return world.files.get(path) ?? null;
    },
    async write(path, text, timeoutMs) { await check('write', path, timeoutMs); world.files.set(path, text); world.writes.push(path); },
    async kins() { await check('kinIds'); return world.kinIds.map((id) => ({ id, name: world.names[id] })); },
    async ask(kinId, question, timeoutMs) {
      world.asks.push({ kinId, question, timeoutMs, at: new Date(world.now()).toISOString() });
      world.during(question);
      if (world.replyMs > timeoutMs) { await takes(timeoutMs); throw failure({ timedOut: true }); }
      await takes(world.replyMs);
      return world.reply(question);
    },
    async tell(kinId, key, text, hours) {
      await check('tell', key);
      world.tells.push({ kinId, key, text, hours });
      world.drawers.set(`${kinId} ${key}`, { text, until: world.now() + hours * 60 * MINUTE });
      fail('told', key);
    },
    async takeBack(kinId, key, timeoutMs) {
      await check('takeBack', key, timeoutMs);
      world.tells.push({ kinId, key, text: null });
      world.drawers.delete(`${kinId} ${key}`);
      fail('takenBack', key);
    },
  };
}

export function createKindroid(startIso, { tz = 'America/Sao_Paulo' } = {}) {
  const clock = { t: Date.parse(startIso) };
  const { takes, stop } = virtualTime(clock);
  const world = {
    tz,
    files: new Map(),
    kinIds: ['k1', 'k2'],
    names: { k1: 'Isa', k2: 'Bo' },
    reply: () => 'At home.', // may throw a failure
    replyMs: 4000,
    callMs: 300, // every other call
    callMsOf: () => world.callMs, // (call, path) => the same for one of them
    during: () => {}, // what the person does while the Kin is replying
    hangs: () => false, // (call, path, timeoutMs) => whether it never answers
    broken: () => null, // (call, path) => a failure, for every other call; `told` and `takenBack` fail after they worked
    afterSend: undefined, // what follows a send that had a reply: checkOutfit, or nothing
    wantedNotes: () => ({}), // what a module wants the Kin to know
    drawers: new Map(), // what Kindroid holds, by Kin and key
    /** What the Kin sees now, as { '<kin> <key>': text }. */
    seen: () => Object.fromEntries([...world.drawers].filter(([, { until }]) => until > clock.t).map(([where, { text }]) => [where, text])),
    scene: () => readScene(world.files.get('scene.json') ?? null),
    asks: [], reads: [], tells: [], writes: [], ends: [], lines: [],
    now: () => clock.t,
    pass: (ms) => { clock.t += ms; },
    jumpTo: (iso) => { clock.t = Date.parse(iso); },
    settings: () => {
      const text = (path) => world.files.get(path) ?? null;
      return joined({ run: readRun(text('run.json')), interval: readInterval(text('interval.json')), chosenKin: readChosenKin(text('chosen-kin.json')) });
    },
    set: (fields) => choose(world.files, fields),
    play: (fields) => world.set({ run: 'running', since: new Date(clock.t).toISOString(), ...fields }),
    resume: () => world.set({ run: 'running', changedAt: new Date(clock.t).toISOString() }), // Play after a Pause
    slide: (intervalMin) => world.set({ intervalMin, changedAt: new Date(clock.t).toISOString() }),
    state: () => readState(world.files.get('state.json') ?? null), // reading it also checks its form
  };
  const kin = fakeKin(world, takes);
  /** One start of the app. Returns what it would tell `kin end`. */
  world.start = async () => {
    const startedAt = clock.t;
    const result = await runProgram({
      kin, tz: world.tz, now: () => new Date(clock.t), elapsed: () => clock.t - startedAt + 500,
      wait: takes, log: (line) => world.lines.push(line),
    }, world.wantedNotes, world.afterSend);
    stop();
    world.ends.push({ ...result, ms: clock.t - startedAt });
    return result;
  };
  /** The schedule from now until `iso`: a start at every quarter hour, delayed by 0 to 2 minutes, unless `skip(slot)`. */
  world.runUntil = async (iso, { skip = () => false, before = () => {} } = {}) => {
    const quarter = 15 * MINUTE;
    for (let slot = Math.ceil(clock.t / quarter) * quarter, n = 0; slot < Date.parse(iso); slot += quarter, n += 1) {
      const slotIso = new Date(slot).toISOString();
      clock.t = Math.max(clock.t, slot + ((n * 37) % 121) * 1000);
      before(slotIso);
      if (!skip(slotIso)) await world.start();
    }
    clock.t = Math.max(clock.t, Date.parse(iso));
  };
  return world;
}
