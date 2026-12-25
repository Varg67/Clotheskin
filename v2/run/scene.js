// scene.json in one start: read once, kept in memory, and always saved whole.
import { PROBLEM, retryAfter } from '../src/core/clock/failures.js';
import { plus, slotOf } from '../src/core/clock/schedule.js';
import { isSameCall, readScene, restartScene } from '../src/core/communication/notes.js';
import { FILES } from '../src/core/saved.js';
import { openFile, read, write } from './files.js';
import { CALL_MAX_MS, LAST_SAVE_MS, NOTE } from './limits.js';
import { twice } from './twice.js';

/** The scene with one note changed, or without it when `note` is null. */
function withNote(scene, { kinId, key }, note) {
  const told = { ...scene.told, [kinId]: { ...scene.told[kinId] } };
  if (note) told[kinId][key] = note;
  else delete told[kinId][key];
  if (!Object.keys(told[kinId]).length) delete told[kinId];
  return { ...scene, told };
}

/** A note after a call that failed: which one, how many times in a row by what it was before, and when to try it again. */
export function withRefusal(note, step, last, now) {
  const times = isSameCall(last, step) ? last.failed.times + 1 : 1;
  return { ...note, failed: { do: step.do, times, at: plus(slotOf(now), retryAfter(PROBLEM.FAILED, times)) } };
}

/** Begins to read scene.json, beside the other files of a start. When that fails, load() reads it again. */
export function openScene(io) {
  let text;
  let scene = null;
  const take = (found) => {
    text = found;
    scene = openFile(readScene, found);
  };
  const reading = io.kin.read(FILES.SCENE).then(take).catch(() => {});
  /** `until`: the latest start of a second try. `msLeft()`: how long a call may take, when that is less than usual. */
  const save = (until = LAST_SAVE_MS, msLeft = () => CALL_MAX_MS) => (
    twice(() => io.kin.write(FILES.SCENE, JSON.stringify(scene), msLeft()), io, { until }));

  return {
    /** What was told, by Kin and key, or null: not read yet, or damaged. */
    get told() { return scene && scene.told; },
    /** The first reading is over, whatever came of it. */
    reading,
    /** Changes a note in memory, or forgets it when `note` is null. */
    change(where, note) { scene = withNote(scene, where, note); },
    save,
    /** From here on `told` is known, or it throws. A damaged file is copied and starts over. */
    async load(kinId) {
      await reading;
      if (text === undefined) take(await read(io, FILES.SCENE, NOTE.READ_MS));
      if (scene) return;
      await write(io, FILES.SCENE_DAMAGED, text, NOTE.SAVE_MS);
      scene = restartScene(kinId, io.now());
      await save();
    },
  };
}
