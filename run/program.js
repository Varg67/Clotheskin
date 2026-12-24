// What one run of the program does. Kindroid starts it every 15 minutes (schedule trigger) and when the screen asks
// (the action update_status). It never spawns anything and imports nothing from Node: the `kin` functions, the clock
// and the log are given to it, so the same code runs inside Kindroid (main.js + run/kin.js) and in the dev harness.
//
//   reading ──(the Kin says it is asleep)──────> sleep question ──(asleep, wakes at 07:30)──> night
//      ^                                              │ (not asleep)                            │ (from 07:20)
//      └──────────────────────────────────────────────┴────────── dream question <──────────────┘
// During the night a reading still runs once an hour: the story can reach the morning before the person's clock does.
//
// Files (src/core/state.js): settings.json is the screen's, status.json is the run's. The run reads both, changes
// only its Kin's entry, re-reads status.json just before writing, and never writes over a file it could not read.
import { buildOutfitPrompt, buildFollowUpPrompt, buildCorrectionPrompt, SLEEP_PROMPT, DREAM_PROMPT, KIN_ASK_LIMIT } from '../src/core/prompt.js';
import { parseReading, describeReading, updateWardrobe } from '../src/core/outfit.js';
import { fallsAsleep, looksAsleep, wakingSigns, asksMissedDream, givesUpDream, quietAfter, quietAfterAwake, quietAfterPlan, quietFromEnd, planSleep, isOldGoodnight, doubtSince, parseSleepAnswer, parseDreamAnswer } from '../src/core/sleep.js';
import { errorKind, serviceProblem, isDue, NIGHT_INTERVAL_S, ERROR } from '../src/core/schedule.js';
import {
  readSettings, readStatus, normalizeEntry, plannedAt, nightReadingAt,
  succeeded, said,
  SETTINGS_FILE, STATUS_FILE, ACTION, OPS, AUTO,
} from '../src/core/state.js';
import { samePlace } from '../src/core/phrases.js';
import { failedEntry, postponedEntry } from '../src/core/transitions.js';
import { NOT_DESCRIBED } from '../src/core/constants.js';
import { formatWhen } from '../src/core/format.js';
import { describeNow } from '../src/core/time.js';
import { oneLine, sentenceMark } from '../src/core/text.js';
import { carryOver, isUp, retractSleepReading, showSleepReading } from '../src/core/reading.js';
import { readFile, eraseOld, saveEntry, RESERVE_MS } from './storage.js';
import { authorizedDetail, takeBackNotes, tellDream, tellLook } from './disclosure.js';

const RETRY_AFTER_MS = 3000; // a fast Kindroid failure (a 502, a dropped connection) is tried once more
const ASK_TIMEOUT_MS = 90000; // one question to the Kin never waits longer than this
const RUN_BUDGET_MS = 100000; // the whole run fits well inside kin.json's 2 minutes (main.js stops it at 110 s)
const MIN_ASK_MS = 15000; // a question with less time than this left waits for the next start

/**
 * The `kin` command as functions: run/kin.js inside Kindroid, a stand-in in the dev harness and the tests.
 * @typedef {object} KinApi
 * @property {(prompt: string, options: { kin?: string, timeoutMs?: number }) => Promise<string>} ask
 * @property {(fact: string, options: TellOptions) => Promise<void>} tell
 * @property {(options: { kin: string, key: string, timeoutMs?: number }) => Promise<void>} takeBack end what was told under a key
 * @property {(path: string) => Promise<string|null>} get a file of the program's folder, or null when there is none yet
 * @property {(path: string, text: string) => Promise<void>} put
 * @property {() => Promise<Who[]>} kins the Kins attached to the program
 * @typedef {{ kin?: string, key?: string, ttl?: number, reachOut?: boolean, timeoutMs?: number }} TellOptions
 *
 * What every step gets: the kin functions, the clock, the log, the settings and the run's deadline (ms).
 * @typedef {{ kin: KinApi, clock: () => Date, log: (line: string) => void, settings: Settings,
 *   retryAfterMs: number, deadline: number }} Ctx
 * @typedef {{ id: string, name: string }} Who
 * @typedef {{ ok: true, text: string } | { ok: false, kind: ErrorKind, error: string }} AskResult
 * @typedef {{ kind?: ErrorKind, error: string, length?: number }} Outcome  what went wrong in a step
 * @typedef {{ ok: boolean, message: string }} Result  what the run ends with (kin end [--failed] message)
 * @typedef {{ kind: 'look', fresh: Sentences } | { kind: 'dream', dream: import('../src/core/dream.js').Dream }} SharedDetail
 * @typedef {{ ok: boolean, notice: keyof typeof NOTICES, nextAt?: string|null, detail?: SharedDetail }} Step
 * @typedef {{ location: string, doing: string, outfit: string, hair: string|null, makeup: string|null,
 *   pose?: string|null, action?: string|null, asleep?: boolean, awakeInPose?: boolean, endedAction?: string, endedPose?: string,
 *   excludedLocation?: string, notWearing?: string|null }} Sentences of one answer
 * @typedef {Omit<ReturnType<typeof updateWardrobe>, 'freshOutfit'|'notWearing'>} WardrobeProjection
 * @typedef {{ clock?: () => Date, log?: (line: string) => void, retryAfterMs?: number, budgetMs?: number }} Options
 */
/** @import { Settings, Status, Entry } from '../src/core/state.js' */
/** @import { ErrorKind } from '../src/core/schedule.js' */

const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
/** @returns {Result} */
const ok = (message) => ({ ok: true, message: oneLine(message) });
/** @returns {Result} */
const failed = (message) => ({ ok: false, message: oneLine(message) });

// Handlers can select a public notice, but cannot supply its text. Private details travel separately.
const NOTICES = Object.freeze({
  updated: 'Status updated.',
  deferred: 'Update deferred until the next start.',
  notDue: 'No update is due yet.',
  missingKin: 'No Kin was given.',
  detached: 'The selected Kin is not attached to Clotheskin any more.',
  listFailed: 'Could not list the Kins.',
  badAnswer: 'Clotheskin could not read the answer.',
  maintenance: 'Kindroid is under maintenance.',
  failed: 'Clotheskin could not complete the update.',
});
/** @param {keyof typeof NOTICES} notice @returns {Step} */
const stepNotice = (notice, success = true) => ({ ok: success, notice });

// Reject unsupported events before any file access or expiry cleanup.
function eventError(event) {
  if (event?.trigger === 'schedule') return null;
  if (event?.trigger !== 'action') return 'Unsupported Clotheskin trigger.';
  return event.action === ACTION ? null : 'Unsupported Clotheskin action.';
}

/**
 * One run. `event` is the JSON Kindroid sends on stdin: {"trigger":"schedule"} or
 * {"trigger":"action","action":"update_status","input":{"kin":"<id>","op":"read"|"wake"}}.
 * Returns { ok, message }: the caller ends the run with `kin end [--failed] message`. Throws only when status.json
 * could not be saved (the caller then ends with --failed).
 */
/**
 * @param {{ event: any, kin: KinApi, clock?: () => Date, log?: (line: string) => void, retryAfterMs?: number, budgetMs?: number }} run
 * @returns {Promise<Result>}
 */
export async function runProgram({ event, kin, ...options }) {
  const error = eventError(event);
  if (error) return failed(error);
  const [settings, statusFile] = await Promise.all([
    readFile(kin, SETTINGS_FILE, readSettings),
    readFile(kin, STATUS_FILE, readStatus),
  ]);
  if (!settings.ok) return cannotRead(settings.error);
  if (!statusFile.ok) return cannotRead(statusFile.error);
  const ctx = context(kin, settings.value, options);
  const status = await eraseOld(ctx, statusFile.value, await takeBackNotes(ctx, statusFile.value));
  if (!status.ok) return failed(`Could not erase an old dream from the app's files: ${status.error}`);
  if (event.trigger === 'action') return outgoingResult(ctx, await onAction(ctx, status.value, event));
  const idle = idleReason(settings.value);
  if (idle) return ok(idle);
  return outgoingResult(ctx, await scheduled(ctx, status.value));
}

/** Build the public contract after the last save, using only details from this operation.
 * @param {Ctx} ctx
 * @param {Step} step
 * @returns {Promise<Result>}
 */
async function outgoingResult(ctx, { ok: success, notice, detail, nextAt }) {
  if (notice === 'notDue' && nextAt) return ok(`Nothing to do yet: next update around ${formatWhen(nextAt, { timeZone: ctx.settings.tz, now: ctx.clock() })}.`);
  const message = NOTICES[notice] || NOTICES.failed;
  if (!success) return failed(message);
  if (!detail) return ok(message);
  const text = await authorizedDetail(ctx.kin, detail);
  return ok(text || message);
}

/** Why the automatic update does nothing at all now (stopped, paused, no Kin), or null when it runs. */
function idleReason(settings) {
  if (settings.autoState === AUTO.STOPPED) return 'Automatic update is stopped.';
  if (settings.autoState === AUTO.PAUSED) return 'Automatic update is paused.';
  if (!settings.kinId) return 'No Kin is selected.';
  return null;
}

/** @returns {Result} */
const cannotRead = (error) => failed(`Could not read the app's files, so nothing was changed: ${error}`);

/**
 * What every step gets: the kin functions, the clock, the log, the settings and the run's deadline (from now).
 * @param {KinApi} kin
 * @param {Settings} settings
 * @param {Options} options
 * @returns {Ctx}
 */
function context(kin, settings, { clock = () => new Date(), log = () => {}, retryAfterMs = RETRY_AFTER_MS, budgetMs = RUN_BUDGET_MS }) {
  return { kin, clock, log, settings, retryAfterMs, deadline: Date.now() + budgetMs };
}

// ---------------------------------------------------------------- triggers

/**
 * The 15-minute start, while the automatic update runs for a Kin: does what is due (a reading, or the dream question).
 * A night is read in between as well, and a Kin found awake ends it.
 * @param {Ctx} ctx
 * @param {Status} status
 * @returns {Promise<Step>}
 */
async function scheduled(ctx, status) {
  const { settings, clock } = ctx;
  if (!settings.kinId) return stepNotice('missingKin', false); // idleReason said so already; this tells the types
  const entry = status.kins[settings.kinId] || normalizeEntry();
  const at = plannedAt(entry, settings);
  const due = isDue(at, clock());
  const nightAt = due ? null : nightReadingAt(entry, settings);
  if (!due && !(nightAt && isDue(nightAt, clock()))) return { ...stepNotice('notDue'), nextAt: entry.sleep ? null : at };

  const who = await attachedKin(ctx, settings.kinId, entry);
  if (!who.ok) return who.result;
  if (!nightAt) return entry.sleep ? wake(ctx, who.kin, entry) : read(ctx, who.kin, entry);
  // A failed night reading backs off from at most an hour, so a long interval cannot hold the dream question back.
  const night = { ...settings, intervalS: Math.min(settings.intervalS, NIGHT_INTERVAL_S) };
  return read({ ...ctx, settings: night }, who.kin, entry);
}

// The host selection takes precedence over the Kin supplied by older panels.
function actionKinId(hostKin, inputKin) {
  if (typeof hostKin === 'string' && hostKin) return hostKin;
  return typeof inputKin === 'string' ? inputKin : '';
}

async function onAction(ctx, status, event) {
  const input = event.input && typeof event.input === 'object' ? event.input : {};
  const id = actionKinId(event.kin, input.kin);
  if (!id) return stepNotice('missingKin', false);
  const op = OPS.includes(input.op) ? input.op : 'read';
  const entry = status.kins[id] || normalizeEntry();
  const who = await attachedKin(ctx, id, entry, op);
  if (!who.ok) return who.result;
  // Wake now asks about the dream at once; Update status reads, and if the Kin turns out awake its night ends.
  return op === 'wake' && entry.sleep ? wake(ctx, who.kin, entry) : read(ctx, who.kin, entry);
}

/**
 * The Kin, if it is attached to the program (a Kin that was detached is never asked anything). When Kindroid cannot
 * list the Kins, that is a Kindroid error like any other: counted, slowed down, and shown on the screen.
 * @param {Ctx} ctx
 * @param {string} id
 * @param {Entry} entry
 * @param {string} [op] User action to resume if the lookup fails.
 * @returns {Promise<{ ok: true, kin: Who } | { ok: false, result: Step }>}
 */
async function attachedKin(ctx, id, entry, op = 'read') {
  let kins;
  try { kins = await ctx.kin.kins(); } catch (e) {
    const who = { id, name: entry.name || id };
    const now = ctx.clock();
    const outcome = { kind: ERROR.SERVER, error: `Could not list the Kins: ${serviceProblem(e)}` };
    const pending = op === 'wake' ? requestWake(entry, now) : entry;
    await fail(ctx, { who, entry: { ...pending, lastRunAt: now.toISOString() }, outcome, now, base: entry });
    return { ok: false, result: stepNotice('listFailed', false) };
  }
  const kin = kins.find((k) => k.id === id);
  if (!kin) return { ok: false, result: stepNotice('detached', false) };
  return { ok: true, kin };
}

// ---------------------------------------------------------------- steps

/** Reads the card and checks the night. @returns {Promise<Step>} */
async function read(ctx, who, entry) {
  const now = ctx.clock();
  if (entry.lastRunAt && now.toISOString() < entry.lastRunAt) return stepNotice('deferred');
  const updated = { ...entry, name: who.name, lastRunAt: now.toISOString() };
  const answer = await readAnswer(ctx, { who, entry: updated, base: entry, now });
  if (!answer.ok) return answer.result;
  const { fresh: { asleep, ...fresh }, wardrobe } = answer;
  // The card keeps historical details, while sharing and sleep decisions use the current answer.
  const reading = carryOver({ ...fresh, ...wardrobe }, entry.reading, now, Boolean(entry.sleep));
  const withReading = { ...updated, reading, serverFailures: 0 };
  const look = await tellLook(ctx, { who, entry: withReading, fresh, now });
  const result = await afterReading(ctx, { who, entry: { ...withReading, ...look }, base: entry, now,
    scene: { now, intervalS: ctx.settings.intervalS, doing: fresh.doing, asleep, up: isUp(fresh), signs: wakingSigns(fresh),
      woke: Boolean(fresh.endedPose || fresh.awakeInPose) || looksAsleep(fresh.endedAction) } });
  return { ...result, detail: { kind: 'look', fresh } };
}

/**
 * Asks the reading question and reads the answer: { ok: true, fresh } (the card's sentences of this answer alone; hair
 * and makeup only when the Kin described them), or { ok: false, result } once the failure or the wait is saved.
 * @returns {Promise<{ ok: true, fresh: Sentences, wardrobe: WardrobeProjection } | { ok: false, result: Step }>}
 */
async function readAnswer(ctx, { who, entry, base, now }) {
  const { reply, parsed } = await askAndParse(ctx, who, buildOutfitPrompt({ name: who.name }), (text) => parseReading(text, who.name));
  if (!reply.ok && reply.kind === ERROR.TIME) {
    return { ok: false, result: await postpone(ctx, { who, entry, now, base, note: 'The reading waits for the next start of the app.' }) };
  }
  if (!reply.ok) return { ok: false, result: await fail(ctx, { who, entry, outcome: reply, now, base }) };
  if (!parsed || !parsed.ok) {
    const outcome = { kind: ERROR.ANSWER, error: `${parsed ? parsed.error : ''} Nothing was changed.`, length: reply.text.length };
    return { ok: false, result: await fail(ctx, { who, entry, outcome, now, base }) };
  }
  const { freshOutfit, notWearing, ...wardrobe } = updateWardrobe(parsed.outfit, entry.reading,
    { location: parsed.location, pose: parsed.pose, action: parsed.action, asleep: Boolean(entry.sleep && parsed.asleep) });
  const sentences = describeReading(parsed, freshOutfit);
  const fresh = { ...sentences, notWearing, pose: parsed.pose, action: parsed.action, asleep: parsed.asleep,
    awakeInPose: parsed.awakeInPose, endedAction: parsed.endedAction, endedPose: parsed.endedPose,
    excludedLocation: parsed.excludedLocation, hair: parsed.hair ? sentences.hair : null, makeup: parsed.makeup ? sentences.makeup : null };
  return { ok: true, fresh, wardrobe };
}

/**
 * One answer about the night: its words (`doing`), its "asleep" key when it has one, whether the words describe a Kin
 * that is up, or one that woke, and what they show about a sleeper (`signs`).
 * @typedef {{ now: Date, intervalS: number, doing: string, asleep?: boolean, up: boolean, woke: boolean,
 *   signs: ReturnType<typeof wakingSigns> }} Scene
 */

/** The key alone says the Kin sleeps: the card does too, unless new words say that it is up. */
function showSleep(entry, { doing, asleep, up }) {
  if (!asleep || (up && sentenceMark(doing) !== entry.sleptOn)) return entry;
  return { ...entry, reading: showSleepReading(entry.reading) };
}

/** The Kin says it sleeps: the night goes on, a new one is confirmed (`mark`), or the chat is still quiet. */
function asleepInChat(entry, base, scene) {
  const { now, doing } = scene;
  if (entry.sleep) return { entry: showSleep(entry, scene) };
  const mark = sentenceMark(doing);
  // Older files have no quiet time: the same words are quiet for a night from this reading.
  if (!entry.quietUntil && entry.sleptOn === mark) entry = { ...entry, quietUntil: quietFromEnd(entry, now) };
  if (!entry.quietUntil || entry.quietUntil <= now.toISOString()) return { entry, mark };
  // Repeated chat, even in other words, cannot override a newer denial or the end of the night.
  if (sleepInWords(base.reading?.doing)) return { entry: showSleep(entry, scene) };
  // The key without sleep words: the sentence that began the last night is old, any other is what the Kin does now.
  if (!sleepInWords(doing)) return { entry: mark === entry.sleptOn ? retractSleep(showSleep(entry, scene)) : entry };
  return { entry: retractSleep(entry) };
}

/** Resting somewhere else ("in the park") is no longer the same night. */
function leftBed(reading, previous) {
  const [here, before] = [reading?.location, previous?.location];
  return said('location', here) && said('location', before) && !samePlace(here, before) && !SLEEPING_PLACE.test(here || '');
}
const SLEEPING_PLACE = /\b(?:bed|bedroom|room|sofa|couch|home|house|apartment|flat|hotel|tent|cabin|place)\b/i;

const sleepInWords = (doing) => looksAsleep(doing) || fallsAsleep(doing);

/** "Drifting off to sleep" is not asleep yet. A chat that stays there is. */
const staysAsleep = (entry, base) => Boolean(entry.quietUntil) || fallsAsleep(base.reading?.doing) || looksAsleep(base.reading?.doing);

/**
 * "asleep": false speaks against sleep. Not when the Kin confirmed this very sleep against its own false (sleptOn is
 * empty then, see askSleep): a Kin that always sends false says nothing with it.
 */
const saysAwake = (entry, asleep) => asleep === false && Boolean(entry.sleptOn || !isFollowed(entry));

/** The sentence this night (or the quiet time after it) was confirmed with, now without its key: the chat stands still.
 * @param {Entry} entry @param {Scene} scene */
const keyLeftOut = (entry, { now, doing, asleep, woke }) => asleep === undefined && !woke
  && Boolean(entry.sleep || (entry.quietUntil && entry.quietUntil > now.toISOString())) && entry.sleptOn === sentenceMark(doing);

/** A night, or the quiet time after it: only there can an answer be in doubt. */
const isFollowed = (entry) => Boolean(entry.sleep || entry.quietUntil);

/** What an answer that does not say "asleep" shows: 'none' (nothing new, or it rests), 'unclear' or 'clear'.
 * @param {Entry} entry @param {Entry} base @param {Scene} scene */
function signsAgainstSleep(entry, base, { doing, asleep, woke, signs }) {
  const nothingNew = doing === NOT_DESCRIBED.doing;
  const awake = saysAwake(entry, asleep);
  if (woke || signs === 'clear' || ((awake || !nothingNew) && leftBed(entry.reading, base.reading))) return 'clear';
  if (!awake && (nothingNew || fallsAsleep(doing))) return 'none';
  if (!isFollowed(entry)) return 'clear';
  return awake ? 'unclear' : signs;
}

/** The Kin is awake: the night, or the quiet time after it, is over. */
function seenAwake(entry, asleep, now) {
  // "asleep": false alone, or beside a pose, must not leave the older "sleeping" on the card.
  const card = saysAwake(entry, asleep) && looksAsleep(entry.reading?.doing) ? retractSleep(entry) : entry;
  return { ...card, awakeAt: now.toISOString(), sleep: null, sleptOn: null, quietUntil: quietAfterAwake(entry.quietUntil, now) };
}

/**
 * Use only the current observation. The key or sleep words say that the Kin sleeps. Otherwise a night, and the quiet time
 * after it, ends at once when the Kin is clearly awake, and with the second unclear answer in a row: one alone decides
 * nothing, and a night is read again at the next start.
 * @param {Entry} entry @param {Entry} base @param {Scene} scene
 */
function nightAfterReading(entry, base, scene) {
  const { now, doing, asleep } = scene;
  const settled = { ...entry, doubtAt: undefined };
  if (asleep || looksAsleep(doing) || (fallsAsleep(doing) && staysAsleep(entry, base))) return asleepInChat(settled, base, scene);
  const signs = signsAgainstSleep(entry, base, scene);
  // Nothing said about sleep outside a night is no sleep either, but "drifting off" leaves it open.
  if (signs === 'none') return { entry: isFollowed(entry) || fallsAsleep(doing) ? settled : { ...settled, awakeAt: now.toISOString() } };
  const doubtAt = signs === 'unclear' ? doubtSince(entry.doubtAt, now, scene.intervalS) : null;
  return { entry: doubtAt ? { ...entry, doubtAt } : seenAwake(settled, asleep, now) };
}

async function afterReading(ctx, { who, entry, base, now, scene }) {
  const next = nightAfterReading(entry, base, keyLeftOut(entry, scene) ? { ...scene, asleep: true } : scene);
  if (next.mark) {
    // Persist the observation before asking so an interrupted follow-up cannot lose it.
    await saveEntry(ctx, who.id, next.entry, base);
    return askSleep(ctx, { who, entry: next.entry, now, mark: next.mark, scene });
  }
  const saved = succeeded(next.entry);
  await saveEntry(ctx, who.id, saved, base);
  // The night ended before its time: the reading is safe, and the dream is asked now or not at all.
  if (entry.sleep && !saved.sleep && asksMissedDream(entry.dreamAskedAt, now)) await askMissedDream(ctx, { who, entry: saved, now });
  return stepNotice('updated');
}

async function askMissedDream(ctx, { who, entry, now }) {
  const { reply, parsed: dream } = await askDream(ctx, who, now);
  const asked = { ...entry, dreamAskedAt: now.toISOString() };
  if (!reply.ok || !dream || !dream.ok) {
    ctx.log('the dream of a night that ended early could not be read');
    await saveEntry(ctx, who.id, asked, entry);
    return;
  }
  const notes = await tellDream(ctx, { who, entry, dream, now });
  const kept = { dream: dream.dream, remembered: dream.remembered, at: now.toISOString() };
  await saveEntry(ctx, who.id, { ...asked, ...notes, dream: kept }, entry);
}

const askDream = (ctx, who, now) => askAndParse(ctx, who,
  buildFollowUpPrompt(DREAM_PROMPT, { name: who.name, now: describeNow(now, ctx.settings.tz) }), parseDreamAnswer);

/** Keep any independently described posture when the Kin denies sleeping. */
function retractSleep(entry) {
  return { ...entry, reading: retractSleepReading(entry.reading) };
}

/**
 * The night is over: the card stops saying the Kin is asleep, as after a denied sleep claim. Only the paths that
 * clear `sleep` use this; a postponed or failed dream question keeps the night and its sleeping card.
 */
function endNight(entry, now) {
  return { ...retractSleep(entry), sleep: null, doubtAt: undefined, quietUntil: quietFromEnd(entry, now) };
}

/**
 * Awake, asleep until a believable time, or asleep without one: then there is no night to follow, and the readings go on.
 * After an old goodnight (isOldGoodnight) the card does not say that the Kin sleeps.
 */
function afterSleepAnswer(entry, answer, { now, tz, old }) {
  // Only sleep words are taken back: what the Kin did beside a mistaken "asleep": true stays on the card.
  const awake = sleepInWords(entry.reading?.doing) ? retractSleep(entry) : entry;
  if (answer.ok && !answer.sleeping) return { ...awake, awakeAt: now.toISOString(), quietUntil: quietAfter('denied', now), sleep: null };
  const plan = answer.ok ? planSleep(answer.wakeAt, now, tz) : null;
  if (!plan) return { ...(old ? awake : entry), quietUntil: quietAfter('unplanned', now), sleep: null };
  const sleep = { wakeAt: plan.wakeAt.toISOString(), until: plan.until.toISOString() };
  return { ...entry, quietUntil: quietAfterPlan(plan, now, tz), sleep };
}

/** The sentence is remembered only when the key and the sleep answer agree, and a key alone shows sleep once confirmed. */
function withKey({ reading }, answer, { asleep, mark, old }) {
  const sleeping = !answer.ok || answer.sleeping;
  return { sleptOn: asleep === undefined || asleep === sleeping ? mark : null,
    reading: asleep && sleeping && !old ? showSleepReading(reading) : reading };
}

/** Asks whether the Kin is asleep and until when; a believable wake-up time starts the night. */
async function askSleep(ctx, { who, entry, now, mark, scene: { asleep } }) {
  const prompt = buildFollowUpPrompt(SLEEP_PROMPT, { name: who.name, now: describeNow(now, ctx.settings.tz) });
  const { tz } = ctx.settings;
  const asked = { now, tz, awakeAt: entry.awakeAt ?? null };
  const { reply, parsed: answer } = await askAndParse(ctx, who, prompt, (text) => parseSleepAnswer(text, asked));
  if (!reply.ok && reply.kind === ERROR.TIME) {
    const note = 'The sleep question waits for the next start of the app.';
    return postpone(ctx, { who, entry: succeeded(entry), now, base: entry, note });
  }
  if (!reply.ok) {
    const note = `The sleep question could not be asked (${reply.error}). It is asked again at the next update.`;
    return fail(ctx, { who, entry, outcome: reply, now, note, base: entry });
  }
  if (!answer || !(answer.ok || answer.asleep)) {
    const error = answer ? answer.error : 'The answer is not valid JSON.';
    const note = `The sleep question did not get a clear answer (${error}) It is asked again at the next update.`;
    return fail(ctx, { who, entry, outcome: { kind: ERROR.ANSWER, error }, now, note, base: entry });
  }
  const old = answer.ok && answer.sleeping && isOldGoodnight(answer.wakeAt, entry.awakeAt, now, tz);
  const answered = afterSleepAnswer(entry, answer, { now, tz, old });
  await saveEntry(ctx, who.id, succeeded({ ...answered, ...withKey(answered, answer, { asleep, mark, old }) }), entry);
  return stepNotice('updated');
}

/**
 * Once a wake is requested, the dream question is due even if the original night ran longer.
 * Keep the sleeping card and wakeAt until completion. retryAt still enforces service backoff.
 * @param {Entry} entry
 * @param {Date} now
 * @returns {Entry}
 */
function requestWake(entry, now) {
  if (!entry.sleep || entry.sleep.until <= now.toISOString()) return entry;
  return { ...entry, sleep: { ...entry.sleep, until: now.toISOString() } };
}

/** The night is over: asks what the Kin dreamt and optionally shares it. @returns {Promise<Step>} */
async function wake(ctx, who, entry) {
  const now = ctx.clock();
  if (entry.lastRunAt && now.toISOString() < entry.lastRunAt) return stepNotice('deferred');
  const updated = { ...requestWake(entry, now), name: who.name, lastRunAt: now.toISOString(), dreamAskedAt: now.toISOString() };
  const { reply, parsed: dream } = await askDream(ctx, who, now);
  if (!reply.ok && givesUpDream(updated, now)) {
    const note = `The dream question kept failing (${reply.error}), so it was skipped. The readings go on.`;
    return fail(ctx, { who, entry: endNight(updated, now), outcome: reply, now, note, base: entry });
  }
  // the night goes on in both cases below
  if (!reply.ok && reply.kind === ERROR.TIME) return postpone(ctx, { who, entry: updated, now, base: entry, note: 'The dream question waits for the next start of the app.' });
  if (!reply.ok) {
    const note = `The dream question could not be asked (${reply.error}). It is asked again at the next update.`;
    return fail(ctx, { who, entry: updated, outcome: reply, now, note, base: entry });
  }
  if (!dream || !dream.ok) {
    ctx.log('the dream answer was not usable'); // a Kin that cannot answer is let go: awake, without a dream
    await saveEntry(ctx, who.id, succeeded(endNight(updated, now)), entry);
    return stepNotice('updated');
  }
  updated.dream = { dream: dream.dream, remembered: dream.remembered, at: now.toISOString() };
  const notes = await tellDream(ctx, { who, entry, dream, now });
  // sleptOn stays: the still chat does not start a new night
  await saveEntry(ctx, who.id, succeeded(endNight({ ...updated, ...notes }, now)), entry);
  return { ...stepNotice('updated'), detail: { kind: 'dream', dream } };
}

// ---------------------------------------------------------------- helpers

/**
 * Asks the Kin within the run's time budget; a fast Kindroid failure (not maintenance) is tried once more if there is
 * time. { ok, text } or { ok: false, kind, error } with kind server | maintenance | input | time (no time left).
 */
/**
 * @param {Ctx} ctx
 * @param {Who} who
 * @param {string} prompt
 * @returns {Promise<AskResult>}
 */
async function ask(ctx, who, prompt) {
  if (prompt.length > KIN_ASK_LIMIT) return { ok: false, kind: ERROR.INPUT, error: 'The question to the Kin is too long.' };
  for (let attempt = 1; ; attempt += 1) {
    const left = ctx.deadline - Date.now() - RESERVE_MS;
    if (left < MIN_ASK_MS) return { ok: false, kind: ERROR.TIME, error: 'Not enough time left in this run.' };
    const started = Date.now();
    try {
      const text = await ctx.kin.ask(prompt, { kin: who.id, timeoutMs: Math.min(ASK_TIMEOUT_MS, left) });
      ctx.log(`kin ask: ${text.length} characters in ${Date.now() - started} ms`);
      return { ok: true, text };
    } catch (e) {
      const error = serviceProblem(e);
      const kind = errorKind(error, ERROR.SERVER);
      ctx.log(`kin ask failed (${kind}, try ${attempt}, ${Date.now() - started} ms)`);
      if (!canRetry(ctx, attempt, kind)) return { ok: false, kind, error };
      await sleepMs(ctx.retryAfterMs);
    }
  }
}

/**
 * Asks, then reads the answer with `parse`. An answer that cannot be read (roleplay, narration, another language) is
 * asked once more in the same run, after a short out-of-character correction, if there is time; a roleplay model
 * often gets it right the second time (real test, Nov 2026). Returns { reply, parsed }: parsed is undefined only when
 * the question could not be asked at all (reply.ok false).
 * @template P
 * @param {Ctx} ctx
 * @param {Who} who
 * @param {string} prompt
 * @param {(text: string) => P} parse
 * @returns {Promise<{ reply: AskResult, parsed?: P }>}
 */
async function askAndParse(ctx, who, prompt, parse) {
  const first = await ask(ctx, who, prompt);
  if (!first.ok) return { reply: first };
  const parsed = parse(first.text);
  if (/** @type {any} */ (parsed).ok) return { reply: first, parsed };
  ctx.log(`answer not usable (${first.text.length} characters): asking once more, with a correction`);
  const again = await ask(ctx, who, buildCorrectionPrompt(prompt));
  if (!again.ok) return { reply: first, parsed }; // no time or Kindroid failed: the first answer's error stands
  return { reply: again, parsed: parse(again.text) };
}

/** One more try: only after the first, never during maintenance, and only if a question still fits after the pause. */
function canRetry(ctx, attempt, kind) {
  const leftAfterPause = ctx.deadline - Date.now() - RESERVE_MS - ctx.retryAfterMs;
  return attempt < 2 && kind !== ERROR.MAINTENANCE && leftAfterPause >= MIN_ASK_MS;
}

/**
 * Records a failure and its retry time. Only service failures count towards the server warning.
 * @param {Ctx} ctx
 * @param {{ who: Who, entry: Entry, outcome: Outcome, now: Date, note?: string|null, base?: Entry|null }} failure
 * @returns {Promise<Step>}
 */
async function fail(ctx, { who, entry, outcome, now, note = null, base }) {
  if (outcome.kind === ERROR.ANSWER && outcome.length !== undefined) ctx.log(`answer not usable (${outcome.length} characters)`);
  const next = failedEntry(entry, { kind: outcome.kind, error: outcome.error, note, now, intervalS: ctx.settings.intervalS });
  await saveEntry(ctx, who.id, next, base);
  if (next.errorKind === ERROR.ANSWER) return stepNotice('badAnswer', false);
  return stepNotice(next.errorKind === ERROR.MAINTENANCE ? 'maintenance' : 'failed', false);
}

/**
 * A short run budget defers the question to the next cron boundary without counting a service failure.
 * @param {Ctx} ctx
 * @param {{ who: Who, entry: Entry, now: Date, note: string, base?: Entry|null }} later
 * @returns {Promise<Step>}
 */
async function postpone(ctx, { who, entry, now, note, base }) {
  await saveEntry(ctx, who.id, postponedEntry(entry, { now, note }), base);
  return stepNotice('deferred');
}
