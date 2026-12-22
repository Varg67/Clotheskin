// Pure status changes applied only by the run. The screen reads the resulting v1 entries.
import { afterStop } from './state.js';
import { ERROR, errorKind, retryDelay, startDueFor } from './schedule.js';
import { DREAM_TTL_HOURS } from './dream.js';
import { oneLine } from './text.js';

/** @import { Entry, Status, Settings } from './state.js' */
/** @import { ErrorKind } from './schedule.js' */

/**
 * What status.json may still hold: a dream is kept for DREAM_TTL_HOURS (as long as the screen shows it) and never
 * past Stop. Returns { status, changed }; the run writes the file back only when something was removed, so a dream
 * is erased within one 15-minute start of expiring or of Stop.
 * @param {Status} status
 * @param {Settings} settings
 * @param {Date} now
 * @returns {{ status: Status, changed: boolean }}
 */
export function forgetOld(status, settings, now) {
  /** @type {Object<string, Entry>} */
  const kins = {};
  let changed = status.diagnosticsVersion === 0;
  for (const [id, entry] of Object.entries(status.kins)) {
    let e = afterStop(entry, settings);
    if (e.dream && (!e.dream.at || now.getTime() - Date.parse(e.dream.at) >= DREAM_TTL_HOURS * 3600e3)) e = { ...e, dream: null };
    // Most entries need no cleanup. Comparing identical objects would serialize every stored reading twice per run.
    if (e !== entry && JSON.stringify(e) !== JSON.stringify(entry)) changed = true;
    kins[id] = e;
  }
  return { status: { ...status, diagnosticsVersion: 1, kins }, changed };
}

/**
 * A step failed: errors in a row slow the next try down (retryDelay); only Kindroid errors count towards the server
 * warning, a Kin's unusable answer does not. `note` is what the person is told instead of the error, if anything.
 */
/**
 * @param {Entry} entry
 * @param {{ kind?: ErrorKind, error: string, note?: string|null, now: Date, intervalS: number }} failure
 * @returns {Entry}
 */
export function failedEntry(entry, { kind: given, error, note = null, now, intervalS }) {
  const kind = errorKind(error, given || ERROR.SERVER);
  const failures = entry.failures + 1;
  return {
    ...entry,
    failures,
    serverFailures: kind === ERROR.ANSWER ? 0 : entry.serverFailures + 1,
    errorKind: kind,
    error: oneLine(error, 300),
    note: note || null,
    retryAt: new Date(now.getTime() + retryDelay(intervalS, failures, kind) * 1000).toISOString(),
  };
}

/** The run's own time ran out before a question: nothing failed, the step waits for the next start. */
/**
 * @param {Entry} entry
 * @param {{ now: Date, note: string }} when
 * @returns {Entry}
 */
export function postponedEntry(entry, { now, note }) {
  // A manual action can start between ticks. Exclude the current instant on an exact boundary.
  const nextStart = startDueFor(null, new Date(now.getTime() + 1));
  return { ...entry, retryAt: nextStart.toISOString(), note };
}

const nightOf = (x) => JSON.stringify([x.sleep, x.sleptOn, x.quietUntil]);
const newer = (a, b) => (!a ? b : !b ? a : (a.at || '') >= (b.at || '') ? a : b);
const runTime = (entry) => entry.lastRunAt || '';

/**
 * What to save when another run saved the same Kin while this one ran (a scheduled start and Update status at the
 * same moment). `start` is the entry this run started from, `current` what is saved now, `next` what this run would
 * save. The night goes to the run that changed it (asked the dream question, started a night); if both did, to the
 * one that started later. The newest reading and dream are kept either way. Returns { entry, concurrent, theirs }:
 * concurrent when another run did save in between, theirs when its night was kept.
 */
/**
 * @param {{ current?: Entry, start?: Entry|null, next: Entry }} entries
 * @returns {{ entry: Entry, concurrent: boolean, theirs: boolean }}
 */
export function mergeConcurrent({ current, start, next }) {
  if (!current) return { entry: next, concurrent: false, theirs: false };
  const older = runTime(next) < runTime(current);
  if (!start || current.lastRunAt === start.lastRunAt) {
    // A wall-clock rollback can also make an otherwise uncontested observation stale.
    return { entry: older ? current : next, concurrent: false, theirs: false };
  }
  const theyChanged = nightOf(current) !== nightOf(start);
  const weChanged = nightOf(next) !== nightOf(start);
  const theirs = theyChanged && (!weChanged || runTime(current) >= runTime(next));
  const night = theirs ? { sleep: current.sleep, sleptOn: current.sleptOn, quietUntil: current.quietUntil } : {};
  const latest = older ? current : next;
  const earlier = older ? next : current;
  const entry = { ...latest, sleep: next.sleep, sleptOn: next.sleptOn, quietUntil: next.quietUntil, ...night,
    dream: newer(latest.dream, earlier.dream), reading: newer(latest.reading, earlier.reading) };
  return { entry, concurrent: true, theirs };
}
