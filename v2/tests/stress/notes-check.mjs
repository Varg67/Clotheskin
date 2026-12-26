// The calls for the notes that a start made, and scene.json after it, against the steps that notes-model.mjs wants of it.
import { FILES } from '../../src/core/saved.js';
import { FORGET, KEYS, TELL, noteAfter, wrongNote } from './notes-model.mjs';
import { KINS } from './world.mjs';

/** What a moment can mend: `kin` ends with 75 then, and the app tries once more in the same start. */
const isBrief = ({ offline, status: code }) => offline || code === 429 || code >= 500;

/** The calls of a send before its question: its files are read together, the record is saved, and the Kins are listed. */
export const CALLS_BEFORE = 3;

export const sameNote = (a, b) => ['kinId', 'key', 'text', 'hours'].every((name) => a[name] === b[name]);

/**
 * The calls of a start, a second try with its first, for some are made side by side: { kinId, key, text, hours, end, at, tries },
 * when the first `startsAt`, and how many `rightTries`.
 */
export function callsOf(notes) {
  const calls = [];
  for (const note of notes) {
    const last = calls.findLast((one) => sameNote(one, note));
    if (last?.end === 'failed') Object.assign(last, note, { tries: last.tries + 1 });
    else calls.push({ ...note, startsAt: note.at, tries: 1, rightTries: note.end === 'failed' && isBrief(note.failure) ? 2 : 1 });
  }
  return calls;
}

export const asCall = ({ do: what, kinId, key, text, hours }) => (
  what === TELL ? { kinId, key, text, hours } : { kinId, key, text: undefined, hours: 0 });

/** The steps that the rules want against the calls that were made. Returns each that was done, with its call if it needs one. */
export function compareCalls(calls, { steps, skips, isAttached, isGone }, wrong) {
  const stepOf = new Map();
  for (const call of calls) {
    const step = steps.find((one) => one.do !== FORGET && sameNote(asCall(one), call));
    if (!step || skips(step) || stepOf.has(step)) wrong(`it should not make this call: ${JSON.stringify(call)}`);
    else stepOf.set(step, call);
    if (call.tries !== call.rightTries) wrong(`${call.tries} tries, right is ${call.rightTries}: ${JSON.stringify(call)}`);
  }
  const lastTakeback = calls.findLastIndex(({ hours }) => hours === 0);
  if (calls.slice(0, Math.max(0, lastTakeback)).some(({ hours }) => hours > 0)) wrong('a note was told before one was taken back');
  const forgotten = steps.filter((step) => step.do === FORGET && (calls.at(-1)?.end !== 'cut' || isGone(step)));
  if (calls.at(-1)?.end === 'cut') return [...stepOf, ...forgotten.map((step) => [step])]; // it may not have come to all of them
  // the app may leave alone a Kin that is not attached
  const isMissing = (step) => step.do !== FORGET && !skips(step) && isAttached(step.kinId) && !stepOf.has(step);
  for (const step of steps.filter(isMissing)) wrong(`it did not do ${JSON.stringify(step)}`);
  return [...stepOf, ...forgotten.map((step) => [step])];
}

export const toldIn = (world) => JSON.parse(world.files.get(FILES.SCENE) ?? '{"told":{}}').told;

/** scene.json after a start, against what it was before and what was done with each note. */
export function compareScene(before, after, { done, first, isCut }, wrong) {
  const placeOf = ({ kinId, key }) => `${kinId} ${key}`;
  const saved = isCut ? first.map(placeOf) : []; // one save says of all of them that they may be gone, before the first call
  const changed = new Map(done.map(([step, call]) => [placeOf(step), noteAfter(step, before[step.kinId]?.[step.key], call)]));
  for (const { id: kinId } of KINS) for (const key of KEYS) {
    const [old, note] = [before, after].map((told) => told[kinId]?.[key]);
    const place = placeOf({ kinId, key });
    const isUnsure = saved.includes(place) && note && JSON.stringify(note) === JSON.stringify({ ...old, sure: false });
    const isKept = isUnsure || JSON.stringify(note) === JSON.stringify(old);
    const what = changed.has(place) ? wrongNote(note, changed.get(place), isCut) : !isKept && `it was ${JSON.stringify(old)} and became ${JSON.stringify(note)}`;
    if (what) wrong(`${place} in scene.json: ${what}`);
  }
}
