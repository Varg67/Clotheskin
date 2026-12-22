/**
 * Outbound sharing policy for a run. A persisted reading may carry older facts for the screen.
 * Only evidence from this observation may leave the app, and consent is reread at each boundary.
 */
import { readSettings, said, LOOK_FIELDS, SETTINGS_FILE, LOOK_RETRY_HOURS } from '../src/core/state.js';
import { describeDream, DREAM_TTL_HOURS } from '../src/core/dream.js';
import { dreamFact } from '../src/core/sleep.js';
import { serviceProblem } from '../src/core/schedule.js';
import { isPlainFact, oneLine, sentenceMark } from '../src/core/text.js';
import { describeNow } from '../src/core/time.js';
import { readFile, RESERVE_MS } from './storage.js';

/** @import { KinApi, SharedDetail, Ctx, Who, Sentences } from './program.js' */
/** @import { Entry } from '../src/core/state.js' */
/** @import { Dream } from '../src/core/dream.js' */
const TELL_TIMEOUT_MS = 15000;

/** How long a told look lasts in the Kin (kin tell --ttl): a look older than that is no longer true anyway. */
export const LOOK_TTL_HOURS = 12;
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
    facts.push({ field, key: `look-${field}`, fact, mark });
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

/** Check both dream permissions immediately before the memory note.
 * @param {Ctx} ctx @param {Who} who @param {Dream} dream
 */
export async function tellDream(ctx, who, dream) {
  if (!safeDream(dream)) return;
  const fact = dreamFact(dream);
  if (!fact) return;
  const settings = await currentSharing(ctx.kin);
  if (!settings?.tellDream) return;
  try {
    await ctx.kin.tell(fact, { kin: who.id, key: 'dream', ttl: DREAM_TTL_HOURS, reachOut: settings.reachOut });
  } catch (err) {
    ctx.log(`kin tell (dream) failed: ${serviceProblem(err)}`);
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
  const outfitSnapshot = entry.reading?.outfit;
  for (const f of lookFacts({ fresh, outfitSnapshot, told: entry.told, now, when: describeNow(now, ctx.settings.tz) })) {
    if (ctx.deadline - Date.now() < RESERVE_MS + TELL_TIMEOUT_MS) { ctx.log('not enough time left to tell the look: at the next reading'); break; }
    if (!(await currentSharing(ctx.kin))?.tellLook) return { told };
    try {
      await ctx.kin.tell(f.fact, { kin: who.id, key: f.key, ttl: LOOK_TTL_HOURS, timeoutMs: TELL_TIMEOUT_MS });
      told[f.field] = toldNow(told[f.field], f.mark, now);
    } catch (err) {
      ctx.log(`kin tell (${f.key}) failed: ${serviceProblem(err)}`);
      return { told, lookFailedAt: now.toISOString(), lookError: serviceProblem(err) }; // the rest waits too
    }
  }
  return { told, lookFailedAt: null, lookError: null };
}
