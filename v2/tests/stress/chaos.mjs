// Everything goes wrong at once: calls fail or are cut off, files are damaged, clocks jump, buttons are pressed on phones
// that are wrong. Only what must always hold is checked. Then all is well again: the sends must come back in time, and the
// safety lock must let go. With `--sleep` the Kins sleep, say when they wake up and what they dreamed.
import { START_DELAY_MS } from '../../src/core/kindroid.js';
import { FILES } from '../../src/core/saved.js';
import { CALL_MAX_MS, WATCHDOG_MS } from '../../run/limits.js';
import { DREAMT, DREAM_QUESTIONS_MAX, NO_DREAM, UNKNOWN } from './dream-model.mjs';
import {
  BLOCKED_MAX, EVERY, LOCKED_WAIT, MINUTE, QUARTER, REST_BLOCKED_MAX, countedAt, isLockedAt, isLockedIn, isRestingAt, quarterOf, withCutOff,
} from './model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { TEXT_MAX } from './reading.mjs';
import {
  DREAMING, PLACE, QUESTIONS_MAX, REST_MAX, SLEEP_FILE, WAKING, YES, isSleeping, recordOf as sleepOf, sleepsIn, topicOf,
} from './sleep-model.mjs';
import { KINS, PRIVATE, createWorld, failure, isUsable, loadApp, settingsIn } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 250, sleep: false });
const app = await loadApp(part.app);
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const FIRST = Date.parse('2026-05-01T00:00:00Z');
const DAY_QUARTERS = DAY / QUARTER;
const BAD_QUARTERS = 4 * DAY_QUARTERS;
const GOOD_QUARTERS = part.sleep ? 100 : 40; // longer than the longest wait
const OUTAGE_MAX = 24; // quarter hours
const CHOSEN_SHARE = part.sleep ? 0.05 : 0.3; // a rest is over at most choices
const LATEST_START = 2; // minutes after its quarter hour
/** Minutes from the end of all trouble, or the first quarter hour after a choice, to the next try. More when the clock was wrong. */
const BACK_MAX = LOCKED_WAIT + LATEST_START;
const BACK_AFTER_WRONG_CLOCK_MAX = BLOCKED_MAX + LATEST_START;
const BACK_AFTER_REST_MAX = REST_BLOCKED_MAX + LATEST_START;

const DAMAGED = ['', '{', 'null', '[]', '0', '"x"', '{}', '{"v":1}', '{"v":2}', '\u0000\u0001', '{"v":1,"run":"running"}', '{"v":1,"log":[{}]}',
  '{"v":1,"failures":-1}', '{"v":1,"failures":1e999}', '{"v":1,"lastSlot":"x"}', '{"v":1,"lastSlot":"2026-13-45T99:00:00.000Z"}', '{"v":1,"sending":{"slot":1}}',
  '{"v":1,"since":"+275760-09-13T00:00:00.000Z"}', '{"v":1,"changedAt":"+275760-09-13T00:00:00.000Z"}', '{"v":1,"retrySlot":"+275760-09-13T00:00:00.000Z"}',
  '{"__proto__":{"v":1}}', '['.repeat(5000)];
const FAILURES = [{ offline: true }, { timedOut: true }, {}, ...[401, 403, 404, 500, 502, 503, 504].map((status) => ({ status })),
  ...[0, 1100, 5000].map((retryAfterMs) => ({ status: 429, retryAfterMs }))].map(failure);
const REPLIES = ['', `${PRIVATE} ok`, `{"same_place":"yes","place":"${PRIVATE}","action":"x"}`, 'x'.repeat(1900), '\u0000\ud800', '```json\n{}\n```'];
/** What a Kin that sleeps may say: most times yes, and an hour that helps. */
const SLEEPY = ['yes', 'yes', 'yes', 'yes', 'no', 'unknown'].map((asleep) => JSON.stringify({ place: `${PRIVATE} bed`, action: 'unknown', asleep }));
const HOURS = ['07:30', '14:20', '22:00', '03:05', '7:30 PM', 'unknown'].map((hour) => JSON.stringify({ wake_at: hour }));
const DREAMS = [['yes', `${PRIVATE} was flying at 03:05`], ['yes', PRIVATE.repeat(TEXT_MAX)], ['yes', 'none'], ['no', 'none'], ['unknown', '[...]'], [undefined, `${PRIVATE} fell`]]
  .map(([dreamed, dream]) => JSON.stringify({ dreamed, dream }));
const ZONES = ['America/Sao_Paulo', undefined, '', 'Nowhere/X', 'Asia/Kathmandu', 'UTC'];
const JUMPS = [0, 0, HOUR, -HOUR, 20 * MINUTE, 3 * DAY, -3 * DAY, 400 * DAY];
const BEDTIME = 9; // quarter hours in which it says yes twice, whatever the slider
const CUTS = ['before', 'after'];
const CHOICES = [FILES.RUN, FILES.INTERVAL, FILES.CHOSEN_KIN];
const LOG_LENGTH = 24;
const NEW_ENTRIES_MAX = 3; // of one start: a send that was cut off, the missed ones, and its own send
const OTHERS = [FILES.SCENE, FILES.PLACE, FILES.OUTFIT, ...(part.sleep ? [SLEEP_FILE] : [])];

const totals = { starts: 0, questions: 0, 'starts while locked': 0, 'tries of the lock': 0, 'choices during a question': 0, 'older run.json saved late': 0, 'cut off': 0 };
if (part.sleep) Object.assign(totals, { 'rests begun': 0, 'starts in a rest': 0, 'questions about the hour': 0, 'questions about the dream': 0, 'dreams saved': 0, 'returns from a rest': 0 });
let longestMs = 0;
let slowestReturn = 0;
let current = part.seed;
process.on('unhandledRejection', (error) => part.note(current, `an unhandled rejection: ${error?.stack}`));

/** What a phone may save at `t`: each kind of choice, by its file. */
const CHOSEN = {
  [FILES.RUN]: (random, t) => ({
    v: 1, run: random.pick(['running', 'running', 'running', 'paused', 'stopped']), since: iso(t), changedAt: random.is(0.5) ? iso(t) : null,
  }),
  [FILES.INTERVAL]: (random, t) => ({ v: 1, intervalMin: random.pick(EVERY), changedAt: iso(t) }),
  [FILES.CHOSEN_KIN]: (random, t) => ({ v: 1, kinId: random.pick(KINS).id, since: iso(t) }),
};

function replyTo(question, random) {
  if (!part.sleep || random.is(0.1)) return random.pick(REPLIES);
  return random.pick({ [PLACE]: SLEEPY, [WAKING]: HOURS, [DREAMING]: DREAMS }[topicOf(question)] ?? REPLIES);
}

/**
 * Calls and questions that fail in a `share` of the cases, and now and then never come back. In an outage every question
 * fails in the same way.
 */
function makeTrouble(world, random, share) {
  world.plan = (call) => {
    if (call === 'kins' && world.outage) return { fails: world.outage };
    if (random.is(share)) return { fails: random.pick(FAILURES), lands: random.is(0.5), ms: random.below(CALL_MAX_MS) };
    return random.is(0.02) ? { kill: random.pick(CUTS) } : { ms: random.below(900) };
  };
  world.onAsk = (n, question) => {
    if (world.outage) return { fails: world.outage };
    if (random.is(share)) return { fails: random.pick(FAILURES), ms: random.below(20000) };
    if (random.is(0.03)) return { kill: random.pick(CUTS) };
    return { text: replyTo(question, random), ms: random.is(0.05) ? DAY : random.below(70000) };
  };
}

/** Saves a choice. `world.runs` holds every run.json that was saved so. */
function choose(world, random, path, t) {
  const text = JSON.stringify(CHOSEN[path](random, t));
  if (path === FILES.RUN) world.runs.push(text);
  world.save({ [path]: text });
}
const PHONE_WRONG_MAX = 30; // minutes
/** The time on a phone that is right, or up to half an hour wrong. */
const phoneAt = (random, now) => now + random.pick([0, 0, 0, -1, 1]) * MINUTE * random.below(PHONE_WRONG_MAX);

const choicesOf = (world) => new Map(CHOICES.map((path) => [path, world.files.get(path) ?? null]));

/** An older run.json takes the place of the last one: a phone that slept sent its save late. */
function saveLate(world, random) {
  world.save({ [FILES.RUN]: random.pick(world.runs) });
  totals['older run.json saved late'] += 1;
}

/** What the person or a sleeping phone does while a question is out. `world.skew`: how wrong the clock of the app is. */
function makeChoicesDuring(world, random) {
  world.during = () => {
    if (!random.is(0.06)) return;
    if (random.is(0.3)) saveLate(world, random);
    else choose(world, random, random.pick([FILES.RUN, ...CHOICES]), phoneAt(random, world.t - world.skew));
    world.chosen = choicesOf(world);
    totals['choices during a question'] += 1;
  };
}

/** What becomes of the choices before a start: one or all of them are made again, damaged or lost. */
function disturbChoices(world, random, now) {
  const chosen = random.is(0.2) ? CHOICES : [random.pick(CHOICES)];
  if (random.is(CHOSEN_SHARE)) for (const path of chosen) choose(world, random, path, phoneAt(random, now));
  if (random.is(0.03)) world.save({ [random.pick(CHOICES)]: random.pick(DAMAGED) });
  if (random.is(0.01)) world.files.delete(random.pick(CHOICES));
  if (random.is(0.03)) saveLate(world, random);
}

/** What changes before a start. Returns the choices as they are now. */
function disturb(world, random, now) {
  disturbChoices(world, random, now);
  if (random.is(0.03)) world.files.set(FILES.STATE, random.pick(DAMAGED));
  if (random.is(0.01)) world.files.delete(FILES.STATE);
  if (random.is(0.03)) world.files.set(random.pick(OTHERS), random.pick(DAMAGED));
  if (random.is(0.01)) Object.assign(world, { outage: random.pick(FAILURES), outageLeft: 1 + random.below(OUTAGE_MAX) });
  else if (world.outage) world.outageLeft -= 1;
  if (world.outageLeft === 0) world.outage = null;
  world.tz = random.pick(ZONES);
  world.kins = random.is(0.05) ? [] : [KINS[0], { id: KINS[1].id }];
  world.chosen = choicesOf(world);
  return world.chosen;
}

/** The settings that three files make, or null when one of them is damaged. */
function opened(choices) {
  try { return settingsIn(app, choices); } catch { return null; }
}

/** The record as a start finds it. One that is damaged tells nothing. */
function recordOf(world) {
  try { return withCutOff(app.readState(world.files.get(FILES.STATE) ?? null)); } catch { return app.readState(null); }
}
const clockAsks = (asks) => asks.filter(({ question }) => topicOf(question) === PLACE);

/** Whom it asked, and how often. */
function checkAsks(asks, chosen, wrong) {
  if (asks.length && chosen?.run !== 'running') wrong('asked although it was not running');
  if (asks.some(({ kinId }) => kinId !== chosen?.kinId)) wrong('asked another Kin');
  if (clockAsks(asks).length > 2) wrong(`${clockAsks(asks).length} questions in one start`);
  if (asks.length - clockAsks(asks).length > 1) wrong('more than one question after the send');
}

/** A start while the lock holds: one try at the most, an hour after the last one. */
function checkLocked(world, { record, asks, t }, wrong) {
  if (world.tries > 1 || clockAsks(asks).length > 1) wrong(`${world.tries} tries and ${clockAsks(asks).length} questions in one start while locked`);
  const minutes = (quarterOf(t) - Date.parse(record.lastSlot)) / MINUTE;
  if (world.tries > 0 && minutes > 0 && minutes < LOCKED_WAIT) wrong(`tried ${minutes} minutes after the last time while locked`);
}

/** The record that a start leaves: locked for a reason only, and then for an hour. */
function checkRecord(world, wrong) {
  const state = recordOf(world);
  const isLocked = isLockedIn(state);
  if (app.isLocked && app.isLocked(state) !== isLocked) wrong(`locked is ${app.isLocked(state)}, with ${JSON.stringify(state)}`);
  if (!isLocked || state.sending) return;
  const minutes = (Date.parse(state.retrySlot) - Date.parse(state.lastSlot)) / MINUTE;
  if (minutes !== LOCKED_WAIT) wrong(`locked, and the next try is after ${minutes} minutes`);
}

/** Every send of the record is still in it after the start, below the new ones, but for those that the log has no room for. */
function checkNothingLost(world, { record }, wrong) {
  const sentIn = ({ log }) => log.map(({ slot, result, kinId }) => `${slot} ${result} ${kinId}`);
  const [before, after] = [record, recordOf(world)].map(sentIn);
  const isKept = (added) => before.slice(0, LOG_LENGTH - added).join() === after.slice(added).join();
  if (!Array.from({ length: NEW_ENTRIES_MAX + 1 }, (_, added) => added).some(isKept)) wrong(`sends are lost from the record: ${before.slice(0, 4)} became ${after.slice(0, 4)}`);
}

/** Why a rest until `until` is not right, or undefined. `kin`: what was saved of the sleep before the start in this quarter hour. */
function wrongRest(until, { kin, slot, reply, tz }) {
  if (!reply.includes(`"asleep":"${YES}"`)) return 'the Kin did not say that it sleeps';
  if (!isSleeping(kin, slot)) return 'it was not saved as asleep before';
  if (until % QUARTER || until < kin.wakeAt || until - kin.wakeAt >= QUARTER) return `the Kin wakes up at ${kin.wakeAt && iso(kin.wakeAt)}`;
  if (until - slot > REST_MAX) return 'that is too long';
  return tz ? undefined : 'the time zone is not known';
}

/** Whether what is saved of a dream can be: nothing yet, or what the Kin said, with a text when it told one and only then. */
function isDream(dream) {
  if (dream === null) return true;
  const hasText = typeof dream.text === 'string' && dream.text !== '' && [...dream.text].length <= TEXT_MAX;
  return dream.said === DREAMT ? hasText : [NO_DREAM, UNKNOWN].includes(dream.said) && dream.text === null;
}

/** Whether what is saved of an earlier dream can be: none, or a text with the end of its sleep. */
const isEarlierDream = (dream) => dream === null || (isDream({ ...dream, said: DREAMT }) && !Number.isNaN(Date.parse(dream.until)));

/** What sleep.json and the log may never hold. */
function checkWritten({ writes, lines }, wrong) {
  for (const { text } of writes.filter(({ path }) => path === SLEEP_FILE)) {
    const kins = Object.values(sleepsIn(text) ?? { damaged: { dream: null, earlierDream: null } });
    const isCount = ({ wakeQuestions, dreamQuestions }) => (
      wakeQuestions >= 0 && wakeQuestions <= QUESTIONS_MAX && dreamQuestions >= 0 && dreamQuestions <= DREAM_QUESTIONS_MAX);
    const isInOrder = ({ since, until }) => until === null || until >= since;
    if (!kins.every((kin) => isCount(kin) && isInOrder(kin) && isDream(kin.dream) && isEarlierDream(kin.earlierDream))) wrong(`${SLEEP_FILE} is saved as ${text}`);
  }
  if (/\d:\d\d/.test(lines.join())) wrong(`an hour in a log: ${lines.join()}`);
}

/** The rest before and after a start. `sleep`: what sleep.json held before it, by Kin, or null when it was damaged. */
function checkRest(world, { record, asks, sleep, t, chosen }, wrong) {
  const { restUntil } = recordOf(world);
  if (isRestingAt(t, record, chosen)) {
    totals['starts in a rest'] += 1;
    if (asks.length) wrong(`${asks.length} questions in a rest until ${record.restUntil}`);
  }
  if (!restUntil || restUntil === record.restUntil) return;
  const { kinId, text: reply = '' } = clockAsks(asks).at(-1) ?? {};
  const kin = sleepOf(sleep?.[kinId] ?? null);
  const what = wrongRest(Date.parse(restUntil), { kin, slot: quarterOf(t), reply, tz: isUsable(world.tz) ? world.tz : record.tz });
  totals['rests begun'] += 1;
  if (what) wrong(`it rests until ${restUntil}, but ${what}`);
}

/** The questions about the sleep, and the dreams that are new in sleep.json. `sleep`: what it held before the start. */
function countSleep({ files }, { asks, sleep }) {
  const timesAsked = (topic) => asks.filter(({ question }) => topicOf(question) === topic).length;
  totals['questions about the hour'] += timesAsked(WAKING);
  totals['questions about the dream'] += timesAsked(DREAMING);
  const dreamsIn = (kins) => Object.values(kins ?? {}).filter(({ dream }) => dream).length;
  totals['dreams saved'] += Math.max(0, dreamsIn(sleepsIn(files.get(SLEEP_FILE) ?? null)) - dreamsIn(sleep));
}

/** What holds after every start, whatever went wrong. */
function checkStart(world, { choices, record, asks, end, sleep, t }, wrong) {
  const chosen = opened(choices);
  checkAsks(asks, chosen, wrong);
  if (isLockedAt(t, record, chosen)) {
    checkLocked(world, { record, asks, t }, wrong);
    totals['starts while locked'] += 1;
    totals['tries of the lock'] += Math.min(1, world.tries);
  }
  if (part.sleep) {
    countSleep(world, { asks, sleep });
    checkRest(world, { record, asks, sleep, t, chosen }, wrong);
    checkWritten(world, wrong);
  }
  checkRecord(world, wrong);
  checkNothingLost(world, { record }, wrong);
  for (const [path, text] of choicesOf(world)) if (text !== world.chosen.get(path)) wrong(`the run changed ${path}`);
  if (world.t - t > WATCHDOG_MS) wrong(`a run of ${world.t - t} ms`);
  if (end && (typeof end.ok !== 'boolean' || end.message.includes(PRIVATE))) wrong(`ended with ${JSON.stringify(end)}`);
  for (const { path, text } of world.writes.splice(0)) {
    if (path === FILES.STATE && JSON.stringify(app.readState(text).log).includes(PRIVATE)) wrong('the reply is in the log'); // throws when damaged
  }
}

async function liveBadly(world, random, wrong) {
  let now = world.t; // the right time; the clock that the app sees is `world.skew` off
  for (let n = 0; n < BAD_QUARTERS; n += 1) {
    now += QUARTER;
    const choices = disturb(world, random, now);
    if (random.is(0.02)) world.skew = random.pick(JUMPS);
    if (random.is(0.05)) continue; // Kindroid does not start the app
    const t = now + world.skew + random.below(START_DELAY_MS + 1);
    world.t = t;
    const before = world.asks.length;
    const record = recordOf(world);
    const sleep = sleepsIn(world.files.get(SLEEP_FILE) ?? null);
    const end = await world.start();
    const asks = world.asks.slice(before);
    checkStart(world, { choices, record, asks, end, sleep, t }, (what) => wrong(`${iso(t)} ${what}`));
    longestMs = Math.max(longestMs, world.t - t);
    totals.starts += 1;
    totals['cut off'] += end === null;
    totals.questions += asks.length;
  }
  return now + QUARTER;
}

/** The Kin goes to bed, by a clock that may be wrong, and nothing fails: so the good time begins in a rest. Returns when. */
async function goToBed(world, random, from) {
  Object.assign(world, { kins: KINS, tz: 'UTC', plan: () => ({}), during: () => {}, skew: random.pick(JUMPS) });
  world.onAsk = (n, question) => ({ text: { [PLACE]: SLEEPY, [WAKING]: HOURS }[topicOf(question)]?.[0] });
  for (const path of CHOICES) choose(world, random, path, from + world.skew);
  world.save({ [FILES.RUN]: JSON.stringify({ v: 1, run: 'running', since: iso(from + world.skew), changedAt: null }) });
  for (let n = 1; n <= BEDTIME; n += 1) {
    world.t = from + n * QUARTER + world.skew;
    await world.start();
  }
  return from + (BEDTIME + 1) * QUARTER;
}

/** How long the first send after `from` may take, in minutes. A saved time that is wrong, or a rest, may cost its wait. */
function longestWait(chosen, { lastSlot, restUntil }, from) {
  if (restUntil && Date.parse(restUntil) > from) return BACK_AFTER_REST_MAX;
  const isAhead = [...chosen.since, ...chosen.changedAt, lastSlot].some((time) => time !== null && Date.parse(time) > from);
  return isAhead ? BACK_AFTER_WRONG_CLOCK_MAX : BACK_MAX;
}

/** Which sends keep the rhythm: a phone that was ahead saved a choice for a time to come, and then the count begins once more. */
function steadyOf(slots, { since, changedAt }, from) {
  const believable = [...since, ...changedAt].filter((time) => time !== null && Date.parse(time) <= from + PHONE_WRONG_MAX * MINUTE);
  return slots.filter((slot) => believable.every((time) => slot > Date.parse(time)));
}

/** Nothing fails and the clock is right again. A wrong saved time may cost its wait, and then the rhythm holds. */
async function liveWell(world, random, from, wrong) {
  const every = random.pick(EVERY);
  for (const path of CHOICES) if (DAMAGED.includes(world.files.get(path))) choose(world, random, path, from);
  const last = opened(world.files);
  const longest = longestWait(last, recordOf(world), from);
  const chosen = { [FILES.RUN]: { run: 'running' }, [FILES.INTERVAL]: { intervalMin: every }, [FILES.CHOSEN_KIN]: { kinId: KINS[0].id } };
  for (const [path, fields] of Object.entries(chosen)) world.save({ [path]: JSON.stringify({ v: 1, ...JSON.parse(world.files.get(path) ?? '{}'), ...fields }) });
  Object.assign(world, { kins: KINS, tz: 'UTC', plan: () => ({}), onAsk: () => ({}), during: () => {} });
  const before = world.asks.length;
  for (let n = 0; n < GOOD_QUARTERS; n += 1) {
    world.t = from + n * QUARTER + random.below(START_DELAY_MS + 1);
    await world.start();
  }
  const starts = clockAsks(world.asks.slice(before)).map(({ startedAt }) => startedAt);
  const slots = starts.map(quarterOf);
  const possible = Math.max(from, quarterOf(countedAt(from, [...last.since, ...last.changedAt]) ?? 0) + QUARTER);
  const waited = starts.length ? Math.floor((starts[0] - possible) / MINUTE) : Infinity;
  if (part.sleep) totals['returns from a rest'] += waited > BACK_AFTER_WRONG_CLOCK_MAX;
  slowestReturn = Math.max(slowestReturn, waited);
  if (waited > longest) wrong(`the first send came after ${waited} minutes, with ${JSON.stringify(last)}`);
  if (isLockedIn(recordOf(world))) wrong('it is still locked although all is well');
  const steady = steadyOf(slots, last, from);
  const gaps = steady.slice(1).map((slot, i) => (slot - steady[i]) / MINUTE);
  if (gaps.some((gap) => gap !== every)) wrong(`every ${every} minutes, but the gaps are ${gaps}`);
}

async function live(seed) {
  const random = chance(seed);
  const wrong = (what) => part.note(seed, what);
  const world = createWorld(app, { t: FIRST + random.below(200 * DAY_QUARTERS) * QUARTER, isWhole: part.sleep || random.is(0.3) });
  Object.assign(world, { skew: 0, runs: [] });
  for (const path of CHOICES) choose(world, random, path, world.t);
  makeTrouble(world, random, random.next() * 0.3);
  makeChoicesDuring(world, random);
  let end = await liveBadly(world, random, wrong);
  if (part.sleep && random.is(0.5)) end = await goToBed(world, random, end);
  await liveWell(world, random, end, wrong);
  if (world.lines.join().includes(PRIVATE)) wrong('private text in the log lines');
}

if (!app.isLocked) part.note(part.seed, 'the app has no isLocked() in src/core/clock/');
for (current = part.seed; current < part.seed + part.worlds; current += 1) {
  const seed = current;
  await live(seed).catch((error) => part.note(seed, `it threw ${error.stack}`));
}
const { 'cut off': cutOff, ...checked } = totals;
part.finish({ worlds: part.worlds, ...checked, days: Math.floor((part.worlds * (BAD_QUARTERS + GOOD_QUARTERS)) / DAY_QUARTERS) }, {
  'cut off': cutOff, 'ms in the longest run': longestMs, 'minutes until the sends came back': slowestReturn,
});
