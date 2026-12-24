// Pure status changes applied only by the run. The screen reads the resulting v1 entries.
import { afterStop, lookKey, AUTO, NOTE_HOURS } from './state.js';
import { ERROR, errorKind, retryDelay, startDueFor } from './schedule.js';
import { DREAM_TTL_HOURS } from './dream.js';
import { retractSleepReading } from './reading.js';
import { oneLine } from './text.js';

/** @import { Entry, Status, Settings } from './state.js' */
/** @import { ErrorKind } from './schedule.js' */

const HOUR_MS = 3600e3;
const FORGOTTEN_NIGHT_HOURS = 12;
const RUN_MS = 120e3; // a note is dated by the start of its run, and can be told up to this much later

/** A night nobody followed to its end (another Kin was selected, a long pause) is over: its dream is not asked days later. */
function withoutOldNight(entry, now) {
  if (!entry.sleep || now.getTime() - Date.parse(entry.sleep.wakeAt) < FORGOTTEN_NIGHT_HOURS * HOUR_MS) return entry;
  return { ...entry, sleep: null, doubtAt: undefined, reading: retractSleepReading(entry.reading) };
}

/** Times saved while the host's clock was ahead would block the Kin until that date: they are dropped, the card stays. */
function withoutFutureTimes(entry, now) {
  if (!entry.lastRunAt || Date.parse(entry.lastRunAt) - now.getTime() <= HOUR_MS) return entry;
  const { reading } = entry;
  const at = now.toISOString();
  const past = (time) => (time && time > at ? at : time);
  const seen = reading && Object.fromEntries(Object.entries(reading.seen).map(([field, time]) => [field, past(time)]));
  const motion = reading?.motion && { ...reading.motion, poseAt: past(reading.motion.poseAt), actionAt: past(reading.motion.actionAt) };
  const night = { sleep: null, sleptOn: null, quietUntil: null, doubtAt: undefined, dream: null, dreamAskedAt: null };
  const notes = entry.notes && Object.fromEntries(Object.entries(entry.notes).map(([key, time]) => [key, past(time)]));
  return { ...entry, ...night, awakeAt: past(entry.awakeAt), ...(notes ? { notes } : {}),
    lastRunAt: null, retryAt: null, told: {}, lookFailedAt: null,
    reading: reading && { ...reading, at: past(reading.at), seen, ...(motion ? { motion } : {}) } };
}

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
    let e = withoutOldNight(withoutFutureTimes(afterStop(entry, settings), now), now);
    if (e.dream && (!e.dream.at || now.getTime() - Date.parse(e.dream.at) >= DREAM_TTL_HOURS * 3600e3)) e = { ...e, dream: null };
    // Most entries need no cleanup. Comparing identical objects would serialize every stored reading twice per run.
    if (e !== entry && JSON.stringify(e) !== JSON.stringify(entry)) changed = true;
    kins[id] = e;
  }
  return { status: { ...status, diagnosticsVersion: 1, kins }, changed };
}

/**
 * A note in a Kin that the app told: whose, under which key, and when.
 * @typedef {{ id: string, key: string, at: string }} ToldNote
 */

/** Older than this, the note has ended in the Kin by itself. */
const isAlive = ({ key, at }, now) => now.getTime() - Date.parse(at) < NOTE_HOURS[key] * HOUR_MS + RUN_MS;

/**
 * Whether a note must go: its choice is off, or the app is stopped and the note is from before Stop. A look the person
 * asks for with Update status after Stop stays, and so does a note while paused. A time ahead of the clock is no proof
 * that the note came after Stop.
 * @param {ToldNote} note
 * @param {Settings} settings
 * @param {Date} now
 */
export function mustTakeBack(note, settings, now) {
  if (!isAlive(note, now)) return false;
  if (!(note.key === 'dream' ? settings.tellDream : settings.tellLook)) return true;
  if (settings.autoState !== AUTO.STOPPED || !settings.stoppedAt) return false;
  return note.at <= settings.stoppedAt || note.at > now.toISOString();
}

/** The notes to take back now, of every Kin: also one that is no longer selected.
 * @param {Status} status
 * @param {Settings} settings
 * @param {Date} now
 * @returns {ToldNote[]}
 */
export function notesToTakeBack(status, settings, now) {
  return Object.entries(status.kins)
    .flatMap(([id, entry]) => Object.entries(entry.notes || {}).map(([key, at]) => ({ id, key, at })))
    .filter((note) => mustTakeBack(note, settings, now));
}

/** Only the look fields whose note is still listed: a look taken back is news again when sharing is turned back on. */
const toldWith = (told, notes) => Object.fromEntries(Object.entries(told || {}).filter(([field]) => notes[lookKey(field)]));

/** @param {Entry} entry @param {Object<string, string>} notes @returns {Entry} */
function withNotes(entry, notes) {
  const before = entry.notes || {};
  const same = Object.keys(NOTE_HOURS).every((key) => before[key] === notes[key]);
  if (same) return entry;
  /** @type {Entry} */
  const next = { ...entry, told: toldWith(entry.told, notes), notes };
  if (!Object.keys(notes).length) delete next.notes;
  return next;
}

/** The status without the notes that were taken back. One told again in the meantime stays.
 * @param {Status} status
 * @param {ToldNote[]} taken
 * @returns {Status}
 */
export function withoutNotes(status, taken) {
  const kins = { ...status.kins };
  for (const { id, key, at } of taken) {
    if (kins[id]?.notes?.[key] !== at) continue;
    const notes = { ...kins[id].notes };
    delete notes[key];
    kins[id] = withNotes(kins[id], notes);
  }
  return { ...status, kins };
}

/** The notes after two runs at once: what this run told, and otherwise what is saved now (another run may have taken some back). */
function mergeNotes({ current, start, next }) {
  /** @type {Object<string, string>} */
  const notes = {};
  for (const key of Object.keys(NOTE_HOURS)) {
    const [ours, before, theirs] = [next, start, current].map((entry) => entry?.notes?.[key]);
    const at = ours && ours !== before && !(theirs > ours) ? ours : theirs;
    if (at) notes[key] = at;
  }
  return notes;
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

const nightFields = ({ sleep, sleptOn, quietUntil, doubtAt }) => ({ sleep, sleptOn, quietUntil, doubtAt });
const nightOf = (x) => JSON.stringify(nightFields(x));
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
  const merged = mergeEntries({ current, start, next });
  return { ...merged, entry: withNotes(merged.entry, mergeNotes({ current, start, next })) };
}

function mergeEntries({ current, start, next }) {
  const older = runTime(next) < runTime(current);
  if (!start || current.lastRunAt === start.lastRunAt) {
    // A wall-clock rollback can also make an otherwise uncontested observation stale.
    return { entry: older ? current : next, concurrent: false, theirs: false };
  }
  const theyChanged = nightOf(current) !== nightOf(start);
  const weChanged = nightOf(next) !== nightOf(start);
  const theirs = theyChanged && (!weChanged || runTime(current) >= runTime(next));
  const latest = older ? current : next;
  const earlier = older ? next : current;
  const entry = { ...latest, ...nightFields(theirs ? current : next),
    dream: newer(latest.dream, earlier.dream), reading: newer(latest.reading, earlier.reading) };
  return { entry, concurrent: true, theirs };
}
