// Talking with the Kin: a question and its answer, and the notes it is told.
import { RUN } from '../src/core/clock/config.js';
import { PROBLEM, classify, retryAfter } from '../src/core/clock/failures.js';
import { RESULT, readSettings } from '../src/core/clock/records.js';
import { plus, slotOf } from '../src/core/clock/schedule.js';
import { readAnswer } from '../src/core/communication/ask.js';
import { isGoodNote, isSameCall, planNotes, readScene, restartScene } from '../src/core/communication/notes.js';
import { STATUS } from '../src/core/kindroid.js';
import { FILES } from '../src/core/saved.js';
import { HOUR_MS } from '../src/core/time.js';
import { openFile, read, write } from './files.js';
import { ASK, ASK_AGAIN_MS, NOTE, NOTE_MARGIN_MS, QUICK_FAILURE_MS } from './limits.js';
import { isBrief, twice } from './twice.js';

const failureOf = (fields) => Object.assign(new Error('the send failed'), fields);

// Asking

/** A question is asked again only after a quick failure of the connection or the server. */
const askTwice = (attempt, io) => twice(attempt, io, {
  until: ASK.UNTIL_MS - ASK.MIN_MS,
  waitMs: ASK_AGAIN_MS,
  when: (failure, tookMs) => isBrief(failure) && failure.status !== STATUS.TOO_MANY && tookMs < QUICK_FAILURE_MS,
});

/**
 * Asks the Kin. Returns { result, ms, text }; `ms` is the time of the last call made. With the `fields` of a closed
 * question it returns them too; a reply that is not the JSON is no failure, only all of them unknown.
 * @param {{ kinId: string|null, question: string, fields?: Record<string, string[]|'text'> }} what
 */
export async function ask({ kinId, question, fields }, io) {
  let startedAt = io.elapsed();
  const took = () => Math.round(io.elapsed() - startedAt);
  try {
    const kinIds = await askTwice(() => { startedAt = io.elapsed(); return io.kin.kinIds(); }, io);
    if (!kinIds.includes(kinId)) throw failureOf({ noKin: true });
    const text = await askTwice(() => {
      startedAt = io.elapsed();
      const timeoutMs = Math.min(ASK.MAX_MS, ASK.UNTIL_MS - startedAt);
      if (timeoutMs < ASK.MIN_MS) throw failureOf({ timedOut: true });
      return io.kin.ask(kinId, question, timeoutMs);
    }, io);
    if (!text) throw failureOf({ empty: true });
    return { result: RESULT.OK, ms: took(), text, ...(fields && { fields: readAnswer(text, fields) }) };
  } catch (failure) {
    return { result: classify(failure), ms: took(), text: null, ...(fields && { fields: null }) };
  }
}

// Notes

/** The notes a module wants, without those outside the limits: one mistake stops no other note and no takeback. */
function goodNotes(wantedNotes, io) {
  let entries = [];
  try { entries = Object.entries(wantedNotes()); } catch { io.log('refused: the notes could not be made'); }
  for (const [key] of entries.filter((entry) => !isGoodNote(entry))) io.log(`refused a note outside the limits: ${key}`);
  return Object.fromEntries(entries.filter(isGoodNote));
}

/** The steps for one Kin: one that is no longer selected keeps nothing, and a Pause leaves the notes be. */
function planFor(kinId, { settings, wantedNotes, told, now, io }) {
  const isSelected = kinId === settings.kinId;
  const steps = planNotes(isSelected && settings.run === RUN.RUNNING ? goodNotes(wantedNotes, io) : {}, told[kinId] ?? {}, now);
  return isSelected && settings.run === RUN.PAUSED ? steps.filter((step) => step.do === 'forget') : steps;
}

/** The scene with one note changed, or without it when `note` is null. */
function withNote(scene, { kinId, key }, note) {
  const told = { ...scene.told, [kinId]: { ...scene.told[kinId] } };
  if (note) told[kinId][key] = note;
  else delete told[kinId][key];
  if (!Object.keys(told[kinId]).length) delete told[kinId];
  return { ...scene, told };
}

/** A note is told only when the settings, read right before it, still say so. */
async function isStillWanted(kinId, io) {
  const settings = readSettings(await read(io, FILES.SETTINGS, NOTE.READ_MS));
  return settings.run === RUN.RUNNING && settings.kinId === kinId;
}

/** Does one step. What may be in place is saved before the call, so a run that is cut off forgets nothing. */
async function doStep(step, last, { save, io }) {
  const endOf = (marginMs) => new Date(io.now().getTime() + step.hours * HOUR_MS + marginMs).toISOString();
  /** Saves the note as not sure, calls, and after a failure saves when to try again. The key makes a second try harmless. */
  const call = async (note, what) => {
    await save(note, NOTE.SAVE_MS);
    try {
      await twice(what, io, { until: NOTE.TELL_MS });
    } catch (failure) {
      const times = isSameCall(last, step) ? last.failed.times + 1 : 1;
      const next = plus(slotOf(io.now()), retryAfter(PROBLEM.FAILED, times));
      await save({ ...note, failed: { do: step.do, times, at: next } });
      throw failure;
    }
  };
  if (step.do === 'forget') await save(null);
  if (step.do === 'takeBack') {
    await call({ ...last, sure: false }, () => io.kin.takeBack(step.kinId, step.key));
    await save(null);
  }
  if (step.do === 'tell' && await isStillWanted(step.kinId, io)) {
    const { text } = step;
    const until = [endOf(NOTE_MARGIN_MS), last?.until ?? ''].sort().at(-1); // until it is sure, the last one may be there instead
    await call({ text, until, sure: false }, () => io.kin.tell(step.kinId, step.key, text, step.hours));
    await save({ text, until: endOf(0), sure: true });
  }
}

async function openScene(kinId, io) {
  const text = await read(io, FILES.SCENE, NOTE.READ_MS);
  const scene = openFile(readScene, text);
  if (scene) return scene;
  await write(io, FILES.SCENE_DAMAGED, text, NOTE.SAVE_MS);
  const restarted = restartScene(kinId, io.now());
  await write(io, FILES.SCENE, JSON.stringify(restarted));
  return restarted;
}

/**
 * Tells the Kin what it should know, and takes back what no longer holds. It never throws: a note that fails, or that
 * there is no time for, waits for a later start. `attached` are the ids of the attached Kins, or null when this start
 * did not ask for them.
 */
export async function syncNotes({ settings, wantedNotes, attached }, io) {
  const hasTime = () => io.elapsed() <= NOTE.START_MS;
  const wait = () => io.log('a note waits for a later start');
  if (!hasTime()) return;
  let scene;
  try { scene = await openScene(settings.kinId, io); } catch { wait(); return; }

  const now = io.now();
  const others = Object.keys(scene.told).filter((kinId) => kinId !== settings.kinId);
  for (const kinId of settings.kinId === null ? others : [...others, settings.kinId]) {
    for (const step of planFor(kinId, { settings, wantedNotes, told: scene.told, now, io })) {
      if (attached && !attached.includes(kinId) && step.do !== 'forget') continue;
      const save = (note, until) => {
        scene = withNote(scene, { ...step, kinId }, note);
        return write(io, FILES.SCENE, JSON.stringify(scene), until);
      };
      if (hasTime()) await doStep({ ...step, kinId }, scene.told[kinId]?.[step.key], { save, io }).catch(wait);
      else wait();
    }
  }
}
