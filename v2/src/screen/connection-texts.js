// The sentences of the traffic light and of the two tests. No page elements here.
import { PROBLEM } from '../core/clock/failures.js';
import { RESULT } from '../core/clock/records.js';
import { LIGHT, NEEDS_PERSON, REASON } from '../core/connection/config.js';
import { lightOfRead, lightOfTest } from '../core/connection/light.js';
import { SECOND_MS } from '../core/time.js';
import { KIN_TEST_MS } from './config.js';
import { LOCK_TITLE, PROBLEM_TEXT, TRYING, lockText, problemText } from './texts.js';
import { minutesText, took } from './times.js';
import { kindroidTime, middle, nextSend, sendsSince } from './view.js';

/** The outcome of a Kin test without an answer. */
export const SILENT = 'silent';
const NOTHING = '\u2014';
const USUAL_FROM = 3; // fewer replies than this say nothing about what is usual

const pingText = (ms) => (ms < SECOND_MS ? `${Math.round(ms)} ms` : `${(ms / SECOND_MS).toFixed(1)} s`);

/**
 * A problem of the clock in one sentence. Where only the person can mend it, what to do.
 * @type {(problem: string, said: string[]) => string}
 */
const causeText = (problem, [title, sentence]) => (NEEDS_PERSON.includes(problem) ? sentence : `${title}.`);

function againText(view) {
  const { state, times } = view;
  if (state.sending) return TRYING.NOW;
  const now = kindroidTime(view.now, view);
  const next = nextSend(view);
  return Date.parse(next) > now ? `The app tries again at ${times.when(next, now)}.` : TRYING.SOON;
}

const REASON_TEXT = {
  [REASON.GOOD]: ['Connection good', 'The last reading and the last send worked.'],
  [REASON.SLOW_READ]: ['This panel is slow', 'Kindroid takes long to answer this panel.'],
  [REASON.SLOW_REPLY]: ['The Kin is slow', 'The last reply took long.'],
  [REASON.PANEL_LOST]: ['This panel is offline', 'No internet here, or Kindroid is in maintenance or updating. The app does not need this panel.'],
  [REASON.NOT_SAVED]: ['A choice was not saved', 'Kindroid answers this panel, but did not save a choice.'],
  [REASON.NO_START]: ['No sign of a start', 'Kindroid did not start the app, or the app could not read or save its files.'],
  [REASON.DAMAGED]: ['The record is damaged', 'It cannot tell how the last send went. The app starts a new one.'],
  [REASON.UNKNOWN]: ['Not known yet', 'The panel is reading the files.'],
  [REASON.OFF]: ['Sending is off', 'The light works while the app sends.'],
  [REASON.NO_SEND]: ['Not known yet', 'There is no new send to go by.'],
};

/** The light in words: [title, sentence]. The reason is one of REASON or a problem of the clock. */
export function lightText(reason, view) {
  if (reason === REASON.LOCKED) return [LOCK_TITLE, lockText(view)];
  if (reason === REASON.NOT_ATTACHED) return problemText(PROBLEM.NO_KIN, view);
  if (REASON_TEXT[reason]) return REASON_TEXT[reason];
  return ['The last send failed', `${problemText(reason, view)[0]}. ${againText(view)}`]; // one that only the person can mend locks at once
}

/** Between this panel and Kindroid: [number, note]. */
export function pingLine({ ping, now, times }) {
  if (!ping) return [NOTHING, 'not read yet'];
  if (ping.ok) return [pingText(ping.ms), `read at ${times.when(ping.goodAt, now)}`];
  return ['No answer', ping.goodAt === null ? '' : `last one at ${times.when(ping.goodAt, now)}`];
}

/** Between Kindroid and the Kin: [number, note]. What is known during a send is as old as the last reading. */
export function replyLine(view, { lastSend }) {
  const { state, readAt, now, times } = view;
  const replies = sendsSince(view).filter(({ result, ms }) => result === RESULT.OK && ms !== null).map(({ ms }) => ms);
  const usual = replies.length < USUAL_FROM ? '' : `, usually ${took(middle(replies))}`;
  if (state && state.sending) {
    const waited = kindroidTime(now, view) - Date.parse(state.sending.at);
    return [`${took(waited)} so far`, `no reply by ${times.time(kindroidTime(readAt, view))}${usual}`];
  }
  if (!lastSend) return [NOTHING, 'no send to show'];
  const at = `at ${times.when(sendsSince(view)[0].at, now)}`;
  return lastSend.ok ? [took(lastSend.ms), `${at}${usual}`] : ['Failed', at];
}

/**
 * The result of the connection test: [light, sentence].
 * @type {(outcome: { ok: boolean, ms: number|null }) => [string, string]}
 */
export function panelTestText({ ok, ms }) {
  const { light } = lightOfRead({ ok, ms });
  if (!ok) return [light, 'Failed. Kindroid did not answer this panel. Your internet may be down, or Kindroid may be in maintenance.'];
  return [light, `${light === LIGHT.GREEN ? 'Good' : 'Slow'}. Of three reads, the middle one took ${pingText(ms)}.`];
}

/**
 * The result of the Kin test: [light, sentence]. `wayMs` is the time from the tap to the answer.
 * @type {(outcome: { result: string|null, ms?: number, ready?: boolean, wayMs?: number }) => [string, string]}
 */
export function kinTestText({ result, ms, ready, wayMs }) {
  if (result === SILENT) {
    return [LIGHT.RED, `No answer in ${minutesText(KIN_TEST_MS)}. The test may still wait for a run of the app. If an answer comes, it shows here.`];
  }
  if (result === null) return [LIGHT.RED, 'Not done. The app did not start the test. Try again later.'];
  const { light, reason } = lightOfTest({ result, ms, ready });
  if (result === PROBLEM.SLOW) return [light, `Slow. No reply in ${took(ms)}. A send waits longer, so it may still get one.`];
  if (result === PROBLEM.NO_KIN) return [light, 'Failed. The Kin was not attached to the app.'];
  if (result !== RESULT.OK) return [light, `Failed. ${causeText(result, PROBLEM_TEXT[result] || PROBLEM_TEXT[PROBLEM.FAILED])}`];
  const word = { [REASON.GOOD]: 'Good', [REASON.SLOW_REPLY]: 'Slow' }[reason] || 'Works';
  const form = reason === REASON.NOT_READY ? ' The reply was not in the form that was asked for.' : '';
  return [light, `${word}. The Kin replied in ${took(ms)}. With the start of the app it took ${took(wayMs)}.${form}`];
}
