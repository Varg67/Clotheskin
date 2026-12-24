/**
 * Outbound sharing policy for a run. A persisted reading may carry older facts for the screen.
 * Only evidence from this observation may leave the app, and consent is reread at each boundary.
 */
import { readSettings, said, lookKey, LOOK_FIELDS, SETTINGS_FILE, LOOK_RETRY_HOURS, LOOK_TTL_HOURS } from '../src/core/state.js';
import { mustTakeBack, notesToTakeBack } from '../src/core/transitions.js';
import { describeDream, DREAM_TTL_HOURS } from '../src/core/dream.js';
import { dreamFact } from '../src/core/sleep.js';
import { serviceProblem } from '../src/core/schedule.js';
import { isPlainFact, oneLine, sentenceMark } from '../src/core/text.js';
import { describeNow } from '../src/core/time.js';
import { readFile, RESERVE_MS } from './storage.js';

/** @import { KinApi, SharedDetail, Ctx, Who, Sentences } from './program.js' */
/** @import { Entry, Status } from '../src/core/state.js' */
/** @import { ToldNote } from '../src/core/transitions.js' */
/** @import { Dream } from '../src/core/dream.js' */
const TELL_TIMEOUT_MS = 15000;

const TAKE_BACK_MS = 15000; // all notes of a run together, so a slow Kindroid leaves the reading its time
const READING_MS = RESERVE_MS + 15000; // what the reading needs at the least: its question and the save
const MIN_CALL_MS = 1000;

export { LOOK_TTL_HOURS };
const LOOK_FACT_MAX = 300;

/** Only fields named by the Current look control can appear in an action result. */
function lookSummary(fresh) {
  return LOOK_FIELDS.filter((field) => said(field, fresh[field]) && isPlainFact(fresh[field])).map((field) => fresh[field]).join(' ');
}

const HOUR_MS = 3600e3;
const NOTES_PER_HOUR = 2;
const RECENT_NOTES = 6;
const ageMs = (note, now) => now.getTime() - Date.parse(note.at);

// A matching note is renewed only after it has expired: in between, the Kin answers from the chat and not from the note,
// so a mistake cannot confirm itself for ever. A partial outfit can match the complete saved look.
function hasRecentLook(last, mark, snapshot, now) {
  if (!last) return false;
  const matches = last.mark === mark || (snapshot && last.mark === sentenceMark(snapshot));
  return matches && ageMs(last, now) <= LOOK_TTL_HOURS * HOUR_MS;
}

/** A look that goes back to one already told, or changes for the third time in an hour, waits: rewording is not news. */
function isFlapping(last, mark, now) {
  if (!last || ageMs(last, now) >= HOUR_MS) return false;
  const recent = last.recent || [];
  return recent.some((note) => note.mark === mark) || recent.filter((note) => ageMs(note, now) < HOUR_MS).length >= NOTES_PER_HOUR - 1;
}

/** What is kept of a note: its fingerprint and time, and those of the few before it. */
function toldNow(last, mark, now) {
  const recent = (last ? [{ mark: last.mark, at: last.at }, ...(last.recent || [])] : [])
    .filter((note) => ageMs(note, now) < LOOK_TTL_HOURS * HOUR_MS).slice(0, RECENT_NOTES);
  return { mark, at: now.toISOString(), ...(recent.length ? { recent } : {}) };
}

/** An emptied slot names no clothes, but a note that is still valid may do so: it is replaced by what is off now. */
function currentFact(field, fresh, told, now) {
  const value = fresh?.[field];
  if (field !== 'outfit' || said(field, value) || !fresh?.notWearing || !told?.outfit) return value;
  return ageMs(told.outfit, now) <= LOOK_TTL_HOURS * HOUR_MS ? fresh.notWearing : value;
}

/** Share only facts from this observation, never details carried forward for the card. */
export function lookFacts({ fresh, told, now, when, outfitSnapshot = '' }) {
  const facts = [];
  for (const field of LOOK_FIELDS) {
    const value = currentFact(field, fresh, told, now);
    if (!said(field, value) || !isPlainFact(value)) continue;
    const mark = sentenceMark(value);
    const snapshot = field === 'outfit' && value === fresh.outfit ? outfitSnapshot : '';
    if (hasRecentLook(told?.[field], mark, snapshot, now) || isFlapping(told?.[field], mark, now)) continue;
    const sentence = value[0].toLowerCase() + value.slice(1);
    const fact = oneLine(`Your ${field} right now (${when}): ${sentence}`, LOOK_FACT_MAX);
    facts.push({ field, key: lookKey(field), fact, mark });
  }
  return facts;
}

/** A settings read failure at a disclosure boundary grants no permission. */
async function currentSharing(kin) {
  const settings = await readFile(kin, SETTINGS_FILE, readSettings);
  return settings.ok ? settings.value : null;
}

/** @param {KinApi} kin @param {SharedDetail} detail */
export async function authorizedDetail(kin, detail) {
  const settings = await currentSharing(kin);
  if (detail.kind === 'look' && settings?.tellLook) return lookSummary(detail.fresh);
  if (detail.kind === 'dream' && settings?.tellDream && safeDream(detail.dream)) return describeDream(detail.dream);
  return '';
}

// A null dream is a valid answer. Structured data inside a dream string stays on the card.
const safeDream = (dream) => dream.dream === null || isPlainFact(dream.dream);

/**
 * After a timeout, a server failure or a lost connection the note may have arrived all the same. It is then listed in
 * `notes`, to be taken back, but not in `told`: the look is told again as after any failure.
 */
const mayHaveArrived = (err) => serviceProblem(err) === 'request timed out' || err?.unanswered === true || /^kin:\s*5\d\d\b/i.test(err?.message);

const REFUSALS_PER_KIN = 2; // one key can fail by itself; two mean the Kin (it may be detached), so its others wait
const START_MS = 900e3;

/** Each start begins one note further, so notes that always fail cannot keep the others from being tried. */
function inTurn(notes, now) {
  if (!notes.length) return notes;
  const oldest = Math.min(...notes.map(({ at }) => Date.parse(at)));
  const first = Math.max(0, Math.floor((now.getTime() - oldest) / START_MS)) % notes.length;
  return [...notes.slice(first), ...notes.slice(0, first)];
}

/**
 * Takes back the notes whose choice is off, or that are from before Stop (transitions.js says which). It costs nothing
 * when there are none. The saved choice is reread before each call, and settings that cannot be read take nothing back.
 * Returns what was taken back. The rest waits for a later run, and nothing here stops the reading.
 * @param {Ctx} ctx
 * @param {Status} status
 * @returns {Promise<ToldNote[]>}
 */
export async function takeBackNotes(ctx, status) {
  const until = Math.min(Date.now() + TAKE_BACK_MS, ctx.deadline - READING_MS);
  const taken = [];
  /** @type {Object<string, number>} */
  const refusals = {};
  for (const note of inTurn(notesToTakeBack(status, ctx.settings, ctx.clock()), ctx.clock())) {
    if (refusals[note.id] >= REFUSALS_PER_KIN) continue;
    const settings = await currentSharing(ctx.kin);
    const timeoutMs = until - Date.now();
    if (!settings || timeoutMs < MIN_CALL_MS) { ctx.log('notes are left to take back: at a later start'); break; }
    if (!mustTakeBack(note, settings, ctx.clock())) continue;
    try {
      await ctx.kin.takeBack({ kin: note.id, key: note.key, timeoutMs });
      taken.push(note);
    } catch (err) {
      const problem = serviceProblem(err);
      ctx.log(`taking back a note (${note.key}) failed: ${problem}`);
      if (WHOLE_SERVICE.includes(problem)) break;
      refusals[note.id] = (refusals[note.id] || 0) + 1;
    }
  }
  return taken;
}
// These are about Kindroid and not about one Kin: asking for the next Kin would only cost time.
const WHOLE_SERVICE = ['request timed out', 'service busy', 'Kindroid is under maintenance'];

/** Check both dream permissions immediately before the memory note. Returns the changed list of notes, if any.
 * @param {Ctx} ctx @param {{ who: Who, entry: Entry, dream: Dream, now: Date }} night
 * @returns {Promise<Pick<Entry, 'notes'>>}
 */
export async function tellDream(ctx, { who, entry, dream, now }) {
  const fact = safeDream(dream) ? dreamFact(dream) : '';
  if (!fact) return {};
  const settings = await currentSharing(ctx.kin);
  if (!settings?.tellDream) return {};
  const told = { notes: { ...entry.notes, dream: now.toISOString() } };
  try {
    await ctx.kin.tell(fact, { kin: who.id, key: 'dream', ttl: DREAM_TTL_HOURS, reachOut: settings.reachOut });
    return told;
  } catch (err) {
    ctx.log(`kin tell (dream) failed: ${serviceProblem(err)}`);
    return mayHaveArrived(err) ? told : {};
  }
}

/**
 * Tells the Kin what it is wearing now (settings.tellLook), so it stays consistent in the roleplay: one fact per field
 * (look-outfit, look-hair, look-makeup), each replacing the last and lasting LOOK_TTL_HOURS. Only what changed, only
 * from what the Kin said just now (lookFacts). A failure or a lack of time is not an error: the reading is kept, and
 * what was not told is told at the next reading. Returns the changes to the local delivery record.
 * @param {Ctx} ctx
 * @param {{ who: Who, entry: Entry, fresh: Sentences, now: Date }} observation
 */
export async function tellLook(ctx, { who, entry, fresh, now }) {
  // A failure waits an hour: a Kindroid that refuses the note is not asked three times every 15 minutes.
  if (entry.lookFailedAt && now.getTime() - Date.parse(entry.lookFailedAt) < LOOK_RETRY_HOURS * 3600e3) return {};
  const told = { ...(entry.told || {}) };
  const notes = { ...entry.notes };
  const outfitSnapshot = entry.reading?.outfit;
  for (const f of lookFacts({ fresh, outfitSnapshot, told: entry.told, now, when: describeNow(now, ctx.settings.tz) })) {
    if (ctx.deadline - Date.now() < RESERVE_MS + TELL_TIMEOUT_MS) { ctx.log('not enough time left to tell the look: at the next reading'); break; }
    if (!(await currentSharing(ctx.kin))?.tellLook) return { told, notes };
    try {
      await ctx.kin.tell(f.fact, { kin: who.id, key: f.key, ttl: LOOK_TTL_HOURS, timeoutMs: TELL_TIMEOUT_MS });
      told[f.field] = toldNow(told[f.field], f.mark, now);
      notes[f.key] = now.toISOString();
    } catch (err) {
      ctx.log(`kin tell (${f.key}) failed: ${serviceProblem(err)}`);
      if (mayHaveArrived(err)) notes[f.key] = now.toISOString();
      return { told, notes, lookFailedAt: now.toISOString(), lookError: serviceProblem(err) }; // the rest waits too
    }
  }
  return { told, notes, lookFailedAt: null, lookError: null };
}
