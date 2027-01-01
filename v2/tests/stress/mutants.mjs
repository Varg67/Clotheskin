// The battery itself: one rule of the clock is broken at a time, in a copy of the app, and a part must notice. The light
// and the test with the Kin have rules too: those the app's own tests must notice. What the panel does with a choice, and
// what a real run asks, e2e.mjs must notice: it needs the official `kin`, so without KIN_CLI that group is left out. What the panel
// says of the sleep panel-stories.mjs must notice. The rules of the place and the outfit are in mutants-clothes.mjs.
//   node v2/tests/stress/mutants.mjs [--group sleep [--share 2 --of 5]]   the second fifth of that group
import { join } from 'node:path';
import { copyOf } from './app-copy.mjs';
import { OF_THE_CLOTHES, OF_THE_CLOTHES_CARDS } from './mutants-clothes.mjs';
import { inParallel, runNode, runPart } from './parallel.mjs';
import { APP, openPart } from './part.mjs';

const GROUPS = [
  'clock', 'outfit', 'clothes', 'connection', 'notes', 'prompts', 'sleep', 'dream', 'cards', 'clothes-cards', 'dream-cards', 'regress', 'dream-regress', 'fixes-regress',
  'review-regress', 'panel',
];
const part = openPart({ app: APP, group: ['all', ...GROUPS], share: 1, of: 1 }, { shown: 48 });
if (part.share > part.of) throw new Error(`--share ${part.share}: there are only ${part.of}`);
const SCHEDULE = 'src/core/clock/schedule.js';
const CONFIG = 'src/core/clock/config.js';
const SETTINGS = 'src/core/clock/settings.js';
const RECORDS = 'src/core/clock/records.js';
const FAILURES = 'src/core/clock/failures.js';
const SEND = 'run/send.js';
const ASK = 'run/ask-kin.js';
const OUTFIT = 'run/check-outfit.js';
const SAVED_ANSWER = 'run/saved-answer.js';
const SAVED_BY_KIN = 'run/saved-by-kin.js';
const PLACE = 'run/place.js';
const RUN_FILES = 'run/files.js';
const READING = 'src/core/communication/ask.js';
const JSON_IN = 'src/core/communication/json.js';
const CHANGED_MIND = 'run/changed-mind.js';
const NOTES = 'src/core/communication/notes.js';
const NOTES_CONFIG = 'src/core/communication/config.js';
const SYNC_NOTES = 'run/sync-notes.js';
const TAKE_BACK = 'run/take-back.js';
const WANTED = 'run/wanted-notes.js';
const SCENE = 'run/scene.js';
const PROGRAM = 'run/program.js';
const KIN = 'run/kin.js';
const LIMITS = 'run/limits.js';
const LIGHT = 'src/core/connection/light.js';
const LIGHT_CONFIG = 'src/core/connection/config.js';
const KIN_TEST = 'run/test-kin.js';
const SLEEP = 'src/core/sleep/sleep.js';
const SLEEP_CONFIG = 'src/core/sleep/config.js';
const SLEEP_WORDS = 'src/core/sleep/question.js';
const WAKE_TIME = 'src/core/sleep/wake-time.js';
const SLEEP_FILE = 'run/sleep.js';
const FOLLOW_UP = 'run/follow-up.js';
const AFTER_SEND = 'run/after-send.js';
const DREAM_CHECK = 'run/check-dream.js';
const DREAM = 'src/core/dream/dream.js';
const DREAM_CONFIG = 'src/core/dream/config.js';
const DREAM_WORDS = 'src/core/dream/question.js';
const DREAM_TEXT = 'src/screen/dream-text.js';
const SLEEP_CARD = 'src/screen/sleep-card.js';
const CARDS = 'src/screen/cards.js';
const TEXTS = 'src/screen/texts.js';
const SCREEN = 'src/screen/main.js';
const LAST_REPLY = 'src/screen/last-reply.js';
const DIRECTIVE = 'src/core/communication/directive.js';
const FIELD = 'src/core/field.js';
const PLACE_MODEL = 'src/core/place/place.js';
const OUTFIT_MODEL = 'src/core/outfit/outfit.js';
const OUTFIT_WORDS = 'src/core/outfit/question.js';
const PLACE_WORDS = 'src/core/place/question.js';
const [BRIDGE, CHOICE, DRAW, STORE] = ['bridge', 'choice', 'draw', 'store'].map((name) => `src/screen/${name}.js`);

/** A file, what stands there once, and what it becomes. This one breaks nothing, so nobody may object to it. */
const NONE = [SCHEDULE, 'retrySlot ??', 'retrySlot ??'];
const OF_THE_CLOCK = [
  [SCHEDULE, 'state.lastSlot <= since', 'state.lastSlot < since'],
  [SCHEDULE, 'if (settings.run !== RUN.RUNNING) return null;', 'if (settings.run === RUN.STOPPED) return null;'],
  [SCHEDULE, 'retrySlot ??', 'null ??'],
  [SCHEDULE, 'return later(next, changedAt && slotAfter(changedAt));', 'return next;'],
  [SCHEDULE, 'next <= slot && state', 'next < slot && state'],
  [SCHEDULE, '&& state.lastSlot !== slot', ''],
  [SCHEDULE, 'slotAfter(since)', 'slotOf(since)'],
  [SCHEDULE, 'Math.floor(new Date(date)', 'Math.round(new Date(date)'],
  [SCHEDULE, 'b > a ? b : a', 'b > a ? a : b'],
  [CONFIG, 'WAITS_UPDATING = [30, 60]', 'WAITS_UPDATING = [15, 60]'],
  [CONFIG, 'WAITS = [15, 30]', 'WAITS = [30, 30]'],
  [CONFIG, 'WAITS = [15, 30]', 'WAITS = [15, 60]'],
  [CONFIG, 'WAITS_UPDATING = [30, 60]', 'WAITS_UPDATING = [30, 30]'],
  [FAILURES, 'problem === PROBLEM.UPDATING ? WAITS_UPDATING : WAITS', 'WAITS'],
  [FAILURES, '[STATUS.TOO_MANY]: PROBLEM.BUSY', '[STATUS.NOT_FOUND]: PROBLEM.NO_KIN, [STATUS.TOO_MANY]: PROBLEM.BUSY'],
  [FAILURES, 'if (timedOut) return PROBLEM.SLOW;', 'if (timedOut) return PROBLEM.UPDATING;'],
  [FAILURES, 'if (noKin) return PROBLEM.NO_KIN;', 'if (noKin) return PROBLEM.UPDATING;'],
  [RECORDS, 'state.failures + 1', '1'],
  [RECORDS, 'plus(entry.slot, retryAfter', 'plus(entry.at, retryAfter'],
  [RECORDS, 'retrySlot: null, problem: null });', 'problem: null });'],
  [ASK, 'when: (failure, tookMs) => isBrief(failure)', 'when: () => false && isBrief(failure)'],
  [ASK, 'limits) => twice(attempt', 'limits) => twice(() => twice(attempt, io, { until: 1e9, waitMs: 1 })'],
  [ASK, ' && tookMs < QUICK_FAILURE_MS', ''],
  [ASK, ' && failure.status !== STATUS.TOO_MANY', ''],
  [LIMITS, 'ASK_AGAIN_MS = 3000', 'ASK_AGAIN_MS = 70000'],
  [CONFIG, 'LOG_LENGTH = 24', 'LOG_LENGTH = 25'],
  [RECORDS, '[entry, ...state.log]', '[entry, ...state.log.slice(1)]'],
  [CONFIG, 'AHEAD_MAX = 15', 'AHEAD_MAX = 9000'],
  [FAILURES, 'waits[failures - 1]', 'waits[0]'],
  [FAILURES, '[STATUS.BAD_GATEWAY]: PROBLEM.UPDATING', '[STATUS.BAD_GATEWAY]: PROBLEM.BUSY'],
  [RECORDS, 'failures: 0, retrySlot: null, problem: null });', 'retrySlot: null, problem: null });'],
  [RECORDS, 'if (state.sending === null) return state;', 'return state;'],
  ['src/core/saved.js', ' && /^\\d{4}-/.test(v)', ''],
  [PROGRAM, 'isNewCount(settings, state, now) ? withoutFailures(state) : state', 'state'],
  [SEND, 'replied && await hasChangedMind(kinId, io) ? RESULT.DISCARDED : answer.result', 'answer.result'],
  [RECORDS, 'lastSlot: sending.slot, restUntil: null, sending', 'restUntil: null, sending'],
  [SEND, '  await save(sending);\n', ''],
  [SEND, '{ slot, at, kinId });', "{ slot, at, kinId: 'k1' });"],
  [SEND, '{ slot, at, kinId });', '{ slot, at, kinId: null });'],
  // the Kin of each send in the log
  [SEND, 'ms, result, kinId };', 'ms, result, kinId: null };'],
  [SEND, 'ms, result, kinId };', "ms, result, kinId: 'k1' };"],
  [SEND, 'ms, result, kinId };', 'ms, result, kinId: replied ? kinId : null };'],
  [RECORDS, 'result: RESULT.INTERRUPTED, kinId }', 'result: RESULT.INTERRUPTED, kinId: null }'], // a send that was cut off
  [RECORDS, 'result: RESULT.INTERRUPTED, kinId }', "result: RESULT.INTERRUPTED, kinId: 'k1' }"],
  [PROGRAM, 'result: RESULT.MISSED, count, kinId: null }', 'result: RESULT.MISSED, count, kinId: settings.kinId }'],
  [RECORDS, 'result: isText, kinId: orNull(isText)', 'result: isText, kinId: (v) => v === undefined || orNull(isText)(v)'],
  [CHANGED_MIND, 'chosen.kinId !== kinId', 'false'],
  [CHANGED_MIND, 'run !== RUN.RUNNING', 'false'],
  [CHANGED_MIND, 'catch { return false; }', 'catch { return true; }'],
  [CHANGED_MIND, 'answers.includes(true)', 'answers.every(Boolean)'],
  // the three files of the choices, and the settings they make
  [SETTINGS, 'since: [run.since, chosenKin.since]', 'since: [run.since, null]'],
  [SETTINGS, 'since: [run.since, chosenKin.since]', 'since: [chosenKin.since, null]'],
  [SETTINGS, 'changedAt: [run.changedAt, interval.changedAt]', 'changedAt: [run.changedAt, null]'],
  [SETTINGS, 'changedAt: [run.changedAt, interval.changedAt]', 'changedAt: [interval.changedAt, null]'],
  [SETTINGS, 'run.run === RUN.RUNNING && chosenKin.kinId === null ? RUN.STOPPED : run.run', 'run.run'],
  [SCHEDULE, '.sort().at(-1)', '.sort().at(0)'],
  [SCHEDULE, 'times.filter((iso) => believed(iso, now) !== null).sort().at(-1) ?? null', 'believed([...times].sort().at(-1), now)'],
  [SCHEDULE, 'times.filter((iso) => believed(iso, now) !== null).sort().at(-1) ?? null', 'believed(times[0] ?? times[1], now)'],
  [PROGRAM, 'openFile(readInterval, intervalText)', 'openFile(readInterval, intervalText) ?? readInterval(null)'],
  [PROGRAM, 'openFile(readChosenKin, chosenKinText)', "openFile(readChosenKin, chosenKinText) ?? { ...readChosenKin(null), kinId: 'k1' }"],
  // the safety lock
  [CONFIG, 'LOCKED_AFTER = 3', 'LOCKED_AFTER = 4'],
  [CONFIG, 'LOCKED_WAIT = 60', 'LOCKED_WAIT = 30'],
  [RECORDS, ' || personProblem(state) !== null', ''],
  [RECORDS, 'personProblem(failed) ?? problem', 'problem'],
  [RECORDS, 'sent.slice(0, failures)', 'sent.slice(0, 1)'],
  [RECORDS, 'sent.slice(0, failures)', 'sent'],
  [RECORDS, 'log.filter(({ result }) => result !== RESULT.MISSED)', 'log'],
  [FAILURES, ' || problem === PROBLEM.NO_KIN;', ';'],
  [SEND, 'once: isLocked(state)', 'once: false'],
  // the Play that ends it
  [PROGRAM, 'isNewCount(settings, state, now) ? withoutFailures(state)', 'isNewCount(settings, state, now) && state.failures < 3 ? withoutFailures(state)'],
  [SCHEDULE, 'state.lastSlot <= since', 'slotAfter(state.lastSlot) <= since'],
];
/** What the answers about the place and the outfit do, and what outfit.json notes of the last question. */
const OF_THE_ANSWERS = [
  [OUTFIT, 'if (reply === null) return LAST_QUESTION.FAILED;', ''],
  [OUTFIT, 'LAST_QUESTION.READ : LAST_QUESTION.UNREADABLE', 'LAST_QUESTION.READ : LAST_QUESTION.READ'],
  [OUTFIT, "result === PROBLEM.EMPTY ? '' : said", 'said'],
  [OUTFIT, 'if (!await hasChangedMind(kinId, io)) ', ''],
  [OUTFIT, '  howItWent,\n', ''],
  [SAVED_BY_KIN, '{ ...all[name], [kinId]: value }', '{ [kinId]: value }'],
  [SAVED_ANSWER, '...(howItWent && {', '...(howItWent && now && {'],
  [READING, '.some((values) => values.length === 1)', '.some((values) => values.length === 1 && values[0] !== null)'],
  [READING, '.some((values) => values.length === 1)', '.every((values) => values.length === 1)'],
  // the saved place in the question
  [PLACE, 'isCurrent(last) ? last.place : null', 'null'],
  [RUN_FILES, 'text = found;', 'void found;'],
  // an answer that leaves out whether it is the same
  [READING, '!isNamed(name, reply)', 'false'],
  [READING, '!isNamed(name, reply)', 'readAnswer(reply, fields)[name] === null'],
  [READING, "name.replaceAll('_', BETWEEN)", 'name'],
  [READING, '[\\\\s_\\\\\\\\\\\\p{Pd}]*', '[_\\\\\\\\\\\\p{Pd}]*'],
  [READING, '[\\\\s_\\\\\\\\\\\\p{Pd}]*', '[\\\\s_\\\\p{Pd}]*'],
  [FIELD, "text.toLowerCase().replace(/[\\s.]+/g, ' ').trim()", 'text'],
  [PLACE_MODEL, 'return isSameText(saved, place) ? YES : NO;', 'return NO;'],
  [PLACE_MODEL, ' || same === undefined', ' || same === undefined || same === null'],
  [OUTFIT_MODEL, 'text === null || isSameText(saved[part], text)', 'isSameText(saved[part], text)'],
  [OUTFIT_MODEL, 'Object.entries(worn).every(', 'Object.entries(worn).some('],
  // `same` in the place of what is saved
  [FIELD, "!isSameText(text, 'same')", "text !== 'same'"],
  [FIELD, "!isSameText(text, 'same')", "!text?.toLowerCase().startsWith('same')"], // "same ring"
  [FIELD, 'asked === undefined ? null : saved', 'saved'],
  [FIELD, 'asked === undefined ? null : saved', 'asked === undefined ? null : saved ?? text'],
  [FIELD, 'asked === undefined ? null : saved', 'asked === undefined || asked === NO ? null : saved'],
  [PLACE_MODEL, 'inFull(written, saved, said)', 'written'],
  [OUTFIT_MODEL, 'inFull(written[part], saved && saved[part], said)', 'written[part]'],
  [OUTFIT_MODEL, 'inFull(written[part], saved && saved[part], said)',
    "part === 'upper' ? written[part] : inFull(written[part], saved && saved[part], said)"],
  [OUTFIT_MODEL, 'inFull(written[part], saved && saved[part], said)',
    "part === 'lower' ? written[part] : inFull(written[part], saved && saved[part], said)"],
  [OUTFIT_MODEL, 'inFull(written[part], saved && saved[part], said)',
    "part === 'shoes' ? written[part] : inFull(written[part], saved && saved[part], said)"],
  [OUTFIT_MODEL, 'inFull(written[part], saved && saved[part], said)',
    "part === 'accessories' ? written[part] : inFull(written[part], saved && saved[part], said)"],
  // a yes with an explanation
  [FIELD, 'if (same !== YES_EXPLAINED) return same;', 'if (same !== YES_EXPLAINED) return same;\n  if (YES) return YES;'],
  [FIELD, 'if (same !== YES_EXPLAINED) return same;', 'if (same !== YES_EXPLAINED) return same;\n  if (YES) return null;'],
  [FIELD, 'text !== null && saved[field] !== null', 'saved[field] !== null'],
  [FIELD, 'text !== null && saved[field] !== null', 'text !== null'],
  [FIELD, '!isSameText(saved[field], text)', 'saved[field] !== text'],
  [FIELD, 'Object.entries(written).some(isOther)', 'Object.entries(written).every(isOther)'],
  [PLACE_MODEL, 'return checkedYes(same, { place: saved }, { place });', "return same === 'yes, explained' ? YES : same;"],
  [OUTFIT_MODEL, 'return checkedYes(same, saved, worn);', "return same === 'yes, explained' ? YES : same;"],
  [PLACE_MODEL, 'return checkedYes(same, { place: saved }, { place });', "return same === 'yes, explained' ? null : same;"],
  [OUTFIT_MODEL, 'return checkedYes(same, saved, worn);', "return same === 'yes, explained' ? null : same;"],
  [OUTFIT_MODEL, 'return checkedYes(same, saved, worn);', 'return checkedYes(same, saved, { upper: worn.upper, lower: worn.lower });'],
  [OUTFIT_MODEL, 'return checkedYes(same, saved, worn);',
    'return checkedYes(same, saved, { shoes: worn.shoes, accessories: worn.accessories });'],
  [OUTFIT_MODEL, 'sameOutfit(last, said, worn)',
    'sameOutfit(last, said, { upper, lower, shoes, accessories })'], // one piece is read before that
  [READING, 'options === STILL_SAME && options[said] === YES && explanation.trim()', 'options === STILL_SAME && options[said] === YES'],
  [READING, 'options === STILL_SAME && options[said] === YES && explanation.trim()',
    'options === STILL_SAME && options[said] === YES && value !== YES'], // "yes,"
  [READING, 'options === STILL_SAME && options[said] === YES && explanation.trim()', 'options === STILL_SAME && explanation.trim()'],
  [READING, 'if (filled.has(YES_EXPLAINED)) filled.delete(YES);', ''], // said twice, once with it
  [READING, 'if (filled.has(YES_EXPLAINED)) filled.delete(YES);', 'if (filled.has(YES)) filled.delete(YES_EXPLAINED);'],
  [DIRECTIVE, ']: STILL_SAME', ']: [...STILL_SAME]'],
];
const OF_THE_CONNECTION = [
  [LIGHT, 'if (!ok) return show(RED', 'if (!ok) return show(YELLOW'],
  [LIGHT, 'ms > SLOW_READ_MS', 'ms > SLOW_REPLY_MS'],
  [LIGHT, 'ms > SLOW_REPLY_MS', 'ms > SLOW_READ_MS'],
  [LIGHT, 'NEEDS_PERSON.includes(result) ? RED : YELLOW', 'YELLOW'],
  [LIGHT, 'if (isRunning && isLocked)', 'if (isLocked)'],
  [LIGHT, 'if (isRunning && isLocked) return show(RED, REASON.LOCKED);', ''],
  [LIGHT, 'return ready ? lightOfReply(ms) : show(YELLOW, REASON.NOT_READY);', 'return lightOfReply(ms);'],
  [LIGHT, 'if (reading.light === RED) return reading;', ''],
  [LIGHT, 'if (isAttached === false) return', 'if (!isAttached) return'],
  [LIGHT, 'if (!panel) return show(NONE, REASON.UNKNOWN);', 'if (!panel) return show(GREEN, REASON.GOOD);'],
  [LIGHT, '  if (!isRunning) return show(NONE, REASON.OFF);\n', ''],
  [LIGHT, '  if (saveFailed) return show(YELLOW, REASON.NOT_SAVED);\n', ''],
  [LIGHT, 'sending.light === GREEN ? worse(reading, sending) : sending', 'sending'],
  [LIGHT, 'sending.light === GREEN ? worse(reading, sending) : sending', 'worse(reading, sending)'],
  [LIGHT, 'if (!lastSend) return show(NONE, REASON.NO_SEND);', 'if (!lastSend) return show(GREEN, REASON.GOOD);'],
  [LIGHT, "  if (isStartMissing) return show(YELLOW, REASON.NO_START);\n", ''],
  [LIGHT, "  if (isDamaged) return show(YELLOW, REASON.DAMAGED);\n", ''],
  [LIGHT_CONFIG, "NEEDS_PERSON = ['denied', 'no_kin']", "NEEDS_PERSON = ['denied']"],
  [KIN_TEST, 'fields, noChat: true', 'fields, noChat: false'],
  [KIN_TEST, ', limits: TEST }', ' }'],
  [KIN_TEST, '{ result: PROBLEM.SLOW, ms', "{ result: 'ok', ms"],
  [KIN_TEST, 'Boolean(answer.fields?.ready)', "answer.result === 'ok'"],
  [KIN_TEST, '({ ok: true, message', "({ ok: result === 'ok', message"],
  [KIN_TEST, 'message: JSON.stringify({ result, ms, ready }) });', 'message: JSON.stringify({ result, ms, ready, text: result }) });'],
  [LIMITS, 'WATCHDOG_TEST_MS = LAST_END_TEST_MS - 2000', 'WATCHDOG_TEST_MS = LAST_END_TEST_MS + 2000'],
  [KIN, ' || CUT_ANSWER.test(stderr)', ''],
  [KIN, 'CUT_ANSWER.test(stderr)', 'exitCode === 1'],
  ['src/core/connection/question.js', "ready: ['yes', 'no']", "ready: ['yes']"],
];
/** What to tell and when, what is written of it, and the call itself. */
const OF_THE_NOTES = [
  [NOTES, 'text.length <= TELL_LENGTH', 'text.length < TELL_LENGTH'],
  [NOTES, 'hours > 0 && hours <= TELL_HOURS', 'hours >= 0 && hours <= TELL_HOURS'],
  [NOTES, 'hours <= TELL_HOURS', 'hours < TELL_HOURS'],
  [NOTES, 'last.sure && last.text === step.text', 'last.text === step.text'],
  [NOTES, 'last.text === step.text && !hasEnded(last)', 'last.text === step.text'],
  [NOTES, 'last.sure && last.text === step.text', 'last.sure'],
  [NOTES, 'hasEnded(told[key]) ? NOTE_STEP.FORGET : NOTE_STEP.TAKE_BACK', 'NOTE_STEP.TAKE_BACK'],
  [NOTES, 'hasEnded(told[key]) ? NOTE_STEP.FORGET : NOTE_STEP.TAKE_BACK', 'NOTE_STEP.FORGET'],
  [NOTES, '(step.do === NOTE_STEP.TAKE_BACK || step.text === last.text)', 'true'],
  [NOTES, ' && last.failed.at <= latest', ''],
  [NOTES, '[...over, ...tells]', '[...tells, ...over]'],
  [NOTES, 'Object.values(KEYS).map(', 'Object.values(KEYS).slice(1).map('],
  // the yes that is read again before a note
  [SYNC_NOTES, 'readRun(run).run === RUN.RUNNING && ', ''],
  [SYNC_NOTES, ' && readChosenKin(chosenKin).kinId === kinId', ''],
  [SYNC_NOTES, 'isSelected && settings.run === RUN.PAUSED ?', 'false ?'],
  [PROGRAM, 'isRunning ? readWanted(() => giveNotes(known), io.log) : NOTHING_WANTED', 'readWanted(() => giveNotes(known), io.log)'],
  [SCENE, 'last.failed.times + 1', '1'],
  [SYNC_NOTES, '    await save(note, NOTE.SAVE_MS);\n', ''],
  [SYNC_NOTES, "[endOf(NOTE_MARGIN_MS), last?.until ?? ''].sort().at(-1)", 'endOf(NOTE_MARGIN_MS)'],
  [SYNC_NOTES, "step.key));\n    await save(null);", 'step.key));'],
  [SYNC_NOTES, 'until: endOf(0), sure: true', 'until: endOf(0), sure: false'],
  [WANTED, 'outside the limits: ${key}`', 'outside the limits: ${key} ${JSON.stringify(entries)}`'],
  [SCENE, '      await write(io, FILES.SCENE_DAMAGED, text, NOTE.SAVE_MS);\n', ''],
  [SYNC_NOTES, '[...others, settings.kinId]', '[settings.kinId]'],
  [LIMITS, 'START_MS: LAST_READ_BEFORE_MS - 2000', 'START_MS: LAST_READ_BEFORE_MS + 30000'],
  [LIMITS, 'NOTE_MARGIN_MS = MINUTE_MS', 'NOTE_MARGIN_MS = 0'],
  [KIN, "'--ttl', String(hours), text]", 'text]'],
  [KIN, "'--key', key, '--ttl', String(hours)", "'--ttl', String(hours)"],
  [KIN, "'--key', key, '--ttl', '0']", "'--key', key, '--ttl', '1', '-']"],
  [KIN, "['tell', '--kin', kinId, '--key', key, '--ttl', '0']", "['tell', '--key', key, '--ttl', '0']"],
  // a module that fails takes nothing back
  [WANTED, 'unknown: Object.values(KEYS)', 'unknown: []'],
  [WANTED, 'if (![Object.prototype, null].includes(Object.getPrototypeOf(found)))', 'if (false)'],
  [WANTED, 'found.catch(() => {});', ''],
  [WANTED, 'entries.filter(isGoodNote)), unknown }', 'entries.filter(isGoodNote)), unknown: [] }'],
  [WANTED, "log('refused: the notes could not be made');", ''],
  [NOTES, ' && (hasEnded(told[key]) || !unknown.includes(key))', ''],
  [NOTES, '(hasEnded(told[key]) || !unknown.includes(key))', '!unknown.includes(key)'],
  [SYNC_NOTES, 'isSelected ? wanted : NOTHING_WANTED', 'wanted'],
  // an end that a clock wrote while it was ahead
  [NOTES, ' && last.until <= latestEnd(step.hours)', ''],
  [NOTES, 'hours * HOUR_MS + NOTE_END_SPARE_MS', 'NOTE_END_SPARE_MS'],
  [NOTES_CONFIG, 'NOTE_END_SPARE_MS = HOUR_MS', 'NOTE_END_SPARE_MS = 3 * HOUR_MS'],
  [NOTES_CONFIG, 'NOTE_END_SPARE_MS = HOUR_MS', 'NOTE_END_SPARE_MS = 0'],
  // what no longer holds is taken back before the question, and never for long
  [SEND, ', ready: notes.ready', ''],
  [TAKE_BACK, '  if (!await isAllowed) return;\n', ''],
  [TAKE_BACK, 'io.kin.takeBack(kinId, step.key, msLeft())', 'io.kin.takeBack(kinId, step.key)'],
  [TAKE_BACK, 'scene.save(endsAt, msLeft)', 'scene.save(endsAt)'],
  [TAKE_BACK, "    if (ms <= 0) throw new Error('no time is left before the question');\n", ''],
  [TAKE_BACK, 'ms <= 0', 'ms < 0'],
  [SYNC_NOTES, '{ until: NOTE.TELL_MS }', '{ until: 91000 }'],
  [LIMITS, 'TAKE_BACK_MAX_MS = 8000', 'TAKE_BACK_MAX_MS = 12000'],
  [TAKE_BACK, 'if (isTooLate || ', 'if ('],
  [TAKE_BACK, '  for (const step of steps) change(step, unsure(step));\n', ''],
  [TAKE_BACK, 'withRefusal(unsure(step), step, last[step.key], io.now())', 'unsure(step)'],
  [TAKE_BACK, 'step.do === NOTE_STEP.TAKE_BACK', 'step.do !== NOTE_STEP.FORGET'],
  [TAKE_BACK, '    await scene.save(NOTE.SAVE_MS).catch(() => {});', '    '],
  [PROGRAM, 'finally { await notes.over(); }', 'finally { notes.over(); }'],
];
/** The sleep: what an answer saves, how long the app rests, what follows, and what the Kin is told. */
const ASKED = 'isOutfitAsked: last.isAsleep && last.isOutfitAsked';
/** What a yes goes on with after a no: the same sleep as it was, and the outfit is asked once more. */
const OF_THE_SAME_SLEEP = [
  [SLEEP, `, ${ASKED}`, ''], // once in a sleep, as before 31 December 2026
  [SLEEP, ASKED, 'isOutfitAsked: false'], // after every yes
  [SLEEP, ASKED, 'isOutfitAsked: last.isAsleep'], // as if the second yes had asked for it
  [SLEEP, ASKED, 'isOutfitAsked: (last.isAsleep || last.wakeAt > slot) && last.isOutfitAsked'], // not with an hour still to come
  [SLEEP, ASKED, 'isOutfitAsked: (last.isAsleep || last.wakeQuestions >= WAKE_QUESTIONS_MAX) && last.isOutfitAsked'],
  [SLEEP, ASKED, `${ASKED}, ...(!last.isAsleep && { wakeAt: null })`],
  [SLEEP, ASKED, `${ASKED}, ...(!last.isAsleep && { wakeQuestions: 0 })`],
  [SLEEP, ASKED, `${ASKED}, ...(!last.isAsleep && { since: slot })`],
  [SLEEP, ASKED, `${ASKED}, ...(!last.isAsleep && { dreamQuestions: 0 })`],
  [SLEEP, 'isAsleep: false, ...checked }', 'isAsleep: false, isOutfitAsked: false, ...checked }'], // at the no already
];
const OF_THE_SLEEP = [
  ...OF_THE_SAME_SLEEP,
  // the rest
  [SEND, 'withRest(withoutFailures(withEntry(sent, entry)), sleep.rest(asleep))', 'withoutFailures(withEntry(sent, entry))'],
  [SLEEP, 'said === YES && last?.isAsleep ? stillToCome', 'said === YES && last ? stillToCome'],
  [SLEEP, 'said === YES && last?.isAsleep ? stillToCome', 'last?.isAsleep ? stillToCome'],
  [SCHEDULE, 'restOf(settings, state, now) ?? plus(lastSlot', 'plus(lastSlot'],
  [SCHEDULE, 'lastSlot !== null && !isNewCount(settings, state, now)', 'lastSlot !== null && (state.restUntil !== null || !isNewCount(settings, state, now))'],
  [SCHEDULE, 'isNewCount(settings, state, now) ? null : believed(state.restUntil', 'believed(state.restUntil'],
  [SCHEDULE, 'believed(state.restUntil, now, AHEAD_MAX + REST_MAX)', 'state.restUntil'],
  [SCHEDULE, 'AHEAD_MAX + REST_MAX', 'REST_MAX'],
  [RECORDS, 'slotFrom(until)', 'slotOf(until)'],
  [RECORDS, 'lastSlot: sending.slot, restUntil: null, sending', 'lastSlot: sending.slot, sending'],
  [SEND, 'isKept ? place.said(text) : { asleep: null }', 'replied ? place.said(text) : { asleep: null }'],
  [SEND, 'await save(after);', 'await save({ ...after, restUntil: null });\n  if (after.restUntil) await save(after);'],
  [PLACE, 'known: [known()]', 'known: []'],
  // one sleep, and its end
  [SLEEP_CONFIG, 'SAME_SLEEP_MS = 90 *', 'SAME_SLEEP_MS = 105 *'],
  [SLEEP, '<= SAME_SLEEP_MS', '< SAME_SLEEP_MS'],
  [SLEEP, '!isSameSleep(last, slot)', '!isSameSleep({ ...last, until: last.until && last.checkedAt }, slot)'],
  [ // from the first no, as before
    [SLEEP, '? { until: endOf(last, slot) }', '? { until: endOf(last, slot), awakeSince: slot }'],
    [SLEEP, '!isSameSleep(last, slot)', '!isSameSleep({ ...last, until: last.awakeSince ?? null }, slot)'],
  ],
  [SLEEP, 'wakeAt !== null && wakeAt > checkedAt && wakeAt <= slot ? wakeAt : slot', 'slot'],
  [SLEEP, ' && wakeAt <= slot', ''],
  [SLEEP, 'end < since ? since : end', 'end'],
  [SLEEP, 'const end = last?.isAsleep ?', 'const end = last?.since ?'],
  [SLEEP, 'wakeAt: stillToCome(last.wakeAt, slot),', 'wakeAt: last.wakeAt,'],
  [SLEEP, 'wakeAt > slot ? wakeAt : null', 'wakeAt >= slot ? wakeAt : null'],
  [SLEEP, 'last && { ...last, status', 'last && { ...last, isAsleep: false, status'],
  [SLEEP, 'status: ANSWER_STATUS.UNCONFIRMED };', 'status: last.status };'],
  // how long it counts
  [SLEEP_CONFIG, 'COUNTS_MS = 12 *', 'COUNTS_MS = 13 *'],
  [SLEEP, 'Math.max(checked, Date.parse(saved.wakeAt))', 'checked'],
  [SLEEP, ' && checked <= at + ANSWER_AHEAD_MAX_MS', ''],
  [SLEEP, 'checked <= at +', 'checked < at +'],
  // the hour of waking up
  [SLEEP, 'restAfter = (last, said, slot, tz) => (tz && said', 'restAfter = (last, said, slot, tz) => (said'],
  ...[11, 13, 14].map((hours) => [CONFIG, 'REST_MAX = 12 *', `REST_MAX = ${hours} *`]),
  [WAKE_TIME, 'ms < start + maxMin', 'ms <= start + maxMin'],
  [WAKE_TIME, 'minuteText === undefined && half === undefined', 'hourText === undefined'], // "7" for 07:00
  [WAKE_TIME, 'minuteText === undefined && half === undefined', 'minuteText === undefined'], // no "7 AM"
  [WAKE_TIME, '[:hH]', ':'],
  [WAKE_TIME, '[:hH]', '[:h]'],
  [WAKE_TIME, '(?::[0-5]\\d)?[hH]?)?', '[hH]?)?'],
  [WAKE_TIME, '(?::[0-5]\\d)?[hH]?)?', '(?::[0-5]\\d)?)?'], // "07:30h"
  [WAKE_TIME, '([AaPp])\\.?\\s?[Mm]\\.?', '([AaPp])[Mm]'],
  [WAKE_TIME, '([AaPp])\\.?\\s?[Mm]\\.?', '([AaPp])\\.?[Mm]\\.?'], // "a. m."
  [WAKE_TIME, '([AaPp])', '([ap])'],
  [WAKE_TIME, '(?:\\s*(', '(?:\\s+('],
  // the words and the numbers around it
  [WAKE_TIME, 'readTime(text ??', "readTime(text?.replace(TIME, '').length > 1 ? '' : text ??"],
  [WAKE_TIME, 'others.length > 0 || ', ''], // "07:00-07:30"
  [WAKE_TIME, " || /\\p{N}/u.test(text.replace(TIME, ''))", ''],
  [WAKE_TIME, 'new Set([...text.matchAll(TIME)].map(minuteIn))', '[...text.matchAll(TIME)].map(minuteIn)'],
  [WAKE_TIME, '[...text.matchAll(TIME)].map(minuteIn)', '[...text.matchAll(TIME)].map(minuteIn).filter((one) => one !== null)'],
  [WAKE_TIME, '(?<![\\p{L}\\p{N}])', ''],
  [WAKE_TIME, '(?![\\p{L}\\p{N}])', ''],
  [WAKE_TIME, "(half.toLowerCase() === 'p' ? HALF_DAY_H : 0)", '0'],
  [WAKE_TIME, '(said % HALF_DAY_H) +', 'said +'],
  [WAKE_TIME, 'isHour && ', ''],
  [WAKE_TIME, 'const clock = wallClock(tz);', "const clock = tz && wallClock('UTC');"],
  [WAKE_TIME, ' || (step < DAY_M / 2 && forward(wanted, shown) < step)', ''],
  [SLEEP_FILE, 'wakeTime(text, { slot,', 'wakeTime(text, { slot: io.now().toISOString(),'],
  [SLEEP_CONFIG, 'WAKE_QUESTIONS_MAX = 3', 'WAKE_QUESTIONS_MAX = 4'],
  [SLEEP_CONFIG, 'WAKE_QUESTIONS_MAX = 3', 'WAKE_QUESTIONS_MAX = 2'],
  [SLEEP, 'entry.wakeQuestions + 1 }', 'entry.wakeQuestions + (wakeAt ? 1 : 0) }'],
  [FOLLOW_UP, ' || result === PROBLEM.EMPTY', ''],
  [FOLLOW_UP, ' && !await hasChangedMind(kinId, io)', ''],
  [FOLLOW_UP, 'once: true', 'once: false'],
  // what follows a send
  [SLEEP, 'if (tz && entry.wakeAt', 'if (entry.wakeAt'],
  [SLEEP, 'entry.isOutfitAsked ? FOLLOWS.NOTHING : FOLLOWS.OUTFIT', 'FOLLOWS.NOTHING'],
  [SLEEP, 'entry?.isAsleep ? { ...entry, isOutfitAsked: true } : entry', 'entry'],
  [SLEEP, 'entry?.isAsleep ? FOLLOWS.NOTHING : FOLLOWS.OUTFIT', 'FOLLOWS.OUTFIT'],
  [SLEEP, 'entry?.isAsleep ? FOLLOWS.NOTHING : FOLLOWS.OUTFIT', 'said === NO ? FOLLOWS.OUTFIT : FOLLOWS.NOTHING'],
  [SLEEP_FILE, 'if (said === YES) return FOLLOWS.NOTHING;', ''],
  [SLEEP_FILE, 'follows = hasTimeToAsk(io) ?', 'follows = true ?'],
  [AFTER_SEND, '  if (answered.follows === FOLLOWS.OUTFIT)', '  if (answered.follows !== FOLLOWS.NOTHING)'],
  // the file
  [LIMITS, 'SLEEP_WAIT_MS = 2000', 'SLEEP_WAIT_MS = 5000'],
  [LIMITS, 'SLEEP_WAIT_MS = 2000', 'SLEEP_WAIT_MS = 0'],
  [SAVED_BY_KIN, 'file ??= opened(', "if (!file) throw new Error('not read');\n        file ??= opened("],
  [RUN_FILES, 'return read(io, path);', 'return read(io, path).catch(() => null);'],
  [SAVED_BY_KIN, 'if (!saved) await save(damagedPath, text, io);', ''],
  [SAVED_BY_KIN, 'saved?.[key][kinId] ?? null', 'Object.values(saved?.[key] ?? {})[0] ?? null'],
  [SAVED_BY_KIN, '{ ...all[name], [kinId]: value }', '{ [kinId]: value }'],
  [SEND, '  await save(after);\n', '  if (isKept) await sleep.keep(asleep);\n  await save(after);\n'],
  // the words, and the note
  [SLEEP_WORDS, '!entry?.isAsleep || !clock', 'true'],
  [SLEEP_WORDS, '!entry?.isAsleep || !clock', '!entry?.since || !clock'],
  [SLEEP_WORDS, "entry.wakeAt === null ? ''", "true ? ''"],
  [SLEEP_WORDS, "known: ['You are asleep.'],", ''],
  [PLACE_WORDS, ', and are you asleep?', ', and are you there?'],
  [PLACE_WORDS, 'answer yes in same_place and copy it.', 'answer yes and copy it.'],
  [SLEEP_WORDS, 'Your last sleep was from', 'You slept from'],
  [SLEEP_WORDS, 'entry.until === null || !clock', 'entry.since === null || !clock'],
  [SLEEP_WORDS, '  if (now.getTime() >= Date.parse(entry.until) + NOTE_HOURS * HOUR_MS) return null;\n', ''],
  [SLEEP_CONFIG, 'NOTE_HOURS = 12', 'NOTE_HOURS = 11'],
  [SLEEP_FILE, "throw new Error('not read')", 'return null'],
  [SLEEP_FILE, 'return readSleeps(text).sleeps[kinId] ?? null;', 'try { return readSleeps(text).sleeps[kinId] ?? null; } catch { return null; }'],
  [SLEEP_FILE, 'readSleeps(text).sleeps[kinId] ?? null', 'Object.values(readSleeps(text).sleeps)[0] ?? null'],
  // what is told to nobody
  [FOLLOW_UP, '  const hasReply', '  io.log(String(text));\n  const hasReply'],
  [SEND, '  await save(after);\n', '  await save(after);\n  io.log(String(text));\n'],
];
/** The dream: when it is asked, what a reply does, how it is counted, and how the Kin is told of it. */
const OF_THE_DREAM = [
  // when it is asked
  ...[2, 4].flatMap((hours) => ['DREAM_SLEEP_MS', 'DREAM_ASK_MS'].map((name) => [DREAM_CONFIG, `${name} = 3 *`, `${name} = ${hours} *`])),
  ...[2, 4].map((times) => [DREAM_CONFIG, 'DREAM_QUESTIONS_MAX = 3', `DREAM_QUESTIONS_MAX = ${times}`]),
  [DREAM, 'sleep.dreamQuestions >= DREAM_QUESTIONS_MAX', 'false'],
  [DREAM, 'sleep.dream !== null || ', ''],
  [DREAM, '>= DREAM_SLEEP_MS;', '> DREAM_SLEEP_MS;'], // also for what a sleep does to the dream of before
  [DREAM, 'ago <= DREAM_ASK_MS', 'ago < DREAM_ASK_MS'],
  [DREAM, 'ago >= 0 && ', ''], // a clock that was ahead
  [SLEEP, 'if (said === NO && isDreamDue)', 'if (said !== YES && isDreamDue)'],
  [SLEEP, 'if (said === NO && isDreamDue) return FOLLOWS.DREAM;', ''],
  [SLEEP_FILE, 'isDreamDue(last, slot)', 'isDreamDue(last, io.now())'],
  [SLEEP_FILE, 'follows = hasTimeToAsk(io) ?', 'follows = said === NO || hasTimeToAsk(io) ?'], // counted without time left
  // how it is counted
  [SLEEP, 'dreamQuestions: entry.dreamQuestions + 1', 'dreamQuestions: 1'],
  [SLEEP_FILE, ', [FOLLOWS.DREAM]: withDreamAsked', ''],
  [[SLEEP_FILE, ', [FOLLOWS.DREAM]: withDreamAsked', ''], [SLEEP_FILE, 'withDream(entry, dream)', 'withDreamAsked(withDream(entry, dream))']], // only with its reply
  [SLEEP, 'return { ...last, until: null,', 'return { ...last, dream: null, until: null,'],
  [SLEEP, 'return { ...last, until: null,', 'return { ...last, dreamQuestions: 0, until: null,'],
  [SLEEP, 'return { ...NO_SLEEP, since: slot,', 'return { ...NO_SLEEP, dream: last?.dream ?? null, since: slot,'],
  [SLEEP, 'return { ...NO_SLEEP, since: slot,', 'return { ...NO_SLEEP, dreamQuestions: last?.dreamQuestions ?? 0, since: slot,'],
  // in the run
  [SLEEP_FILE, 'return follows === FOLLOWS.DREAM ? FOLLOWS.OUTFIT : follows;', 'return follows;'],
  [SLEEP_FILE, 'return follows === FOLLOWS.DREAM ? FOLLOWS.OUTFIT : follows;', 'return follows === FOLLOWS.DREAM ? FOLLOWS.NOTHING : follows;'],
  [AFTER_SEND, '  if (answered.follows === FOLLOWS.OUTFIT)', '  if ([FOLLOWS.OUTFIT, FOLLOWS.DREAM].includes(answered.follows))'],
  [FOLLOW_UP, ' || result === PROBLEM.EMPTY', ''],
  [FOLLOW_UP, ' && !await hasChangedMind(kinId, io)', ''],
  [FOLLOW_UP, 'once: true', 'once: false'],
  [DREAM_CHECK, 'if (reply === null ||', "if (reply === null) { await sleep.keepDream({ said: 'unknown', text: null }); return; }\n  if ("],
  // a reply that cannot be read is none
  [DREAM_CHECK, ' || !isReadable(reply, question.fields)', ''],
  [DREAM_CHECK, '!isReadable(reply, question.fields)', '!isReadable(reply, question.fields) && !reply'], // only an empty one
  [DREAM_CHECK, '!isReadable(reply, question.fields)', "!isReadable(reply, question.fields) && !reply.includes('dreamed')"], // half a template
  [DREAM_CHECK, '!isReadable(reply, question.fields)', "Object.values(readCheck(reply, question.fields)).every((said) => said === null || typeof said === 'symbol')"], // "unknown"
  [DREAM_CHECK, '  const { dreamed,', '  io.log(reply);\n  const { dreamed,'],
  // what a reply does
  [DREAM, 'if (dreamed === NO) return { said: NO, text: null };', ''],
  [DREAM, 'if (dreamed === NO)', 'if (dreamed === NO && dream === null)'],
  [DREAM, ' || dreamed === LEFT_OUT', ''],
  [DREAM, '(dreamed === YES || dreamed === LEFT_OUT) && ', ''],
  [DREAM, ' && !isSameText(dream, NO_DREAM)', ''],
  [DREAM, '!isSameText(dream, NO_DREAM)', 'dream !== NO_DREAM'], // "None."
  [DREAM, '!isSameText(dream, NO_DREAM)', "!dream.toLowerCase().includes('no')"],
  [READING, "name.includes('_') ? name", "true ? name"], // the word alone, in the dream
  [READING, '|(?:^|${SIGN})${word}${SIGNS_IN_NAME}:', ''],
  [READING, '${QUOTE}${SIGNS_IN_QUOTES}${word}${SIGNS_IN_QUOTES}${QUOTE}|', ''],
  [READING, "SIGNS_IN_NAME = '[^\\\\p{L}\\\\p{N}:]*'", "SIGNS_IN_NAME = '\\\\s*'"], // "dream-ed"
  [READING, "SIGNS_IN_NAME = '[^\\\\p{L}\\\\p{N}:]*'", "SIGNS_IN_NAME = '[^\\\\p{L}\\\\p{N}\\\\s:]*'"], // "dr eamed"
  [READING, "SIGNS_IN_NAME = '[^\\\\p{L}\\\\p{N}:]*'", "SIGNS_IN_NAME = '[^\\\\p{L}\\\\p{N}]*'"], // the dream "Ed"
  [READING, "const QUOTE = `[${CLEAR_KINDS.join('')}]`", "const QUOTE = '\"'"], // curly ones
  [READING, "asField(name), 'iu'", "asField(name), 'u'"],
  // the file
  [SLEEP, '  dreamQuestions: isCount,', '  dreamQuestions: (v) => v === undefined || isCount(v),'],
  [SLEEP, 'dream: orNull((v) =>', 'dream: orNull((v) => v === undefined ||'],
  [SLEEP, ' && (v.said === YES) === (v.text !== null)', ''],
  [SLEEP, '  earlierDream: orNull(', '  earlierDream: (v) => v === undefined || orNull('],
  // the dream that counts, after a nap
  [DREAM, ' && !isLong(sleep)', ''], // kept after a long sleep
  [DREAM, ' && isStillTold(earlierDream, at)', ''], // kept past its 12 hours
  [DREAM, '< Date.parse(until) + DREAM_NOTE_HOURS', '<= Date.parse(until) + DREAM_NOTE_HOURS'],
  [SLEEP_FILE, 'dreamNow(before, slot)', 'null'],
  [SLEEP_FILE, 'dreamNow(before, slot)', 'dreamNow(before && { ...before, earlierDream: null }, slot)'], // lost at the second nap
  [SLEEP_FILE, 'dreamNow(before, slot)', 'dreamNow(before, slot) ?? before?.earlierDream ?? null'], // kept when it is over
  [SLEEP_FILE, 'dreamNow(before, slot)', 'dreamNow(before, slot) && { ...dreamNow(before, slot), until: before.until }'], // 12 hours more
  [SLEEP_FILE, 'dreamNow(before, slot)', 'before?.dreamQuestions ? dreamNow(before, slot) : null'],
  [DREAM, 'dream.text !== null) return', 'dream.text !== null && isStillTold({ until }, at)) return'], // the own one, over
  [DREAM, 'if (!sleep || sleep.until === null) return null;', 'if (!sleep) return null;'], // while it sleeps again
  [SLEEP_FILE, 'return readSleeps(text).sleeps[kinId] ?? null;', // given to another Kin
    'const { sleeps } = readSleeps(text);\n      const other = Object.values(sleeps).find((one) => one.earlierDream);\n'
    + '      return sleeps[kinId] && { ...sleeps[kinId], earlierDream: sleeps[kinId].earlierDream ?? other?.earlierDream ?? null };'],
  // a text of more than 300 signs
  [READING, ".join('')) + GOES_ON", ".join(''))"],
  [READING, '(words ? words[1]', '(false ? words[1]'], // in the middle of a word
  [READING, "characters.slice(0, room).join('')) + GOES_ON", "'') + GOES_ON"], // a first word without an end
  [READING, ".join('')) + GOES_ON", ".join('')) + ' ' + GOES_ON"],
  [READING, 'room = ANSWER_LENGTH - GOES_ON.length', 'room = ANSWER_LENGTH'],
  [READING, 'characters.length <= ANSWER_LENGTH', 'characters.length < ANSWER_LENGTH'],
  [READING, 'const characters = [...text];', "const characters = text.split('');"], // a sign that takes two places
  [READING, 'characters.slice(0, room + 1)', 'characters.slice(0, room)'], // the word that just fits
  [READING, '/^(.*\\S)\\s/su', '/^(.*\\S) /su'], // a line break behind a word
  [READING, '/^(.*\\S)\\s/su', '/^(.*\\S)\\s/u'], // and one between words
  // the words of the question
  [DREAM_WORDS, 'You slept from about', 'You slept from'],
  [DREAM_WORDS, "wallClock(tz);\n", "wallClock('UTC');\n"],
  [DREAM_WORDS, "      '- The scene told of one: that dream.',\n", ''],
  // the note
  [DREAM_CONFIG, 'DREAM_NOTE_HOURS = 12', 'DREAM_NOTE_HOURS = 11'],
  [DREAM_WORDS, 'Earlier, while you slept, you dreamed this:', 'In your last sleep you dreamed this:'],
  [DREAM_WORDS, ' || !isStillTold(dream, now)', ''],
  [DREAM, "[.?!…][\"'\\p{Pf}\\p{Pe}]*$", '[.?!][\"\'\\p{Pf}\\p{Pe}]*$'],
  [DREAM, "[\"'\\p{Pf}\\p{Pe}]*$", '$'],
  [DREAM, 'ENDED.test(line) ? line : `${line}.`', '`${line}.`'],
  [WANTED, '[KEYS.DREAM]: madeApart(() => dreamNote(sleep, now))', '[KEYS.DREAM]: null'],
  [WANTED, 'madeApart(() => dreamNote(sleep, now))', 'tz && madeApart(() => dreamNote(sleep, now))'],
  [WANTED, '{ [KEYS.SLEEP]: madeApart(() => sleepNote(sleep, { now, tz })), [KEYS.DREAM]: madeApart(() => dreamNote(sleep, now)) }',
    '{ [KEYS.DREAM]: madeApart(() => dreamNote(sleep, now)), [KEYS.SLEEP]: madeApart(() => sleepNote(sleep, { now, tz })) }'],
];
/** What the panel says of a dream. */
const OF_THE_DREAM_CARDS = [
  [DREAM_TEXT, "'No dream remembered.'", "'No dream.'"],
  [DREAM_TEXT, "'The dream is not known.'", "'No dream remembered.'"],
  [DREAM_TEXT, 'has not told a dream yet.', 'has told no dream.'],
  [DREAM_TEXT, 'return isDue ?', 'return true ?'],
  [DREAM_TEXT, 'return isDue ?', 'return false ?'],
  [DREAM, 'sleep.dreamQuestions >= DREAM_QUESTIONS_MAX', 'false'],
  [DREAM, 'ago <= DREAM_ASK_MS', 'true'],
  [DREAM, 'isLong(sleep) && ago >= 0', 'ago >= 0'], // a nap
  [DREAM, 'if (!sleep || sleep.until === null) return null;', 'if (!sleep) return null;'], // while it sleeps again
  [DREAM_TEXT, 'text: dreamSentence(dream.text)', 'text: dream.text'],
  [SLEEP_CARD, "$('sleep-parts').hidden = dream === null;", ''],
  [SLEEP_CARD, "setText('dream', dream ? dream.text : '');", "$('dream').innerHTML = dream ? dream.text : '';"],
  // the dream of an earlier sleep
  [DREAM_TEXT, 'dreamNow(sleep, new Date(', 'dreamNow(sleep && { ...sleep, earlierDream: null }, new Date('],
  [SLEEP_CARD, "setText('dream-note', dream ? dream.note : '');", ''],
  [DREAM_TEXT, 'From the sleep that ended at about', 'From the sleep until about'],
  [DREAM_TEXT, 'times.when(dream.until, now)', 'times.when(sleep.until, now)'],
  [SLEEP_CARD, 'toldDream(saved, near)', 'toldDream(saved, view)'], // with the day beside the hour
  [DREAM_TEXT, 'dreamNow(sleep, new Date(kindroidTime(now, view)))', 'dreamNow(sleep, sleep && sleep.until)'], // longer than 12 hours
  [DREAM_TEXT, 'dream.isEarlier ? `From', 'true ? `From'],
  ['screen/index.html', '<dd id="dream-note" class="muted small">', '<dd id="dream-note" class="muted">'],
  // a promise to ask again, of an app that asks nothing
  [CARDS, '(isRunning(view) ? ` The app asks', "(view.settings?.run !== 'stopped' ? ` The app asks"],
  [CARDS, '(isRunning(view) ? ` The app asks', "(view.settings?.run !== 'paused' ? ` The app asks"],
  [CARDS, '(isRunning(view) ? ` The app asks', '(view.settings ? ` The app asks'],
  [CARDS, '(isRunning(view) ? ` The app asks', '(false ? ` The app asks'],
  [CARDS, 'isRunning(view) ? `, and asks again ${card.again}` : \'\'', '`, and asks again ${card.again}`'],
  // the name of another Kin than the chosen one
  [TEXTS, "if (kinId === null || kinId === view.kinId) return '';", "return '';"],
  [TEXTS, ' || kinId === view.kinId) return', ') return'], // for the chosen one too
  [TEXTS, 'atStart(NAMELESS)', "'A Kin'"],
  [TEXTS, 'whomText(kinId, view) + (', "(result === RESULT.OK ? whomText(kinId, view) : '') + ("], // a failed send
  [DRAW, 'logLine(last, view)', 'logLine({ ...last, kinId: view.kinId }, view)'], // only in the list
  [DRAW, 'logLine(entry, view)', 'logLine({ ...entry, kinId: view.kinId }, view)'], // only in "Last send"
  ['screen/index.html', '<dt>Dream</dt>', '<dt>Dreamed</dt>'],
];
/** What the panel says of the sleep. */
const OF_THE_CARDS = [
  [SLEEP_CARD, "none: 'Sleep not known'", "none: 'No sleep yet'"],
  [SLEEP_CARD, 'if they are asleep.', 'how they sleep.'],
  [SLEEP_CARD, "damaged: 'The saved sleeps are damaged'", "damaged: 'The saved sleep is damaged'"],
  [SLEEP_CARD, "again: 'at the next send'", "again: 'after the next reply'"],
  [SLEEP_CARD, "'No sleep is known yet.'", "''"],
  [SLEEP_CARD, "'The time to wake up is not known.'", "''"],
  [SLEEP_CARD, '`Slept from about', '`Asleep from about'],
  [SLEEP_CARD, 'The last reply did not say whether', 'The last reply was not clear about whether'],
  [SLEEP_CARD, 'const reply = unsavedSleep(view, file);', 'const reply = null;'],
  [SLEEP_CARD, 'if (!saved) return unsavedText(SLEEP_CARD, reply, null, view);', 'if (!saved) return null;'],
  [SLEEP_CARD, 'when: times.near', 'when: times.when'],
  [SLEEP_CARD, "'Was to wake up'", "'Wakes up'"],
  [CARDS, 'sleep !== null && sleep.isAsleep && sleep.isOutfitAsked', 'false'],
  [CARDS, ' && sleep.isOutfitAsked', ''],
  [CARDS, 'sleep.isAsleep && sleep', 'sleep'],
  [CARDS, 'and asks again ${card.again}`', "and asks again ${card.id === 'outfit' ? 'after the next reply' : card.again}`"],
  [TEXTS, 'is asleep. The app asks again at ${times.near(next, now)}.', 'is asleep. The app asks again at ${slot}.'],
  // `same` as the answer to a question that went without the saved place
  [LAST_REPLY, '[said, { ...said, same_place: undefined }]', '[said]'],
  // a yes with an explanation, as the panel reads it
  [LAST_REPLY, 'same_place: STILL_SAME', 'same_place: [...STILL_SAME]'],
  // a reply in badly written JSON, that the panel must read too
  [LAST_REPLY, 'readCheck(reply.text, ASKED)', "readCheck(reply.text.startsWith('{\"') ? reply.text : '', ASKED)"],
  // a key at an end of the slider, after a choice that was not saved
  [SCREEN, 'if (key === still) choose();', ''],
  ...["'ArrowLeft', ", "'ArrowRight', ", "'Home', ", ", 'End'"].map((key) => ['src/screen/config.js', key, '']),
];
/** How a reply to a closed question is read. */
const OF_THE_REPLIES = [
  [READING, 'values.length === 1 ? values[0] : null', 'values[0] ?? null'],
  [READING, 'mentions(text) === mentions(JSON.stringify(objects.map(({ object }) => object)))', 'true'],
  [JSON_IN, "if (inString && char === '\\\\') i += 1;\n    else if", 'if'],
  [READING, 'value.startsWith(name) && AFTER_OPTION.test(value.slice(name.length))', 'value[0] === name[0]'],
  [READING, 'value.startsWith(name) && AFTER_OPTION.test(value.slice(name.length))', 'value.startsWith(name)'], // "yes sleeping"
  [READING, 'value.startsWith(name) && AFTER_OPTION.test(value.slice(name.length))', 'value === name'],
  [JSON_IN, 'candidate of [text, mended(text), mended(', 'candidate of [text, mended('],
  [READING, '!isUnfilled(value, field)', 'true'],
  [READING, "? withoutSlot(value) : 'unknown'", "? value.trim() : 'unknown'"],
  [READING, "? withoutSlot(value) : 'unknown'", "? withoutStop(withoutSlot(value)) : 'unknown'"],
  [READING, '((?:[^[\\]]|\\[[^[\\]]*\\])*)', '(.*)'], // "[a] and [b]"
  [READING, 'withoutStop(withoutSlot(String(value)))', 'withoutStop(String(value))'],
  [READING, 'withoutStop(withoutSlot(String(value)))', 'withoutSlot(String(value))'],
  [READING, '\\]\\s*\\.?$/', '\\]$/'], // "[my bedroom]."
  [READING, "value.trim().replace(/\\.$/, '')", "value.trim().replace(/[.!]$/, '')"],
  [READING, 'reply.slice(0, REPLY_LENGTH)', 'reply.slice(0, 8 * REPLY_LENGTH)'],
  [READING, 'reply.slice(0, REPLY_LENGTH)', 'reply.slice(0, 1600)'], // less than Kindroid sends
  // an option with an explanation
  [READING, 'options === STILL_SAME && ', ''], // only of what is saved
  [READING, 'explanation.includes(wordsOf(name))', 'false'], // "yes, no longer awake"
  [READING, 'explanation.includes(wordsOf(name))', 'explanation.includes(name)'],
  [READING, 'i !== said && ', ''], // "no, no longer there"
  [READING, '(?:[-‐‑][\\p{L}\\p{M}\\p{N}]+)*', ''], // "yes, no-one is here"
  [READING, '\\s*[,(]', '\\s*,'],
  [READING, '\\s*[,(]', '\\s*\\('],
  [READING, '|\\s*(?![-‐‑])\\p{Pd}', ''],
  [READING, '(?![-‐‑])', ''], // "no-one"
  [READING, '|\\s+[-‐‑]', ''],
  [READING, '|[-‐‑]\\s)', ')'],
  [READING, "word === 'true' ? YES : ", ''],
  [READING, "word === 'false' ? NO : ", ''],
  [READING, '.replace(WORD, asOption)', ".replace(/^true\\b/, 'yes').replace(/^false\\b/, 'no')"], // "yes, false"
  // a name in another spelling, and the backslash of Markdown
  [JSON_IN, "name.replaceAll('\\\\_', '_').toLowerCase()", "name.replaceAll('\\\\_', '_')"],
  [JSON_IN, "part.replace('\\\\_', '_')", 'part'],
  [JSON_IN, "'\\\\\\\\{0,2}_'", "'_'"],
  [READING, "'gi'))", "'g'))"],
  // the second reading: where a text ends, and the signs that it ended in the wrong place
  [JSON_IN, `text.split('"').length % 2 === 0 || `, ''],
  [JSON_IN, ':\\\\s*[${kind}]|', ''], // `sofa"x, mood:"ok`
  [JSON_IN, '|[${kind}]\\\\s*(?:[\\\\p{L}\\\\p{N}_\\\\\\\\]+\\\\s*)?:', ''],
  [JSON_IN, '|[${kind}]\\\\s*,', ''],
  [JSON_IN, "if (text[i] === '\\\\') i += 1;\n    else if", 'if'],
  [JSON_IN, `part === "\\\\'" ? "'" : `, ''],
  [JSON_IN, "part === '\"' ? '\\\\\"' : ", ''],
  // the same kind of quote at both ends, of a text and of a name
  [JSON_IN, 'else if (kind.includes(text[i]))', 'else if (ANY_QUOTE.includes(text[i]))'],
  [JSON_IN, '\\\\n]+[${kind}]`', '\\\\n]+[${ANY_QUOTE}]`'],
  [JSON_IN, 'quotes.includes(text[at])', 'quotes[0] === text[at]'],
  [JSON_IN, `else if (char === '"') inString`, `else if ('"“”'.includes(char)) inString`], // a curly one inside a straight text
  // what a row holds
  [JSON_IN, 'if (!said) return null;', 'if (!said) return fields;'],
  [JSON_IN, '/true|false|null/iy', '/true|false|null/y'],
  [JSON_IN, '|[\\\\p{L}_][\\\\p{L}\\\\p{N}_\\\\\\\\]*)', ')'],
  [JSON_IN, '\\s*(?:,\\s*)?\\}', '\\s*\\}'],
  // cut off: without its last brace
  [JSON_IN, 'isSameName(name, lastName)', 'true'],
  [JSON_IN, 'isSameName(name, lastName)', 'false'],
  [JSON_IN, 'mayBeLast && isFirst && ', 'mayBeLast && '],
  [JSON_IN, ' && CLEAR_KINDS.includes(kind)', ''],
  [JSON_IN, '(?:\\n|`|$)', ''],
  // where a row begins
  [JSON_IN, 'line && line.index < open ?', 'line ?'],
  [JSON_IN, 'line && line.index < open ?', 'line && open === text.length && line.index === 0 ?'],
  [JSON_IN, 'if (matchAt(NAME, text, brace + 1)) return brace + 1;', 'if (matchAt(NAME, text, brace + 1)) return text.lastIndexOf("{") + 1;'],
  // once only, the template, and an answer inside another object
  [JSON_IN, 'valuesOf(fields, name).length < 2 && ', ''],
  [JSON_IN, ' && valuesOf(fields, name).length === timesNamed(said, name)', ''],
  [JSON_IN, "'giu'))].length", "'gu'))].length"],
  [JSON_IN, '\\\\p{N}_\\\\\\\\])', '\\\\p{N}_])'], // a name right behind a backslash
  [JSON_IN, 'if (!asked.every(({ object }) => isTemplate(Object.entries(object)))) return null;', ''],
  [JSON_IN, 'asked.every(({ object }) => isTemplate(Object.entries(object)))', '!asked.length'],
  [JSON_IN, 'asked.reduce(without, text)', 'text'],
  [JSON_IN, 'values.length === 1', 'values.length > 0'],
  [JSON_IN, 'const fields = inside ?? ', 'const fields = '],
  // names that were not asked
  [JSON_IN, '(fields) => names.some(', '(fields) => names.every('],
  [JSON_IN, 'names.every(isOnce) ? fields : null', 'names.every(isOnce) && fields.every(([name]) => names.includes(name.toLowerCase())) ? fields : null'],
];
/** The question about the outfit as it was before 31 December 2026. */
const NOT_IN_FULL = [OUTFIT_WORDS, ', and name every item in full, also those that stayed', ''];
/** The `io` of a run, in which a save of a file goes another way. */
const withWrite = (how) => `{ ...io, kin: { ...io.kin, write: async (...save) => { const { write } = io.kin; ${how} } } }`;
/** What goes wrong only in a start that differs from an older version on purpose: the comparison must not take it for that. */
const OF_THE_COMPARISON = [
  NOT_IN_FULL,
  // from before the lock
  [RECORDS, 'return { ...failed, retrySlot',
    "return { ...failed, ...(isLocked(state) && ['connection', 'updating'].includes(problem) && { log: [], tz: null }), retrySlot"],
  [RECORDS, '{ ...state, sending: null, lastSlot: slot }', '{ ...state, ...(isLocked(state) && { tz: null }), sending: null, lastSlot: slot }'],
  [RECORDS, 'return { ...failed, retrySlot', 'return { ...failed, ...(isLocked(failed) && { reply: null }), retrySlot'],
  [SEND, 'once: isLocked(state)', 'once: false'],
  [CONFIG, 'LOCKED_WAIT = 60', 'LOCKED_WAIT = 45'],
  [OUTFIT, 'LAST_QUESTION.READ : LAST_QUESTION.UNREADABLE', 'LAST_QUESTION.READ : LAST_QUESTION.READ'],
  [SAVED_BY_KIN, '{ ...all[name], [kinId]: value }', '{ [kinId]: value }'],
  [SCHEDULE, 'times.filter((iso) => believed(iso, now) !== null).sort().at(-1) ?? null', 'believed([...times].sort().at(-1), now)'],
  // from before the sleep, for a Kin that does not sleep
  [SLEEP, 'entry?.isAsleep ? FOLLOWS.NOTHING : FOLLOWS.OUTFIT', 'said === NO ? FOLLOWS.OUTFIT : FOLLOWS.NOTHING'],
  [SLEEP_FILE, 'if (said === YES) return', 'if (said) return'],
  [LIMITS, 'SLEEP_WAIT_MS = 2000', 'SLEEP_WAIT_MS = 8000'],
  [SEND, 'await Promise.all([place.keep(text), sleep.keep(asleep)])', '[await place.keep(text), await sleep.keep(asleep)]'],
  [SLEEP_FILE, '...early }, io);', `...early }, ${withWrite('for (let n = 0; n < 4; n += 1) await write(...save); return write(...save);')});`],
  [SLEEP_FILE, '...early }, io);', `...early }, ${withWrite('await write(...save); await io.wait(9000); return write(...save);')});`],
  [SEND, 'place.keep(text)', "place.keep(text.replace('garden', 'kitchen'))"],
  // a reply in one of the five forms, read in another way than the documents say
  [FIELD, 'if (same !== YES_EXPLAINED) return same;', 'if (same !== YES_EXPLAINED) return same;\n  if (YES) return YES;'],
  [READING, 'value.startsWith(name) && AFTER_OPTION.test(value.slice(name.length))', 'value.startsWith(name)'],
  [READING, 'explanation.includes(wordsOf(name))', 'false'],
  [FIELD, "!isSameText(text, 'same')", '!/^same|^kitchen$/i.test(text)'],
  [FIELD, 'asked === undefined ? null : saved', 'saved'],
  [JSON_IN, 'fields.push([name, said.value])', "fields.push([name, said.value === 'garden' ? 'kitchen' : said.value])"], // badly written JSON
  [READING, 'const withoutSlot = (value) => value.trim()', "const withoutSlot = (value) => value.trim().replace('_', ' ')"],
];
/** The same for Kins that sleep and dream: each stands close to a change that is explained. */
const OF_BOTH_WITH_DREAMS = [
  NOT_IN_FULL,
  // of the log only the Kin is new
  [SEND, 'ms, result, kinId };', "ms, result, kinId: 'k1' };"],
  [RECORDS, 'result: RESULT.INTERRUPTED, kinId }', 'result: RESULT.INTERRUPTED, kinId: null }'],
  [SEND, 'ms, result, kinId };', 'ms: ms + 1, result, kinId };'],
  // of a text only a long one, and that at a word
  [READING, ".join('')) + GOES_ON", ".join(''))"],
  [READING, 'characters.length <= ANSWER_LENGTH', 'characters.length < ANSWER_LENGTH - 60'],
  [READING, 'const characters = [...text];', "const characters = [...text.replace('robe', 'shirt')];"],
  // of the sleep and the dream only what is named
  [SLEEP, 'since: slot, earlierDream', 'since: slot, wakeQuestions: 1, earlierDream'],
  [SLEEP_FILE, 'dreamNow(before, slot)', 'null'],
  [DREAM_CONFIG, 'DREAM_SLEEP_MS = 3 *', 'DREAM_SLEEP_MS = 4 *'],
  [DREAM_CONFIG, 'DREAM_NOTE_HOURS = 12', 'DREAM_NOTE_HOURS = 13'],
  [DREAM_WORDS, 'Earlier, while you slept, you dreamed this:', 'Earlier you dreamed this:'],
  [SLEEP_CONFIG, 'NOTE_HOURS = 12', 'NOTE_HOURS = 11'],
  [SLEEP_CONFIG, 'SAME_SLEEP_MS = 90 *', 'SAME_SLEEP_MS = 60 *'],
  [SLEEP, 'entry.isOutfitAsked ? FOLLOWS.NOTHING : FOLLOWS.OUTFIT', 'FOLLOWS.OUTFIT'],
];
/** Beside those, for the version that had dreams already: an older one has no reply about a dream to compare. */
const OF_THE_FIXES = [
  ...OF_BOTH_WITH_DREAMS,
  [DREAM_CHECK, ' || !isReadable(reply, question.fields)', ''],
];
/** For the version right before the outfit was asked once more: that alone is explained. */
const OF_THE_REVIEW = [...OF_THE_SAME_SLEEP, ...OF_THE_FIXES];
/** The send waits until place.json is read, or cannot be. */
const WAITING = `let reading;
  const read = (path) => { reading = io.kin.read(path); return reading; };
  const place = openPlace({ kinId, tz, known: sleep.known }, { ...io, kin: { ...io.kin, read } });
  await reading.catch(() => {});`;
const OF_THE_PANEL = [
  // a Play alone during the lock
  [STORE, "[isNewCount || old.run === RUN.STOPPED ? 'since' : 'changedAt']", "[old.run === RUN.STOPPED ? 'since' : 'changedAt']"],
  [DRAW, "run === value && !(id === 'play' && canPlaySooner(view))", 'run === value'],
  // a list of Kins without the chosen one, or none at all
  [BRIDGE, 'isGroup: Boolean(current && current.group)', 'isGroup: false'],
  [DRAW, 'play: Boolean(settings && kinId) && !isGone(view)', 'play: Boolean(settings && view.kin)'],
  [DRAW, 'play: Boolean(settings && kinId) && !isGone(view)', 'play: Boolean(settings && kinId && view.kins) && !isGone(view)'],
  // a phone that slept with a choice on its way
  [CHOICE, 'return passed < 0 || passed >= ANSWER_MS;', 'return false;'],
  // the question with the saved place, and without it when place.json comes too late
  [RUN_FILES, 'text = found;', 'void found;'],
  [SEND, 'const place = openPlace({ kinId, tz, known: sleep.known }, io);', WAITING],
];
const BEFORE_THE_LOCK = '31035ca';
const BEFORE_THE_SLEEP = 'af24983';
const BEFORE_THE_DREAM = '5b8a8d9';
const BEFORE_THE_FIXES = '694c10e';
const BEFORE_THE_REVIEW = '3b7fd7a';
const judge = (script, ...args) => ({ name: script, notices: async (folder) => !(await runPart(script, [...args, '--app', folder])).ok });
const ownTests = (...names) => ({
  name: "the app's own tests",
  notices: async (folder) => !(await runNode(['--test', ...names.map((name) => join(folder, `tests/${name}.test.js`))])).ok,
});
const ANSWERS = judge('sleep-answers.mjs', '--worlds', 30);
const NIGHTS = judge('sleep.mjs', '--worlds', 60, '--seed', 40); // from the first ones on, the rarest case comes only after some 80
/** The first one that notices is enough. */
const JUDGES = {
  clock: [
    judge('rules.mjs', '--worlds', 12, '--days', 4), judge('stories.mjs'), judge('fuzz.mjs', '--files', 40000),
    judge('chaos.mjs', '--worlds', 20), judge('grid.mjs'),
  ],
  outfit: [judge('rules.mjs', '--outfit', '--worlds', 100, '--days', 4)],
  clothes: [
    judge('stories.mjs', '--guide', 'clothes'), judge('clothes.mjs', '--worlds', 30), judge('clothes-faults.mjs', '--day', 'a day', '--start', '10:15'),
    judge('clothes-chaos.mjs', '--worlds', 60),
  ],
  'clothes-cards': [judge('panel-clothes.mjs'), judge('panel-cards.mjs')],
  connection: [ownTests('core/connection/light', 'run/test-kin', 'run/limits', 'run/ask-kin', 'run/kin')],
  notes: [
    judge('stories.mjs', '--guide', 'communication'), judge('notes.mjs', '--worlds', 16), judge('notes-chaos.mjs', '--worlds', 40),
    judge('notes-cost.mjs', '--worlds', 60), judge('notes-grid.mjs'), judge('kill.mjs'),
    ownTests('run/sync-notes'), // what goes wrong only when a call begins in the very ms in which the time is over
  ],
  sleep: [
    judge('stories.mjs', '--guide', 'sleep'), NIGHTS, ANSWERS,
    judge('sleep-zones.mjs'), judge('grid.mjs'), judge('sleep-night.mjs', '--night', 'usual'), judge('sleep-night.mjs', '--night', 'broken'),
  ],
  dream: [
    judge('stories.mjs', '--guide', 'dream'), NIGHTS, ANSWERS,
    judge('sleep-night.mjs', '--night', 'usual'), judge('sleep-zones.mjs'), judge('fuzz.mjs', '--files', 2000, '--sleeps', 3000),
  ],
  'dream-cards': ['38', '39', '40', '41', '42', '43', '44', '45', 'dream-52', 'dream-53', 'dream-54', 'dream-55'].map((story) => judge('panel-stories.mjs', '--story', story)),
  cards: ['51', '52', '53', '59', '60', '61', '62', 'lost', 'same', 'doubt', 'slips', 'cards'].map((story) => judge('panel-stories.mjs', '--story', story)),
  prompts: [ // the first for what most replies show, the last for what one reply in 20,000 shows
    judge('prompts.mjs', '--replies', 8000), judge('prompts.mjs', '--replies', 40000), judge('prompts.mjs', '--replies', 120000, '--seed', 2),
  ],
  panel: [judge('e2e.mjs', '--worlds', 1)],
  regress: [
    judge('regress.mjs', '--against', BEFORE_THE_LOCK, '--explain', 'lock', '--worlds', 100),
    judge('regress.mjs', '--against', BEFORE_THE_SLEEP, '--explain', 'sleep', '--worlds', 100),
  ],
  'dream-regress': [judge('regress.mjs', '--against', BEFORE_THE_DREAM, '--explain', 'dream', '--worlds', 40)],
  'fixes-regress': [judge('regress.mjs', '--against', BEFORE_THE_FIXES, '--explain', 'fixes', '--worlds', 40)],
  'review-regress': [judge('regress.mjs', '--against', BEFORE_THE_REVIEW, '--explain', 'review', '--worlds', 40)],
};
const BROKEN = {
  clock: OF_THE_CLOCK, outfit: OF_THE_ANSWERS, clothes: OF_THE_CLOTHES, 'clothes-cards': OF_THE_CLOTHES_CARDS, connection: OF_THE_CONNECTION, notes: OF_THE_NOTES, prompts: OF_THE_REPLIES,
  sleep: OF_THE_SLEEP, dream: OF_THE_DREAM, cards: OF_THE_CARDS, 'dream-cards': OF_THE_DREAM_CARDS, regress: OF_THE_COMPARISON,
  'dream-regress': OF_BOTH_WITH_DREAMS, 'fixes-regress': OF_THE_FIXES, 'review-regress': OF_THE_REVIEW, panel: OF_THE_PANEL,
};
const groups = part.group === 'all' ? GROUPS.filter((group) => group !== 'panel' || process.env.KIN_CLI) : [part.group];
/** Every nth one: those that take the longest stand together, so each share gets some of them. */
const isInShare = (_, i) => i % part.of === part.share - 1;
const MUTANTS = groups.flatMap((group) => BROKEN[group].map((mutant) => [mutant, JUDGES[group]])).filter(isInShare);

/** The judge that notices, or null. A mutant is one change, or a list of them. */
async function noticedBy(mutant, judges) {
  const { folder, remove } = await copyOf(part.app, Array.isArray(mutant[0]) ? mutant : [mutant]);
  try {
    for (const { name, notices } of judges) if (await notices(folder)) return name;
    return null;
  } finally {
    remove();
  }
}

const counts = {};
const objecting = [];
const isFirstShare = part.share === 1; // the same for every share, and it takes some minutes: once in a group is enough
const unbroken = isFirstShare ? groups.flatMap((group) => JUDGES[group].map((one) => [one, JUDGES[group]])) : [];
await inParallel(unbroken, async ([one, judges]) => {
  if (!await noticedBy(NONE, [one])) return;
  objecting.push(judges);
  part.note(null, `${one.name} objects to a copy in which nothing is broken`);
});
await inParallel(MUTANTS.filter(([, judges]) => !objecting.includes(judges)), async ([mutant, judges]) => {
  try {
    const name = await noticedBy(mutant, judges);
    if (name) counts[`by ${name}`] = (counts[`by ${name}`] ?? 0) + 1;
    else part.note(null, `nobody noticed: ${mutant.flat().join(' -> ')}`);
  } catch ({ message }) {
    part.note(null, message);
  }
});
part.finish({ 'broken rules': MUTANTS.length, ...counts });
