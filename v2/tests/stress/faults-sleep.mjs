// The sleep in a run in which one call goes wrong, for faults.mjs: what sleep.json and the rest must be after it, and what
// followed the send, by docs/modules/sleep.md and dream.md. With `--calls sleep` the Kin was saved as asleep and says yes again, so the
// run begins a rest and asks for the outfit. With `--calls hour` it says so for the first time, and the hour of waking up is asked. With
// `--calls dream` it slept for 8 hours and says no, and its dream is asked.
import { setTimeout as pause } from 'node:timers/promises';
import { FILES } from '../../src/core/saved.js';
import { TIME_ZONE } from './app-process.mjs';
import { DREAMT, dreamOf, isSameDream } from './dream-model.mjs';
import { quarterOf } from './model.mjs';
import { HOUR } from './notes-model.mjs';
import { iso } from './part.mjs';
import { DREAMING, NO, OUTFIT, SLEEP_COPY, SLEEP_FILE, WAKING, YES, clockAt, recordOf, sleepFile, sleepsIn, topicOf } from './sleep-model.mjs';
import { KINS, PRIVATE } from './world.mjs';

const [{ id: KIN }, { id: OTHER }] = KINS;
const wakesAt = (t) => quarterOf(t) + 2 * HOUR;
export const RUNS = ['sleep', 'hour', 'dream'];
const A_NIGHT = 8 * HOUR;
const DREAM = `${PRIVATE} was flying`;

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

/** A dream of the sleep before: it stays as it is until the next sleep begins. */
const earlierAt = (now) => ({ text: DREAM, until: quarterOf(now) - A_NIGHT - 3 * HOUR });
/** What sleep.json holds before the run: the other Kin, asleep for an hour, and the chosen one, asleep for as long or for the night. */
export function filesBefore(calls, now) {
  const since = quarterOf(now) - HOUR;
  const asked = { wakeQuestions: 1, isOutfitAsked: false, dream: null, dreamQuestions: 0, earlierDream: null };
  const record = { status: 'confirmed', checkedAt: since, since, until: null, ...asked, isAsleep: true, wakeAt: wakesAt(now) };
  const own = { sleep: record, dream: { ...record, since: quarterOf(now) - A_NIGHT, wakeAt: null, earlierDream: earlierAt(now) } }[calls];
  return { [SLEEP_FILE]: sleepFile({ [OTHER]: record, ...(own && { [KIN]: own }) }) };
}

/** What the Kin says of its sleep, and to the question that follows. `t`: when the run began. */
export const asleepIn = (calls) => (calls === 'dream' ? NO : YES);
export const secondReply = {
  [WAKING]: (t) => ({ wake_at: clockAt(wakesAt(t), TIME_ZONE) }), [DREAMING]: () => ({ dreamed: 'yes', dream: DREAM }),
};

/**
 * What is right of the sleep: `kept` as it was, or { isAsleep, hasHour, wakeQuestions, isOutfitAsked, dream, dreamQuestions }, without the
 * last two where no dream is asked. `follows`: the topics after the send.
 */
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

/** After the night. Which questions count that were asked before is open when the file starts over. */
const awake = { isAsleep: false, hasHour: false, wakeQuestions: 1, isOutfitAsked: false, dream: null, dreamQuestions: 1 };
const DREAM_KNOWN = sleep({ ...awake, dream: dreamOf(DREAMT, DREAM) }, { follows: [DREAMING] });
const DREAM_LOST = sleep(awake, { follows: [DREAMING] });
const NEVER_SLEPT = sleep({ ...awake, wakeQuestions: null, isOutfitAsked: null, dreamQuestions: 0 }, { isCopied: true, follows: [OUTFIT] });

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
    dream: rightDream({ GOOD, NO_OUTFIT, NOTHING, OPEN, closed, failing, all, each, REFUSED, ANSWERED, UNREAD, DAMAGED, TWICE }),
  };
}

/** The steps of a run in which the dream is asked. Without the sleep, read or saved, the outfit follows as always. */
function rightDream({ GOOD, NO_OUTFIT, NOTHING, OPEN, closed, failing, all, each, REFUSED, ANSWERED, UNREAD, DAMAGED, TWICE }) {
  const NO_REPLY = [...UNREAD.filter((name) => name !== 'never'), '404', ...DAMAGED, 'says nothing', 'says much'];
  const buttons = { ...all([...UNREAD, ...DAMAGED, 'slow'], NO_OUTFIT, DREAM_KNOWN), ...all(['closes'], closed, DREAM_LOST) };
  return {
    sleep: { ...all([...UNREAD, IN_TIME, TOO_LATE], NO_OUTFIT, DREAM_KNOWN), ...all(DAMAGED, GOOD, NEVER_SLEPT) },
    'sleep, every time': all(UNREAD, GOOD, sleep('kept', { follows: [OUTFIT] })),
    question: { ...all(['500'], failing('failed', 2), LOST), ...all(['reset'], failing('connection', 2), LOST) },
    'state after': all(REFUSED, { ...NOTHING, send: 'open', questions: 1 }, LOST),
    'sleep saved': {
      ...all(REFUSED, GOOD, sleep('kept', { follows: [OUTFIT] })), ...all(ANSWERED, NO_OUTFIT, DREAM_KNOWN),
      ...all(['lost'], GOOD, sleep({ ...awake, isOutfitAsked: OPEN }, { follows: [OUTFIT] })),
      ...all(['closes'], { ...closed, place: OPEN }, sleep(awake)),
    },
    'sleep saved, once': all(['429'], NO_OUTFIT, DREAM_KNOWN),
    'dream question': {
      ...all(NO_REPLY, NO_OUTFIT, DREAM_LOST), ...all(['slow'], NO_OUTFIT, DREAM_KNOWN), ...all(['closes'], closed, DREAM_LOST),
      ...all(['never'], { ...NO_OUTFIT, end: 'failed' }, DREAM_LOST),
    },
    'dream question, once': all(TWICE, NO_OUTFIT, DREAM_LOST), // it is not asked again in the same run
    ...each(['buttons for the dream', 'chosen Kin for the dream'], buttons),
    'dream saved': {
      ...all(REFUSED, NO_OUTFIT, DREAM_LOST), ...all([...ANSWERED, 'lost'], NO_OUTFIT, DREAM_KNOWN), ...all(['closes'], closed, DREAM_KNOWN),
    },
    'dream saved, once': all(['429'], NO_OUTFIT, DREAM_KNOWN),
  };
}

const SECOND = { [WAKING]: 'hour', [DREAMING]: 'dream' };

/** Which step of the sleep a call is, from the calls before it, or undefined. */
export function sleepStep({ call, path, body }, calls) {
  const topics = calls.filter((one) => one.call === 'ask').map((one) => topicOf(one.body.question));
  const second = SECOND[topics.find((topic) => topic in SECOND)]; // the one that was asked already
  if (call === 'ask') return topicOf(body.question) in SECOND ? `${SECOND[topicOf(body.question)]} question` : undefined;
  if (path === SLEEP_COPY) return 'copy of a damaged sleep';
  if (path === SLEEP_FILE) {
    if (call === 'write') return `${second ?? 'sleep'} saved`;
    return calls.some((one) => one.call === 'read' && one.path === path) ? 'sleep again' : 'sleep';
  }
  return second && call === 'read' ? { [FILES.RUN]: `buttons for the ${second}`, [FILES.CHOSEN_KIN]: `chosen Kin for the ${second}` }[path] : undefined;
}

/** When the next send is, after a run that began at `t` and rests. */
export const restOf = (t) => wakesAt(t);

function checkRecord(saved, right, t, same) {
  const { isAsleep, until, wakeAt, wakeQuestions, isOutfitAsked, dream, dreamQuestions } = saved;
  same('asleep', isAsleep, right.isAsleep);
  if (!right.isAsleep && right.wakeQuestions !== null) same('the end of the sleep', until, quarterOf(t));
  same(`the dream is ${JSON.stringify(right.dream ?? null)}`, isSameDream(dream, right.dream ?? null), true);
  same('counted questions for the dream', dreamQuestions, right.dreamQuestions ?? 0);
  same('the hour of waking up', wakeAt, right.hasHour ? wakesAt(t) : null);
  if (right.wakeQuestions !== null) same('counted questions about the hour', wakeQuestions, right.wakeQuestions); // else it is open
  if (right.isOutfitAsked !== null) same('the outfit counts as asked', isOutfitAsked, right.isOutfitAsked);
}

/** The dream of the sleep before stays as it was. */
const compareEarlier = (now, left, same) => (
  same('the earlier dream', JSON.stringify(now?.[KIN]?.earlierDream), JSON.stringify(left[KIN]?.earlierDream ?? null)));

/** What is saved of the sleep, the rest and what followed the send, after a run that began at `t`. */
export function checkSleep(platform, { saved, rests, isCopied, follows }, { t, before, said, same }) {
  const [now, last] = [platform.files.get(SLEEP_FILE), before[SLEEP_FILE]].map((text) => sleepsIn(text ?? null));
  const asked = platform.calls.filter(({ call }) => call === 'ask').map(({ body }) => topicOf(body.question)).slice(1);
  same('what follows the send', [...new Set(asked.filter((topic) => [OUTFIT, WAKING, DREAMING].includes(topic)))].join(), follows.join());
  for (const topic of [WAKING, DREAMING]) same(`one question about the ${SECOND[topic]}`, asked.filter((one) => one === topic).length <= 1, true);
  const { restUntil } = JSON.parse(platform.files.get(FILES.STATE));
  same('the rest', restUntil ?? null, rests ? iso(restOf(t)) : null);
  same(`a copy as ${SLEEP_COPY}`, platform.files.has(SLEEP_COPY), isCopied);
  const left = isCopied ? {} : last; // what the file held before, that it must still hold
  if (!isCopied) same(`the other Kin in ${SLEEP_FILE}`, JSON.stringify(now?.[OTHER]), JSON.stringify(last[OTHER]));
  same('an hour in the log', /\d:\d\d(?!\d*Z)/.test(said), false);
  if (saved === 'kept') { same(SLEEP_FILE, JSON.stringify(now?.[KIN]), JSON.stringify(last[KIN])); return; }
  compareEarlier(now, left, same);
  checkRecord(recordOf(now?.[KIN] ?? null) ?? {}, saved, t, same);
}
