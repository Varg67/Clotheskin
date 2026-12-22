/**
 * Persistence boundary for the runtime. Every write starts from the latest readable status document.
 * A rejected read must never become an empty document. The screen owns settings and only the run writes status.
 */
import { readStatus, normalizeEntry, STATUS_FILE } from '../src/core/state.js';
import { forgetOld, mergeConcurrent, withoutNotes } from '../src/core/transitions.js';
import { serviceProblem } from '../src/core/schedule.js';
import { APP_VERSION } from '../src/core/constants.js';

/** @import { Ctx, KinApi } from './program.js' */
/** @import { Entry, Status } from '../src/core/state.js' */
/** @import { ToldNote } from '../src/core/transitions.js' */

export const RESERVE_MS = 10000; // Reserved for status storage and the final Workshop reply.
const WRITE_RETRY_MS = 1100; // Workshop accepts same-file writes roughly once per second.

/**
 * One of the program's files, normalised; { ok: false, error } when it exists but could not be read (never thrown:
 * the two reads of an action go at once).
 * @template T
 * @param {KinApi} kin
 * @param {string} path
 * @param {(raw: string|null) => T} normalize
 * @returns {Promise<{ ok: true, value: T } | { ok: false, error: string }>}
 */
export async function readFile(kin, path, normalize) {
  try {
    return { ok: true, value: normalize(await kin.get(path)) };
  } catch (e) {
    return { ok: false, error: serviceProblem(e) };
  }
}

/**
 * Apply an update to the latest status. Retry only an explicitly rejected 429 write, once.
 * Each attempt rereads before recomputing the update, so a retry does not replay a stale snapshot.
 * @param {Ctx} ctx
 * @param {(status: Status) => Status|null} update
 * @returns {Promise<Status>}
 */
async function writeStatus(ctx, update) {
  for (let attempt = 0; ; attempt += 1) {
    const read = await readFile(ctx.kin, STATUS_FILE, readStatus);
    if (!read.ok) throw new Error(`status.json could not be read before saving: ${read.error}`);
    const next = update(read.value);
    if (!next) return read.value;
    try {
      await ctx.kin.put(STATUS_FILE, JSON.stringify({ ...next, diagnosticsVersion: 1, runVersion: APP_VERSION }));
      return next;
    } catch (error) {
      // The CLI retains a typed marker after removing private diagnostics. The harness can return the same status line.
      const throttled = error instanceof Error && (('rateLimited' in error && error.rateLimited === true) || /^kin:\s*429\b/i.test(error.message));
      if (attempt || !throttled || ctx.deadline - Date.now() < WRITE_RETRY_MS + RESERVE_MS) {
        throw new Error(`status.json could not be saved: ${serviceProblem(error)}`);
      }
      await new Promise((resolve) => setTimeout(resolve, WRITE_RETRY_MS));
    }
  }
}

/** Remove expired private data and the record of notes just taken back, even when automation is idle, in one write.
 * Clean documents need no additional read or write.
 * @param {Ctx} ctx
 * @param {Status} status
 * @param {ToldNote[]} [taken]
 * @returns {Promise<{ ok: true, value: Status } | { ok: false, error: string }>}
 */
export async function eraseOld(ctx, status, taken = []) {
  const old = forgetOld(status, ctx.settings, ctx.clock()).changed;
  if (!old && !taken.length) return { ok: true, value: status };
  try {
    const value = await writeStatus(ctx, (latest) => {
      const cleaned = forgetOld(withoutNotes(latest, taken), ctx.settings, ctx.clock());
      return cleaned.changed || taken.length ? cleaned.status : null;
    });
    return { ok: true, value };
  } catch (error) {
    if (old) return { ok: false, error: serviceProblem(error) };
    // Nothing private is overdue: the reading goes on, and a later run takes the same notes back again.
    ctx.log(`the notes taken back could not be recorded: ${serviceProblem(error)}`);
    return { ok: true, value: status };
  }
}

/** Merge a single Kin entry into the document. A failed save prevents a success result.
 * @param {Ctx} ctx
 * @param {string} id
 * @param {Entry} entry
 * @param {Entry|null} [base]
 */
export async function saveEntry(ctx, id, entry, base) {
  const next = normalizeEntry(entry);
  const start = base && normalizeEntry(base);
  await writeStatus(ctx, (status) => {
    const current = status.kins[id];
    const merged = mergeConcurrent({ current, start, next });
    if (merged.entry === current) return null;
    return { ...status, kins: { ...status.kins, [id]: merged.entry } };
  });
}
