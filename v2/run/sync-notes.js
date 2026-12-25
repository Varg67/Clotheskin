// Brings the notes at Kindroid in line with what the Kin should know now. What to do for each is decided in
// src/core/communication/notes.js.
import { RUN } from '../src/core/clock/config.js';
import { readChosenKin, readRun } from '../src/core/clock/settings.js';
import { NOTE_STEP } from '../src/core/communication/config.js';
import { planNotes } from '../src/core/communication/notes.js';
import { FILES } from '../src/core/saved.js';
import { HOUR_MS } from '../src/core/time.js';
import { read } from './files.js';
import { NOTE, NOTE_MARGIN_MS } from './limits.js';
import { withRefusal } from './scene.js';
import { twice } from './twice.js';
import { NOTHING_WANTED } from './wanted-notes.js';

/** The steps for one Kin: one that is no longer selected keeps nothing, and a Pause leaves the notes be. */
function planFor(kinId, { settings, wanted, told, now }) {
  const isSelected = kinId === settings.kinId;
  const { notes, unknown } = isSelected ? wanted : NOTHING_WANTED;
  const steps = planNotes(notes, told[kinId] ?? {}, now, unknown);
  return isSelected && settings.run === RUN.PAUSED ? steps.filter((step) => step.do === NOTE_STEP.FORGET) : steps;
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
      await save(withRefusal(note, step, last, io.now()));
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

/**
 * Tells the Kin what it should know, and takes back what no longer holds. It never throws: a note that fails, or that
 * there is no time for, waits for a later start. `scene` is scene.json, with what was done before the question. `wanted` is
 * what readWanted() gave for the selected Kin, and `attached` are the ids of the attached Kins, or null when this start did
 * not ask for them.
 */
export async function syncNotes({ settings, wanted, scene, attached }, io) {
  const hasTime = () => io.elapsed() <= NOTE.START_MS;
  const wait = () => io.log('a note waits for a later start');
  if (!hasTime()) return;
  try { await scene.load(settings.kinId); } catch { wait(); return; }

  const now = io.now();
  const others = Object.keys(scene.told).filter((kinId) => kinId !== settings.kinId);
  for (const kinId of settings.kinId === null ? others : [...others, settings.kinId]) {
    for (const step of planFor(kinId, { settings, wanted, told: scene.told, now })) {
      if (attached && !attached.includes(kinId) && step.do !== NOTE_STEP.FORGET) continue;
      const save = (note, until) => {
        scene.change({ kinId, key: step.key }, note);
        return scene.save(until);
      };
      if (hasTime()) await doStep({ ...step, kinId }, scene.told[kinId]?.[step.key], { save, io }).catch(wait);
      else wait();
    }
  }
}
