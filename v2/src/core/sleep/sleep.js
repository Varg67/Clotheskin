// The sleep of each Kin, what an answer does to it, and what follows it. Whether it sleeps is what the Kin says, with yes
// or no: nothing is read from its other words.
//
// `slot` is the quarter hour of the send, an ISO string: it is the "now" of an answer, not the moment of the reply.
import { ANSWER_STATUS, NO, YES, YES_OR_NO } from '../field.js';
import { hasShape, isCount, isIso, isOneOf, isText, orNull, readByKin } from '../saved.js';
import { ANSWER_AHEAD_MAX_MS, COUNTS_MS, FOLLOWS, SAME_SLEEP_MS, WAKE_QUESTIONS_MAX } from './config.js';

const isYesNo = isOneOf([true, false]);
const isDream = hasShape({ said: isOneOf(YES_OR_NO), text: orNull(isText) });
const isSleep = hasShape({
  isAsleep: isYesNo,
  status: isOneOf([ANSWER_STATUS.CONFIRMED, ANSWER_STATUS.UNCONFIRMED]),
  checkedAt: isIso, // the last clear answer
  since: orNull(isIso), // the last sleep; null when none is known
  until: orNull(isIso), // null while it goes on
  wakeAt: orNull(isIso), // the hour of waking up, as the Kin gave it
  wakeQuestions: isCount, // the ones about that hour that got a reply in this sleep
  isOutfitAsked: isYesNo, // since the Kin fell asleep, the last time in this sleep
  dream: orNull((v) => isDream(v) && (v.said === YES) === (v.text !== null)), // of this sleep; null while the Kin gave no reply about it
  dreamQuestions: isCount, // the ones about the dream that went out in this sleep, with a reply or without
  earlierDream: orNull(hasShape({ text: isText, until: isIso })), // that counted when it began, and the end of its own sleep
});

/** Whether the times fit together: a sleep that goes on has only a beginning, and one that is over has an end too. */
const isWhole = ({ isAsleep, since, until }) => (isAsleep ? since !== null && until === null : (until === null) === (since === null));

/** sleep.json as text (null: no file yet), as { v, sleeps }: a sleep by the id of its Kin. Throws DamagedFile. */
export const readSleeps = (text) => readByKin(text, { sleeps: (sleep) => isSleep(sleep) && isWhole(sleep) });

/** What is saved of a Kin's sleep (or null) while it still counts, else null: too old, or written by a clock that was ahead. */
export function sleepNow(saved, now) {
  if (!saved) return null;
  const checked = Date.parse(saved.checkedAt);
  const last = saved.wakeAt === null ? checked : Math.max(checked, Date.parse(saved.wakeAt));
  const at = new Date(now).getTime();
  return at < last + COUNTS_MS && checked <= at + ANSWER_AHEAD_MAX_MS ? saved : null;
}

// What an answer does. `last` is what counts of the sleep before it (sleepNow), or null. `said` is yes, no, or anything
// else that is no clear answer.

const NO_SLEEP = {
  since: null, until: null, wakeAt: null, wakeQuestions: 0, isOutfitAsked: false, dream: null, dreamQuestions: 0, earlierDream: null,
};

const stillToCome = (wakeAt, slot) => (wakeAt !== null && wakeAt > slot ? wakeAt : null);

/** Whether a yes goes on with the last sleep: the Kin sleeps already, or was awake only for a while. */
const isSameSleep = ({ isAsleep, until }, slot) => (
  isAsleep || (until !== null && Date.parse(slot) - Date.parse(until) <= SAME_SLEEP_MS));

/**
 * The end of a sleep at the first no: the hour of waking up, when it came after the last yes, or the send itself. Never before
 * its beginning: a clock can step back between two answers.
 */
function endOf({ since, checkedAt, wakeAt }, slot) {
  const end = wakeAt !== null && wakeAt > checkedAt && wakeAt <= slot ? wakeAt : slot;
  return end < since ? since : end;
}

/**
 * What a yes goes on with: the last sleep, or a new one. An hour of waking up that is over was wrong. A Kin that was awake in
 * between may have changed its clothes, so the outfit is asked again.
 */
function sleepOf(last, slot, earlierDream) {
  if (last === null || !isSameSleep(last, slot)) {
    return { ...NO_SLEEP, since: slot, earlierDream: earlierDream && { text: earlierDream.text, until: earlierDream.until } };
  }
  return { ...last, until: null, wakeAt: stillToCome(last.wakeAt, slot), isOutfitAsked: last.isAsleep && last.isOutfitAsked };
}

/**
 * What is known of the sleep after an answer, or null when nothing is.
 * @param {any} last
 * @param {any} said
 * @param {string} slot
 * @param {{ text: string, until: string }|null} [earlierDream] the dream that counts just before the answer, which the dream
 *   decides (src/core/dream/). Only a yes that begins a new sleep saves it
 */
export function sleepAfter(last, said, slot, earlierDream = null) {
  const checked = { status: ANSWER_STATUS.CONFIRMED, checkedAt: slot };
  if (said === YES) return { ...sleepOf(last, slot, earlierDream), isAsleep: true, ...checked };
  if (said === NO) {
    const end = last?.isAsleep ? { until: endOf(last, slot) } : {};
    return { ...(last ?? NO_SLEEP), ...end, isAsleep: false, ...checked };
  }
  return last && { ...last, status: ANSWER_STATUS.UNCONFIRMED };
}

/**
 * Until when nothing is to be asked after an answer, or null. Only a sleep that was saved before that send gives a rest:
 * one yes by mistake must not silence the app for a night. Without a known time zone there is none.
 */
export const restAfter = (last, said, slot, tz) => (tz && said === YES && last?.isAsleep ? stillToCome(last.wakeAt, slot) : null);

/**
 * The one question that follows a send: one of FOLLOWS. `entry` is what was saved after the answer; null also when it could
 * not be saved, and then a yes is followed by nothing. `isDreamDue`: whether the dream of that sleep is to be asked now, which
 * the dream decides (src/core/dream/). It takes the place of the outfit after a no.
 */
export function whatFollows(entry, said, tz, isDreamDue = false) {
  if (said === NO && isDreamDue) return FOLLOWS.DREAM;
  if (said !== YES) return entry?.isAsleep ? FOLLOWS.NOTHING : FOLLOWS.OUTFIT;
  if (entry === null) return FOLLOWS.NOTHING;
  if (tz && entry.wakeAt === null && entry.wakeQuestions < WAKE_QUESTIONS_MAX) return FOLLOWS.WAKE_TIME;
  return entry.isOutfitAsked ? FOLLOWS.NOTHING : FOLLOWS.OUTFIT;
}

/** The sleep after a reply to the question about the hour of waking up. `wakeAt` null: the reply held no usable one. */
export const withWakeTime = (entry, wakeAt) => ({ ...entry, wakeAt, wakeQuestions: entry.wakeQuestions + 1 });

/** The sleep after a reply about its dream: { said, text }, with a text exactly when `said` is yes. */
export const withDream = (entry, dream) => ({ ...entry, dream });

/** The sleep when its dream is about to be asked: that counts, whatever becomes of the question. */
export const withDreamAsked = (entry) => ({ ...entry, dreamQuestions: entry.dreamQuestions + 1 });

/** The sleep when the outfit is about to be asked: that counts, also when the question then fails. Awake it is always asked. */
export const withOutfitAsked = (entry) => (entry?.isAsleep ? { ...entry, isOutfitAsked: true } : entry);
