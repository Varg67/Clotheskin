// The notes in a run in which one call goes wrong, for faults.mjs: what the Kin should know after it, by
// docs/modules/communication.md. The run takes back a dream and tells a sleep, so each can go wrong while the other must not.
import { FILES } from '../../src/core/saved.js';
import { MINUTE, QUARTER, quarterOf } from './model.mjs';
import { DREAM, HOUR, SLEEP, TAKE_BACK, TELL, wrongBelief } from './notes-model.mjs';
import { iso } from './part.mjs';
import { KINS, PRIVATE } from './world.mjs';

const [{ id: KIN }] = KINS;
const LASTS = 8; // hours
const DREAMT = `${PRIVATE} dreamt`;
const DAMAGED_SCENE = '{"v":1,"told":';
const FIRST_WAIT = 15;
export const WANTED = { [SLEEP]: { text: `${PRIVATE} asleep`, hours: LASTS } };

/** What the Kin `knows` after the run, which call `failed` and must wait, and whether the damaged file was `copied`. */
const right = (knows, more) => ({ knows, failed: null, copied: false, ...more });
const DONE = right([SLEEP]);
const UNTOUCHED = right([DREAM]);
const NOT_TOLD = right([]);
const COPIED = right([SLEEP], { copied: true });
const LOST_FILE = right([DREAM, SLEEP], { isLost: true }); // the known limit: nobody knows of the dream any more

/** The steps of the notes, given what a run in all is by `GOOD` and by its ending `cutOff`, and the names of the faults. */
export function rightNotes({ GOOD, cutOff, each, REFUSED, ANSWERED, UNREAD, DAMAGED, TWICE }) {
  const all = (names, notes) => each(names, { ...GOOD, notes });
  const closes = (notes) => ({ closes: { ...cutOff, notes } });
  /** A save that is refused. When only its answer was lost, the run goes on as if it were. */
  const saved = (refused, after) => ({ ...all([...REFUSED, 'lost'], refused), ...all(ANSWERED, DONE), ...closes(after) });
  const reading = (of404) => ({ ...all([...UNREAD, ...DAMAGED], NOT_TOLD), ...all(['404'], of404), ...all(['slow'], DONE), ...closes(NOT_TOLD) });
  const called = (step, { refused, lost, closed }) => ({
    ...all(REFUSED, right(refused, { failed: step })), ...all(['lost'], right(lost, { failed: step })), ...all(ANSWERED, DONE), ...closes(closed),
  });
  return {
    scene: { ...all(UNREAD, UNTOUCHED), ...all(DAMAGED, COPIED), ...all(['404'], LOST_FILE), ...all(['slow'], DONE), ...closes(UNTOUCHED) },
    'copy of a damaged scene': { ...all(REFUSED, UNTOUCHED), ...all(ANSWERED, COPIED), ...all(['lost'], { ...UNTOUCHED, copied: true }), ...closes({ ...UNTOUCHED, copied: true }) },
    'scene started over': { ...all([...REFUSED, 'lost'], { ...UNTOUCHED, copied: true }), ...all(ANSWERED, COPIED), ...closes({ ...UNTOUCHED, copied: true }) },
    'before the take-back': saved(right([DREAM, SLEEP]), UNTOUCHED),
    'take-back': called({ do: TAKE_BACK, key: DREAM }, { refused: [DREAM, SLEEP], lost: [SLEEP], closed: NOT_TOLD }),
    'after the take-back': saved(DONE, NOT_TOLD),
    'buttons for a note': reading(NOT_TOLD),
    'chosen Kin for a note': reading(NOT_TOLD),
    'before the note': saved(NOT_TOLD, NOT_TOLD),
    note: called({ do: TELL, key: SLEEP }, { refused: [], lost: [SLEEP], closed: DONE }),
    'after the note': saved(DONE, DONE),
    'take-back, once': all(TWICE, DONE),
    'note, once': all(TWICE, DONE),
  };
}

const isWellDone = ({ fault }) => !fault.status && !fault.ends;

const isSceneCall = (kind) => ({ call, path }) => call === kind && path === FILES.SCENE;

/** Which save of scene.json comes after these `calls`, counted from the one that read it. */
function saveStep(calls) {
  const had = (isOne) => calls.some(isOne);
  if (had(({ call, body }) => call === 'tell' && body.key === SLEEP)) return 'after the note';
  if (had(({ call, path }) => call === 'read' && path === FILES.RUN)) return 'before the note';
  if (had(({ call }) => call === 'tell')) return 'after the take-back';
  const isCopied = had(({ path }) => path === FILES.SCENE_DAMAGED);
  const isStartedOver = had((one) => isSceneCall('write')(one) && isWellDone(one));
  return isCopied && !isStartedOver ? 'scene started over' : 'before the take-back';
}

/** Which step of the notes a call is, from the calls before it, or undefined. */
export function noteStep({ call, path, body }, calls) {
  if (call === 'tell') return body.key === SLEEP ? 'note' : 'take-back';
  if (isSceneCall('read')({ call, path })) return 'scene';
  if (path === FILES.SCENE_DAMAGED) return 'copy of a damaged scene';
  const read = calls.findIndex(isSceneCall('read'));
  const isNow = read >= 0 && calls.filter((one) => one.call === 'ask').length < 2; // the outfit is asked after the notes
  if (!isNow) return undefined;
  if (call === 'read') return { [FILES.RUN]: 'buttons for a note', [FILES.CHOSEN_KIN]: 'chosen Kin for a note' }[path];
  return path === FILES.SCENE ? saveStep(calls.slice(read)) : undefined;
}

/** The dream is in place, in the drawers of the platform and in its scene.json, or in a damaged one. */
export function tellBefore(platform, where) {
  const at = Date.now() - HOUR;
  platform.drawers.attach(KINS.map(({ id }) => id));
  platform.drawers.receive({ kinId: KIN, key: DREAM, text: DREAMT, hours: LASTS }, at);
  const isDamaged = ['copy of a damaged scene', 'scene started over'].includes(where);
  const told = { [KIN]: { [DREAM]: { text: DREAMT, until: iso(at + LASTS * HOUR), sure: true } } };
  platform.files.set(FILES.SCENE, isDamaged ? DAMAGED_SCENE : JSON.stringify({ v: 1, told }));
}

const known = (drawers, t) => drawers.at(t).map(({ key }) => key).sort().join();
function toldIn(files) {
  try { return JSON.parse(files.get(FILES.SCENE)).told; } catch { return null; }
}

/** What the Kin knows, and what is written of it, after a run that began at `t`. */
export function checkNotes(platform, { knows, failed, copied, isLost }, t, same) {
  const told = toldIn(platform.files);
  same('what the Kin knows', known(platform.drawers, Date.now()), [...knows].sort().join());
  same('a copy of the damaged scene.json', platform.files.has(FILES.SCENE_DAMAGED), copied);
  if (told && !isLost) same('scene.json', wrongBelief(platform.drawers, told, Date.now()), null);
  const written = Object.entries(told?.[KIN] ?? {}).flatMap(([key, note]) => (note.failed ? [{ key, ...note.failed }] : []));
  const at = iso(quarterOf(t) + FIRST_WAIT * MINUTE);
  same('what waits', JSON.stringify(written), JSON.stringify(failed ? [{ key: failed.key, do: failed.do, times: 1, at }] : []));
}

/** The next start, with everything well: the Kin knows what it should, and nothing else. `world` goes on from what the run left. */
export async function checkNextNotes(platform, { isLost = false, t }, world, same) {
  Object.assign(world, {
    t: quarterOf(t) + QUARTER, files: new Map(platform.files), drawers: platform.drawers, wantedNotes: () => WANTED,
  });
  await world.start();
  same('what the Kin knows after the next start', known(world.drawers, world.t), [...(isLost ? [DREAM] : []), SLEEP].sort().join());
  const notes = toldIn(world.files)?.[KIN] ?? {};
  same('scene.json after the next start', JSON.stringify(Object.entries(notes).map(([key, { sure }]) => [key, sure])), JSON.stringify([[SLEEP, true]]));
}
