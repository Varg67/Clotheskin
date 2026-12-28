// What `regress.mjs --explain sleep` knows of the sleep: what goes wrong with sleep.json and what the Kin says of its sleep, for this
// version alone, and what the older version is given for it, by docs/modules/sleep.md: the words of the question that are new, and the
// time that sleep.json may take. And by communication.md, how this version reads an answer: in brackets, with a full stop, with an
// explanation, with names in another spelling, one that says "same", and one in badly written JSON.
import { FILES } from '../../src/core/saved.js';
import {
  NOT_CLEAR, NOT_KNOWN, SAME_WAYS, differs, isExplainedYes, isSame, renamed, unwrapped, waysOf, withUsualNames, withoutExplanation,
  withoutStop, wrapped, wrappedAndStopped,
} from './reading.mjs';
import { secondReading } from './second-reading.mjs';
import { SLIP_NAMES, SOME_SLIPS, inSlip } from './slips.mjs';
import { SLEEP_COPY, SLEEP_FILE, WAIT_MAX } from './sleep-model.mjs';
import { FAILURES, chanceOf } from './trouble.mjs';

export const FILES_OF_THE_SLEEP = [SLEEP_FILE, SLEEP_COPY];

const START_FILES = [FILES.RUN, FILES.INTERVAL, FILES.CHOSEN_KIN, FILES.STATE];
const CALL_MAX = 8000;
const USUAL_MS = 300;
const LONGEST_MS = 12000; // longer than a call may take

/** The question about the place as it was before it asked for the sleep. */
const NEW_WORDS = [
  [', what are you doing, and are you asleep?', ', and what are you doing?'],
  ['- Asleep: yes if you are sleeping, or went to sleep and would still be asleep at this hour. No if you are only resting.\n', ''],
  [',"asleep":"[yes|no|unknown]"', ''],
];
/** This one is no part of the sleep: it says in which field the yes goes. */
const WHERE_THE_YES_GOES = ['answer yes in same_place and copy it.', 'answer yes and copy it.'];
export const saysWhere = (question) => question.includes(WHERE_THE_YES_GOES[0]);
/** Without a saved place the older question had no field with options. */
const OPTIONS = ['with one of its options or a short text', 'with a short text'];

export function withoutSleep(question) {
  const words = question.includes('"same_place"') ? [...NEW_WORDS, WHERE_THE_YES_GOES] : [...NEW_WORDS, OPTIONS];
  return words.reduce((text, [now, then]) => text.replace(now, then), question);
}

/** What the Kin writes of its sleep: no, or nothing clear. It never sleeps. */
const NOT_ASLEEP = ['no', 'no', 'no', 'no', ...waysOf('no'), ...NOT_KNOWN, ...NOT_CLEAR, undefined];
const NO_JSON = ['hello', '', '{"place":'];

/** Now and then an answer with a slip in its JSON. */
const slipped = (own, said, last) => inSlip(own, own.is(0.2) ? own.pick([...SLIP_NAMES, SOME_SLIPS]) : null, { said, last });

/** The nth reply about the place in this start. */
function replyOf(own) {
  if (own.is(0.2)) return own.pick(NO_JSON);
  const said = {
    same_place: own.pick([own.pick(waysOf('yes')), own.pick(waysOf('no')), own.pick([...NOT_KNOWN, ...NOT_CLEAR]), undefined]),
    place: own.pick(['garden', 'kitchen', 'garden', 'kitchen', 'home_office', wrapped('garden'), wrappedAndStopped('kitchen'), own.pick(SAME_WAYS), 'unknown']),
    action: own.pick(['reading', 'reading "Dune" again', 'unknown']), asleep: own.pick(NOT_ASLEEP),
  };
  const { text, slips } = slipped(own, said, 'asleep');
  return !slips && own.is(0.2) ? renamed(own, text) : text;
}

const withValues = (json, change) => JSON.stringify(JSON.parse(json), (name, value) => (typeof value === 'string' ? change(value, name) : value));

/** Ways to write an answer about the outfit, beside the usual one. */
const DECORATIONS = [
  () => wrapped, () => (value) => `${value}.`, () => wrappedAndStopped,
  (own) => (value, name) => (name === 'same_outfit' ? own.pick(waysOf(value)) : value),
  (own) => (value, name) => (name !== 'same_outfit' && own.is(0.5) ? own.pick(SAME_WAYS) : value),
];
/** An answer about the outfit, now and then in one of them, or with other names. */
function decorated(own, text) {
  if (!text?.startsWith('{')) return text;
  const written = own.is(0.6) ? withValues(text, own.pick(DECORATIONS)(own)) : text;
  const { text: wrong, slips } = slipped(own, JSON.parse(written), 'accessories');
  if (slips) return wrong;
  return own.is(0.2) ? renamed(own, written) : written;
}

const OPTIONS_OF_ALL = ['yes', 'no', 'unknown'];
const isOption = (name) => name.startsWith('same_');
/** The parts in which "same" counts: not the action. */
const KEEPS = ['place', 'upper', 'lower', 'shoes', 'accessories'];

/** A yes with an explanation and, in a field beside it, another thing than what the question `held`: that is no clear answer. */
function isDoubtful(json, held) {
  const said = Object.entries(JSON.parse(json));
  return said.some(([name, value]) => isOption(name) && typeof value === 'string' && isExplainedYes(value))
    && said.some(([name, value]) => KEEPS.includes(name) && differs(value, held[name]));
}

/** An answer in badly written JSON as the right one that it stands for. Any other stays, also one that the document does not settle. */
function inRightJson(text, names) {
  const { json, isOpen } = secondReading(text, names);
  return json && !isOpen ? json : text;
}
const isObject = (text) => { try { return typeof JSON.parse(text) === 'object'; } catch { return false; } };
/** The answer in a text as right JSON but for its names, or null. Curly quotes were always read. */
const rightIn = (text) => [text, text?.replace(/[“”]/g, '"')].find((one) => one?.startsWith('{') && isObject(withUsualNames(one))) ?? null;
const BADLY_WRITTEN = 'an answer in badly written JSON counts';

/**
 * The rules by which this version reads more answers, one after the other: each gives a reply as the older version understands it, and
 * leaves any other as it is. `held`: what the question held, by the names of its fields.
 */
const READINGS = {
  'a name in another spelling counts, and a backslash before an underscore goes': withUsualNames,
  'an answer in brackets counts': (json) => withValues(json, (value) => (value.trim().endsWith(']') ? unwrapped(value) : value)),
  'a full stop after the brackets does no harm': (json) => withValues(json, (value) => (value.trim().endsWith('].') ? unwrapped(value) : value)),
  'an option with an explanation counts': (json, held) => (isDoubtful(json, held) ? json
    : withValues(json, (value, name) => (isOption(name) ? withoutExplanation(value, OPTIONS_OF_ALL) : value))),
  'an option with a full stop counts': (json) => withValues(json, (value, name) => (isOption(name) ? withoutStop(value.trim()) : value)),
  '"same" stands for what is saved': (json, held) => (
    withValues(json, (value, name) => (KEEPS.includes(name) && isSame(value) ? (held[name] ?? 'unknown') : value))),
};

export const READING_RULES = [BADLY_WRITTEN, ...Object.keys(READINGS)];
/** A reply as the older version understands it by these rules. `names`: the fields of the question, `held`: what it held in them. */
export function readBy(rules, text, { names, held }) {
  const json = rightIn(rules.includes(BADLY_WRITTEN) && typeof text === 'string' ? inRightJson(text, names) : text);
  if (json === null) return text;
  return rules.filter((rule) => rule in READINGS).reduce((said, rule) => READINGS[rule](said, held), json);
}

/** What goes wrong with sleep.json, and what the Kin says, in the starts of a world. `n` is the number of the start. */
export function openSleepTrouble(seed) {
  const trouble = {
    n: 0,
    isDamaged: () => chanceOf(seed, trouble.n, 'damaged').is(0.02),
    plan(call, path, nth) {
      const own = chanceOf(seed, trouble.n, call, path, nth);
      const ms = own.is(0.5) ? USUAL_MS : own.below(LONGEST_MS);
      return own.is(0.15) ? { ms, fails: own.pick(FAILURES), lands: own.is(0.4) } : { ms };
    },
    reply: (nth) => replyOf(chanceOf(seed, trouble.n, 'said', nth)),
    outfit: (text) => decorated(chanceOf(seed, trouble.n, 'worn'), text),
  };
  return trouble;
}

/** What this version may log beside the lines of the older one: without sleep.json nobody knows which notes are wanted. */
export function mayLog(sleep, isDamaged) {
  const { ms, fails } = sleep.plan('read', SLEEP_FILE, 1);
  const isUnknown = isDamaged || fails !== undefined || ms > WAIT_MAX;
  return [`${SLEEP_FILE} was not saved`, ...(isUnknown ? ['refused: the notes could not be made'] : [])];
}

const isSameCall = (one) => ({ call, path }) => call === one.call && path === one.path;
/** That this call of a start, found among all of its `calls`, takes `extra` ms more. */
const longer = (calls, one, extra) => (
  extra > 0 ? { call: one.call, path: one.path, nth: calls.slice(0, calls.indexOf(one) + 1).filter(isSameCall(one)).length, extra } : null);

const endOf = (calls) => Math.max(...calls.map(({ endedAt }) => endedAt));

/**
 * How the older version waits for sleep.json, that takes `ms`, before its question: at most 2 seconds longer than for its other files.
 * Returns the call that must take so much longer, or null.
 */
export function waitBefore({ calls }, ms) {
  const reads = START_FILES.map((path) => calls.find((one) => one.call === 'read' && one.path === path && one.end === 'ok'));
  if (reads.includes(undefined)) return null; // it ended there
  const others = endOf(reads);
  const until = Math.min(calls[0].at + Math.min(ms, CALL_MAX), others + WAIT_MAX);
  const last = reads.find(({ endedAt }) => endedAt === others);
  return longer(calls, last, until - others);
}

/**
 * What a start may do with sleep.json after the reply: it reads the file again when that was not there for the question, copies a
 * damaged one and saves it. Each of these is tried once more when it failed, after the pause that the failure asks for. Returns how
 * long that takes by the `plan`: any other call, and any other pause, is no part of it.
 */
function sleepMsOf(calls, plan) {
  const wanted = [['read', SLEEP_FILE], ['write', SLEEP_COPY], ['write', SLEEP_FILE]];
  const msOf = ({ call, path }, nth) => Math.min(plan(call, path, nth).ms, CALL_MAX);
  return wanted.reduce((sum, [call, path]) => {
    const isOne = isSameCall({ call, path });
    const [first, second] = calls.made.filter(isOne).slice(calls.before.filter(isOne).length);
    if (!first) return sum;
    const nth = calls.before.filter(isOne).length + 1;
    return sum + msOf(first, nth) + (second && first.end === 'failed' ? first.failure.retryAfterMs + msOf(second, nth + 1) : 0);
  }, 0);
}

/** The same after the reply: the sleep and the place are saved side by side, so the start goes on after the longer of them. */
export function waitAfter({ now, then }, plan) {
  const saved = then.calls.findLast(({ call, path }) => call === 'write' && path === FILES.STATE);
  const after = ({ calls }, paths) => calls.filter(({ path, at }) => at >= saved?.endedAt && paths.includes(path));
  const [ofSleep, ofPlace] = [after(now, FILES_OF_THE_SLEEP), after(then, [FILES.PLACE, FILES.PLACE_DAMAGED])];
  if (ofSleep.some(({ end }) => end === 'cut')) return null; // the run was ended in it
  const sleepMs = sleepMsOf({ made: now.calls, before: now.calls.filter(({ at }) => !(at >= saved?.endedAt)) }, plan);
  const last = ofPlace.at(-1) ?? saved;
  return sleepMs ? longer(then.calls, last, saved.endedAt + sleepMs - last.endedAt) : null;
}
