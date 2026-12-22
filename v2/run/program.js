// One start of the app, every 15 minutes: read the two files, and when a send is due, ask the Kin and note how it went.
// When to send is decided in src/clock.js. Nothing here reads what the Kin says.
import {
  DamagedFile, PROBLEM, RESULT, VERSION, classify, isDue, missedSends, readSettings, readState, retryAfter, shownNextSlot, slotOf,
} from '../src/clock.js';

const QUESTION = 'Where are you and what are you doing right now? Answer in one short sentence.';
const LOG_LENGTH = 24;

// Time, counted from the start of the process. main.js ends a run that is still going at 100 s.
const ASK_MAX_MS = 75000;
const ASK_MIN_MS = 10000; // with less than this left, a question is not worth starting
const ASK_UNTIL_MS = 80000; // the rest is for reading the settings again, saving and ending
const QUICK_FAILURE_MS = 10000;
const SECOND_TRY_WAIT_MS = 3000;

const ENDINGS = {
  [RESULT.OK]: 'The Kin replied.',
  [RESULT.DISCARDED]: 'The settings changed while the Kin was replying, so the reply was not kept.',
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

/** Tries once more after a quick failure that a moment can mend: a lost connection or a server error. */
async function twice(attempt, { elapsed, wait }) {
  const startedAt = elapsed();
  try {
    return await attempt();
  } catch (failure) {
    const isBrief = (failure.offline || failure.status >= 500) && elapsed() - startedAt < QUICK_FAILURE_MS;
    if (!isBrief || elapsed() + SECOND_TRY_WAIT_MS + ASK_MIN_MS > ASK_UNTIL_MS) throw failure;
    await wait(SECOND_TRY_WAIT_MS);
    return attempt();
  }
}

/** Asks the Kin. Returns { result, ms, text }; `ms` is the time of the last call made. */
async function ask(kinId, io) {
  let startedAt = io.elapsed();
  const took = () => Math.round(io.elapsed() - startedAt);
  try {
    const kinIds = await twice(() => { startedAt = io.elapsed(); return io.kin.kinIds(); }, io);
    if (!kinIds.includes(kinId)) throw failureOf({ noKin: true });
    const text = await twice(() => {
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

/** Whether the person still wants this reply. Settings that cannot be read are no yes. */
async function isStillWanted(kinId, kin) {
  try {
    const settings = readSettings(await kin.read('settings.json'));
    return settings.run === 'running' && settings.kinId === kinId;
  } catch {
    return false;
  }
}

async function send({ settings, state, save, slot, at, io }) {
  state.sending = { slot, at };
  state.lastSlot = slot;
  await save();
  const { ms, text, ...answer } = await ask(settings.kinId, io);
  const replied = answer.result === RESULT.OK;
  const result = replied && !await isStillWanted(settings.kinId, io.kin) ? RESULT.DISCARDED : answer.result;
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
  return { ok: replied, message: ENDINGS[result] };
}

// The run

/** The state as this start finds it. A damaged one is copied, and then starts over. */
async function openState(io, text) {
  const saved = openFile(readState, text);
  if (!saved) await io.kin.write('state.damaged.json', text);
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
  const save = () => io.kin.write('state.json', JSON.stringify({ ...state, lastStartAt: at }));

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
