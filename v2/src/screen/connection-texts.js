// The sentences of the traffic light and of the two tests. No page elements here.
import { PROBLEM } from '../core/clock/failures.js';
import { RESULT } from '../core/clock/records.js';
import { LIGHT, NEEDS_PERSON, REASON, RED_AFTER } from '../core/connection/config.js';
import { lightOfRead, lightOfTest } from '../core/connection/light.js';
import { SECOND_MS } from '../core/time.js';
import { KIN_TEST_MS } from './config.js';
import { PROBLEM_TEXT } from './texts.js';
import { minutesText, took } from './times.js';
import { middle, sendsSince } from './view.js';

/** The outcome of a Kin test without an answer. */
export const SILENT = 'silent';
const NOTHING = '\u2014';
const USUAL_FROM = 3; // fewer replies than this say nothing about what is usual

const pingText = (ms) => (ms < SECOND_MS ? `${Math.round(ms)} ms` : `${(ms / SECOND_MS).toFixed(1)} s`);

/** What can be behind a failure. From here an update cannot be told from maintenance. */
function causeText(problem) {
  const [title, sentence] = PROBLEM_TEXT[problem] || PROBLEM_TEXT[PROBLEM.FAILED];
  if (problem === PROBLEM.UPDATING) return 'Kindroid is in maintenance or updating a model.';
  return NEEDS_PERSON.includes(problem) ? sentence : `${title}.`;
}

function againText({ retryAt }, { state, now, times }) {
  if (state.sending) return 'The app is asking again now.';
  if (!retryAt) return '';
  return Date.parse(retryAt) > now ? `The app tries again at ${times.when(retryAt, now)}.` : 'The app is about to try again.';
}

const REASON_TEXT = {
  [REASON.GOOD]: ['Connection good', 'The last reading and the last send worked.'],
  [REASON.SLOW_READ]: ['This panel is slow', 'Kindroid takes long to answer this panel.'],
  [REASON.SLOW_REPLY]: ['The Kin is slow', 'The last reply took long.'],
  [REASON.PANEL_LOST]: ['This panel is offline', 'No internet here, or Kindroid is in maintenance or updating. The app does not need this panel.'],
  [REASON.NOT_ATTACHED]: ['No Kin to ask', 'The Kin was detached from this app or deleted. Attach one in the app\'s settings in Kindroid.'],
  [REASON.UNKNOWN]: ['Not known yet', 'The panel is reading the files.'],
  [REASON.OFF]: ['Sending is off', 'The light works while the app sends.'],
  [REASON.NO_SEND]: ['Not known yet', 'There is no new send to go by.'],
};

/** The light in words: [title, sentence]. The reason is one of REASON or a problem of the clock. */
export function lightText(reason, facts, view) {
  if (REASON_TEXT[reason]) return REASON_TEXT[reason];
  const isFailing = facts.failures >= RED_AFTER;
  const count = isFailing ? `${facts.failures} in a row. ` : '';
  return [isFailing ? 'Sends are failing' : 'The last send failed', `${count}${causeText(reason)} ${againText(facts, view)}`.trim()];
}

/** Between this panel and Kindroid: [number, note]. */
export function pingLine({ ping, readAt, now, times }) {
  if (!ping) return [NOTHING, 'not read yet'];
  if (ping.ok) return [pingText(ping.ms), `read at ${times.when(readAt, now)}`];
  return ['No answer', readAt === null ? '' : `last one at ${times.when(readAt, now)}`];
}

/** Between Kindroid and the Kin: [number, note]. What is known during a send is as old as the last reading. */
export function replyLine(view, { lastSend }) {
  const { state, readAt, now, times } = view;
  const replies = sendsSince(view).filter(({ result, ms }) => result === RESULT.OK && ms !== null).map(({ ms }) => ms);
  const usual = replies.length < USUAL_FROM ? '' : `, usually ${took(middle(replies))}`;
  if (state && state.sending) {
    return [`${took(Math.max(0, now - Date.parse(state.sending.at)))} so far`, `no reply by ${times.time(readAt)}${usual}`];
  }
  if (!lastSend) return [NOTHING, 'no send to show'];
  const at = `at ${times.when(sendsSince(view)[0].at, now)}`;
  return lastSend.ok ? [took(lastSend.ms), `${at}${usual}`] : ['Failed', at];
}

/** The result of the connection test: [light, sentence]. */
export function panelTestText({ ok, ms }) {
  const { light } = lightOfRead({ ok, ms });
  if (!ok) return [light, 'Failed. Kindroid did not answer this panel. Your internet may be down, or Kindroid may be in maintenance.'];
  return [light, `${light === LIGHT.GREEN ? 'Good' : 'Slow'}. Of three reads, the middle one took ${pingText(ms)}.`];
}

/** The result of the Kin test: [light, sentence]. `wayMs` is the time from the tap to the answer. */
export function kinTestText({ result, ms, ready, wayMs }) {
  if (result === SILENT) {
    return [LIGHT.RED, `No answer in ${minutesText(KIN_TEST_MS)}. The test may still wait for a run of the app. If an answer comes, it shows here.`];
  }
  if (result === null) return [LIGHT.RED, 'Not done. The app did not start the test. Try again later.'];
  const { light, reason } = lightOfTest({ result, ms, ready });
  if (result !== RESULT.OK) return [light, `Failed. ${causeText(result)}`];
  const word = { [REASON.GOOD]: 'Good', [REASON.SLOW_REPLY]: 'Slow' }[reason] || 'Works';
  const form = reason === REASON.NOT_READY ? ' The reply was not in the form that was asked for.' : '';
  return [light, `${word}. The Kin replied in ${took(ms)}. With the start of the app it took ${took(wayMs)}.${form}`];
}
