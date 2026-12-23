// The sentences of the clock: what happens next and when. No page elements here.
import { RUN, SLOT_MIN, SLOT_MS } from '../core/clock/config.js';
import { PROBLEM } from '../core/clock/failures.js';
import { RESULT, personProblem } from '../core/clock/records.js';
import { slotOf } from '../core/clock/schedule.js';
import { START_DELAY_MS } from '../core/kindroid.js';
import { CUT_OFF_MS, DAY_MIN, LATE_MS, RUN_ENDS_MS, SEND_QUESTIONS } from './config.js';
import { everyText, minutesText, took } from './times.js';
import { hasNoSign, isHeld, nextSend, problemNow } from './view.js';

export const PROBLEM_TEXT = {
  [PROBLEM.CONNECTION]: ['Lost connection', 'The question did not get through.'],
  [PROBLEM.UPDATING]: ['Maintenance or update', 'Kindroid is in maintenance or updating. It could not take the question.'],
  [PROBLEM.BUSY]: ['Kindroid is busy', 'It asked to wait.'],
  [PROBLEM.SLOW]: ['Slow reply', 'The reply did not come in time.'],
  [PROBLEM.DENIED]: ['No access', 'Kindroid did not let the app ask. Check what the app is allowed to do in its settings.'],
  [PROBLEM.NO_KIN]: ['Kin not attached', 'The Kin was detached from this app or deleted. Attach one in the app\'s settings.'],
  [PROBLEM.EMPTY]: ['Empty reply', 'The Kin answered without any text.'],
  [PROBLEM.FAILED]: ['The send failed', 'Something went wrong while asking.'],
};

/** What the app does about a send that failed, when no time can be named. */
export const TRYING = { NOW: 'The app is asking again now.', SOON: 'The app is about to try again.' };
const lookingFor = (what) => `Looking up ${what}.`;
const noStart = (slot) => `No sign of the ${slot} start. The question goes out at the next start; one is planned every ${everyText(SLOT_MIN)}.`;
const whetherItWent = (slot) => lookingFor(`whether the ${slot} send went out`);
const isOut = ({ sending }, now) => now < Date.parse(sending.at) + CUT_OFF_MS;
const howItEnded = ({ sending }, times) => lookingFor(`how the ${times.time(sending.at)} send ended`);

const said = (tone, title, sentence) => ({ tone, title, sentence });

/** What Play will do now. After a pause the rule itself tells: the time that is kept or, when that is over, the next start. */
function playText(view) {
  const { settings, state, now, times } = view;
  if (settings.run === RUN.STOPPED) return `Play starts a new count: at the next quarter hour, then every ${everyText(settings.intervalMin)}.`;
  if (!state) return 'Press Play to go on.';
  const next = nextSend({ ...view, settings: { ...settings, run: RUN.RUNNING, changedAt: new Date(now).toISOString() } });
  const isKept = Date.parse(next) > Date.parse(slotOf(now)) + SLOT_MS;
  return isKept ? `The rhythm is kept: Play sends at ${times.when(next, now)}.` : 'Play sends at the next quarter hour.';
}

function idleText(view) {
  const { settings, state, kins, kin, now, times } = view;
  const asking = state && state.sending && isOut(state, now);
  const left = asking ? ` The question sent at ${times.time(state.sending.at)} is still out, and its reply will not be kept.` : '';
  const title = settings.run === RUN.PAUSED ? 'Paused' : 'Stopped';
  let start = playText(view);
  if (!kins) start = 'Looking up which Kins are attached.';
  else if (!kin) start = kins.length ? 'Choose a Kin below, then press Play.' : 'Attach a Kin to this app first, then press Play.';
  return said('idle', title, `Nothing is sent. ${start}${left}`);
}

function sendingText({ state, now, times }) {
  return isOut(state, now)
    ? said('wait', 'Waiting for the reply', `The question went out at ${times.time(state.sending.at)}. The app waits up to ${minutesText(RUN_ENDS_MS)}.`)
    : said('wait', 'Checking', howItEnded(state, times));
}

/** A problem in a title and a sentence, the same for the status and the light. */
export function problemText(problem, { state, times }) {
  const last = state.log[0];
  return problem === PROBLEM.FAILED && last && last.result === RESULT.INTERRUPTED
    ? ['Send not finished', `The ${times.time(last.at)} send was not finished.`]
    : PROBLEM_TEXT[problem];
}

export const LOCK_TITLE = 'Safety pause';

/** What only the person could mend, or that it is mended; null when the lock holds for the number of failures alone. */
function personText({ state, kin }) {
  const problem = personProblem(state);
  if (problem !== PROBLEM.NO_KIN || !kin) return problem && PROBLEM_TEXT[problem][1];
  return state.problem === problem ? 'The Kin is attached again.' : null; // the list of Kins is newer than the record
}

/** Why the safety lock holds, and what the app does about it: the same for the status and the light. */
export function lockText(view) {
  const { settings, state, now, times } = view;
  const forPerson = personText(view);
  const cause = forPerson || `${state.failures} sends in a row failed.`;
  if (state.sending) return `${cause} ${isOut(state, now) ? TRYING.NOW : howItEnded(state, times)}`;
  const next = nextSend(view);
  const slot = times.when(next, now);
  if (now >= Date.parse(next)) {
    if (hasNoSign(view, next)) return noStart(slot);
    return `${cause} ${now > Date.parse(next) + LATE_MS ? whetherItWent(slot) : TRYING.SOON}`;
  }
  const goesOn = forPerson ? '' : ` When a try works, it goes on every ${everyText(settings.intervalMin)}.`;
  return `${cause} The app tries once an hour, next at ${slot}.${goesOn} To try sooner, press Stop and then Play.`;
}

function plannedText(view) {
  const { settings, kin, now, times } = view;
  const next = nextSend(view);
  const due = Date.parse(next);
  const slot = times.when(next, now);
  if (now > due + LATE_MS) {
    // Only a record read after that moment can tell that nothing started.
    return hasNoSign(view, next)
      ? said('problem', 'No sign of a start', noStart(slot))
      : said('wait', 'Checking', whetherItWent(slot));
  }
  const problem = problemNow(view);
  if (problem) {
    const [title, sentence] = problemText(problem, view);
    return said('problem', title, `${sentence} ${now < due ? `Tries again at ${slot}.` : `Trying again now, planned for ${slot}.`}`);
  }
  if (now >= due) return said('wait', 'Starting', `The ${slot} send is about to go out. Kindroid may take up to ${minutesText(START_DELAY_MS)} to start it.`);
  return said('ok', 'Running', `Asks ${kin ? kin.name : 'your Kin'} at ${slot}, then every ${everyText(settings.intervalMin)}.`);
}

/** The state in a title and a sentence: { tone, title, sentence }. */
export function describe(view) {
  const { settings, state, readFailed } = view;
  if (!settings) return readFailed ? said('idle', 'No answer', 'The panel does not know yet what was saved.') : said('idle', 'Loading', 'Reading what was saved in Kindroid.');
  if (settings.run !== RUN.RUNNING) return idleText(view);
  if (!state) return said('problem', 'The record is damaged', `The panel cannot tell when the last send was. The app starts a new record at its next start; one is planned every ${everyText(SLOT_MIN)}.`);
  if (isHeld(view)) return said('problem', LOCK_TITLE, lockText(view));
  return state.sending ? sendingText(view) : plannedText(view);
}

/** What was not saved, in the person's words. */
function changeName(patch) {
  const names = [];
  if (patch.run) names.push({ [RUN.RUNNING]: 'Play', [RUN.PAUSED]: 'Pause', [RUN.STOPPED]: 'Stop' }[patch.run]);
  if (patch.intervalMin) names.push(`Every ${everyText(patch.intervalMin)}`);
  return names.join(' and ');
}

/** What went wrong between the panel and Kindroid, or null: { text, retry }. */
export function noticeText({ failed, settingsDamaged, readFailed, readAt, now, times }) {
  if (failed) {
    const what = changeName(failed.patch);
    const kin = what && failed.patch.kinId ? ' The chosen Kin was not saved either.' : '';
    return { text: `${what || 'The chosen Kin'} was not saved: Kindroid ${failed.refused ? 'refused it' : 'did not confirm it'}. The panel shows what was saved before.${kin}`, retry: true };
  }
  if (readFailed) {
    const known = readAt === null ? 'The buttons work once it is read.' : `This is what was known at ${times.when(readAt, now)}.`;
    return { text: `Kindroid did not give the panel the latest. ${known}`, retry: true };
  }
  if (settingsDamaged) return { text: 'The saved choices are damaged, so nothing is sent. Choose the interval and press Play to save them again.', retry: false };
  return null;
}

const RESULT_TEXT = {
  [RESULT.OK]: 'Reply',
  [RESULT.DISCARDED]: 'Reply not kept',
  [RESULT.INTERRUPTED]: 'Not finished',
};

/** One line of the list of sends: [when, what happened]. */
export function logLine({ slot, at, ms, result, count }, { now, times }) {
  if (result === RESULT.MISSED) return [times.when(slot, now), count > 1 ? `${count} sends missed` : 'Send missed'];
  const text = RESULT_TEXT[result] || (PROBLEM_TEXT[result] || PROBLEM_TEXT[PROBLEM.FAILED])[0];
  return [times.when(at, now), result === RESULT.OK && ms !== null ? `${text} in ${took(ms)}` : text];
}

export function replyNote(reply, { kin, now, times }) {
  return `${kin ? `${kin.name}, ` : ''}${times.when(reply.at, now)}. The reply took ${took(reply.ms)}.`;
}

/** What the app uses. `intervalMin` is null until the settings were read. */
export function costsText(intervalMin) {
  const day = intervalMin
    ? ` Sending every ${everyText(intervalMin)} makes about ${(DAY_MIN / intervalMin) * SEND_QUESTIONS} questions a day.` : '';
  return `Each send asks your Kin two questions: where they are and what they are doing, then what they are wearing.${day}`
    + ` Kindroid starts this app every ${everyText(SLOT_MIN)}, even when it is paused or stopped. Each start, each question and this panel while it is open use a little of your credits.`;
}
