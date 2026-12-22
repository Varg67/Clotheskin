// One start of the app, every 15 minutes: read the two files, and when a send is due, ask the Kin and note how it went.
// When to send is decided in src/core/clock/clock.js. Nothing here reads what the Kin says.
import {
  PROBLEM, RESULT, classify, closeCutOff, isDue, missedSends, nextSlot, readSettings, readState, slotOf,
  withEntry, withFailure,
} from '../src/core/clock/clock.js';
import { QUESTION } from '../src/core/clock/question.js';
import { DamagedFile } from '../src/core/saved.js';
import { VERSION } from '../src/core/version.js';
import { isBrief, twice } from './twice.js';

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

// The files. Reading or writing the same again is harmless, so a failure is tried once more.

const read = (io, path) => twice(() => io.kin.read(path), io, { until: LAST_READ_MS, when: () => true });
const write = (io, path, text) => twice(() => io.kin.write(path, text), io, { until: LAST_SAVE_MS });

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

/** Whether the settings now say paused, stopped or another Kin. Unreadable settings say nothing, so the reply is kept. */
async function hasChangedMind(kinId, io) {
  try {
    const settings = readSettings(await read(io, 'settings.json'));
    return settings.run !== 'running' || settings.kinId !== kinId;
  } catch {
    return false;
  }
}

/** Sends, and saves the state before and after. `save` takes the state. */
async function send({ settings, state, save, slot, at, io }) {
  await save({ ...state, lastSlot: slot, sending: { slot, at } });
  const { ms, text, ...answer } = await ask(settings.kinId, io);
  const replied = answer.result === RESULT.OK;
  const result = replied && await hasChangedMind(settings.kinId, io) ? RESULT.DISCARDED : answer.result;
  io.log(`${result} after ${ms} ms`);

  const sent = withEntry({ ...state, lastSlot: slot, sending: null }, { slot, at, ms, result });
  const after = replied ? { ...sent, failures: 0, retrySlot: null, problem: null } : withFailure(sent, slot, result);
  if (result === RESULT.OK) after.reply = { kinId: settings.kinId, at: io.now().toISOString(), ms, text };
  await save(after);
  return { ok: replied, message: ENDINGS[result] };
}

// The run

/** The state as this start finds it. A damaged one is copied, and then starts over. */
async function openState(io, text) {
  const saved = openFile(readState, text);
  if (!saved) await write(io, 'state.damaged.json', text);
  const found = saved ?? readState(null);
  const tz = isTimeZone(io.tz) ? io.tz : found.tz; // the Workshop does not always set it: then the saved one stays
  const state = closeCutOff({ ...found, version: VERSION, tz });
  return { state, isNew: !saved, hasChanged: JSON.stringify(state) !== JSON.stringify(found) };
}

async function start(io) {
  const now = io.now();
  const at = now.toISOString();
  const [settingsText, stateText] = await Promise.all([read(io, 'settings.json'), read(io, 'state.json')]);
  const settings = openFile(readSettings, settingsText);
  const { state, isNew, hasChanged } = await openState(io, stateText);
  const save = (changed) => write(io, 'state.json', JSON.stringify({ ...changed, lastStartAt: at }));

  if (!settings || !isDue(settings, state, now)) {
    if (hasChanged) await save(state);
    if (!settings) return { ok: false, message: 'The settings file is damaged. Nothing is sent until it is saved again.' };
    return { ok: true, message: settings.run === 'running' ? 'Not time to send yet.' : 'Sending is off.' };
  }
  const count = isNew ? 0 : missedSends(settings, state, now); // a state that starts over cannot know
  const missed = { slot: nextSlot(settings, state, now), at, ms: null, result: RESULT.MISSED, count };
  return send({ settings, state: count > 0 ? withEntry(state, missed) : state, save, slot: slotOf(now), at, io });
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
