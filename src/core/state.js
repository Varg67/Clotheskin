// The program's two files in its Kindroid folder, shared by the run and the screen:
//   settings.json  written by the screen only: which Kin, Start/Pause/Stop, the interval, the person's time zone,
//                  the theme and the dream options.
//   status.json    written by the run only: per Kin, the last reading, when it last ran, errors (and when to retry),
//                  the night (hibernation) and the last dream.
// One writer per file, so the screen and a run never overwrite each other. Valid documents are normalised on read.
// The screen can keep showing its last status if stored status is malformed, and the run cannot overwrite it.
import { snapInterval, DEFAULT_INTERVAL_S, NIGHT_INTERVAL_S, TICK_S, ERRORS_BEFORE_WARNING, ERROR } from './schedule.js';
import { safeTimeZone } from './time.js';
import { REMEMBERED, DREAM_TTL_HOURS } from './dream.js';
import { describeDoing, oneLine } from './text.js';
import { NOT_DESCRIBED, APP_VERSION, BARE_FACE_SENTENCE, WEAR_SLOTS } from './constants.js';

/**
 * settings.json, as the screen writes it.
 * @typedef {object} Settings
 * @property {1} v
 * @property {string|null} kinId the Kin of the current roleplay: the only one read
 * @property {'running'|'paused'|'stopped'} autoState Start / Pause / Stop
 * @property {number} intervalS how often the automatic update reads, in seconds (15 min to 4 h)
 * @property {string} tz the person's IANA time zone (wake-up times are on their clock)
 * @property {string} theme
 * @property {boolean} tellDream tell the Kin its dream (kin tell), so it can remember it during the day
 * @property {boolean} reachOut and let it bring the dream up by itself (kin tell --reach-out)
 * @property {boolean} tellLook tell the Kin its outfit, hair and makeup when they change (kin tell)
 * @property {string|null} stoppedAt when Stop was last pressed (ISO time)
 *
 * A structured observation has separate evidence for posture and activity. Legacy readings have only `doing`.
 * @typedef {{ pose: string|null, action: string|null, poseAt: string|null, actionAt: string|null }} ReadingMotion
 * The card's sentences of the last reading. `seen` records when each piece of displayed evidence was last observed.
 * @typedef {{ location: string, doing: string, outfit: string, hair: string|null, makeup: string|null, at: string|null,
 *   seen: Object<string, string>, wardrobe?: Object<string, any>, motion?: ReadingMotion }} StoredReading
 * @typedef {{ wakeAt: string, until: string }} Night  when the Kin wakes up, and from when the dream question is due
 * @typedef {{ dream: string|null, remembered: string, at: string }} StoredDream
 *
 * One Kin's entry in status.json, as the run writes it.
 * @typedef {object} Entry
 * @property {string|null} name
 * @property {StoredReading|null} reading
 * @property {string|null} lastRunAt the last time a step ran for this Kin (reading, sleep or dream question)
 * @property {string|null} retryAt after an error, or a step that did not fit in a run: when to try again
 * @property {number} failures errors in a row (they slow the next try down)
 * @property {number} serverFailures Kindroid's own errors in a row (three show the server warning)
 * @property {string|null} errorKind
 * @property {string|null} error
 * @property {string|null} note what the person is told instead of the error
 * @property {Night|null} sleep
 * @property {string|null} sleptOn the fingerprint of the "asleep" sentence of the last night
 * @property {string|null} quietUntil until when the chat's sleep words announce nothing new; absent in older files
 * @property {string} [doubtAt] when an unclear answer came in the night, or in the quiet time after it: a second one in a
 *   row ends it. Absent when there is none, and older versions drop it
 * @property {string} [awakeAt] when an answer last showed the Kin not asleep. Absent in older files
 * @property {StoredDream|null} dream
 * @property {string|null} dreamAskedAt when the last dream question was asked; absent in older files
 * @property {Object<string, Note & { recent?: Note[] }>} told what the Kin was told of its look, per field: a
 *   fingerprint and when (never the sentence)
 * @property {Object<string, string>} [notes] what the Kin was told and may still know: kin tell's key and when. Unlike
 *   `told` it survives Stop, so the notes can be taken back. Absent in older files and when there are none
 * @property {string|null} lookFailedAt telling the look failed: not tried again for LOOK_RETRY_HOURS
 * @property {string|null} lookError why, shown on the Current look card
 *
 * @typedef {{ v: 1, diagnosticsVersion: number, runVersion: string|null, kins: Object<string, Entry> }} Status
 *   runVersion: the version of the run
 *   that last saved the file (APP_VERSION), or null before 0.4.0
 */

export const SETTINGS_FILE = 'settings.json';
export const STATUS_FILE = 'status.json';
/** Start / Pause / Stop of the automatic update. */
export const AUTO = Object.freeze({ RUNNING: 'running', PAUSED: 'paused', STOPPED: 'stopped' });
const RUN_STATES = Object.values(AUTO);
const SAVED_ERRORS = [ERROR.SERVER, ERROR.MAINTENANCE, ERROR.ANSWER, ERROR.INPUT];
export const THEMES = { warm: 'Warm (default)', sage: 'Sage green' };
/** The program's one action (kin.json), used by the screen. One action, so one input rule. */
export const ACTION = 'update_status';
export const OPS = ['read', 'wake'];

export const DEFAULT_SETTINGS = Object.freeze({
  v: 1,
  kinId: null, // the Kin of the current roleplay: the only one read
  autoState: AUTO.STOPPED, // Start / Pause / Stop
  intervalS: DEFAULT_INTERVAL_S, // how often the automatic update reads, in seconds (15 min to 4 h)
  tz: 'UTC', // the person's IANA time zone (wake-up times are on their clock)
  theme: 'warm',
  tellDream: false, // tell the Kin its dream (kin tell), so it can remember it during the day: only if the person turns it on
  reachOut: false, // and let it bring the dream up by itself (kin tell --reach-out)
  tellLook: false, // tell the Kin its outfit, hair and makeup when they change (kin tell): only if the person turns it on
  stoppedAt: null, // when Stop was last pressed: any night, dream or slowing down from before it is forgotten
});

const record = (value) => value && typeof value === 'object' && !Array.isArray(value);
/** @param {any} raw @param {object|null} [fallback] */
function parse(raw, fallback = {}) {
  try {
    const value = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return record(value) ? value : fallback;
  } catch { return fallback; }
}
const str = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const sentence = (v, max) => (typeof v === 'string' && v.trim() ? oneLine(v, max) : null); // cut with "…"
const iso = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
const count = (v) => (Number.isInteger(v) && v > 0 ? Math.min(v, 99) : 0);

// Only an explicitly absent file may initialize preferences from defaults.
// Unversioned settings predate v1 and use the same normalization rules.
export function readSettings(raw) {
  const document = raw === null ? {} : parse(raw, null);
  if (!document || (document.v !== undefined && document.v !== 1)) throw new Error('settings file is invalid');
  return normalizeSettings(document);
}

/** settings.json (text or object) -> a complete, valid settings object. */
/** @returns {Settings} */
export function normalizeSettings(raw) {
  const o = parse(raw);
  return {
    v: 1,
    kinId: str(o.kinId, 120),
    autoState: RUN_STATES.includes(o.autoState) ? o.autoState : DEFAULT_SETTINGS.autoState,
    intervalS: snapInterval(o.intervalS),
    tz: safeTimeZone(o.tz),
    theme: Object.prototype.hasOwnProperty.call(THEMES, String(o.theme)) ? o.theme : DEFAULT_SETTINGS.theme,
    tellDream: typeof o.tellDream === 'boolean' ? o.tellDream : DEFAULT_SETTINGS.tellDream,
    reachOut: typeof o.reachOut === 'boolean' ? o.reachOut : DEFAULT_SETTINGS.reachOut,
    tellLook: typeof o.tellLook === 'boolean' ? o.tellLook : DEFAULT_SETTINGS.tellLook,
    stoppedAt: iso(o.stoppedAt),
  };
}

/** The sentences of a reading, each kept until the Kin says something new about it. */
export const READING_FIELDS = ['location', 'doing', 'outfit', 'hair', 'makeup'];
/** @returns {Object<string, string>} */
const seenOf = (o) => Object.fromEntries(READING_FIELDS.filter((k) => o && iso(o[k])).map((k) => [k, String(iso(o[k]))]));
/** Whether a sentence says something (not empty, not the "nothing described" sentence). */
export const said = (k, v) => typeof v === 'string' && v.trim() !== '' && v !== NOT_DESCRIBED[k];
const objectOr = (v) => (v && typeof v === 'object' ? v : null);

// Read only canonical slots from disk. A missing snapshot identifies a legacy, sentence-only reading.
function storedWardrobe(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const wardrobe = {};
  for (const slot of [...WEAR_SLOTS, 'clothing', 'accessories']) {
    if (!Array.isArray(raw[slot])) continue;
    const pieces = raw[slot].slice(0, 8).map((v) => sentence(v, 600)).filter(Boolean);
    if (pieces.length) wardrobe[slot] = pieces;
  }
  if (raw._naked === true) wardrobe._naked = true;
  const states = ['barefoot', 'topless', 'shirtless'].filter((v) => Array.isArray(raw._states) && raw._states.includes(v));
  if (states.length) wardrobe._states = states;
  return { wardrobe };
}

/** Old files keep their displayed sentence until a new pose or action supplies structured evidence. */
/** @returns {ReadingMotion|undefined} */
function storedMotion(raw) {
  if (!record(raw)) return undefined;
  const pose = sentence(raw.pose, 300);
  const action = sentence(raw.action, 300);
  return { pose, action, poseAt: pose ? iso(raw.poseAt) : null, actionAt: action ? iso(raw.actionAt) : null };
}

/** The last reading (the card's sentences) is kept only with an outfit sentence. */
/** @returns {StoredReading|null} */
function normalizeReading(given) {
  const r = objectOr(given);
  const outfit = r && sentence(r.outfit, 600);
  if (!r || !outfit) return null;
  const motion = storedMotion(r.motion);
  return {
    ...storedWardrobe(r.wardrobe),
    ...(motion ? { motion } : {}),
    location: sentence(r.location, 300) || '', doing: motion ? describeDoing(motion) : sentence(r.doing, 300) || '', outfit,
    hair: sentence(r.hair, 200), makeup: sentence(r.makeup, 200), at: iso(r.at), seen: seenOf(r.seen),
  };
}

/** The night: when the Kin wakes up, and from when the dream question is due. Both times, or no night. */
/** @returns {Night|null} */
function normalizeSleep(given) {
  const night = objectOr(given);
  const wakeAt = night && iso(night.wakeAt);
  const until = night && iso(night.until);
  return wakeAt && until ? { wakeAt, until } : null;
}

/** The last dream: kept only with the time it was told. */
/** @returns {StoredDream|null} */
function normalizeDream(given) {
  const d = objectOr(given);
  const at = d && iso(d.at);
  if (!d || !at) return null;
  return { dream: sentence(d.dream, 300), remembered: REMEMBERED.includes(d.remembered) ? d.remembered : 'some', at };
}

/**
 * One Kin's entry in status.json, complete and valid.
 * @param {any} [e]
 * @returns {Entry}
 */
export function normalizeEntry(e = {}) {
  const told = toldOf(e.told);
  const notes = notesOf(e.notes, told);
  return {
    name: str(e.name, 120),
    reading: normalizeReading(e.reading),
    lastRunAt: iso(e.lastRunAt), // the last time a step ran for this Kin (reading, sleep or dream question)
    retryAt: iso(e.retryAt), // after an error: when to try again (kept when the ruler moves)
    failures: count(e.failures),
    serverFailures: count(e.serverFailures),
    errorKind: SAVED_ERRORS.includes(e.errorKind) ? e.errorKind : null,
    error: str(e.error, 500),
    note: str(e.note, 500),
    sleep: normalizeSleep(e.sleep),
    sleptOn: typeof e.sleptOn === 'string' && /^[0-9a-f]{8}$/.test(e.sleptOn) ? e.sleptOn : null,
    quietUntil: iso(e.quietUntil),
    ...(iso(e.doubtAt) ? { doubtAt: String(iso(e.doubtAt)) } : {}),
    ...(iso(e.awakeAt) ? { awakeAt: String(iso(e.awakeAt)) } : {}),
    dream: normalizeDream(e.dream),
    dreamAskedAt: iso(e.dreamAskedAt),
    told,
    ...(Object.keys(notes).length ? { notes } : {}),
    lookFailedAt: iso(e.lookFailedAt),
    lookError: str(e.lookError, 300),
  };
}

// ---- telling the Kin its current look (settings.tellLook)
/** After a failed kin tell (Kindroid down, or the note refused), the look is not told again for this long. */
export const LOOK_RETRY_HOURS = 1;
export const LOOK_FIELDS = ['outfit', 'hair', 'makeup'];
/** @typedef {{ mark: string, at: string }} Note  the fingerprint and time of a note */
/** @returns {Note|null} */
const noteOf = (o) => (o && /^[0-9a-f]{8}$/.test(o.mark) && iso(o.at) ? { mark: String(o.mark), at: String(iso(o.at)) } : null);
/** @returns {Note[]} */
const recentOf = (o) => (Array.isArray(o.recent) ? o.recent.slice(0, 6).flatMap((note) => noteOf(note) ?? []) : []);
/** @returns {Object<string, Note & { recent?: Note[] }>} */
const toldOf = (o) => Object.fromEntries(LOOK_FIELDS.filter((k) => o && noteOf(o[k])).map((k) => {
  const recent = recentOf(o[k]);
  const note = /** @type {Note} */ (noteOf(o[k]));
  return [k, recent.length ? { ...note, recent } : note];
}));

/** How long a told look lasts in the Kin (kin tell --ttl): a look older than that is no longer true anyway. */
export const LOOK_TTL_HOURS = 12;
/** The key of a look field's note in the Kin. */
export const lookKey = (field) => `look-${field}`;
/** Every key the run tells the Kin under, and how many hours such a note lasts. */
export const NOTE_HOURS = Object.freeze({
  ...Object.fromEntries(LOOK_FIELDS.map((k) => [lookKey(k), LOOK_TTL_HOURS])), dream: DREAM_TTL_HOURS,
});

/** When each note was told. Older files have no list, but `told` still says when the look was. A dream left no trace there. */
function notesOf(raw, told) {
  const saved = record(raw) ? raw : {};
  /** @type {Object<string, string>} */
  const notes = {};
  for (const key of Object.keys(NOTE_HOURS)) {
    const at = iso(saved[key]);
    if (at) notes[key] = at;
  }
  for (const [field, note] of Object.entries(told)) notes[lookKey(field)] ||= note.at;
  return notes;
}

/**
 * status.json (text or object) -> { v, runVersion, kins: { id: entry } }.
 * @returns {Status}
 */
export function normalizeStatus(raw) {
  const o = parse(raw);
  /** @type {Object<string, Entry>} */
  const kins = {};
  let diagnosticsVersion = 1;
  if (o.kins && typeof o.kins === 'object') {
    for (const [id, rawEntry] of Object.entries(o.kins)) {
      if (!str(id, 120)) continue;
      const e = normalizeEntry(objectOr(rawEntry) || {});
      if (o.diagnosticsVersion !== 1 && (e.error || e.note || e.lookError)) {
        // Legacy files can contain raw service errors. Version 0 requests a cleanup write on the next start.
        e.error = e.error ? 'A previous update failed.' : null;
        e.note = null;
        e.lookError = e.lookError ? 'A previous look update failed.' : null;
        diagnosticsVersion = 0;
      }
      kins[id] = e;
    }
  }
  // runVersion: the version of the run that last saved the file (APP_VERSION), or null before 0.4.0.
  return { v: 1, diagnosticsVersion, runVersion: str(o.runVersion, 20), kins };
}

/** Decode stored status before displaying or replacing it. Only an absent file starts with empty status. */
export function readStatus(raw) {
  const document = raw === null ? {} : parse(raw, null);
  // Unversioned entries use the v1 layout. Preserve any other declared format for its own reader.
  if (!document || (document.v !== undefined && document.v !== 1)) throw new Error('status file is invalid');
  if (document.kins !== undefined && !record(document.kins)) throw new Error('status file is invalid');
  return normalizeStatus(document);
}

/**
 * Stop forgets the sleep cycle and any slowing down (the last reading stays). Stop only writes settings.stoppedAt, so
 * both the run and the screen apply it the same way, at once: what a Kin's entry holds from before that moment
 * (it last ran before Stop) is set aside. `notes` stays: the Kin still knows those until a run takes them back.
 */
export function afterStop(entry, settings) {
  if (!entry || !settings.stoppedAt || (entry.lastRunAt && entry.lastRunAt > settings.stoppedAt)) return entry;
  const night = { sleep: null, sleptOn: null, quietUntil: null, doubtAt: undefined, dream: null, dreamAskedAt: null };
  return { ...succeeded(entry), ...night, told: {}, lookFailedAt: null, lookError: null };
}

/**
 * When the next step for a Kin is planned: the end of its night, a retry after errors, or its last run plus the
 * current interval (so moving the ruler applies at once). null: at once.
 */
export function plannedAt(entry, settings) {
  if (!entry) return null;
  if (entry.sleep) return entry.retryAt && entry.retryAt > entry.sleep.until ? entry.retryAt : entry.sleep.until;
  if (entry.retryAt) return entry.retryAt;
  if (!entry.lastRunAt) return null;
  return new Date(new Date(entry.lastRunAt).getTime() + settings.intervalS * 1000).toISOString();
}

/**
 * When a sleeping Kin is read again before its night ends, or null when nothing is left to read until then. The story
 * can jump to the morning long before the person's clock does. A longer interval chosen by the person is respected, but
 * an unclear answer is read again at the next start.
 * @param {Entry} entry
 * @param {Settings} settings
 * @returns {string|null}
 */
export function nightReadingAt(entry, settings) {
  if (!entry.sleep || !entry.lastRunAt) return null;
  const everyMs = (entry.doubtAt ? TICK_S : Math.max(NIGHT_INTERVAL_S, settings.intervalS)) * 1000;
  const at = entry.retryAt || new Date(Date.parse(entry.lastRunAt) + everyMs).toISOString();
  return at < entry.sleep.until ? at : null;
}

// ---------------------------------------------------------------- what a run does to an entry (pure: no I/O)

/** A step went through: errors, notes and any slowing down are over. */
/**
 * @param {Entry} entry
 * @returns {Entry}
 */
export function succeeded(entry) {
  return { ...entry, failures: 0, serverFailures: 0, errorKind: null, error: null, note: null, retryAt: null };
}

/**
 * A stored reading as one text: "In the kitchen. Standing, making coffee. Wearing a grey hoodie." ('' for none). A bare
 * face is kept but not said.
 */
export function readingText(reading) {
  if (!reading) return '';
  return [reading.location, reading.doing, reading.outfit, reading.hair, shownMakeup(reading.makeup)].filter(Boolean).join(' ');
}

/** The makeup sentence to show, or null: none known, or a bare face (kept, not shown). */
export const shownMakeup = (makeup) => (makeup && makeup !== BARE_FACE_SENTENCE ? makeup : null);

/** The run's version when it differs from the screen's (some files were updated and others not), or null. */
export function versionMismatch(status) {
  return status.runVersion && status.runVersion !== APP_VERSION ? status.runVersion : null;
}

/** A warning about Kindroid itself for a Kin's entry, or null. */
export function warningOf(entry) {
  if (!entry) return null;
  if (entry.errorKind === ERROR.MAINTENANCE) return { kind: ERROR.MAINTENANCE };
  if (entry.errorKind !== ERROR.SERVER || entry.serverFailures < ERRORS_BEFORE_WARNING) return null;
  return { kind: ERROR.SERVER, failures: entry.serverFailures };
}

