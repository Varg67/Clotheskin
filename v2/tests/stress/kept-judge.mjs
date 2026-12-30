// What one start of the app does with place.json and outfit.json, judged by what came of its calls. A save that did not work leaves the
// file as it was, and there must be a reason why an answer is not in it. What an answer means is in answers.mjs, what the files and the
// questions hold in kept-model.mjs.
import { FAILED, KEPT, askedAbout, keptIn } from './kept-model.mjs';
import { compareLooks, compareWording, didWork, foundAnother } from './sleep-judge.mjs';
import { OUTFIT, outfitQuestion } from './sleep-model.mjs';

/** An answer that counts so long after the start has time for its two reads and its save, however long each takes. Later ones may not. */
const HAS_TIME = 75000;

const copyOf = (byKin) => Object.fromEntries(Object.entries(byKin).map(([kin, record]) => [kin, { ...record }]));
const inOrder = (all) => JSON.stringify(Object.entries(all).sort());

/**
 * What came of an answer about this topic in a start: { isLost, isUnread, from, to }. `isLost`: it must not be saved. `isUnread`: the
 * question went without what is saved. It comes `from` this moment, and `to` that one it may be saved.
 */
function answerOf(topic, { start, facts }) {
  const { how, goesOn, trace } = facts;
  if (topic === 'place') {
    if (how !== 'reply' || !goesOn) return { isLost: true };
    const reads = trace.reads(KEPT.place.path).filter(didWork);
    const from = trace.saves('state.json').filter(didWork).at(-1).endedAt;
    const isInTime = reads.some(({ endedAt }) => endedAt <= trace.asked);
    return { isLost: !isInTime && !reads.some(({ at }) => at >= trace.last.endedAt), isUnread: !isInTime, from, to: trace.endedAt };
  }
  const ask = trace.follows.find((one) => one.topic === OUTFIT);
  if (!ask || ask.end === 'cut') return { isLost: true };
  const isAnother = foundAnother(start, trace, { from: ask.endedAt, until: Infinity });
  return { isLost: isAnother, isUnread: false, from: ask.endedAt, to: trace.endedAt, ask };
}

/** The words of the question about the outfit, and that the choices are read again after it. */
export function compareOutfitQuestion(start, { trace }, wrong) {
  const ask = trace.follows.find(({ topic }) => topic === OUTFIT);
  if (!ask) return;
  const outfit = askedAbout(keptIn(start.outfitText, 'outfit')?.byKin[start.kin], 'outfit');
  compareWording(start, ask, { write: outfitQuestion, outfit }, wrong);
  if (!trace.isCut) compareLooks(trace, ask.endedAt, wrong);
  if (!trace.reads(KEPT.outfit.path).some((read) => didWork(read) && read.endedAt <= ask.at)) wrong('the outfit was asked without outfit.json');
}

/** A send with a reply that is in the record worked, for `kin end` too, whatever becomes of the two files and of the outfit's question. */
export function compareEnd({ how, goesOn, trace }, wrong) {
  if (how === 'reply' && goesOn && trace.end?.ok === false) wrong(`the run ends as failed after a reply: ${trace.end.message}`);
}

/** A damaged file is copied, word for word, before it is saved over, and no other is. */
function compareCopy({ copy, path }, trace, { text, isDamaged }, wrong) {
  const [copies, saves] = [trace.saves(copy), trace.saves(path)];
  if (copies.some((one) => one.text !== text) || (copies.length && !isDamaged)) wrong(`a copy of ${path} that should not be`);
  const copied = copies.findLast(didWork)?.endedAt;
  if (isDamaged && saves.some(({ at }) => !(at >= copied))) wrong(`a damaged ${path} was saved over without a copy`);
}

/** Why an answer that is not in its file may be missing, or null. The reads and saves of a very late reply have no time any more. */
function excuseOf({ copy, path }, trace, { start, from }) {
  if (trace.isCut) return 'the run ended';
  if (trace.saves(path).length) return 'it could not be saved';
  if (trace.saves(copy).length && !trace.saves(copy).some(didWork)) return 'the damaged file could not be copied';
  return from - start.t > HAS_TIME ? 'the reply came late' : null;
}

/** Without an answer that counts nothing is saved, and without a save the file is as the start found it, also when it is damaged. */
function compareUnsaved({ world }, trace, { path, text, isLost }, wrong) {
  const saves = trace.saves(path);
  if (isLost && saves.length) wrong(`${path} was saved, and no answer counts`);
  const isAsBefore = (world.files.get(path) ?? null) === text;
  if (!isAsBefore && !saves.some(({ isDone }) => isDone)) wrong(`${path} changed without a save`);
}

/** How the last questions about the outfit went, after one more to this Kin. A question about the place notes nothing. */
const notesAfter = (notes, { kin, ask, how }) => (ask ? { ...notes, [kin]: ask.end === 'failed' ? FAILED : how } : notes);

/** Every save comes after the answer and holds the whole right file. Whether one of them is in it now. */
function compareSaves(answers, saves, { rightNotes, from, to }, wrong) {
  const { path } = KEPT[answers.topic];
  if (saves.some(({ at }) => at < from)) wrong(`${path} was saved too early`);
  for (const save of saves) {
    const what = answers.wrongIn(new Map([[path, save.text]]), { from, to });
    if (what) wrong(what);
    const noted = inOrder(keptIn(save.text, answers.topic)?.lastQuestion ?? {});
    if (noted !== inOrder(rightNotes)) wrong(`the last questions went ${noted}, the rules say ${inOrder(rightNotes)}`);
  }
  return saves.some(({ isDone }) => isDone);
}

/** The same excuse. Without one the answer had to be saved. */
function checkedExcuse(excuse, what, wrong) {
  if (!excuse) wrong(what);
  return excuse;
}

/**
 * Judges what a start did with the file of `answers` (answers.mjs), and brings them to where it leaves the file. `said` is what the Kin
 * said, undefined when it says nothing clear, and `how` what is noted of the question: for the outfit alone. Returns what became of the
 * answer: 'saved', 'nothing new', 'no answer counts', or why it could not be saved.
 */
export function judgeKept(answers, { start, facts, said, how }, wrong) {
  const about = KEPT[answers.topic];
  const { path } = about;
  const { trace } = facts;
  const { kin } = start;
  const text = start[`${answers.topic}Text`];
  const before = keptIn(text, answers.topic);
  if (before === null) answers.byKin = {}; // nobody can read it any more
  compareCopy(about, trace, { text, isDamaged: before === null }, wrong);
  const answer = answerOf(answers.topic, { start, facts });
  const { isUnread, from, to, ask } = answer;
  compareUnsaved(start, trace, { path, text, isLost: answer.isLost }, wrong);
  if (answer.isLost) return 'no answer counts';
  const [old, notes] = [copyOf(answers.byKin), before === null ? {} : before.lastQuestion];
  answers.byKin = copyOf(old);
  answers.after(kin, ask?.end === 'failed' ? undefined : said, isUnread);
  const rightNotes = notesAfter(notes, { kin, ask, how });
  if (compareSaves(answers, trace.saves(path), { rightNotes, from, to }, wrong)) return 'saved';
  const missing = before === null ? 'it is damaged' : answers.wrongIn(new Map([[path, text]]), { from, to });
  const isNew = missing !== null || inOrder(rightNotes) !== inOrder(notes);
  answers.byKin = old;
  return isNew ? checkedExcuse(excuseOf(about, trace, { start, from }), `${path} does not hold the answer: ${missing ?? inOrder(rightNotes)}`, wrong) : 'nothing new';
}
