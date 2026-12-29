// One send: ask the Kin, and note how it went. What it says is saved in place.js and sleep.js, after the send.
import { PROBLEM } from '../src/core/clock/failures.js';
import { RESULT, isLocked, withEntry, withFailure, withRest, withSending, withoutFailures } from '../src/core/clock/records.js';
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
 * waits for them. `sleep` is sleep.json (sleep.js). `answered`: what follows a reply that still counts (after-send.js), or null.
 */
export async function send({ settings: { kinId }, state, save, notes, sleep: sleepFile, slot, at, io }) {
  const { tz } = state;
  const sleep = sleepFile.inSend({ kinId, tz, slot });
  const place = openPlace({ kinId, tz, known: sleep.known }, io);
  const sending = withSending(state, { slot, at, kinId });
  await save(sending);
  notes.allow();
  const { ms, text, ...answer } = await ask({ kinId, question: place.question, once: isLocked(state), ready: notes.ready }, io);
  const replied = answer.result === RESULT.OK;
  const result = replied && await hasChangedMind(kinId, io) ? RESULT.DISCARDED : answer.result;
  io.log(`${result} after ${ms} ms`);

  const isKept = result === RESULT.OK;
  const { asleep } = isKept ? place.said(text) : { asleep: null }; // a reply that is thrown away says nothing
  const sent = { ...sending, sending: null };
  const entry = { slot, at, ms, result, kinId };
  const after = replied ? withRest(withoutFailures(withEntry(sent, entry)), sleep.rest(asleep)) : withFailure(sent, entry, result);
  if (isKept) after.reply = { kinId, at: io.now().toISOString(), ms, text };
  await save(after);
  let answered = null;
  if (isKept) {
    const [, follows] = await Promise.all([place.keep(text), sleep.keep(asleep)]);
    answered = { kinId, tz, follows, sleep };
  }
  return { ok: replied, message: ENDINGS[result], answered };
}
