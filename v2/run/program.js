// One start of the app, every 15 minutes: read the two files, and when a send is due, ask the Kin and note how it went.
// When to send is decided in src/clock.js. Nothing here reads what the Kin says.
import {
  DamagedFile, PROBLEM, RESULT, VERSION, classify, isDue, missedSends, readSettings, readState, retryAfter, shownNextSlot, slotOf,
} from '../src/clock.js';
import { isBrief, twice } from './twice.js';

const QUESTION = 'Where are you and what are you doing right now? Answer in one short sentence.';
const LOG_LENGTH = 24;

// Time, counted from the start of the process. main.js ends a run that is still going at 100 s.
const ASK_MAX_MS = 75000;
const ASK_MIN_MS = 10000; // with less than this left, a question is not worth starting
const ASK_UNTIL_MS = 80000; // the rest is for reading the settings again, saving and ending
const QUICK_FAILURE_MS = 10000;
const SECOND_TRY_WAIT_MS = 3000;
// A call takes at most 8 s (kin.js). The latest start of the settings' second read, with a save after it, and of a save:
const LAST_READ_MS = 83000;
const LAST_SAVE_MS = 91000;

const ENDINGS = {
  [RESULT.OK]: 'The Kin replied.',
  [PROBLEM.CONNECTION]: 'Kindroid could not be reached.',
  [PROBLEM.UPDATING]: 'Kindroid is being updated.',
  [PROBLEM.BUSY]: 'Kindroid is busy.',
  [PROBLEM.SLOW]: 'The Kin took too long to reply.',
  [PROBLEM.DENIED]: 'The app has no permission to ask the Kin.',
  [PROBLEM.NO_KIN]: 'The selected Kin is not attached to the app.',
  [PROBLEM.EMPTY]: 'The Kin gave an empty reply.',
  [PROBLEM.FAILED]: 'The question failed.',
};

const failureOf = (fields) => Object.assign(new Error('the send failed'), fields);

/** The contents of a file, or null when it is damaged. */
function openFile(readFile, text) {
  try {
    return readFile(text);
  } catch (error) {
    if (error instanceof DamagedFile) return null;
    throw error;
  }
}

function isTimeZone(tz) {
  try { return Boolean(tz && new Intl.DateTimeFormat('en', { timeZone: tz })); } catch { return false; }
}

// Changes of the state

function addToLog(state, entry) {
  state.log = [entry, ...state.log].slice(0, LOG_LENGTH);
}

function countFailure(state, slot, problem) {
  state.failures += 1;
  state.problem = problem;
  state.retrySlot = slotOf(new Date(Date.parse(slot) + retryAfter(problem, state.failures) * 60000));
}

/** `sending` is still set at the start of a run only if the run that set it never came to its end. */
function closeInterrupted(state) {
  const { slot, at } = state.sending;
  addToLog(state, { slot, at, ms: null, result: RESULT.INTERRUPTED });
  state.lastSlot = slot;
  countFailure(state, slot, PROBLEM.FAILED);
  state.sending = null;
}

// Asking

/** A question is asked again only after a quick failure of the connection or the server. */
const askTwice = (attempt, io) => twice(attempt, io, {
  until: ASK_UNTIL_MS - ASK_MIN_MS,
  waitMs: SECOND_TRY_WAIT_MS,
  when: (failure, tookMs) => isBrief(failure) && failure.status !== 429 && tookMs < QUICK_FAILURE_MS,
});

/** Asks the Kin. Returns { result, ms, text }; `ms` is the time of the last call made. */
async function ask(kinId, io) {
  let startedAt = io.elapsed();
  const took = () => Math.round(io.elapsed() - startedAt);
  try {
    const kinIds = await askTwice(() => { startedAt = io.elapsed(); return io.kin.kinIds(); }, io);
    if (!kinIds.includes(kinId)) throw failureOf({ noKin: true });
    const text = await askTwice(() => {
      startedAt = io.elapsed();
      const timeoutMs = Math.min(ASK_MAX_MS, ASK_UNTIL_MS - startedAt);
      if (timeoutMs < ASK_MIN_MS) throw failureOf({ timedOut: true });
      return io.kin.ask(kinId, QUESTION, timeoutMs);
    }, io);
    if (!text) throw failureOf({ empty: true });
    return { result: RESULT.OK, ms: took(), text };
  } catch (failure) {
    return { result: classify(failure), ms: took(), text: null };
  }
}

/** Why the reply is not to be kept, or null: only settings that were read, and still want it, keep it. */
async function reasonToDiscard(kinId, io) {
  let settings;
  try {
    const text = await twice(() => io.kin.read('settings.json'), io, { until: LAST_READ_MS, when: () => true });
    settings = readSettings(text);
  } catch {
    return 'The settings could not be read again after the reply, so the reply was not kept.';
  }
  if (settings.run === 'running' && settings.kinId === kinId) return null;
  return 'The settings changed while the Kin was replying, so the reply was not kept.';
}

async function send({ settings, state, save, slot, at, io }) {
  state.sending = { slot, at };
  state.lastSlot = slot;
  await save();
  const { ms, text, ...answer } = await ask(settings.kinId, io);
  const replied = answer.result === RESULT.OK;
  const discarded = replied ? await reasonToDiscard(settings.kinId, io) : null;
  const result = discarded ? RESULT.DISCARDED : answer.result;
  io.log(`${result} after ${ms} ms`);

  state.sending = null;
  addToLog(state, { slot, at, ms, result });
  if (replied) {
    Object.assign(state, { failures: 0, retrySlot: null, problem: null });
  } else {
    countFailure(state, slot, result);
  }
  if (result === RESULT.OK) state.reply = { kinId: settings.kinId, at: io.now().toISOString(), ms, text };
  await save();
  return { ok: replied, message: discarded ?? ENDINGS[result] };
}

// The run

/** Saves a file. Writing the same again is harmless, so a brief failure is tried once more. */
const write = (io, path, text) => twice(() => io.kin.write(path, text), io, { until: LAST_SAVE_MS });

/** The state as this start finds it. A damaged one is copied, and then starts over. */
async function openState(io, text) {
  const saved = openFile(readState, text);
  if (!saved) await write(io, 'state.damaged.json', text);
  const state = saved ?? readState(null);
  const before = JSON.stringify(state);
  state.version = VERSION;
  if (isTimeZone(io.tz)) state.tz = io.tz; // the Workshop does not always set it: then the saved one stays
  if (state.sending) closeInterrupted(state);
  return { state, isNew: !saved, hasChanged: JSON.stringify(state) !== before };
}

async function start(io) {
  const now = io.now();
  const at = now.toISOString();
  const [settingsText, stateText] = await Promise.all([io.kin.read('settings.json'), io.kin.read('state.json')]);
  const settings = openFile(readSettings, settingsText);
  const { state, isNew, hasChanged } = await openState(io, stateText);
  const save = () => write(io, 'state.json', JSON.stringify({ ...state, lastStartAt: at }));

  if (!settings || !isDue(settings, state, now)) {
    if (hasChanged) await save();
    if (!settings) return { ok: false, message: 'The settings file is damaged. Nothing is sent until it is saved again.' };
    return { ok: true, message: settings.run === 'running' ? 'Not time to send yet.' : 'Sending is off.' };
  }
  const count = isNew ? 0 : missedSends(settings, state, now); // a state that starts over cannot know
  if (count > 0) addToLog(state, { slot: shownNextSlot(settings, state), at, ms: null, result: RESULT.MISSED, count });
  return send({ settings, state, save, slot: slotOf(now), at, io });
}

/**
 * Runs the app once and returns how `kin end` should tell it.
 * @param {{ kin: typeof import('./kin.js').kin, now: () => Date, elapsed: () => number, wait: (ms: number) => Promise<void>,
 *   tz: string|undefined, log: (line: string) => void }} io `elapsed` is the time since the process started, in ms
 */
export async function runProgram(io) {
  try {
    return await start(io);
  } catch {
    io.log('the files could not be read or saved');
    return { ok: false, message: "The app's files could not be read or saved. It tries again at the next start." };
  }
}
