// The real `node main.js`, killed at any moment, and then started again. A send: the record is whole, and the send that was
// cut off is noted. A try of the safety lock: the lock still holds, for another hour. A test with the Kin: no file knows
// of it. A yes to whether it sleeps, the first and the second, and a no, also with the question for a dream behind it: sleep.json
// is whole, the rest is only there with what makes it right, and a dream only after its question. A note that is told or taken
// back, also right before the question of a send: what the Kin knows is written down, and after the next start it knows what it
// should. The yes that begins a nap: the dream of before is told again after it (kill-nap.mjs). Another place and another outfit:
// place.json and outfit.json are whole, and hold the old or the new (kill-clothes.mjs). Nothing private is ever said.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FILES } from '../../src/core/saved.js';
import { notesEnv, withModule } from './app-copy.mjs';
import { SCHEDULE, inOneQuarter, openHome } from './app-process.mjs';
import { DREAMT, dreamOf, isSameDream } from './dream-model.mjs';
import { Drawers } from './drawers.mjs';
import { CLOTHES_KIND } from './kill-clothes.mjs';
import { NAP_MOMENTS, Nap, napKinds } from './kill-nap.mjs';
import { LOCKED_WAIT, MINUTE, Model, QUARTER, quarterOf } from './model.mjs';
import { DREAM, HOUR, SLEEP, wrongBelief } from './notes-model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { DREAMING, NO, REST_MAX, SLEEP_FILE, YES, isSleeping, recordOf, sleepFile, sleepsIn, topicOf } from './sleep-model.mjs';
import { KINS, PRIVATE, loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 168 }); // pairs of processes: with fewer it can miss the moment on a busy machine
const app = await loadApp(part.app);
const { RESULT, readState } = app;
const AT_ONCE = 3;
const LONGEST_MS = 5000; // a whole run with the stand-in for `kin` takes less
const LONGEST_PAIR_MS = MINUTE; // both runs of a pair, on a busy machine
const CALL_MS = 80; // about what one of its calls takes
const CHILDREN_END_MS = 1500; // a `kin` that was running still ends by itself, late on a busy computer
const FAKE_KIN = fileURLToPath(new URL('../helpers/fake-kin.mjs', import.meta.url));
const CHOICES = new Model({ run: 'running', every: 15, since: Date.parse('2026-01-01T00:00:00Z') }).files();
const [{ id: KIN }] = KINS;
const KIN_TEST = { trigger: 'action', action: 'test_kin', input: { kinId: KIN } };
const withNotes = await withModule(part.app);
const ASLEEP = { text: `${PRIVATE} asleep`, hours: 8 };
const LAST_NIGHT = { key: SLEEP, text: ASLEEP.text, hours: ASLEEP.hours, t: Date.now() - HOUR }; // told before the runs

const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** The record of an app that is locked and whose next try is due. */
function lockedRecord() {
  const model = new Model();
  const first = quarterOf(Date.now()) - 9 * QUARTER;
  const slots = [first, first + QUARTER, first + 3 * QUARTER];
  slots.forEach((slot) => model.failed(slot, 'other'));
  const log = slots.map((slot) => ({ slot: iso(slot), at: iso(slot), ms: 3000, result: 'connection', kinId: KIN })).reverse();
  return JSON.stringify({ v: 1, lastSlot: iso(slots.at(-1)), failures: model.failures, retrySlot: iso(model.retry), problem: 'connection', log });
}

/** The record of an app that has just sent, so that a start has only its notes to do. */
const sentRecord = () => {
  const slot = iso(quarterOf(Date.now()));
  return JSON.stringify({ v: 1, lastSlot: slot, log: [{ slot, at: slot, ms: 3000, result: 'ok', kinId: KIN }] });
};

/** The Kin by what the runs told it: a call has reached it when the stand-in for `kin` began. */
function drawersAfter(calls, { before = [], t }) {
  const drawers = new Drawers();
  drawers.attach([KIN]);
  for (const { t: at, ...note } of before) drawers.receive({ kinId: KIN, ...note }, at);
  for (const [call, , kinId, , key, , hours, text] of calls) {
    if (call === 'tell') drawers.receive({ kinId, key, text, hours: Number(hours) }, t);
  }
  return drawers;
}

const writtenNote = ({ key, text, hours, t }) => [key, { text, until: iso(t + hours * HOUR), sure: true }];

/** A record of the sleep from an hour ago, when the Kin gave an hour that is still to come. */
function asleepBefore() {
  const since = quarterOf(Date.now()) - HOUR;
  const times = { checkedAt: since, since, until: null, wakeAt: quarterOf(Date.now()) + 2 * HOUR };
  return { isAsleep: true, status: 'confirmed', ...times, wakeQuestions: 1, isOutfitAsked: false, dream: null, dreamQuestions: 0, earlierDream: null };
}
/** The same after a night, so that a no brings the question for its dream. */
const asleepAllNight = () => ({ ...asleepBefore(), since: quarterOf(Date.now()) - 8 * HOUR, wakeAt: null });
const DREAM_TOLD = `${PRIVATE} was flying`;
/** What the Kin says to every question of a run: its hour is a few hours after now, whatever the zone. */
const sleepAnswer = (asleep) => () => JSON.stringify({
  place: `${PRIVATE} bed`, action: 'unknown', asleep, wake_at: iso(Date.now() + 5 * HOUR).slice(11, 16), upper: 'robe', lower: 'none', shoes: 'none', accessories: 'none',
  dreamed: 'yes', dream: DREAM_TOLD,
});

/**
 * A send in which the Kin says whether it sleeps. `before`: how it was saved as asleep, if it was. `mayRest`: whether it was, and says so
 * again. `isDream`: whether its dream is asked.
 */
const sleepKind = ({ asleep, before, isDream = false }) => ({
  calls: 16,
  isSleep: true,
  answer: sleepAnswer(asleep),
  isDream,
  sleep: before,
  mayRest: Boolean(before) && asleep === YES,
  says: asleep === YES,
});

/** A start with notes to tell or to take back, killed before, in and after those calls. Without a `record` it sends too. */
const noteKind = ({ wanted, before, record }) => ({
  calls: 11,
  isNote: true,
  record,
  before,
  wanted,
  app: withNotes.folder,
  scene: before.length ? { [KIN]: Object.fromEntries(before.map(writtenNote)) } : {},
});

/**
 * What is killed: up to which of its calls of `kin`, with which record it begins, what starts it, and what must hold after
 * the next normal start when it was cut off.
 */
const KINDS = {
  send: { calls: 11 },
  'try of the lock': {
    calls: 11,
    record: lockedRecord,
    check: ({ after, questions, wrong }) => {
      if (!app.isLocked) wrong('the app has no isLocked() in src/core/clock/');
      else if (!app.isLocked(after)) wrong('a try that was cut off ended the lock');
      const minutes = (Date.parse(after.retrySlot) - Date.parse(after.lastSlot)) / MINUTE;
      if (minutes !== LOCKED_WAIT || after.failures !== 4) wrong(`the next try is after ${minutes} minutes, with ${after.failures} failures`);
      if (questions > 1) wrong(`${questions} questions in an hour of the lock`);
    },
  },
  'test with the Kin': { calls: 3, record: lockedRecord, event: KIN_TEST, isTest: true },
  'first yes': sleepKind({ asleep: YES }),
  'second yes': sleepKind({ asleep: YES, before: asleepBefore }),
  'no after a sleep': sleepKind({ asleep: NO, before: asleepBefore }),
  'question for a dream': sleepKind({ asleep: NO, before: asleepAllNight, isDream: true }),
  note: noteKind({ wanted: { [SLEEP]: ASLEEP }, before: [], record: sentRecord }),
  'take-back': noteKind({ wanted: {}, before: [LAST_NIGHT], record: sentRecord }),
  'take-back before a question': noteKind({ wanted: {}, before: [LAST_NIGHT, { ...LAST_NIGHT, key: DREAM }] }),
  ...napKinds(DREAM_TOLD),
  'question for the outfit': { calls: CLOTHES_KIND.calls, answer: CLOTHES_KIND.answer, clothes: CLOTHES_KIND },
};
const NAMES = Object.keys(KINDS);
const totals = { killed: 0, ...Object.fromEntries(NAMES.map((name) => [name, 0])) };
const naps = { 'naps that were saved': 0, 'naps that were lost': 0 };

/** The files and the calls of the runs in a home. */
function openLog(home) {
  const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null);
  const calls = () => (read(join(home.folder, 'calls.jsonl')) ?? '').split('\n').slice(0, -1).map((line) => JSON.parse(line));
  return {
    file: (name) => read(join(home.folder, 'files', name)),
    calls,
    /** A moment of a run: `ms` after it had made the calls that are `enough`. */
    moment: async (enough, ms) => {
      const until = Date.now() + LONGEST_MS;
      while (!enough(calls()) && Date.now() < until) await pause(5);
      await pause(ms);
    },
  };
}

/** Writes what the first run begins with, and gives the sleep and the notes of it. */
function prepare(home, { record, scene, sleep, told, clothes }) {
  mkdirSync(join(home.folder, 'files'));
  writeFileSync(join(home.folder, 'fail.json'), '{}');
  const files = { ...CHOICES, ...clothes?.files };
  if (record) files[FILES.STATE] = record();
  const slept = sleep?.();
  if (sleep) files[SLEEP_FILE] = sleepFile({ [KIN]: slept });
  const notes = told?.(slept) ?? [];
  const written = told ? { [KIN]: Object.fromEntries(notes.map(writtenNote)) } : scene;
  if (written) files[FILES.SCENE] = JSON.stringify({ v: 1, told: written });
  for (const [path, text] of Object.entries(files)) writeFileSync(join(home.folder, 'files', path), text);
  return { slept, notes };
}

/** What must hold after the normal start that follows. */
function checkSecond({ isCut, second, after, check }, calls, wrong) {
  const isClockAsk = ([call, ...words]) => call === 'ask' && !words.at(-1).includes('What are you wearing');
  if (second.code !== 0) wrong(`the second start ended with ${second.code}: ${second.said}`);
  if (after.sending || after.log.length === 0) wrong(`after the second start: ${JSON.stringify({ sending: after.sending, log: after.log })}`);
  if (isCut && !after.log.some(({ result, kinId }) => result === RESULT.INTERRUPTED && kinId === KIN)) wrong('the send that was cut off is not in the log with its Kin');
  if (isCut) check?.({ after, questions: calls.filter(isClockAsk).length, wrong });
}

/** Whether a rest until `end` is the one of this record: until the hour that the Kin gave, and no longer than a rest may be. */
const isRestOf = (saved, end) => isSleeping(saved, quarterOf(Date.now())) && end === saved.wakeAt && end - Date.now() <= REST_MAX;

const dreamAsks = (calls) => calls.filter(([call, ...words]) => call === 'ask' && topicOf(words.at(-1)) === DREAMING).length;
const isDreamAsked = (calls) => dreamAsks(calls) > 0;
/** Whether no dream is saved, or the one that the Kin told when it was asked. */
const isDreamRight = (saved, isDream, log) => (
  saved.dream === null || (isDream && isDreamAsked(log.calls()) && isSameDream(saved.dream, dreamOf(DREAMT, DREAM_TOLD))));

/** A dream only when the Kin told it, and every question for it is counted before it goes out. */
function checkDream(saved, isDream, log, wrong) {
  if (!isDreamRight(saved, isDream, log)) wrong(`a dream that the Kin never told: ${JSON.stringify(saved.dream)}`);
  const asked = dreamAsks(log.calls());
  if (saved.dreamQuestions < asked) wrong(`${asked} questions for a dream, and ${saved.dreamQuestions} are counted`);
}

/** What the runs so far left of the sleep: whole, as it was or as the answer makes it, and a rest only with its hour. */
function checkSleep({ mayRest, says, sleep, isDream }, log, wrong) {
  const { restUntil } = readState(log.file(FILES.STATE));
  const text = log.file(SLEEP_FILE);
  const kins = sleepsIn(text);
  if (kins === null) { wrong(`${SLEEP_FILE} holds ${text}`); return; }
  const saved = recordOf(kins[KIN] ?? null);
  if (!sleep && saved && !says) wrong(`a sleep that the Kin never said: ${text}`);
  if (sleep && !saved) wrong('the sleep of before is lost');
  if (saved) checkDream(saved, isDream, log, wrong);
  if (restUntil && !(mayRest && isRestOf(saved, Date.parse(restUntil)))) wrong(`it rests until ${restUntil}, with ${text}`);
}

const toldIn = (log) => JSON.parse(log.file(FILES.SCENE)).told; // throws when it is damaged

/** After the run that was killed: whatever the Kin knows is written down. */
function checkCutNote({ before }, { log, t, wrong }) {
  const belief = wrongBelief(drawersAfter(log.calls(), { before, t }), toldIn(log), t);
  if (belief) wrong(belief);
}

/** After the next start: the Kin knows what it should, that is written as sure, and it was not told more often than it takes. */
function checkNextNote({ before, wanted }, { log, t, wrong }) {
  const calls = log.calls().filter(([call]) => call === 'tell');
  const drawers = drawersAfter(calls, { before, t });
  const [known, right] = [drawers.at(t).map(({ text }) => text), Object.values(wanted).map(({ text }) => text)].map(String);
  if (known !== right) wrong(`after the second start the Kin knows "${known}"`);
  const notes = Object.values(toldIn(log)[KIN] ?? {});
  if (notes.length !== Object.keys(wanted).length || notes.some(({ sure }) => !sure)) wrong(`scene.json after the second start: ${JSON.stringify(notes)}`);
  const least = Math.max(before.length, Object.keys(wanted).length);
  if (calls.length < least || calls.length > 2 * least) wrong(`${calls.length} calls of the note in two starts`);
}

const isToldNow = (calls) => calls.some(([call]) => call === 'tell');
/** The moments that a kind is about: when these calls were made. */
function momentsOf({ isNote, isDream, isNap, clothes }) {
  if (clothes) return clothes.moments;
  if (isNap) return NAP_MOMENTS;
  if (isNote) return [isToldNow];
  return isDream ? [isDreamAsked] : [];
}

/** When to kill it: up to `CALL_MS` after its nth call began, or after one of its moments. Zero is before the first. */
function killOf(kind, random) {
  const n = random.below(kind.calls + 1);
  const moments = momentsOf(kind);
  const enough = moments.length && random.is(0.5) ? random.pick(moments) : (made) => made.length >= n;
  return [enough, random.below(CALL_MS)];
}

/** Whether a run that was killed had come to what this kind is about. */
function isInTheMiddle(kind, calls, isCut) {
  const [moment] = momentsOf(kind);
  return moment ? moment(calls) : kind.isTest || isCut;
}

/** One run, killed, and what it left. */
async function firstRun(kind, { home, env, log, random, wrong }) {
  const { event = SCHEDULE, isTest, isNote, app: folder = part.app } = kind;
  const [state, t] = [log.file(FILES.STATE), Date.now()];
  const { said, isKilled } = await home.run(folder, { env, event, killed: log.moment(...killOf(kind, random)) });
  await pause(CHILDREN_END_MS);
  if (isTest && log.file(FILES.STATE) !== state) wrong('it changed state.json');
  if (isNote) checkCutNote(kind, { log, t, wrong });
  if (kind.isSleep) checkSleep(kind, log, wrong);
  kind.clothes?.check(log.file, log.calls(), wrong);
  const isCut = readState(log.file(FILES.STATE)).sending !== null; // throws when it is damaged
  return { t, said, isKilled, isCut, isCounted: isKilled && isInTheMiddle(kind, log.calls(), isCut) };
}

/** The starts after a run that was killed at the yes that begins a nap: how the last one ended, with what all of them said. */
async function afterYes(home, { env, log, slept, notes, wrong }) {
  const known = () => drawersAfter(log.calls(), { before: notes, t: Date.now() });
  const belief = wrongBelief(known(), toldIn(log), Date.now());
  if (belief) wrong(belief);
  const nap = new Nap({
    before: slept,
    answer: env.FAKE_ANSWER,
    folder: join(home.folder, 'files'),
    file: log.file,
    start: (answer) => home.run(part.app, { env: { ...env, FAKE_ANSWER: answer } }),
    known: () => known().at(Date.now()),
    wrong,
  });
  const { isSaved, said } = await nap.judge();
  naps[isSaved ? 'naps that were saved' : 'naps that were lost'] += 1;
  return { code: 0, said };
}

async function pair(seed, home) {
  const random = chance(seed);
  const name = NAMES[seed % NAMES.length];
  const kind = KINDS[name];
  const wrong = (what) => part.note(seed, `${name}: ${what}`);
  const log = openLog(home);
  await inOneQuarter(LONGEST_PAIR_MS);
  const { slept, notes } = prepare(home, kind);
  const env = { FAKE_KIN: home.folder, FAKE_ANSWER: kind.answer?.() ?? `${PRIVATE} at home`, ...notesEnv(kind.wanted) };

  const { t, isCut, ...first } = await firstRun(kind, { home, env, log, random, wrong });
  totals.killed += Number(first.isKilled);
  totals[name] += Number(first.isCounted);
  const second = await (kind.isNap ? afterYes(home, { env, log, slept, notes, wrong }) : home.run(kind.app ?? part.app, { env }));
  const after = readState(log.file(FILES.STATE));
  checkSecond({ isCut, second, after, check: kind.check }, log.calls(), wrong);
  if (kind.isNote) checkNextNote(kind, { log, t, wrong });
  if (kind.isSleep) checkSleep(kind, log, wrong);
  kind.clothes?.check(log.file, log.calls(), wrong);
  const ends = log.calls().filter(([call]) => call === 'end');
  if (JSON.stringify([first.said, second.said, after.log, ends]).includes(PRIVATE)) wrong('private text in a log or in kin end');
}

let next = part.seed;
async function work() {
  while (next < part.seed + part.worlds) {
    const seed = next;
    next += 1;
    const home = openHome(FAKE_KIN);
    await pair(seed, home).catch((error) => part.note(seed, `it threw ${error.stack}`));
    home.remove();
  }
}
await Promise.all(Array.from({ length: AT_ONCE }, work));
withNotes.remove();
const { killed, ...cutOff } = totals;
part.finish({ pairs: part.worlds, killed, ...naps, ...Object.fromEntries(Object.entries(cutOff).map(([name, times]) => [`cut off in a ${name}`, times])) });
