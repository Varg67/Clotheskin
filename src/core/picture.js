// A picture of the Kin in the look on the card (Kindroid guide, "The Kin's voice, pictures and eyes": kin picture,
// grant kin:picture), alone, with the person (--with me) or with another of the program's Kins. Made only when the
// person presses the button: it is paid from their selfie allowance, and a picture with others may cost more.
// Pure: the picture's record in status.json, shared by the run and the screen. What the scene says is the run's
// alone (picture-scene.js), so the screen does not carry it.
import { oneLine } from './text.js';

/** The guide: three people in all at most, so the Kin and up to two more. */
export const PICTURE_MAX_WITH = 2;
/** A picture "takes under a minute"; one still not made after this long is given up (a later run stops following it). */
export const PICTURE_GIVE_UP_MINUTES = 30;
/** The person as the guide's `--with me`. */
export const ME = 'me';

/**
 * The picture's record in a Kin's entry (status.json). `path` is the last picture made (in the program's folder),
 * `job` one still being made (followed with kin media), `at` when it was asked for, `madeAt` when the current one
 * was made, `people` how many others are in it, `error` why the last one could not be made.
 * @typedef {{ path: string|null, job: string|null, at: string, madeAt: string|null, people: number, error: string|null }} Picture
 */

const iso = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
// A path inside the program's folder as kin prints it ("media/ab12.jpg"): no leading slash, no "..", no spaces.
const SAFE_PATH = /^(?!\/)(?!.*\.\.)[A-Za-z0-9._\-/]{1,200}$/;
// kin media's own rule for a job.
const SAFE_JOB = /^[A-Za-z0-9_-]{1,128}$/;

export const isPicturePath = (v) => typeof v === 'string' && SAFE_PATH.test(v) && /\.[A-Za-z0-9]{2,5}$/.test(v);
export const isPictureJob = (v) => typeof v === 'string' && SAFE_JOB.test(v);

const peopleOf = (v) => (Number.isInteger(v) && v > 0 ? Math.min(v, PICTURE_MAX_WITH) : 0);
const errorOf = (v) => (typeof v === 'string' && v.trim() ? oneLine(v, 200) : null);

/** @returns {Picture|null} */
export function normalizePicture(given) {
  if (!given || typeof given !== 'object') return null;
  const at = iso(given.at);
  const path = isPicturePath(given.path) ? given.path : null;
  const job = isPictureJob(given.job) ? given.job : null;
  const error = errorOf(given.error);
  if (!at || (!path && !job && !error)) return null;
  return { path, job, at, madeAt: path ? iso(given.madeAt) || at : null, people: peopleOf(given.people), error };
}

/** A picture still being made, and not yet given up on. */
export function pendingJob(picture, now) {
  if (!picture || !picture.job) return null;
  return now.getTime() - Date.parse(picture.at) < PICTURE_GIVE_UP_MINUTES * 60000 ? picture.job : null;
}
