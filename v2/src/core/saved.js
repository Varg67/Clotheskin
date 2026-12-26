// The saved files of the app: their names, and how one is read. Each is a JSON object with a version, which may be
// missing, old or damaged.

export const FILES = {
  RUN: 'run.json', // Play, Pause or Stop; the panel writes it
  INTERVAL: 'interval.json', // how often it sends; the panel writes it
  CHOSEN_KIN: 'chosen-kin.json', // the Kin that is asked; the panel writes it
  STATE: 'state.json', // what the clock did; the run writes it
  SCENE: 'scene.json', // what the Kin was told; the run writes it
  PLACE: 'place.json', // where each Kin is and what it is doing; the run writes it
  OUTFIT: 'outfit.json', // what each Kin wears; the run writes it
  SLEEP: 'sleep.json', // whether each Kin sleeps, and since when; the run writes it
  // a copy of a file that could not be used, kept when it starts over
  STATE_DAMAGED: 'state.damaged.json',
  SCENE_DAMAGED: 'scene.damaged.json',
  PLACE_DAMAGED: 'place.damaged.json',
  OUTFIT_DAMAGED: 'outfit.damaged.json',
  SLEEP_DAMAGED: 'sleep.damaged.json',
};

/** The file has contents, but they cannot be used. Never thrown for a file that is not there yet. */
export class DamagedFile extends Error {}

// The checks a shape is made of

export const isText = (v) => typeof v === 'string' && v !== '';
export const isCount = (v) => Number.isSafeInteger(v) && v >= 0;
/** A time as toISOString() writes it, in the years that compare as text: one above 9999 begins with a plus sign. */
export const isIso = (v) => isText(v) && /^\d{4}-/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v;
export const isOneOf = (values) => (v) => values.includes(v);
export const orNull = (check) => (v) => v === null || check(v);
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
export const hasShape = (shape) => (v) => isObject(v) && Object.entries(shape).every(([key, check]) => check(v[key]));
export const everyValue = (check) => (v) => isObject(v) && Object.values(v).every(check);

/** Missing fields get their defaults, except the version: without it the file is not one of ours. */
export function read(text, defaults, isValid) {
  if (text === null) return defaults;
  let saved;
  try { saved = JSON.parse(text); } catch { throw new DamagedFile('not JSON'); }
  const value = isObject(saved) ? { ...defaults, ...saved, v: saved.v } : null;
  if (!isValid(value)) throw new DamagedFile('not in the expected form');
  return value;
}

/** A file that holds something of each Kin, by its id. `checks`: by the key it stands under, the check of what one Kin has there. */
export function readByKin(text, checks) {
  const byKey = (value) => Object.fromEntries(Object.entries(checks).map(([key, check]) => [key, value(check)]));
  return read(text, { v: 1, ...byKey(() => ({})) }, hasShape({ v: isOneOf([1]), ...byKey(everyValue) }));
}
