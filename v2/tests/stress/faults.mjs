// Every call of a run, with everything that can go wrong with it: the real `node main.js` and the official `kin`, over HTTP
// with a platform on this computer. What is right stands in tables written by hand from docs/modules/clock.md,
// connection.md, place.md, outfit.md, communication.md, sleep.md and dream.md. Where they say nothing it is `OPEN`, and only what holds
// for every run is checked.
//
// The calls wait in real time. Only a question that is never answered is made shorter, with CLOCK_WATCHDOG_MS: then the
// watchdog ends the run. One such question is waited for to its real end, 75 seconds.
import { mkdtempSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { FILES } from '../../src/core/saved.js';
import { notesEnv, withModule } from './app-copy.mjs';
import { SCHEDULE, inOneQuarter, officialKin, openHome } from './app-process.mjs';
import { WANTED, checkDelay, checkNextNotes, checkNotes, noteStep, rightNotes, tellBefore } from './faults-notes.mjs';
import { RUNS as SLEEP_RUNS, asleepIn, checkSleep, filesBefore, lateReading, restOf, rightSleep, secondReply, sleepStep } from './faults-sleep.mjs';
import { MINUTE, Model, QUARTER, quarterOf } from './model.mjs';
import { inParallel } from './parallel.mjs';
import { APP, iso, openPart } from './part.mjs';
import { FAULTS, openPlatform } from './platform.mjs';
import { DREAMING, OUTFIT as OUTFIT_TOPIC, PLACE as PLACE_TOPIC, WAKING, topicOf } from './sleep-model.mjs';
import { KINS, PRIVATE, createWorld, loadApp, settingsIn } from './world.mjs';

const part = openPart({ app: APP, calls: ['before', 'question', 'after', 'notes', 'outfit', 'test', ...SLEEP_RUNS], only: 'all' }, { shown: 60 });
const app = await loadApp(part.app);
const home = openHome(officialKin());
const AT_ONCE = 8; // most of a run is waiting
const SHORT_WATCHDOG_MS = 20000; // on a busy computer the second question may go out only after ten
const SLOW_MS = 3000;
const REPLY_TIME = { ms: 1100 }; // a file takes one save a second, and the record is saved before and after the question
const LONGEST_RUN_MS = 110000;
const LONGEST_TEST_MS = MINUTE;
const STARTUP_MS = 15000; // the longest that `node` takes to start, on a busy machine
const SAME_QUARTER = QUARTER - 1; // its last moment
const GAP = 5 * 60 * MINUTE;
const [{ id: KIN }, { id: OTHER }] = KINS;
const KIN_TEST = { trigger: 'action', action: 'test_kin', input: { kinId: KIN } };
const isTest = part.calls === 'test';
const hasNotes = part.calls === 'notes';
const hasSleep = SLEEP_RUNS.includes(part.calls);
const { folder: running, remove: removeCopy } = hasNotes ? await withModule(part.app) : { folder: part.app, remove: () => {} };

// What is right

const OPEN = null;

/** What each problem is called, for the list of Kins and for the question. */
const PROBLEM = {
  400: 'failed', 401: 'denied', 403: 'denied', 404: 'failed', 408: 'failed', 429: 'busy', 500: 'failed', 502: 'updating', 503: 'updating', 504: 'slow',
  reset: 'connection', lost: 'connection', cut: 'connection', never: 'slow', empty: 'failed', half: 'failed', garbage: 'failed', huge: 'failed',
};
/** Minutes from a first failure to the next try. */
const WAIT = { updating: 30, denied: 60 };
const FIRST_WAIT = 15;
const LOCKS = ['denied'];
/** Tried once more in the same run: a lost connection, or a 5xx. */
const TWICE = ['500', '502', '503', '504', 'reset', 'lost', 'cut'];

/**
 * How a run ends. `send`: `ok`, a problem, `untouched` (the record is as before) or `open` (cut off, for the next start to
 * note). `end`: what Kindroid is told: `done`, `failed`, `any` of them, or `none`. `place` and `outfit`: `saved`, `kept`
 * as they were, or `over` (the file was damaged, so it was copied and started over). `noted`: how the question about the
 * outfit went, for outfit.json to note.
 */
const GOOD = { send: 'ok', questions: 1, end: 'done', place: 'saved', outfit: 'saved', noted: 'read' };
const NOTHING = { send: 'untouched', questions: 0, end: 'failed', place: 'kept', outfit: 'kept' };
const failing = (problem, questions) => ({ send: problem, questions, end: 'any', place: 'kept', outfit: 'kept' });

const REFUSED = ['400', '401', '403', '404', '408', '429', '500', '502', '503', '504', 'reset', 'never'];
const ANSWERED = ['cut', 'empty', 'half', 'garbage', 'huge', 'slow']; // a save that worked, whatever its answer looks like
const UNREAD = [...REFUSED.filter((name) => name !== '404'), 'lost', 'cut']; // a file that did not come
const DAMAGED = ['empty', 'half', 'garbage', 'huge']; // a file that came, but is none of the app's

const each = (names, right) => Object.fromEntries(names.map((name) => [name, right]));
const NEVER_READ = { ...each(UNREAD, NOTHING), slow: GOOD };
/** A save that is refused, however often it is tried; `landed`: what follows when only its answer was lost. */
const savedOr = (refused, landed) => ({ ...each(REFUSED, refused), ...each(ANSWERED, GOOD), lost: landed });
const problemOf = (questionsOf) => Object.fromEntries(Object.entries(PROBLEM)
  .map(([name, problem]) => [name, failing(problem, questionsOf(name))]));
const NOT_ENDED = { ...GOOD, end: 'none' };
const CUT_BEFORE = { ...NOTHING, send: 'open', end: 'none' };

const STATE_BEFORE = { ...savedOr(NOTHING, { ...NOTHING, send: 'open' }), closes: CUT_BEFORE };
const KINS_LISTED = { ...problemOf(() => 0), slow: GOOD, closes: CUT_BEFORE };
/** Whether nobody can say how the send went. */
const isOpen = (right) => right === OPEN || right.send === OPEN;

/** By the call that goes wrong and by its fault. The names of the calls are given by `nameOf`. */
const RIGHT = {
  before: {
    // each file of the choices alone, while the others come. One that is not there yet: stopped, every 30 minutes, or no Kin
    buttons: { ...NEVER_READ, 404: { ...NOTHING, end: 'done' }, ...each(DAMAGED, NOTHING), closes: OPEN },
    slider: { ...NEVER_READ, 404: GOOD, ...each(DAMAGED, NOTHING), closes: OPEN },
    'chosen Kin': { ...NEVER_READ, 404: { ...NOTHING, end: 'done' }, ...each(DAMAGED, NOTHING), closes: OPEN },
    state: { ...NEVER_READ, 404: GOOD, ...each(DAMAGED, GOOD), closes: OPEN },
    // the question does not wait for this file: it is read again for the answer when it came too late, or not at all
    place: { ...each(UNREAD, GOOD), slow: GOOD, 404: OPEN, closes: OPEN },
    'place, every time': { ...each(UNREAD, { ...GOOD, place: 'kept' }), ...each(DAMAGED, { ...GOOD, place: 'over' }) },
    // nor does it wait for scene.json, and without notes to tell nothing else changes
    notes: { ...each([...UNREAD, ...DAMAGED, '404', 'slow'], GOOD), closes: OPEN },
    'notes, every time': each(UNREAD, GOOD),
    'state before': STATE_BEFORE,
  },
  question: {
    kins: KINS_LISTED,
    question: {
      ...problemOf((name) => (TWICE.includes(name) ? 2 : 1)), slow: GOOD, never: { ...NOTHING, send: 'open', questions: 1 },
      closes: { ...CUT_BEFORE, questions: 1 }, 'says nothing': failing('empty', 1), 'says much': { ...GOOD, place: OPEN }, 'never, to the end': failing('slow', 1),
    },
    'kins, once': each(TWICE, GOOD),
    'question, once': each(TWICE, { ...GOOD, questions: 2 }),
  },
  after: {
    ...each(['buttons again', 'chosen Kin again'], { ...each([...UNREAD, ...DAMAGED, 'slow'], GOOD), 404: OPEN, closes: { ...CUT_BEFORE, questions: 1 } }),
    'state after': {
      ...savedOr({ ...NOTHING, send: 'open', questions: 1 }, { ...GOOD, end: 'failed', place: OPEN, outfit: OPEN, noted: OPEN }),
      closes: { ...NOT_ENDED, place: 'kept', outfit: 'kept' },
    },
    'state after, once': { 429: GOOD }, // saved twice within a second
    'place saved': { ...savedOr({ ...GOOD, place: 'kept' }, GOOD), closes: { ...NOT_ENDED, outfit: 'kept' } },
  },
  notes: rightNotes({
    GOOD, OPEN, cutOff: { ...NOT_ENDED, outfit: 'kept' }, beside: { 'state before': STATE_BEFORE, kins: KINS_LISTED }, each, REFUSED, ANSWERED, UNREAD, DAMAGED, TWICE,
  }),
  ...rightSleep({ GOOD, OPEN, NOT_ENDED, NOTHING, failing, each, REFUSED, ANSWERED, UNREAD, DAMAGED, TWICE }),
  outfit: {
    outfit: {
      ...each(UNREAD, { ...GOOD, outfit: 'kept' }), ...each(DAMAGED, { ...GOOD, outfit: 'over' }), slow: GOOD, 404: OPEN,
      closes: { ...NOT_ENDED, outfit: 'kept' },
    },
    'outfit question': {
      ...each([...UNREAD.filter((name) => name !== 'never'), '404', ...DAMAGED], { ...GOOD, outfit: OPEN, noted: 'failed' }), slow: GOOD,
      ...each(['says nothing', 'says much'], { ...GOOD, outfit: OPEN, noted: 'unreadable' }),
      never: { ...GOOD, end: 'failed', outfit: 'kept' }, closes: { ...NOT_ENDED, outfit: OPEN, noted: OPEN },
    },
    ...each(['buttons for the outfit', 'chosen Kin for the outfit'], { ...each([...UNREAD, ...DAMAGED, 'slow'], GOOD), 404: OPEN, closes: { ...NOT_ENDED, outfit: 'kept' } }),
    'outfit saved': { ...savedOr({ ...GOOD, outfit: 'kept' }, GOOD), closes: NOT_ENDED },
    end: { ...savedOr(NOT_ENDED, { ...GOOD, end: 'any' }), closes: GOOD },
  },
};

/** The result that the test with the Kin gives to the panel. */
const RIGHT_TEST = {
  kins: { ...PROBLEM, slow: 'ok' },
  question: { ...PROBLEM, slow: 'ok', 'says nothing': 'empty', 'says much': 'ok' },
  end: { ...each(ANSWERED, 'ok'), closes: 'ok' },
};

// The platform of one run

const SAID = { place: `${PRIVATE} garden`, upper: `${PRIVATE} robe` };
const EXTRA = { slow: { ms: SLOW_MS }, 'never, to the end': FAULTS.never };
const REPLIES = { 'says nothing': '', 'says much': 'x'.repeat(2 ** 20) };
const isAbout = (topic) => ({ call, body }) => call === 'ask' && topicOf(body.question) === topic;
const [isOutfit, isPlace] = [OUTFIT_TOPIC, PLACE_TOPIC].map(isAbout);

function replyTo({ question }, t) {
  if (question.includes('"ready"')) return '{"ready":"yes"}';
  if (topicOf(question) === OUTFIT_TOPIC) return JSON.stringify({ same_outfit: 'no', upper: SAID.upper, lower: 'one piece', shoes: 'none', accessories: 'none' });
  if (topicOf(question) in secondReply) return JSON.stringify(secondReply[topicOf(question)](t));
  return JSON.stringify({ same_place: 'no', place: SAID.place, action: 'reading', asleep: hasSleep ? asleepIn(part.calls) : 'no' });
}

/** The step that a call about a file is: before the question, after it, and after the one about the outfit. */
const FILE_STEPS = {
  [`read ${FILES.RUN}`]: ['buttons', 'buttons again', 'buttons for the outfit'],
  [`read ${FILES.INTERVAL}`]: ['slider'],
  [`read ${FILES.CHOSEN_KIN}`]: ['chosen Kin', 'chosen Kin again', 'chosen Kin for the outfit'],
  [`read ${FILES.STATE}`]: ['state'],
  [`write ${FILES.STATE}`]: ['state before', 'state after', 'state after'],
  [`read ${FILES.PLACE}`]: ['place', 'place again', 'place again'],
  [`write ${FILES.PLACE}`]: [undefined, 'place saved', 'place saved'],
  [`read ${FILES.SCENE}`]: ['notes', 'notes again', 'notes again'],
  [`read ${FILES.OUTFIT}`]: ['outfit', 'outfit', 'outfit again'],
  [`write ${FILES.OUTFIT}`]: [undefined, undefined, 'outfit saved'],
};

/** Which step of a run a call is, from the calls before it. */
function nameOf({ call, path, body }, calls) {
  const ofSleep = hasSleep && sleepStep({ call, path, body }, calls);
  if (ofSleep) return ofSleep;
  if (call === 'ask') return isOutfit({ call, body }) ? 'outfit question' : 'question';
  const asked = calls.filter((one) => one.call === 'ask');
  const phase = asked.some(isOutfit) ? 2 : Math.min(1, asked.length);
  const ofNotes = hasNotes && noteStep({ call, path, body }, calls);
  if (ofNotes) return ofNotes;
  return path ? FILE_STEPS[`${call} ${path}`]?.[phase] : call;
}

/** The files before a run: a send is due, an hour after the last one. */
function filesAt(now) {
  const last = iso(quarterOf(now) - 4 * QUARTER);
  const seen = { since: last, checkedAt: last, status: 'confirmed' };
  const byKin = (of) => ({ [KIN]: of, [OTHER]: of });
  const texts = {
    ...new Model({ run: 'running', every: 15, since: now - 24 * 60 * MINUTE }).files(),
    [FILES.STATE]: { v: 1, lastSlot: last, reply: { kinId: KIN, at: last, ms: 5000, text: `${PRIVATE} old` }, log: [{ slot: last, at: last, ms: 5000, result: 'ok', kinId: KIN }] },
    [FILES.PLACE]: { v: 1, places: byKin({ place: `${PRIVATE} kitchen`, action: null, actionAt: null, ...seen }) },
    [FILES.OUTFIT]: { v: 1, outfits: byKin({ upper: `${PRIVATE} shirt`, lower: 'jeans', shoes: 'none', accessories: 'none', ...seen }), lastQuestion: { [OTHER]: 'failed' } },
  };
  if (hasSleep) Object.assign(texts, filesBefore(part.calls, now));
  return Object.fromEntries(Object.entries(texts).map(([name, value]) => [name, typeof value === 'string' ? value : JSON.stringify(value)]));
}

const ASKED = { [PLACE_TOPIC]: 'question', [OUTFIT_TOPIC]: 'outfit question', [WAKING]: 'hour question', [DREAMING]: 'dream question' };

/** Makes one step of the run that begins at `t` go wrong: `where` is its name, with `once` for its first try alone. */
function breakAt(platform, { where, fault, t }) {
  const [step, times] = where.split(', ');
  const steps = times === 'every time' ? [step, `${step} again`] : [step];
  const late = lateReading();
  let hits = 0;
  platform.fault = (call) => {
    const name = nameOf(call, platform.calls);
    late.came(name);
    if (!steps.includes(name)) return ['question', 'hour question', 'dream question'].includes(name) ? REPLY_TIME : null;
    hits += 1;
    return times === 'once' && hits > 1 ? null : EXTRA[fault] ?? late.faults[fault] ?? FAULTS[fault];
  };
  platform.reply = (body) => (step === ASKED[topicOf(body.question)] ? REPLIES[fault] : undefined) ?? replyTo(body, t);
  return () => hits;
}

// The checks

const parsed = (text) => (text === undefined ? null : JSON.parse(text));

function checkRecord(platform, right, before, same) {
  const state = app.readState(platform.files.get(FILES.STATE)); // throws when it is damaged
  const old = app.readState(before[FILES.STATE]);
  const slot = state.lastStartAt && iso(quarterOf(Date.parse(state.lastStartAt)));
  if (right.send === 'untouched') {
    same('record', JSON.stringify([state.lastSlot, state.sending, state.failures, state.log, state.reply]), JSON.stringify([old.lastSlot, null, 0, old.log, old.reply]));
    return;
  }
  same('last send', state.lastSlot, slot);
  same('open send', JSON.stringify(state.sending && [state.sending.slot, state.sending.kinId]), JSON.stringify(right.send === 'open' ? [slot, KIN] : null));
  if (right.send === 'open') return;
  const isFailure = right.send !== 'ok';
  const [last = {}] = state.log;
  same('result in the log, and its Kin', [last.result, last.kinId].join(), [right.send, KIN].join());
  same('failures', state.failures, Number(isFailure));
  same('problem', state.problem, isFailure ? right.send : null);
  same('minutes to the next try', state.retrySlot && (Date.parse(state.retrySlot) - Date.parse(slot)) / MINUTE, isFailure ? WAIT[right.send] ?? FIRST_WAIT : null);
  if (app.isLocked) same('locked', app.isLocked(state), LOCKS.includes(right.send));
}

/** What is saved of the Kin and of the other one, in place.json or outfit.json. */
function checkSaved(platform, { path, damaged, key, field, said }, right, { before, same }) {
  if (right === OPEN) return;
  const text = platform.files.get(path);
  if (right === 'kept') same(path, text, before[path]);
  else same(`${field} in ${path}`, parsed(text)?.[key][KIN]?.[field], said);
  if (right === 'saved') same(`the other Kin in ${path}`, JSON.stringify(parsed(text)?.[key][OTHER]), JSON.stringify(parsed(before[path])[key][OTHER]));
  same(`a copy as ${damaged}`, platform.files.has(damaged), right === 'over');
}
const PLACE = { path: FILES.PLACE, damaged: FILES.PLACE_DAMAGED, key: 'places', field: 'place', said: SAID.place };
const OUTFIT = { path: FILES.OUTFIT, damaged: FILES.OUTFIT_DAMAGED, key: 'outfits', field: 'upper', said: SAID.upper };

/** What outfit.json notes of the question about the outfit. A file that is kept as it was is compared whole. */
function checkNoted(platform, { outfit, noted }, same) {
  if (outfit === 'kept' || noted === OPEN) return;
  const { lastQuestion } = parsed(platform.files.get(FILES.OUTFIT));
  same('how the outfit question went', lastQuestion[KIN], noted);
  same('how the one of the other Kin went', lastQuestion[OTHER], outfit === 'over' ? undefined : 'failed');
}

/** What Kindroid was told of the end, by the calls that it took. */
const outcomes = (platform) => platform.calls
  .filter(({ call, fault }) => call === 'end' && !fault.status && !['reset', 'never'].includes(fault.ends))
  .map(({ body }) => body.outcome);

function checkRight(platform, right, before, same) {
  const questions = platform.calls.filter(isPlace).length;
  same('questions', questions, right.questions);
  const ends = outcomes(platform);
  if (right.end === 'any') same('ends', ends.length > 0, true);
  else same('ends', [...new Set(ends)].join(), right.end === 'none' ? '' : right.end);
  checkRecord(platform, right, before, same);
  checkSaved(platform, PLACE, right.place, { before, same });
  checkSaved(platform, OUTFIT, right.outfit, { before, same });
  checkNoted(platform, right, same);
}

/** The notes after the run, and then after the next start. */
async function checkNotesOf(platform, right, t, same) {
  checkNotes(platform, right.notes, t, same);
  await checkNextNotes(platform, { ...right.notes, t }, createWorld(app, { isWhole: true }), same);
}

/** One run with a folder of its own for its temporary files. `left` are those that it left behind. */
async function runAlone(folder, { env, event }) {
  const tmp = mkdtempSync(join(home.folder, 'run-'));
  const run = await home.run(folder, { env: { ...env, TMPDIR: tmp }, event });
  return { ...run, left: readdirSync(tmp) };
}

/** What holds for every run, whatever went wrong. */
function checkAlways(platform, { said, ms, left, isHanging }, before, wrong) {
  const told = platform.calls.filter(({ call }) => call === 'end').map(({ body }) => body);
  if (said.includes(PRIVATE) || JSON.stringify(told).includes(PRIVATE)) wrong(`private text in a log or in kin end: ${said} ${JSON.stringify(told)}`);
  if (/xxxx|undici|Error/.test(said)) wrong(`a raw error in the log: ${said}`);
  for (const path of [FILES.RUN, FILES.INTERVAL, FILES.CHOSEN_KIN]) if (platform.files.get(path) !== before[path]) wrong(`it changed ${path}`);
  if (platform.strays.length) wrong(`calls that Kindroid does not know: ${platform.strays}`);
  if (ms > (isTest ? LONGEST_TEST_MS : LONGEST_RUN_MS)) wrong(`it took ${ms} ms`);
  if (told.length > 2) wrong(`${told.length} calls of kin end`);
  if (left.length > Number(isHanging)) wrong(`temporary files stay behind: ${left}`);
}

/** The start after a send that was cut off, with everything well again. */
async function checkNext(platform, same) {
  Object.assign(platform, { fault: () => null, reply: replyTo, calls: [] });
  await platform.up();
  const slot = app.readState(platform.files.get(FILES.STATE)).lastSlot;
  await home.run(part.app, { env: platform.envOf('next') });
  const { log, failures, retrySlot, sending } = app.readState(platform.files.get(FILES.STATE));
  same('next start: result, failures, minutes and questions', [log[0].result, failures, (Date.parse(retrySlot) - Date.parse(slot)) / MINUTE, sending,
    platform.calls.filter(({ call }) => call === 'ask').length].join(), ['interrupted', 1, FIRST_WAIT, null, 0].join());
}

/** The questions about the place in one more start, with everything well: in memory, from the files that the run left. */
async function asksOf(world, t) {
  const before = world.asks.length;
  world.t = t;
  await world.start();
  return world.asks.slice(before).filter(({ question }) => topicOf(question) === PLACE_TOPIC).length;
}

/**
 * What the clock promises, whatever went wrong in a run that began at `t`: one send in a quarter hour, the next one at its
 * time, and one single send after a gap.
 */
async function checkClock(platform, right, t, same) {
  const slot = quarterOf(t);
  const asked = platform.calls.some(isPlace);
  const world = createWorld(app, { t, isWhole: true });
  world.files = new Map(platform.files);
  const hasSent = app.readState(world.files.get(FILES.STATE)).lastSlot === iso(slot);
  if (asked && !hasSent) same('the send that went out is in the record', false, true);
  same('questions in a second start in the same quarter hour', await asksOf(world, slot + SAME_QUARTER), Number(!hasSent));
  const [settings, state] = [settingsIn(app, world.files), app.readState(world.files.get(FILES.STATE))];
  const next = right?.sleep?.rests ? restOf(t) : slot + (WAIT[right?.send] ?? FIRST_WAIT) * MINUTE;
  if (!isOpen(right)) same('next send', app.nextSlot(settings, state, new Date(world.t)), iso(next));
  same('questions after a gap', await asksOf(world, slot + GAP), 1);
  same('questions in a second start after the gap', await asksOf(world, slot + GAP + SAME_QUARTER), 0);
}

async function check(platform, right, before, same) {
  if (isTest) { checkTest(platform, right, before, same); return; }
  checkRight(platform, right, before, same);
  if (right.send === 'open') await checkNext(platform, same);
}

const totals = { runs: 0, 'faults that happened': 0, open: 0 };

/** The watchdog ends this run while its question is still open, so the folder of that one call stays behind. */
const isHangingAt = (where, fault) => fault === 'never' && where.endsWith('question');

/** What a run gets beside its platform. */
const envFor = (where, fault) => ({
  ...(isHangingAt(where, fault) && { CLOCK_WATCHDOG_MS: SHORT_WATCHDOG_MS }), ...(hasNotes && notesEnv(WANTED)),
});

/**
 * What must fit into one quarter hour. Mostly it is the start alone. After a send that was cut off the next start is judged
 * too, and a note that failed waits from the quarter hour in which it failed: there it is the whole run and the next start.
 */
const roomFor = (right) => (hasNotes || right?.send === 'open' ? STARTUP_MS + LONGEST_RUN_MS + STARTUP_MS : STARTUP_MS);

async function oneRun(where, fault, right) {
  const name = `${where}, ${fault}`;
  const said = new Set();
  const wrong = (what) => said.add(what);
  const same = (what, is, should) => { if (String(is) !== String(should)) wrong(`${what}: ${is}, right is ${should}`.slice(0, 300)); };
  await inOneQuarter(roomFor(right));
  const before = filesAt(Date.now());
  const platform = await openPlatform({ files: before, kins: KINS });
  if (hasNotes) tellBefore(platform, where);
  const startedAt = Date.now();
  const hits = breakAt(platform, { where, fault, t: startedAt });
  try {
    const [runName, event] = isTest ? ['test', KIN_TEST] : ['send', SCHEDULE];
    const run = await runAlone(running, { env: { ...platform.envOf(runName), ...envFor(where, fault) }, event });
    totals.runs += 1;
    checkAlways(platform, { ...run, ms: Date.now() - startedAt, isHanging: isHangingAt(where, fault) }, before, wrong);
    if (hits() > 0) totals['faults that happened'] += 1;
    else wrong('this step never came');
    if (!isTest) await checkClock(platform, right, startedAt, same);
    if (hasNotes) {
      await checkNotesOf(platform, right, startedAt, same);
      checkDelay(platform, where, wrong);
    }
    if (right?.sleep) checkSleep(platform, right.sleep, { t: startedAt, before, said: run.said, same });
    if (isOpen(right)) totals.open += 1;
    else await check(platform, right, before, same);
  } catch (error) {
    wrong(`it threw ${error.stack}`);
  }
  platform.close();
  if (said.size) part.note(null, `${name}: ${[...said].join('; ')}`);
}

/** A test leaves no trace, and gives the panel its result. */
function checkTest(platform, right, before, same) {
  same('files', JSON.stringify([...platform.files]), JSON.stringify(Object.entries(before)));
  same('calls about files', platform.calls.filter(({ call }) => ['read', 'write'].includes(call)).length, 0);
  const { summary } = platform.calls.findLast(({ call }) => call === 'end').body;
  same('result', JSON.parse(summary).result, right);
}

const table = isTest ? RIGHT_TEST : RIGHT[part.calls];
const runs = Object.entries(table).flatMap(([where, faults]) => Object.entries(faults).map(([fault, right]) => [where, fault, right]))
  .filter(([where, fault]) => part.only === 'all' || part.only === `${where}, ${fault}`);
if (!app.isLocked && part.calls === 'question') part.note(null, 'the app has no isLocked() in src/core/clock/');
await inParallel(runs, (run) => oneRun(...run), AT_ONCE);
home.remove();
removeCopy();
const { open, ...checked } = totals;
part.finish(checked, { 'of them open in the documents': open });
