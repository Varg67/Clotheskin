// One send: ask the Kin, and note how it went. What it says is read in place.js, after the send is saved.
import { PROBLEM } from '../src/core/clock/failures.js';
import { RESULT, isLocked, withEntry, withFailure, withoutFailures } from '../src/core/clock/records.js';
import { ask } from './ask-kin.js';
import { hasChangedMind } from './changed-mind.js';
import { openPlace } from './place.js';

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

/**
 * Sends, and saves the state before and after. While the safety lock holds it asks only once.
 * `save` takes the state. `notes` are taken back beside this (take-back.js): not before the send is saved, and the question
 * waits for them. `answered`: the Kin whose reply still counts, or null.
 */
export async function send({ settings, state, save, notes, slot, at, io }) {
  const place = openPlace({ kinId: settings.kinId, tz: state.tz }, io);
  await save({ ...state, lastSlot: slot, sending: { slot, at, kinId: settings.kinId } });
  notes.allow();
  const question = { kinId: settings.kinId, question: place.question, once: isLocked(state), ready: notes.ready };
  const { ms, text, ...answer } = await ask(question, io);
  const replied = answer.result === RESULT.OK;
  const result = replied && await hasChangedMind(settings.kinId, io) ? RESULT.DISCARDED : answer.result;
  io.log(`${result} after ${ms} ms`);

  const sent = { ...state, lastSlot: slot, sending: null };
  const entry = { slot, at, ms, result };
  const after = replied ? withoutFailures(withEntry(sent, entry)) : withFailure(sent, entry, result);
  if (result === RESULT.OK) after.reply = { kinId: settings.kinId, at: io.now().toISOString(), ms, text };
  await save(after);
  if (result === RESULT.OK) await place.keep(text);
  return { ok: replied, message: ENDINGS[result], answered: result === RESULT.OK ? { kinId: settings.kinId, tz: state.tz } : null };
}
