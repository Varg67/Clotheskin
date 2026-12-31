// One start of the app, judged by what came of its calls: the sends by model.mjs, the sleep and its dream by sleep-model.mjs and the
// notes by notes-model.mjs. The calls may have gone wrong in any way. What came of each is seen, and never what the app should have done.
import { isDeepStrictEqual } from 'node:util';
import { LAST_SAVE_MS } from '../../run/limits.js';
import { FILES } from '../../src/core/saved.js';
import { askedAbout, keptIn, tidied } from './kept-model.mjs';
import { MINUTE, Model, quarterOf } from './model.mjs';
import { callsOf, compareCalls, compareScene, toldIn } from './notes-check.mjs';
import { LATER_MAX, isBeforeQuestion, stepsOf } from './notes-model.mjs';
import { compareRecord } from './record-check.mjs';
import {
  DREAMING, NOTHING, OUTFIT, PLACE, SLEEP_COPY, SLEEP_FILE, WAIT_MAX, WAKING, YES, afterAnswer, afterWaking, countedFor, dreamQuestion,
  followsAfter, followsUnread, followsUnsaved, notesAt, placeQuestion, recordOf, restAfter, sleepSentence, sleepsIn, topicOf,
  wakingQuestion, wrongRecord,
} from './sleep-model.mjs';
import { PRIVATE, PROCESS_MS, isUsable } from './world.mjs';

/** A reply that is there so long after the start leaves time for all that follows it, whatever each file takes. */
const IN_TIME = 45000;
/** About 70 seconds after the start there is no time for one more question. Between these two it may go either way. */
const [CAN_ASK, CANNOT_ASK] = [69000, 71000];
const CALL_MAX = 8000; // no call of a file takes longer
const CHOICES = [FILES.RUN, FILES.INTERVAL, FILES.CHOSEN_KIN];
/** What the record is made of, in a Model. */
const OF_THE_RECORD = ['last', 'retry', 'rest', 'failures', 'isLocked', 'cut', 'cutKin', 'sent'];
const UPDATING = [502, 503];
const REFUSED = [401, 403];

/** What a failure of the way to the Kin is to model.mjs. */
function kindOf({ status }) {
  if (UPDATING.includes(status)) return 'updating';
  return REFUSED.includes(status) ? 'person' : 'other';
}

/** Before a start: what it finds, and what the clock wants of it. `clock` changes with it, and with what the person presses meanwhile. */
export function openStart(app, world, clock) {
  const { t, files } = world;
  const record = app.readState(files.get(FILES.STATE) ?? null);
  const before = Object.fromEntries(OF_THE_RECORD.map((name) => [name, clock[name]]));
  clock.closeCut();
  const isDue = clock.isDue(t);
  const missed = isDue ? clock.missed(t) : 0;
  const wasResting = clock.isResting(t);
  if (isDue) clock.began(t);
  return {
    app, world, t, slot: quarterOf(t), run: clock.run, kin: clock.kin, isDue, missed, wasResting, before,
    tz: isUsable(world.tz) ? world.tz : record.tz, told: toldIn(world),
    sleepText: files.get(SLEEP_FILE) ?? null, placeText: files.get(FILES.PLACE) ?? null, outfitText: files.get(FILES.OUTFIT) ?? null,
    asksBefore: world.asks.length, notesBefore: world.notes.length, linesBefore: world.lines.length,
  };
}

/** What came of the calls of a start that is over: by file, and the questions by their subject. */
function traceOf(start, end) {
  const { world } = start;
  const asks = world.asks.slice(start.asksBefore).map((ask) => ({ ...ask, topic: topicOf(ask.question) }));
  const places = asks.filter(({ topic }) => topic === PLACE);
  const of = (call, path) => world.calls.filter((one) => one.call === call && one.path === path);
  return {
    asks, places, follows: asks.filter(({ topic }) => topic !== PLACE), asked: places[0]?.at ?? Infinity, last: places.at(-1),
    reads: (path) => of('read', path), saves: (path) => of('write', path), kins: of('kins', ''),
    isCut: end === null, end, endedAt: world.t,
  };
}

export const didWork = ({ end }) => end === 'ok';
const isOver = (moment) => ({ endedAt }) => endedAt <= moment;

// The clock

/** How the question about the place went: 'cut', a kind of failure, or 'reply'. Null when it never went out and should have. */
function replyOf({ world, kin }, { kins, last, isCut }) {
  const list = kins.at(-1);
  if (list?.end === 'failed') return kindOf(list.failure ?? {});
  if (list?.end === 'ok' && !world.kins.some(({ id }) => id === kin)) return 'person';
  if (!last || last.end === 'cut') return isCut ? 'cut' : null;
  if (last.end === 'failed') return kindOf(last.failure);
  return last.text ? 'reply' : 'other';
}

/** The save of the record before the question: `done`, `open` when it is saved and the start ends there, or `none`. */
function saveBefore(start, trace) {
  const first = trace.kins[0]?.at ?? Infinity;
  const saves = trace.saves(FILES.STATE).filter((save) => save.at < first);
  if (!saves.some(({ isDone }) => isDone)) return 'none';
  return didWork(saves.at(-1)) ? 'done' : 'open';
}

/**
 * Whether the start found another choice than its own when it read the buttons and the Kin again, `from` one moment `until`
 * another. A file that could not be read says nothing.
 */
export function foundAnother({ run, kin }, trace, { from, until }) {
  const isAgain = (read) => read.at >= from && read.at < until && didWork(read);
  const again = (path) => trace.reads(path).filter(isAgain).map(({ result }) => JSON.parse(result));
  return again(FILES.RUN).some((found) => found.run !== run) || again(FILES.CHOSEN_KIN).some((found) => found.kinId !== kin);
}

/** After a question the start must look whether the choices are still the same. */
export function compareLooks(trace, from, wrong) {
  for (const path of [FILES.RUN, FILES.CHOSEN_KIN]) if (!trace.reads(path).some(({ at }) => at >= from)) wrong(`${path} was not read again after a question`);
}

/** A start without a send: it only saves the record when it closes a send that was cut off, and ends when it cannot. */
function idleOf(trace) {
  const saves = trace.saves(FILES.STATE);
  if (!saves.length) return { how: 'idle' };
  return saves.some(({ isDone }) => isDone) ? { how: 'idle', goesOn: didWork(saves.at(-1)) } : { how: 'nothing' };
}

/** What the send was: 'nothing' saved, 'cut' off, a kind of failure, 'discarded', 'reply', or null when no question went out. */
function sendOf(start, trace) {
  const isStarted = [...CHOICES, FILES.STATE].every((path) => trace.reads(path).some(didWork));
  if (!isStarted) return { how: 'nothing' };
  if (!start.isDue) return idleOf(trace);
  const save = saveBefore(start, trace);
  if (save !== 'done') return { how: save === 'open' ? 'cut' : 'nothing' };
  const reply = replyOf(start, trace);
  if (reply === null || reply === 'cut') return { how: reply };
  const repliedAt = trace.last?.endedAt ?? trace.kins.at(-1).endedAt;
  const saves = trace.saves(FILES.STATE).filter(({ at }) => at >= repliedAt);
  if (!saves.some(({ isDone }) => isDone)) return { how: 'cut' };
  const [{ at: saveAt }] = saves;
  const hasChanged = foundAnother(start, trace, { from: repliedAt, until: saveAt });
  const how = reply === 'reply' && hasChanged ? 'discarded' : reply;
  return { how, repliedAt, saveAt, savedAt: saves.at(-1).endedAt, goesOn: didWork(saves.at(-1)) };
}

/** Until when the app rests after a reply. That is saved before sleep.json is read again, so without it there is no rest. */
const restOf = (known, said, start) => (known?.isInTime ? restAfter(known.before, said, start) : null);

/** Brings the clock to where the send leaves it. `rest` is that of a reply that counts. */
function settleClock(clock, start, { how }, rest) {
  if (how === 'nothing') Object.assign(clock, start.before);
  else if (how === 'cut') clock.cutOff(start.slot, start.kin);
  else if (['reply', 'discarded'].includes(how)) clock.replied();
  else if (how !== 'idle' && how !== null) clock.failed(start.slot, how);
  if (how === 'reply') clock.rest = rest;
}

/** The sends that were lost before this one, in the log. */
function compareMissed(start, state, wrong) {
  const [found, ...more] = state.log.filter(({ result, at }) => result === 'missed' && Date.parse(at) >= start.t);
  if (more.length || (found?.count ?? 0) !== start.missed) wrong(`${found?.count ?? 0} missed sends are noted, the rules say ${start.missed}`);
}

// The questions

/** The place that the question names, as it stands in it, or null. */
function savedPlace({ placeText, kin }, trace) {
  const isRead = trace.reads(FILES.PLACE).some((read) => didWork(read) && read.endedAt <= trace.asked);
  return isRead ? askedAbout(keptIn(placeText, 'place')?.byKin[kin], 'place') : null;
}

/** The question about the place as it may be: the name, what was saved of the place, and the sleep if sleep.json came in time. */
function comparePlace(start, trace, { isRead, isLate }, wrong) {
  const { world, kin, slot, tz } = start;
  const { name } = world.kins.find(({ id }) => id === kin);
  const place = savedPlace(start, trace);
  const sentence = sleepSentence(recordOf(sleepsIn(start.sleepText)?.[kin] ?? null), { slot, tz });
  const sentences = isRead ? [sentence] : isLate ? [''] : ['', sentence]; // between the two the documents promise nothing
  for (const { question, at } of trace.places) {
    const rights = minutesIn(start.t, at).flatMap((t) => sentences.map((one) => placeQuestion({ name, place, sentence: one }, t, tz)));
    if (!rights.map(tidied).includes(tidied(question))) wrong(`the question about the place is ${JSON.stringify(question)}, right is ${JSON.stringify(rights[0])}`);
  }
}

/** Each minute that the clock shows from `t` to `end`. */
function minutesIn(t, end) {
  const [first, last] = [t, end].map((time) => Math.floor(time / MINUTE));
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * MINUTE);
}

/** When sleep.json came, against the other files of the start. It holds the question back for no longer than it may. */
function readingOf(start, trace, wrong) {
  const others = Math.max(...[...CHOICES, FILES.STATE].map((path) => trace.reads(path).find(didWork).endedAt));
  const reads = trace.reads(SLEEP_FILE).filter(({ at }) => at <= others + WAIT_MAX);
  const came = reads.find(didWork)?.endedAt ?? Infinity;
  const [save] = trace.saves(FILES.STATE);
  const waited = Math.max(0, Math.min(WAIT_MAX, (reads.find(didWork) ?? reads.at(-1) ?? { endedAt: 0 }).endedAt - others));
  if (start.isDue && save && save.at - others > waited) wrong(`the start went on ${save.at - others} ms after its other files, right is ${waited} at most`);
  return { isRead: came <= others + WAIT_MAX, isLate: came > trace.asked };
}

/** The question waits for the list of Kins, for the save before it and for a note that is taken back, and for nothing else. */
function compareDelay(trace, first, wrong) {
  const later = trace.asked - trace.kins.at(-1).endedAt;
  if (later > (first.length ? LATER_MAX : 0)) wrong(`the question goes out ${later} ms after the list of Kins, with ${first.length} notes to take back`);
}

/** The question that follows a send, as `write(who, t, tz)` words it with what is `known`: the `record` of a sleep, or an outfit. */
export function compareWording(start, ask, { write, ...known }, wrong) {
  const { world, kin, tz, t } = start;
  const { name } = world.kins.find(({ id }) => id === kin);
  const rights = minutesIn(t, ask.at).map((minute) => write({ name, ...known }, minute, tz));
  if (rights.map(tidied).includes(tidied(ask.question))) return;
  wrong(`the question about the ${ask.topic} is ${JSON.stringify(ask.question)}, right is ${JSON.stringify(rights[0])}`);
}

// The sleep

/**
 * What is known of the sleep for the answer: { isRead, isInTime, isDamaged, before }. `isInTime`: sleep.json was there for the question.
 * When it was not, it is read again after the reply.
 */
function knownSleep(start, trace, { goesOn, repliedAt }, wrong) {
  const reads = trace.reads(SLEEP_FILE);
  const isInTime = reads.some((read) => didWork(read) && isOver(trace.asked)(read));
  const again = reads.filter(({ at }) => at >= repliedAt);
  if (!isInTime && !again.length && goesOn && repliedAt - start.t < IN_TIME) wrong(`${SLEEP_FILE} was not read again for the answer`);
  if (!isInTime && !again.some(didWork)) return { isRead: false, isInTime, before: null };
  const sleeps = sleepsIn(start.sleepText);
  return { isRead: true, isInTime, isDamaged: sleeps === null, before: recordOf(sleeps?.[start.kin] ?? null) };
}

/** That a save of sleep.json holds one of these records, and all that it held of other Kins. */
function compareSave(start, save, rights, wrong) {
  const [now, last] = [sleepsIn(save.text), sleepsIn(start.sleepText) ?? {}];
  if (now === null) { wrong(`${SLEEP_FILE} is saved as ${save.text}`); return; }
  const what = wrongRecord(now[start.kin], rights, start.slot);
  if (what) wrong(what);
  for (const kin of Object.keys({ ...now, ...last })) {
    if (kin !== start.kin && JSON.stringify(now[kin]) !== JSON.stringify(last[kin])) wrong(`the sleep of ${kin} became ${JSON.stringify(now[kin])}`);
  }
}

/** A damaged file is copied before it starts over, and no other is. */
function compareCopy(start, trace, { isRead, isDamaged }, wrong) {
  if (!isRead && trace.saves(SLEEP_FILE).length) wrong(`${SLEEP_FILE} was saved, and it could not be read`);
  const [copies, saves] = [trace.saves(SLEEP_COPY), trace.saves(SLEEP_FILE)];
  if (copies.some(({ text }) => text !== start.sleepText) || (copies.length > 0 && !isDamaged)) wrong(`a copy of ${SLEEP_FILE} that should not be`);
  const copied = copies.findLast(didWork);
  if (isDamaged && saves.some(({ at }) => !(at >= copied?.endedAt))) wrong(`a damaged ${SLEEP_FILE} was saved over without a copy`);
}

/** Whether an answer leaves something to save: not when it says once more, in the same quarter hour, what is there. */
const isNews = (right, before) => right !== null && !isDeepStrictEqual(right, before);

const endOf = (calls) => Math.max(0, ...calls.map(({ endedAt }) => endedAt));
/** Whether a save still fits after these calls: the whole run ends in time (clock.md, "Time"), so one that does not is never begun. */
export const isTimeToSave = (start, calls) => endOf(calls) - start.t + PROCESS_MS <= LAST_SAVE_MS;

/** Whether the run went on to its save, and had the time. A damaged file that could not be copied is not saved over. */
function canSave(start, trace) {
  const copies = trace.saves(SLEEP_COPY);
  if (trace.isCut || (copies.length && !copies.some(didWork))) return false;
  return isTimeToSave(start, [...trace.saves(FILES.STATE), ...trace.reads(SLEEP_FILE), ...copies]);
}

/** What a save of the answer may hold. What follows counts as asked when there is time to ask it. */
function rightsAt(took, { right, follow }) {
  const counted = countedFor(right, follow);
  if (counted === right) return [right];
  return [took <= CANNOT_ASK && counted, took > CAN_ASK && right].filter(Boolean);
}

/** The saves of the answer itself, before anything else is asked. Returns whether it is saved. */
function compareAnswer(start, trace, { known, right, follow }, wrong) {
  const next = trace.follows[0]?.at ?? Infinity;
  const all = trace.saves(SLEEP_FILE);
  const saves = all.filter(({ at }) => at < next);
  for (const save of saves) compareSave(start, save, rightsAt(save.at - start.t, { right, follow }), wrong);
  const isNeeded = isNews(right, known.before);
  if (!saves.length && isNeeded && canSave(start, trace)) wrong(`the answer is not saved in ${SLEEP_FILE}`);
  return saves.length ? didWork(saves.at(-1)) : !isNeeded;
}

/** What may follow this reply: one of these. When the run ended meanwhile it may also be nothing. */
function followsOf(start, trace, { known, right, said, isSaved, from }) {
  if (from - start.t > CANNOT_ASK) return [NOTHING];
  const all = known.isRead ? [(isSaved ? followsAfter : followsUnsaved)(right, said, start)] : [followsUnread(said)];
  const reads = all.includes(OUTFIT) ? trace.reads(FILES.OUTFIT) : [];
  const canAsk = !reads.length || reads.some(didWork); // else there is no outfit to compare with
  return from - start.t > CAN_ASK - CALL_MAX || trace.isCut || !canAsk ? [...all, NOTHING] : all;
}

/** How each question about a sleep is worded, and what is saved after its reply. */
const ABOUT_SLEEP = {
  [WAKING]: { write: wakingQuestion, after: (record, { hour }, start) => afterWaking(record, hour, start) },
  [DREAMING]: { write: dreamQuestion, after: (record, { dream }) => ({ ...record, dream }) },
};

/** Whether this reply is none: only one about the dream can be. */
const isUnreadable = ({ topic }, { dream }) => topic === DREAMING && dream === null;

/** The answer to a question about a sleep: what may be saved after it, and what must be. */
function compareSecond(start, trace, { ask, right, reading }, wrong) {
  const { write, after } = ABOUT_SLEEP[ask.topic];
  compareWording(start, ask, { write, record: right }, wrong);
  const saves = trace.saves(SLEEP_FILE).filter(({ at }) => at >= ask.at);
  if (ask.end !== 'ok' || isUnreadable(ask, reading)) {
    if (saves.length) wrong(`a question ${ask.end === 'ok' ? 'with a reply that cannot be read' : 'that failed'} changed ${SLEEP_FILE}`);
    return;
  }
  if (!trace.isCut) compareLooks(trace, ask.endedAt, wrong);
  if (foundAnother(start, trace, { from: ask.endedAt, until: Infinity })) {
    if (saves.length) wrong(`an answer that is thrown away changed ${SLEEP_FILE}`);
    return;
  }
  for (const save of saves) compareSave(start, save, [after(right, reading, start)], wrong);
  if (!saves.length && !trace.isCut) wrong(`the answer about the ${ask.topic} is not saved`);
}

/** When the start made its last call before the question that follows, or its last of all without one. */
function lastCallBefore({ world, notesBefore }, trace, ask) {
  const until = ask?.at ?? Infinity;
  return Math.max(...[...world.calls, ...world.notes.slice(notesBefore)].map(({ at }) => at).filter((at) => at < until));
}

/** All that a reply that counts does with the sleep. */
function compareSleep(start, trace, { known, reading }, wrong) {
  const { said } = reading;
  const right = afterAnswer(known.before, said, start.slot);
  const follow = known.isRead ? followsAfter(right, said, start) : null;
  const isSaved = known.isRead && compareAnswer(start, trace, { known, right, follow }, wrong);
  const [ask] = trace.follows;
  const is = ask?.topic ?? NOTHING;
  const rights = followsOf(start, trace, { known, right, said, isSaved, from: lastCallBefore(start, trace, ask) });
  if (trace.follows.length > 1) wrong(`${trace.follows.length} questions follow the send`);
  if (!rights.includes(is)) wrong(`after "${said}" follows: ${is}, right is ${rights.join(' or ')}`);
  if (follow === OUTFIT && said === YES && isSaved) compareMark(start, trace, ask, wrong);
  if (is in ABOUT_SLEEP && is === follow) compareSecond(start, trace, { ask, right: countedFor(right, is), reading }, wrong);
  return { after: right, follow: is };
}

/** The outfit counts as asked before its question goes out, and also when outfit.json could not be read for it. */
function compareMark(start, trace, ask, wrong) {
  if (!ask && !trace.reads(FILES.OUTFIT).length) return; // there was no time for it, or the run ended
  const saved = trace.saves(SLEEP_FILE).findLast((save) => save.isDone && isOver(ask?.at ?? Infinity)(save))?.text ?? start.sleepText;
  if (!sleepsIn(saved)?.[start.kin]?.isOutfitAsked) wrong('the outfit is asked, or was about to be, and that is not saved');
}

/** The order: the record, then the sleep beside the place, then the notes, then the one question. */
function compareOrder(start, trace, { send: { savedAt }, known, reading: { said } }, wrong) {
  const [ask] = trace.follows;
  const saves = trace.saves(SLEEP_FILE);
  if (saves.some(({ at }) => at < savedAt)) wrong(`${SLEEP_FILE} was saved before the record`);
  const [place] = trace.saves(FILES.PLACE);
  const isAnswer = isNews(afterAnswer(known.before, said, start.slot), known.before); // else the first save is of what follows
  if (isAnswer && known.isInTime && !trace.saves(SLEEP_COPY).length && place && saves[0]?.at > place.at) wrong('the sleep is not saved beside the place');
  if (ask && start.world.notes.slice(start.notesBefore).some(({ at }) => at >= ask.at)) wrong('a note goes after the question that follows the send');
}

// The notes

/** The steps that the rules want of this start: `first` before the question, and `steps` in all. */
function notesOf(start, { isKnown, openedAt }) {
  const { run, kin, tz, told, t, world } = start;
  const record = recordOf(sleepsIn(start.sleepText)?.[kin] ?? null);
  const isClear = isKnown && sleepsIn(start.sleepText) !== null;
  const wanted = isClear ? notesAt(record, { t, tz }) : null;
  const stepsAt = (at) => stepsOf({ run, kin, wanted, told, t: at });
  const first = start.isDue ? stepsAt(t + world.callMs).filter((step) => isBeforeQuestion(step, kin)) : [];
  const isDone = (step) => first.some((one) => one.kinId === step.kinId && one.key === step.key);
  return { wanted, first, steps: [...first, ...stepsAt(openedAt).filter((step) => !isDone(step))] };
}

/** Whether a note ends in the very time of this start: then it is by chance whether the start sees that. */
const endsNow = ({ told, t }, endedAt) => Object.values(told).flatMap((notes) => Object.values(notes))
  .some(({ until }) => Date.parse(until) >= t && Date.parse(until) <= endedAt);

/** Whether everything that the rules want of the notes can be done in this start. */
function mustTell(start, trace, { how, repliedAt = start.t, goesOn = true }) {
  if (trace.isCut || !goesOn || ['nothing', 'cut', null].includes(how) || endsNow(start, trace.endedAt)) return false;
  const isScene = trace.reads(FILES.SCENE).some(didWork) && trace.saves(FILES.SCENE).every(didWork);
  const isUnread = [FILES.RUN, FILES.CHOSEN_KIN].some((path) => trace.reads(path).some(({ end }) => end === 'failed')); // it may wait then
  return isScene && !isUnread && repliedAt - start.t < IN_TIME;
}

function compareNotes(start, trace, { send, first, steps }, wrong) {
  const { world, told, kin } = start;
  const calls = callsOf(world.notes.slice(start.notesBefore));
  if (calls.some(({ kinId, text }) => text && kinId !== kin)) wrong('a note was told to another Kin');
  if (send.how === 'nothing' && calls.length) wrong('a note was changed in a start that could not read or save its files');
  if (!mustTell(start, trace, send)) return calls;
  const hasChanged = foundAnother(start, trace, { from: send.repliedAt ?? start.t, until: trace.follows[0]?.at ?? Infinity });
  const skips = (step) => step.do === 'tell' && hasChanged;
  const isAttached = (kinId) => world.kins.some(({ id }) => id === kinId);
  const isGone = ({ kinId, key }) => !toldIn(world)[kinId]?.[key];
  const done = compareCalls(calls, { steps, skips, isAttached, isGone }, wrong);
  compareScene(told, toldIn(world), { done: done.filter(([step]) => !skips(step)), first, isCut: false }, wrong);
  return calls;
}

/** Nothing private and no hour goes into a log or into `kin end`, and a start asks nobody but the chosen Kin. */
function compareWords(start, trace, wrong) {
  const words = JSON.stringify([start.world.lines.slice(start.linesBefore), trace.end?.message]);
  if (words.includes(PRIVATE)) wrong(`private text in a log or in the end: ${words}`);
  if (/\d:\d\d/.test(words)) wrong(`an hour in a log or in the end: ${words}`);
  if (trace.asks.some(({ kinId }) => kinId !== start.kin)) wrong('asked another Kin');
}

/** The record, and the sends that it says were missed. A send that is out has ended the rest. */
function compareState(start, { send, clock, trace }, wrong) {
  const { app, world } = start;
  const isBoth = ({ text }) => { const { sending, restUntil } = JSON.parse(text); return sending && restUntil; };
  if (trace.saves(FILES.STATE).some(isBoth)) wrong('the record holds a rest while its question is out');
  if (!world.files.has(FILES.STATE)) return;
  const state = app.readState(world.files.get(FILES.STATE)); // throws when it is damaged
  compareRecord(app, world, { model: clock, state }, wrong);
  if (send.how !== 'nothing') compareMissed(start, state, wrong);
}

/** What the reply does, when it counts and the start goes on after it. */
function compareReply(start, trace, reply, wrong) {
  const { send } = reply;
  if (send.repliedAt && trace.last?.text) compareLooks(trace, send.repliedAt, wrong);
  if (send.how !== 'reply' || !send.goesOn) {
    if (trace.follows.length || trace.saves(SLEEP_FILE).length) wrong(`after a send that is "${send.how}" the sleep changed, or a question followed`);
    return {};
  }
  compareOrder(start, trace, reply, wrong);
  compareCopy(start, trace, reply.known, wrong);
  return compareSleep(start, trace, reply, wrong);
}

/**
 * Judges a start that is over. `reading`: { said, hour, dream }, what the Kin meant with its answer about the sleep, what it wrote as the
 * hour of waking up, and its dream as it must be saved, null when that reply cannot be read. Returns { wrongs, clock, facts }: the clock
 * after it, and what happened for a part to count. `pressed` is the clock after what the person did meanwhile, and is not changed.
 */
export function judgeStart(start, { clock: pressed, end, reading }) {
  const wrongs = [];
  const wrong = (what) => { if (!wrongs.includes(what)) wrongs.push(what); };
  const trace = traceOf(start, end);
  const clock = new Model(pressed);
  const send = sendOf(start, trace);
  const file = send.how === 'nothing' ? { isRead: false } : readingOf(start, trace, wrong);
  if (send.how === null) wrong('a send was due, and no question went out');
  if (!start.isDue && trace.asks.length) wrong(`${trace.asks.length} questions, and none is due`);
  const known = send.how === 'reply' ? knownSleep(start, trace, send, wrong) : null;
  settleClock(clock, start, send, restOf(known, reading.said, start));
  const notes = notesOf(start, { isKnown: file.isRead, openedAt: send.savedAt ?? start.t });
  if (trace.places.length) {
    comparePlace(start, trace, file, wrong);
    compareDelay(trace, notes.first, wrong);
  }
  const sleep = compareReply(start, trace, { send, known, reading }, wrong);
  const calls = compareNotes(start, trace, { send, ...notes }, wrong);
  compareState(start, { send, clock, trace }, wrong);
  compareWords(start, trace, wrong);
  const before = recordOf(sleepsIn(start.sleepText)?.[start.kin] ?? null);
  const facts = { ...sleep, how: send.how, goesOn: send.goesOn ?? false, before, start, trace, calls, wanted: notes.wanted };
  return { wrongs, clock, facts };
}
