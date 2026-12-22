// One send: ask the Kin, and note how it went. Nothing here reads what the Kin says.
import { RUN } from '../src/core/clock/config.js';
import { PROBLEM } from '../src/core/clock/failures.js';
import { QUESTION } from '../src/core/clock/question.js';
import { RESULT, readSettings, withEntry, withFailure } from '../src/core/clock/records.js';
import { FILES } from '../src/core/saved.js';
import { ask } from './communicate.js';
import { read } from './files.js';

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
export async function send({ settings, state, save, slot, at, io }) {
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
