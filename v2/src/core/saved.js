// Reading a file of the app: a JSON object with a version, which may be missing, old or damaged.

/** The file has contents, but they cannot be used. Never thrown for a file that is not there yet. */
export class DamagedFile extends Error {}

// The checks a shape is made of

export const isText = (v) => typeof v === 'string' && v !== '';
export const isCount = (v) => Number.isSafeInteger(v) && v >= 0;
export const isIso = (v) => isText(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v;
export const isOneOf = (values) => (v) => values.includes(v);
export const orNull = (check) => (v) => v === null || check(v);
export const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
export const hasShape = (shape) => (v) => isObject(v) && Object.entries(shape).every(([key, check]) => check(v[key]));

/** Missing fields get their defaults, except the version: without it the file is not one of ours. */
export function read(text, defaults, isValid) {
  if (text === null) return defaults;
  let saved;
  try { saved = JSON.parse(text); } catch { throw new DamagedFile('not JSON'); }
  const value = isObject(saved) ? { ...defaults, ...saved, v: saved.v } : null;
  if (!isValid(value)) throw new DamagedFile('not in the expected form');
  return value;
}
