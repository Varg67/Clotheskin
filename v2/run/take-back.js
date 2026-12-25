// Before the clock's question: what no longer holds is taken back from the selected Kin, so that it does not answer by it. That
// goes on beside what the clock does before its question, which waits for the rest of it, but never long.
import { NOTE_STEP } from '../src/core/communication/config.js';
import { planNotes } from '../src/core/communication/notes.js';
import { LAST_TAKE_BACK_MS, NOTE, TAKE_BACK_MAX_MS } from './limits.js';
import { withRefusal } from './scene.js';
import { twice } from './twice.js';

/**
 * Takes these notes back, all at once, when `isAllowed` says so. One save before them says that they may be gone. The next save
 * must wait a second, so what came of it is noted in `scene`, for a later save. It never throws.
 */
async function takeBack(steps, { kinId, scene, endsAt, isAllowed }, io) {
  /** How long a call may take. Without time left it throws, so that none begins, not even a second try: this is no brief failure. */
  const msLeft = () => {
    const ms = endsAt - io.elapsed();
    if (ms <= 0) throw new Error('no time is left before the question');
    return ms;
  };
  const last = scene.told[kinId];
  const unsure = ({ key }) => ({ ...last[key], sure: false });
  const change = (step, note) => scene.change({ kinId, key: step.key }, note);
  const refuse = (step) => {
    change(step, withRefusal(unsure(step), step, last[step.key], io.now()));
    io.log('a note could not be taken back before the question');
  };
  for (const step of steps) change(step, unsure(step));
  const isSaved = await scene.save(endsAt, msLeft).then(() => true, () => false);
  if (!await isAllowed) return;
  if (!isSaved) { steps.forEach(refuse); return; }
  await Promise.all(steps.map((step) => twice(() => io.kin.takeBack(kinId, step.key, msLeft()), io, { until: endsAt })
    .then(() => change(step, null), () => refuse(step))));
}

/**
 * Begins, when scene.json is there and holds something to take back. `allow()`: the send is saved, so notes may be taken back.
 * `ready()`: the question may go out. It never waits for scene.json: without it nothing is taken back here. `over()`: nothing
 * goes on any more. What came of it is saved while the Kin replies, and stays in `scene` for the notes that follow.
 */
export function takeBackFirst({ kinId, wanted, scene }, io) {
  const endsAt = Math.min(io.elapsed() + TAKE_BACK_MAX_MS, LAST_TAKE_BACK_MS);
  let isTooLate = false;
  /** @type {(isAllowed: boolean) => void} */
  let answer;
  const isAllowed = new Promise((resolve) => { answer = resolve; });
  let working = Promise.resolve();
  const all = scene.reading.then(async () => {
    if (isTooLate || !scene.told || io.elapsed() >= endsAt) return;
    const steps = planNotes(wanted.notes, scene.told[kinId] ?? {}, io.now(), wanted.unknown);
    const back = steps.filter((step) => step.do === NOTE_STEP.TAKE_BACK);
    if (!back.length) return;
    working = takeBack(back, { kinId, scene, endsAt, isAllowed }, io);
    await working;
    await scene.save(NOTE.SAVE_MS).catch(() => {}); // it still says that they may be in place: the next start tries again
  });
  return {
    allow: () => answer(true),
    ready: () => { isTooLate = true; return working; },
    over: () => { isTooLate = true; answer(false); return all; },
  };
}
