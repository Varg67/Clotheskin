/**
 * Outbound sharing policy for a run. A persisted reading may carry older facts for the screen.
 * Only evidence from this observation may leave the app, and consent is reread at each boundary.
 */
import { normalizeSettings, said, LOOK_FIELDS, SETTINGS_FILE, LOOK_RETRY_HOURS } from '../src/core/state.js';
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

/**
 * What to tell the Kin of its look after a reading: [{ field, key, fact, mark }]. Only what the Kin said just now
 * (`fresh`, never a sentence kept from an earlier reading: an old or wrong sentence must not become the Kin's truth),
 * and only when it changed since it was last told, or that telling is about to expire. `when` is the person's clock.
 */
export function lookFacts({ fresh, told, now, when, outfitSnapshot = '' }) {
  const out = [];
  for (const field of LOOK_FIELDS) {
    const v = fresh && fresh[field];
    if (!said(field, v) || !isPlainFact(v)) continue;
    const mark = sentenceMark(v);
    const last = told && told[field];
    // A partial answer should not replace a recent complete note if the consolidated outfit is unchanged.
    const marks = field === 'outfit' && outfitSnapshot ? [mark, sentenceMark(outfitSnapshot)] : [mark];
    if (last && marks.includes(last.mark) && now.getTime() - Date.parse(last.at) < (LOOK_TTL_HOURS - 1) * 3600e3) continue;
    out.push({ field, key: `look-${field}`, fact: oneLine(`Your ${field} right now (${when}): ${v[0].toLowerCase()}${v.slice(1)}`, LOOK_FACT_MAX), mark });
  }
  return out;
}

/** A settings read failure at a disclosure boundary grants no permission. */
async function currentSharing(kin) {
  const settings = await readFile(kin, SETTINGS_FILE, normalizeSettings);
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
      told[f.field] = { mark: f.mark, at: now.toISOString() };
    } catch (err) {
      ctx.log(`kin tell (${f.key}) failed: ${serviceProblem(err)}`);
      return { told, lookFailedAt: now.toISOString(), lookError: serviceProblem(err) }; // the rest waits too
    }
  }
  return { told, lookFailedAt: null, lookError: null };
}
