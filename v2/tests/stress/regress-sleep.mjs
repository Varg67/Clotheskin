// What `regress.mjs --explain sleep` knows of the sleep: what goes wrong with sleep.json and what the Kin says of its sleep, for this
// version alone, and what the older version is given for it, by docs/modules/sleep.md: the words of the question that are new, and the
// time that sleep.json may take. And by communication.md: an answer in brackets or with a full stop, as this version reads it.
import { FILES } from '../../src/core/saved.js';
import { SLEEP_COPY, SLEEP_FILE, WAIT_MAX, unwrapped } from './sleep-model.mjs';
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
const NOT_ASLEEP = ['no', 'no', 'No', 'No.', '[no]', false, 'unknown', 'maybe', '[yes|no|unknown]', null, undefined];
const NO_JSON = ['hello', '', '{"place":'];

/** The nth reply about the place in this start. */
function replyOf(own) {
  if (own.is(0.2)) return own.pick(NO_JSON);
  return JSON.stringify({
    same_place: own.pick(['yes', 'no', 'unknown', undefined, 'Yes.', 'No.', '[yes]', '[no.]']),
    place: own.pick(['garden', 'kitchen', 'garden', 'kitchen', '[garden]', '[kitchen]', 'unknown']),
    action: own.pick(['reading', 'unknown']), asleep: own.pick(NOT_ASLEEP),
  });
}

const withValues = (json, change) => JSON.stringify(JSON.parse(json), (name, value) => (typeof value === 'string' ? change(value, name) : value));

/** An answer about the outfit, now and then with the brackets of the question or with full stops. */
function decorated(own, text) {
  if (!text?.startsWith('{') || !own.is(0.4)) return text;
  return withValues(text, own.pick([(value) => `[${value}]`, (value) => `${value}.`]));
}

/** The rules by which this version reads more answers, one after the other: each gives a reply as the older version understands it. */
export const READINGS = {
  'an answer in brackets counts': (json) => withValues(json, unwrapped),
  'an option with a full stop counts': (json) => withValues(json, (value, name) => (name.startsWith('same_') ? value.replace(/\.$/, '') : value)),
};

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

/** The same after the reply: the sleep and the place are saved side by side, so the start goes on after the longer of them. */
export function waitAfter({ now, then }) {
  const saved = then.calls.findLast(({ call, path }) => call === 'write' && path === FILES.STATE);
  const after = ({ calls }, paths) => calls.filter(({ path, at }) => at >= saved?.endedAt && paths.includes(path));
  const [ofSleep, ofPlace] = [after(now, FILES_OF_THE_SLEEP), after(then, [FILES.PLACE, FILES.PLACE_DAMAGED])];
  const sleepMs = ofSleep.length ? endOf(ofSleep) - ofSleep[0].at : 0;
  if (!Number.isFinite(sleepMs)) return null; // the run was ended in it
  const last = ofPlace.at(-1) ?? saved;
  return sleepMs ? longer(then.calls, last, saved.endedAt + sleepMs - last.endedAt) : null;
}
