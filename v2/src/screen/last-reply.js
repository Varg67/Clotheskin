// What the last reply to the clock's question says, and whether the files of the Kins hold it.
import { RESULT } from '../core/clock/records.js';
import { readCheck } from '../core/communication/ask.js';
import { dreamNow } from '../core/dream/dream.js';
import { LEFT_OUT, STILL_SAME } from '../core/field.js';
import { placeAfter } from '../core/place/place.js';
import { placeQuestion } from '../core/place/question.js';
import { sleepAfter, sleepNow } from '../core/sleep/sleep.js';
import { RUN_ENDS_MS } from './config.js';
import { kindroidTime } from './view.js';

// All that the question of a send may ask; `same_place` is in it only when a place was saved (core/communication/directive.js).
const ASKED = /** @type {Record<string, string[]|'text'>} */ ({ same_place: STILL_SAME, ...placeQuestion(null).fields });

/** The last reply of this Kin and what it says: { reply, said }, `said` null when nothing in it could be read. Or null. */
function lastReply({ state, kinId }) {
  const reply = state && state.reply;
  if (!reply || reply.kinId !== kinId) return null;
  const { same_place, place, action, asleep } = readCheck(reply.text, ASKED);
  const said = { same_place, place, action, asleep };
  const isEmpty = Object.values(said).every((value) => value === null || value === LEFT_OUT);
  return { reply, said: isEmpty ? null : said };
}

/** The last reply of this Kin when nothing in it could be read, or null: what was read is in the cards of place and sleep. */
export function unreadReply(view) {
  const last = lastReply(view);
  return last && !last.said ? last.reply : null;
}

/**
 * The last reply when a file (a KinFile) must hold what it says by now, or null. The run saves its files after the reply, so
 * only a reading from after the end of that run can tell.
 */
function replyToHold(view, { byKin, readAt }) {
  const last = lastReply(view);
  if (!last || !last.said || !byKin) return null;
  const { reply, said } = last;
  const endsAt = Math.min(Date.parse(view.state.lastStartAt), Date.parse(reply.at)) + RUN_ENDS_MS;
  return kindroidTime(readAt, view) < endsAt ? null : { reply, said };
}

const isSaved = (right, saved) => right === null || JSON.stringify(right) === JSON.stringify(saved);

/** The last reply when place.json does not hold what it says, or null. */
export function unsavedReply(view, file) {
  const last = replyToHold(view, file);
  if (!last) return null;
  const { reply, said } = last;
  const saved = file.byKin[view.kinId] ?? null;
  if (saved && [saved.checkedAt, saved.actionAt].some((at) => at !== null && at >= reply.at)) return null;
  // LEFT_OUT may also mean that the question went without the saved place. Then `same` names nothing, and the run saved that.
  const readings = said.same_place === LEFT_OUT ? [said, { ...said, same_place: undefined }] : [said];
  return readings.some((one) => isSaved(placeAfter(saved, one, reply.at), saved)) ? null : reply;
}

/** The same for sleep.json. Its times are the quarter hour of the send, never the moment of the reply. */
export function unsavedSleep(view, file) {
  const last = replyToHold(view, file);
  const send = view.state && view.state.log.find(({ result }) => result === RESULT.OK); // the one of that reply
  if (!last || !send) return null;
  const saved = file.byKin[view.kinId] ?? null;
  if (saved && saved.checkedAt >= send.slot) return null;
  const before = sleepNow(saved, send.slot);
  const right = sleepAfter(before, last.said.asleep, send.slot, /** @type {any} */ (dreamNow(before, send.slot)));
  return isSaved(right, saved) ? null : last.reply;
}
