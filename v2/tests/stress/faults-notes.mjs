// The notes in a run in which one call goes wrong, for faults.mjs: what the Kin should know after it, by
// docs/modules/communication.md. The run takes back a dream and tells a sleep, so each can go wrong while the other must not.
import { FILES } from '../../src/core/saved.js';
import { MINUTE, QUARTER, quarterOf } from './model.mjs';
import { DREAM, HOUR, LATER_MAX, SLEEP, TAKE_BACK, TELL, wrongBelief } from './notes-model.mjs';
import { iso } from './part.mjs';
import { KINS, PRIVATE } from './world.mjs';

const [{ id: KIN }] = KINS;
const LASTS = 8; // hours
const DREAMT = `${PRIVATE} dreamt`;
const DAMAGED_SCENE = '{"v":1,"told":';
const FIRST_WAIT = 15;
/** The buttons are read at the start and after the reply, and the record is saved before the question and after it. */
const [READS_OF_SEND, SAVES_OF_SEND] = [2, 2];
const STARTS_MS = 2000; // for two processes to start, on a computer that has much to do
export const WANTED = { [SLEEP]: { text: `${PRIVATE} asleep`, hours: LASTS } };

/**
 * What the Kin `knows` after the run, or null when the platform closed beside it and nobody can say, which call `failed` and must
 * wait, and whether the damaged file was `copied`.
 */
const right = (knows, more) => ({ knows, failed: null, copied: false, ...more });
const DONE = right([SLEEP]);
const UNTOUCHED = right([DREAM]);
const NOT_TOLD = right([]);
const COPIED = right([SLEEP], { copied: true });
const LOST_FILE = right([DREAM, SLEEP], { isLost: true }); // the known limit: nobody knows of the dream any more

/**
 * The steps of the notes, given what a run in all is by `GOOD`, by its ending `cutOff`, and the names of the faults.
 * `OPEN` is how the send goes when the platform closes beside it. The steps `beside` them, of the send, come with their table.
 */
export function rightNotes({ GOOD, OPEN, cutOff, beside, each, REFUSED, ANSWERED, UNREAD, DAMAGED, TWICE }) {
  const all = (names, notes) => each(names, { ...GOOD, notes });
  const closes = (notes, how = cutOff) => ({ closes: { ...how, notes } });
  const isOpen = { send: OPEN };
  /** A save after the question that is refused. When only its answer was lost, the run goes on as if it were. */
  const saved = (refused, after, how) => ({ ...all([...REFUSED, 'lost'], refused), ...all(ANSWERED, DONE), ...closes(after, how) });
  const reading = (of404) => ({ ...all([...UNREAD, ...DAMAGED], NOT_TOLD), ...all(['404'], of404), ...all(['slow'], DONE), ...closes(NOT_TOLD) });
  const called = (step, { refused, lost }, closed) => ({
    ...all(REFUSED, right(refused, { failed: step })), ...all(['lost'], right(lost, { failed: step })), ...all(ANSWERED, DONE), ...closed,
  });
  const [takeBack, tell] = [{ do: TAKE_BACK, key: DREAM }, { do: TELL, key: SLEEP }];
  const waits = right([DREAM, SLEEP], { failed: takeBack });
  /** The same faults in a step of the send, with what becomes of the notes then. */
  const withNotes = (table, notesOf) => Object.fromEntries(
    Object.entries(table).map(([name, how]) => [name, { ...how, notes: notesOf(name) }]),
  );
  return {
    // read at the start, and again after the question when it did not come
    scene: { ...all([...UNREAD, 'slow'], DONE), ...all(DAMAGED, COPIED), ...all(['404'], LOST_FILE), ...closes(right(null), isOpen) },
    'scene, every time': all(UNREAD, UNTOUCHED),
    // before the question: with any fault it goes out all the same
    'before the take-back': { ...all([...REFUSED, 'lost'], waits), ...all(ANSWERED, DONE), ...closes(right(null), isOpen) },
    'take-back': called(takeBack, { refused: [DREAM, SLEEP], lost: [SLEEP] }, closes(right(null), isOpen)),
    'state before': withNotes(beside['state before'], (name) => (ANSWERED.includes(name) ? DONE : UNTOUCHED)),
    kins: withNotes(beside.kins, (name) => (name === 'closes' ? right(null) : DONE)),
    // beside the question, so nobody can say whether that still went out when the platform closes
    'after the take-back': saved(DONE, NOT_TOLD, isOpen),
    // after the question
    'copy of a damaged scene': { ...all(REFUSED, UNTOUCHED), ...all(ANSWERED, COPIED), ...all(['lost'], { ...UNTOUCHED, copied: true }), ...closes({ ...UNTOUCHED, copied: true }) },
    'scene started over': { ...all([...REFUSED, 'lost'], { ...UNTOUCHED, copied: true }), ...all(ANSWERED, COPIED), ...closes({ ...UNTOUCHED, copied: true }) },
    'buttons for a note': reading(NOT_TOLD),
    'chosen Kin for a note': reading(NOT_TOLD),
    'before the note': saved(NOT_TOLD, NOT_TOLD),
    note: called(tell, { refused: [], lost: [SLEEP] }, closes(DONE)),
    'after the note': saved(DONE, DONE),
    ...Object.fromEntries(['before the take-back', 'take-back', 'note'].map((step) => [`${step}, once`, all(TWICE, DONE)])),
  };
}

const isWellDone = ({ fault }) => !fault.status && !fault.ends;
const isCallOf = (kind, name) => ({ call, path }) => call === kind && path === name;

/** Which save of scene.json comes after these `calls`. `isAfterSend`: the send is over. */
function saveStep(calls, isAfterSend) {
  const had = (isOne) => calls.some(isOne);
  const isCopied = had(({ path }) => path === FILES.SCENE_DAMAGED);
  if (isCopied && !had((one) => isCallOf('write', FILES.SCENE)(one) && isWellDone(one))) return 'scene started over';
  if (had(({ call, body }) => call === 'tell' && body.key === SLEEP)) return 'after the note';
  if (isAfterSend && calls.filter(isCallOf('read', FILES.RUN)).length > READS_OF_SEND) return 'before the note';
  return had(({ call }) => call === 'tell') ? 'after the take-back' : 'before the take-back';
}

/** Which step of the notes a call is, from the calls before it, or undefined. */
export function noteStep({ call, path, body }, calls) {
  if (call === 'tell') return body.key === SLEEP ? 'note' : 'take-back';
  if (path === FILES.SCENE_DAMAGED) return 'copy of a damaged scene';
  const isAfterSend = calls.filter(isCallOf('write', FILES.STATE)).length >= SAVES_OF_SEND;
  if (path === FILES.SCENE) {
    if (call === 'write') return saveStep(calls, isAfterSend);
    return calls.some(isCallOf('read', FILES.SCENE)) ? 'scene again' : 'scene';
  }
  const isNow = isAfterSend && calls.filter((one) => one.call === 'ask').length < 2; // the outfit is asked after the notes
  return isNow && call === 'read' ? { [FILES.RUN]: 'buttons for a note', [FILES.CHOSEN_KIN]: 'chosen Kin for a note' }[path] : undefined;
}

/** That a question went out `at` a time that is no later than it may be for a note: it waits from when the Kins were asked for. */
export function checkDelay({ calls }, where, wrong) {
  if (where.startsWith('kins') || where.startsWith('state')) return; // these take a time of their own
  const [kins, ask] = ['kins', 'ask'].map((name) => calls.find(({ call }) => call === name));
  if (ask && ask.at - kins.at > LATER_MAX + STARTS_MS) wrong(`the question went out ${ask.at - kins.at} ms after the Kins were asked for`);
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
  if (told && !isLost) same('scene.json', wrongBelief(platform.drawers, told, Date.now()), null);
  if (knows === null) return;
  same('what the Kin knows', known(platform.drawers, Date.now()), [...knows].sort().join());
  same('a copy of the damaged scene.json', platform.files.has(FILES.SCENE_DAMAGED), copied);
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
