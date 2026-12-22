// One start of the app, every 15 minutes: read the two files, and when a send is due, ask the Kin and note how it went.
// When to send is decided in src/core/clock/schedule.js. Nothing here reads what the Kin says.
import { RUN } from '../src/core/clock/config.js';
import { PROBLEM } from '../src/core/clock/failures.js';
import { QUESTION } from '../src/core/clock/question.js';
import { RESULT, closeCutOff, readSettings, readState, withEntry, withFailure } from '../src/core/clock/records.js';
import { isDue, missedSends, nextSlot, slotOf } from '../src/core/clock/schedule.js';
import { FILES } from '../src/core/saved.js';
import { VERSION } from '../src/core/version.js';
import { ask, syncNotes } from './communicate.js';
import { openFile, read, write } from './files.js';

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

function isTimeZone(tz) {
  try { return Boolean(tz && new Intl.DateTimeFormat('en', { timeZone: tz })); } catch { return false; }
}

/** Whether the settings now say paused, stopped or another Kin. Unreadable settings say nothing, so the reply is kept. */
async function hasChangedMind(kinId, io) {
  try {
    const settings = readSettings(await read(io, FILES.SETTINGS));
    return settings.run !== RUN.RUNNING || settings.kinId !== kinId;
  } catch {
    return false;
  }
}

/** Sends, and saves the state before and after. `save` takes the state. */
async function send({ settings, state, save, slot, at, io }) {
  await save({ ...state, lastSlot: slot, sending: { slot, at } });
  const { ms, text, ...answer } = await ask({ kinId: settings.kinId, question: QUESTION }, io);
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
  if (!saved) await write(io, FILES.STATE_DAMAGED, text);
  const found = saved ?? readState(null);
  const tz = isTimeZone(io.tz) ? io.tz : found.tz; // the Workshop does not always set it: then the saved one stays
  const state = closeCutOff({ ...found, version: VERSION, tz });
  return { state, isNew: !saved, hasChanged: JSON.stringify(state) !== JSON.stringify(found) };
}

/** The clock's part of a start: sends when it is time, and saves what changed. */
async function tick({ settings, stateText, now, io }) {
  const at = now.toISOString();
  const { state, isNew, hasChanged } = await openState(io, stateText);
  const save = (changed) => write(io, FILES.STATE, JSON.stringify({ ...changed, lastStartAt: at }));

  if (!settings || !isDue(settings, state, now)) {
    if (hasChanged) await save(state);
    if (!settings) return { ok: false, message: 'The settings file is damaged. Nothing is sent until it is saved again.' };
    return { ok: true, message: settings.run === RUN.RUNNING ? 'Not time to send yet.' : 'Sending is off.' };
  }
  const count = isNew ? 0 : missedSends(settings, state, now); // a state that starts over cannot know
  const missed = { slot: nextSlot(settings, state, now), at, ms: null, result: RESULT.MISSED, count };
  return send({ settings, state: count > 0 ? withEntry(state, missed) : state, save, slot: slotOf(now), at, io });
}

async function start(io, wantedNotes) {
  const now = io.now();
  const [settingsText, stateText] = await Promise.all([read(io, FILES.SETTINGS), read(io, FILES.STATE)]);
  const settings = openFile(readSettings, settingsText);
  let attached = null;
  const kin = { ...io.kin, kinIds: async () => { attached = await io.kin.kinIds(); return attached; } };
  const result = await tick({ settings, stateText, now, io: { ...io, kin } });
  if (settings) await syncNotes({ settings, wantedNotes, attached }, io); // after the send, so it never costs one its time
  return result;
}

/**
 * Runs the app once and returns how `kin end` should tell it.
 * @param {{ kin: typeof import('./kin.js').kin, now: () => Date, elapsed: () => number, wait: (ms: number) => Promise<void>,
 *   tz: string|undefined, log: (line: string) => void }} io `elapsed` is the time since the process started, in ms
 * @param {() => Record<string, { text: string, hours: number }>} [wantedNotes] what the Kin should know now, by key
 */
export async function runProgram(io, wantedNotes = () => ({})) {
  try {
    return await start(io, wantedNotes);
  } catch {
    io.log('the files could not be read or saved');
    return { ok: false, message: "The app's files could not be read or saved. It tries again at the next start." };
  }
}
