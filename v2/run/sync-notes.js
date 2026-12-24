// Brings the notes at Kindroid in line with what the Kin should know now. What to do for each is decided in
// src/core/communication/notes.js.
import { RUN } from '../src/core/clock/config.js';
import { PROBLEM, retryAfter } from '../src/core/clock/failures.js';
import { plus, slotOf } from '../src/core/clock/schedule.js';
import { readChosenKin, readRun } from '../src/core/clock/settings.js';
import { NOTE_STEP } from '../src/core/communication/config.js';
import { isGoodNote, isSameCall, planNotes, readScene, restartScene } from '../src/core/communication/notes.js';
import { FILES } from '../src/core/saved.js';
import { HOUR_MS } from '../src/core/time.js';
import { openFile, read, write } from './files.js';
import { NOTE, NOTE_MARGIN_MS } from './limits.js';
import { twice } from './twice.js';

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
  return isSelected && settings.run === RUN.PAUSED ? steps.filter((step) => step.do === NOTE_STEP.FORGET) : steps;
}

/** The scene with one note changed, or without it when `note` is null. */
function withNote(scene, { kinId, key }, note) {
  const told = { ...scene.told, [kinId]: { ...scene.told[kinId] } };
  if (note) told[kinId][key] = note;
  else delete told[kinId][key];
  if (!Object.keys(told[kinId]).length) delete told[kinId];
  return { ...scene, told };
}

/** A note is told only when the buttons and the Kin, read right before it, both still say so. One that cannot be read throws. */
async function isStillWanted(kinId, io) {
  const [run, chosenKin] = await Promise.all([FILES.RUN, FILES.CHOSEN_KIN].map((path) => read(io, path, NOTE.READ_MS)));
  return readRun(run).run === RUN.RUNNING && readChosenKin(chosenKin).kinId === kinId;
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
  if (step.do === NOTE_STEP.FORGET) await save(null);
  if (step.do === NOTE_STEP.TAKE_BACK) {
    await call({ ...last, sure: false }, () => io.kin.takeBack(step.kinId, step.key));
    await save(null);
  }
  if (step.do === NOTE_STEP.TELL && await isStillWanted(step.kinId, io)) {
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
      if (attached && !attached.includes(kinId) && step.do !== NOTE_STEP.FORGET) continue;
      const save = (note, until) => {
        scene = withNote(scene, { ...step, kinId }, note);
        return write(io, FILES.SCENE, JSON.stringify(scene), until);
      };
      if (hasTime()) await doStep({ ...step, kinId }, scene.told[kinId]?.[step.key], { save, io }).catch(wait);
      else wait();
    }
  }
}
