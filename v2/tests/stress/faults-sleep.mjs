// The sleep in a run in which one call goes wrong, for faults.mjs: what sleep.json and the rest must be after it, and what
// followed the send, by docs/modules/sleep.md. With `--calls sleep` the Kin was saved as asleep and says yes again, so the run
// begins a rest and asks for the outfit. With `--calls hour` it says so for the first time, and the hour of waking up is asked.
import { setTimeout as pause } from 'node:timers/promises';
import { FILES } from '../../src/core/saved.js';
import { TIME_ZONE } from './app-process.mjs';
import { quarterOf } from './model.mjs';
import { HOUR } from './notes-model.mjs';
import { iso } from './part.mjs';
import { OUTFIT, SLEEP_COPY, SLEEP_FILE, WAKING, YES, clockAt, recordOf, sleepFile, sleepsIn, topicOf } from './sleep-model.mjs';
import { KINS } from './world.mjs';

const [{ id: KIN }, { id: OTHER }] = KINS;
const wakesAt = (t) => quarterOf(t) + 2 * HOUR;
export const RUNS = ['sleep', 'hour'];

const [IN_TIME, TOO_LATE] = ['a little later than the others', 'only after the question'];
const LITTLE_MS = 500; // a start waits 2 seconds longer for sleep.json than for its other files

/**
 * sleep.json that comes late, by the other calls of its run and not by a clock: so it is as late on a slow computer. `came(step)` tells of
 * each call.
 */
export function lateReading() {
  const [others, question] = [Promise.withResolvers(), Promise.withResolvers()];
  const missing = new Set(['buttons', 'slider', 'chosen Kin', 'state']);
  return {
    came(step) {
      missing.delete(step);
      if (!missing.size) others.resolve();
      if (step === 'question') question.resolve();
    },
    faults: { [IN_TIME]: { until: others.promise.then(() => pause(LITTLE_MS)) }, [TOO_LATE]: { until: question.promise } },
  };
}

/** What sleep.json holds before the run: the other Kin, and with `--calls sleep` the chosen one, asleep for an hour. */
export function filesBefore(calls, now) {
  const since = quarterOf(now) - HOUR;
  const record = { status: 'confirmed', checkedAt: since, since, until: null, awakeSince: null, wakeQuestions: 1, isOutfitAsked: false, isAsleep: true, wakeAt: wakesAt(now) };
  return { [SLEEP_FILE]: sleepFile({ [OTHER]: record, ...(calls === 'sleep' && { [KIN]: record }) }) };
}

/** What the Kin says in a run that began at `t`. */
export const sleepReply = { asleep: YES, wake_at: (t) => clockAt(wakesAt(t), TIME_ZONE) };

/** What is right of the sleep: `kept` as it was, or { hasHour, wakeQuestions, isOutfitAsked }. `follows`: the topics after the send. */
const confirmed = { isAsleep: true, hasHour: true, wakeQuestions: 1, isOutfitAsked: true };
const begun = { isAsleep: true, hasHour: false, wakeQuestions: 0, isOutfitAsked: false };
const answered = { ...begun, hasHour: true, wakeQuestions: 1 };
const sleep = (saved, more) => ({ saved, rests: false, isCopied: false, follows: [], ...more });

const RESTS = sleep(confirmed, { rests: true, follows: [OUTFIT] });
/** The file came only after the question, and that send gives no rest. */
const READ_LATE = sleep(confirmed, { follows: [OUTFIT] });
const HOUR_KNOWN = sleep(answered, { follows: [WAKING] });
const HOUR_LOST = sleep(begun, { follows: [WAKING] });
const LOST = sleep('kept');

/** The steps of both runs, given what a run is in all by faults.mjs. */
export function rightSleep({ GOOD, OPEN, NOT_ENDED, NOTHING, failing, each, REFUSED, ANSWERED, UNREAD, DAMAGED, TWICE }) {
  const all = (names, how, right) => each(names, { ...how, sleep: right });
  const NO_OUTFIT = { ...GOOD, outfit: 'kept' };
  const closed = { ...NOT_ENDED, outfit: 'kept' };
  const others = UNREAD.filter((name) => name !== 'never');
  const over = sleep(answered, { isCopied: true, follows: [WAKING] });
  /** Its reading, once and every time, when it goes well as `how` with this sleep, or with `late` after a second reading. */
  const readings = (how, right, late = right) => ({
    sleep: { ...all([...UNREAD, TOO_LATE], how, late), ...all([IN_TIME], how, right), ...all(DAMAGED, NO_OUTFIT, over) },
    'sleep, every time': all(UNREAD, NO_OUTFIT, LOST),
  });
  const buttons = { ...all([...UNREAD, ...DAMAGED, 'slow'], NO_OUTFIT, HOUR_KNOWN), ...all(['closes'], closed, HOUR_LOST) };
  return {
    sleep: {
      ...readings(GOOD, RESTS, READ_LATE),
      question: { ...all(['500'], failing('failed', 2), LOST), ...all(['reset'], failing('connection', 2), LOST) },
      'state after': all(REFUSED, { ...NOTHING, send: 'open', questions: 1 }, LOST),
      'sleep saved': {
        ...all(REFUSED, NO_OUTFIT, sleep('kept', { rests: true })), ...all(ANSWERED, GOOD, RESTS),
        ...all(['lost'], NO_OUTFIT, sleep({ ...confirmed, isOutfitAsked: OPEN }, { rests: true })),
        ...all(['closes'], { ...closed, place: OPEN }, sleep({ ...confirmed, isOutfitAsked: OPEN }, { rests: true })), // the place is saved beside it
      },
      'sleep saved, once': all(['429'], GOOD, RESTS),
      'outfit question': {
        ...all([...others, '404', ...DAMAGED], { ...GOOD, outfit: OPEN, noted: 'failed' }, RESTS),
        ...all(['closes'], { ...NOT_ENDED, outfit: OPEN, noted: OPEN }, RESTS),
      },
    },
    hour: {
      ...readings(NO_OUTFIT, HOUR_KNOWN),
      'sleep saved': {
        ...all(REFUSED, NO_OUTFIT, LOST), ...all(ANSWERED, NO_OUTFIT, HOUR_KNOWN), ...all(['lost'], NO_OUTFIT, sleep(begun)),
        ...all(['closes'], { ...closed, place: OPEN }, sleep(begun)),
      },
      'hour question': {
        ...all([...others, '404', ...DAMAGED], NO_OUTFIT, HOUR_LOST), ...all(['slow'], NO_OUTFIT, HOUR_KNOWN), ...all(['closes'], closed, HOUR_LOST),
        ...all(['says nothing'], NO_OUTFIT, sleep({ ...begun, wakeQuestions: OPEN }, { follows: [WAKING] })),
        ...all(['never'], { ...NO_OUTFIT, end: 'failed' }, HOUR_LOST),
      },
      'hour question, once': all(TWICE, NO_OUTFIT, HOUR_LOST), // it is not asked again in the same run
      ...each(['buttons for the hour', 'chosen Kin for the hour'], buttons),
      'hour saved': {
        ...all(REFUSED, NO_OUTFIT, HOUR_LOST), ...all([...ANSWERED, 'lost'], NO_OUTFIT, HOUR_KNOWN), ...all(['closes'], closed, HOUR_KNOWN),
      },
      'hour saved, once': all(['429'], NO_OUTFIT, HOUR_KNOWN),
    },
  };
}

/** Which step of the sleep a call is, from the calls before it, or undefined. */
export function sleepStep({ call, path, body }, calls) {
  const topics = calls.filter((one) => one.call === 'ask').map((one) => topicOf(one.body.question));
  const isAfterHour = topics.includes(WAKING);
  if (call === 'ask') return topicOf(body.question) === WAKING ? 'hour question' : undefined;
  if (path === SLEEP_COPY) return 'copy of a damaged sleep';
  if (path === SLEEP_FILE) {
    if (call === 'write') return isAfterHour ? 'hour saved' : 'sleep saved';
    return calls.some((one) => one.call === 'read' && one.path === path) ? 'sleep again' : 'sleep';
  }
  return isAfterHour && call === 'read' ? { [FILES.RUN]: 'buttons for the hour', [FILES.CHOSEN_KIN]: 'chosen Kin for the hour' }[path] : undefined;
}

/** When the next send is, after a run that began at `t` and rests. */
export const restOf = (t) => wakesAt(t);

function checkRecord({ isAsleep, wakeAt, wakeQuestions, isOutfitAsked }, right, t, same) {
  same('asleep', isAsleep, right.isAsleep);
  same('the hour of waking up', wakeAt, right.hasHour ? wakesAt(t) : null);
  if (right.wakeQuestions !== null) same('counted questions about the hour', wakeQuestions, right.wakeQuestions); // else it is open
  if (right.isOutfitAsked !== null) same('the outfit counts as asked', isOutfitAsked, right.isOutfitAsked);
}

/** What is saved of the sleep, the rest and what followed the send, after a run that began at `t`. */
export function checkSleep(platform, { saved, rests, isCopied, follows }, { t, before, said, same }) {
  const [now, last] = [platform.files.get(SLEEP_FILE), before[SLEEP_FILE]].map((text) => sleepsIn(text ?? null));
  const asked = platform.calls.filter(({ call }) => call === 'ask').map(({ body }) => topicOf(body.question)).slice(1);
  same('what follows the send', [...new Set(asked.filter((topic) => [OUTFIT, WAKING].includes(topic)))].join(), follows.join());
  same('questions about the hour', asked.filter((topic) => topic === WAKING).length <= 1, true);
  const { restUntil } = JSON.parse(platform.files.get(FILES.STATE));
  same('the rest', restUntil ?? null, rests ? iso(restOf(t)) : null);
  same(`a copy as ${SLEEP_COPY}`, platform.files.has(SLEEP_COPY), isCopied);
  if (!isCopied) same(`the other Kin in ${SLEEP_FILE}`, JSON.stringify(now?.[OTHER]), JSON.stringify(last[OTHER]));
  same('an hour in the log', /\d:\d\d(?!\d*Z)/.test(said), false);
  if (saved === 'kept') { same(SLEEP_FILE, JSON.stringify(now?.[KIN]), JSON.stringify(last[KIN])); return; }
  checkRecord(recordOf(now?.[KIN] ?? null) ?? {}, saved, t, same);
}
