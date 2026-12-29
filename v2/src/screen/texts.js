// The sentences of the clock: what happens next and when. No page elements here.
import { RUN, SLOT_MIN, SLOT_MS } from '../core/clock/config.js';
import { PROBLEM } from '../core/clock/failures.js';
import { RESULT, personProblem } from '../core/clock/records.js';
import { slotOf } from '../core/clock/schedule.js';
import { START_DELAY_MS } from '../core/kindroid.js';
import { CUT_OFF_MS, DAY_MIN, LATE_MS, RUN_ENDS_MS, SEND_QUESTIONS } from './config.js';
import { everyText, minutesText, took } from './times.js';
import { goesOn, hasNoSign, isAtRest, isGone, isHeld, isOutsideGroup, isUnknown, kindroidTime, nextSend, problemNow } from './view.js';

export const PROBLEM_TEXT = {
  [PROBLEM.CONNECTION]: ['Lost connection', 'The question did not get through.'],
  [PROBLEM.UPDATING]: ['Maintenance or update', 'Kindroid is in maintenance or updating. It could not take the question.'],
  [PROBLEM.BUSY]: ['Kindroid is busy', 'It asked to wait.'],
  [PROBLEM.SLOW]: ['Slow reply', 'The reply did not come in time.'],
  [PROBLEM.DENIED]: ['No access', 'Kindroid did not let the app ask. Check what the app is allowed to do, in the app\'s settings in Kindroid.'],
  [PROBLEM.NO_KIN]: ['Kin not attached', 'The Kin was detached from this app or deleted. Attach one in the app\'s settings.'],
  [PROBLEM.EMPTY]: ['Empty reply', 'The Kin answered without any text.'],
  [PROBLEM.FAILED]: ['The send failed', 'Something went wrong while asking.'],
};

/** Whether the chosen Kin is missing while another one can be chosen. */
const canChooseAnother = (view) => isGone(view) && Boolean(view.kinId) && view.kins.length > 0;

/** Why there is no Kin to ask, and what to do. In a group the record can tell it, and the list has other Kins to choose. */
function noKinText(view) {
  if (canChooseAnother(view) || (isOutsideGroup(view) && view.kins.length > 0)) return 'The chosen Kin was detached or deleted. Choose another, or attach it again in the app\'s settings.';
  return view.kinId ? PROBLEM_TEXT[PROBLEM.NO_KIN][1] : 'No Kin is attached to this app yet. Attach one in the app\'s settings.';
}

/** What the app does about a send that failed, when no time can be named. */
export const TRYING = { NOW: 'The app is asking again now.', SOON: 'The app is about to try again.' };
/** While the readings fail nothing can be looked up. */
const lookingFor = (what, { readFailed, readAt, now, times }) => (
  readFailed ? `The panel could not read anything since ${times.when(readAt, now)}. The app does not need this panel.` : `Looking up ${what}.`);
const noStart = (slot) => `No sign of the ${slot} start. The question goes out at the next start; one is planned every ${everyText(SLOT_MIN)}.`;
const whetherItWent = (slot, view) => lookingFor(`whether the ${slot} send went out`, view);
const isOut = (view) => kindroidTime(view.now, view) < Date.parse(view.state.sending.at) + CUT_OFF_MS;
const howItEnded = (view) => lookingFor(`how the ${view.times.time(view.state.sending.at)} send ended`, view);

/** A Kin of the list by its id. One that is not there, or before the list came, has no name. */
const kinOf = (kinId, { kins }) => (kins || []).find(({ id }) => id === kinId);
const NAMELESS = 'another Kin';
const atStart = (words) => words[0].toUpperCase() + words.slice(1);

const said = (tone, title, sentence) => ({ tone, title, sentence });
const checking = ({ readFailed }, sentence) => (readFailed ? said('idle', 'No answer', sentence) : said('wait', 'Checking', sentence));

/** Whether a question is out to another Kin than the chosen one. */
const askedOther = (view) => {
  const sending = view.state && view.state.sending;
  return Boolean(sending) && isOut(view) && sending.kinId !== null && sending.kinId !== view.kinId;
};

function otherText(view) {
  const { state, times } = view;
  const asked = kinOf(state.sending.kinId, view);
  return `The question sent at ${times.time(state.sending.at)} went to ${asked ? asked.name : NAMELESS}, and that reply will not be kept.`;
}

/** What Play will do now. After a pause the rule itself tells: the time that is kept or, when that is over, the next start. */
function playText(view) {
  const { settings, state, times } = view;
  const now = kindroidTime(view.now, view);
  if (settings.run === RUN.STOPPED) return `Play starts a new count: at the next quarter hour, then every ${everyText(settings.intervalMin)}.`;
  if (!state) return 'Press Play to go on.';
  const next = nextSend({ ...view, settings: { ...settings, run: RUN.RUNNING, changedAt: [new Date(now).toISOString()] } });
  const isKept = Date.parse(next) > Date.parse(slotOf(now)) + SLOT_MS;
  return isKept ? `The rhythm is kept: Play sends at ${times.when(next, now)}.` : 'Play sends at the next quarter hour.';
}

/** How to come to a Kin that can be asked. In a group nobody knows which others are attached. */
function chooseText({ kins, isGroup }) {
  if (kins.length) return 'Choose a Kin below, then press Play.';
  return isGroup ? 'No Kin of this group uses this app. Open the app from Apps to choose one.' : 'Attach a Kin to this app first, then press Play.';
}

function idleText(view) {
  const { settings, state, kins, kinId, times } = view;
  let left = '';
  if (askedOther(view)) left = ` ${otherText(view)}`;
  else if (state && state.sending && isOut(view)) left = ` The question sent at ${times.time(state.sending.at)} is still out, and its reply will not be kept.`;
  const title = settings.run === RUN.PAUSED ? 'Paused' : 'Stopped';
  let start = playText(view);
  if (!kins && !kinId) start = 'Looking up which Kins are attached.';
  else if (!kinId || isGone(view)) start = chooseText(view);
  return said('idle', title, `Nothing is sent. ${start}${left}`);
}

function sendingText(view) {
  const { state, times } = view;
  return isOut(view)
    ? said('wait', 'Waiting for the reply', `The question went out at ${times.time(state.sending.at)}. The app waits up to ${minutesText(RUN_ENDS_MS)}.`)
    : checking(view, howItEnded(view));
}

/** A problem in a title and a sentence, the same for the status and the light. */
export function problemText(problem, view) {
  const [title, sentence] = PROBLEM_TEXT[problem];
  if (problem === PROBLEM.NO_KIN) return [title, noKinText(view)];
  const last = view.state.log[0];
  return problem === PROBLEM.FAILED && last && last.result === RESULT.INTERRUPTED
    ? ['Send not finished', `The ${view.times.time(last.at)} send was not finished.`]
    : [title, sentence];
}

export const LOCK_TITLE = 'Safety pause';

/** What only the person can mend, or that it is mended; null when the lock holds for the number of failures alone. */
function personText(view) {
  if (canChooseAnother(view)) return noKinText(view); // whatever began the lock
  const { state, kin } = view;
  const problem = personProblem(state);
  if (problem !== PROBLEM.NO_KIN || !kin) return problem && problemText(problem, view)[1];
  return state.problem === problem ? 'The Kin is attached again.' : null; // the list of Kins is newer than the record
}

/** Why the safety lock holds, and what the app does about it: the same for the status and the light. */
export function lockText(view) {
  const { settings, state, times } = view;
  const now = kindroidTime(view.now, view);
  const forPerson = personText(view);
  const cause = forPerson || `${state.failures} sends in a row failed.`;
  if (state.sending) return `${cause} ${isOut(view) ? TRYING.NOW : howItEnded(view)}`;
  const next = nextSend(view);
  const slot = times.when(next, now);
  if (now >= Date.parse(next)) {
    if (hasNoSign(view, next) && !isUnknown(view, next)) return noStart(slot);
    return `${cause} ${now > Date.parse(next) + LATE_MS ? whetherItWent(slot, view) : TRYING.SOON}`;
  }
  const after = forPerson ? '' : ` When a try works, it goes on every ${everyText(settings.intervalMin)}.`;
  return `${cause} The app tries once an hour, next at ${slot}.${after}${isGone(view) ? '' : ' To try sooner, press Play.'}`;
}

function plannedText(view) {
  const { settings, kin, times } = view;
  const now = kindroidTime(view.now, view);
  const next = nextSend(view);
  const due = Date.parse(next);
  const slot = times.when(next, now);
  if (now > due + LATE_MS) {
    // Only a record read after that moment can tell that nothing started.
    return hasNoSign(view, next) && !isUnknown(view, next)
      ? said('problem', 'No sign of a start', noStart(slot))
      : checking(view, whetherItWent(slot, view));
  }
  const problem = problemNow(view);
  if (problem) {
    const [title, sentence] = problemText(problem, view);
    return said('problem', title, `${sentence} ${now < due ? `Tries again at ${slot}.` : `Trying again now, planned for ${slot}.`}`);
  }
  if (now >= due) return said('wait', 'Starting', `The ${slot} send is about to go out. Kindroid may take up to ${minutesText(START_DELAY_MS)} to start it.`);
  if (isAtRest(view)) return said('ok', 'Asleep', `${kin ? kin.name : 'Your Kin'} is asleep. The app asks again at ${times.near(next, now)}. To ask sooner, press Play.`);
  return said('ok', 'Running', `Asks ${kin ? kin.name : 'your Kin'} at ${slot}, then every ${everyText(settings.intervalMin)}.`);
}

/** The state in a title and a sentence: { tone, title, sentence }. */
export function describe(view) {
  const { settings, savingSince, state, readFailed } = view;
  if (!settings) return readFailed ? said('idle', 'No answer', 'The panel does not know yet what was saved.') : said('idle', 'Loading', 'Reading what was saved in Kindroid.');
  if (savingSince) return said('wait', 'Saving', 'Keep Kindroid open until this is done.');
  if (settings.run !== RUN.RUNNING) return idleText(view);
  if (!state) return said('problem', 'The record is damaged', `The panel cannot tell when the last send was. The app starts a new record at its next start; one is planned every ${everyText(SLOT_MIN)}.`);
  if (isHeld(view)) return said('problem', LOCK_TITLE, lockText(view));
  if (askedOther(view)) {
    const { tone, title, sentence } = plannedText(view);
    return said(tone, title, `${sentence} ${otherText(view)}`);
  }
  return state.sending ? sendingText(view) : plannedText(view);
}

/** What was not saved, in the person's words. */
function changeName(patch) {
  const names = [];
  if (patch.run) names.push({ [RUN.RUNNING]: 'Play', [RUN.PAUSED]: 'Pause', [RUN.STOPPED]: 'Stop' }[patch.run]);
  if (patch.intervalMin) names.push(`Every ${everyText(patch.intervalMin)}`);
  return names.join(' and ');
}

/** What the panel does not know of the Kins, or null: as a notice. */
function kinsNotice(view) {
  if (view.areKinsMissing) return { text: 'Kindroid did not give the list of Kins. The panel asks again every minute.', retry: true };
  if (!isOutsideGroup(view)) return null;
  const text = 'This panel was opened from a group chat and only sees the Kins of that group that use this app. The chosen Kin is not one of them.';
  return { text, rest: goesOn(view) ? ' The sends go on as usual.' : '', retry: false, isInfo: true };
}

/**
 * What went wrong between the panel and Kindroid, or what the panel cannot see, or null: { text, retry }. `rest` comes and
 * goes with the state, and `isInfo` tells that nothing is wrong.
 */
export function noticeText(view) {
  const { failed, settingsDamaged, readFailed, readAt, now, times } = view;
  if (failed) {
    const what = changeName(failed.patch);
    const kin = what && failed.patch.kinId ? ' The chosen Kin was not saved either.' : '';
    return { text: `${what || 'The chosen Kin'} was not saved: Kindroid ${failed.refused ? 'refused it' : 'did not confirm it'}. The panel shows what was saved before.${kin}`, retry: true };
  }
  if (readFailed) {
    const known = readAt === null ? 'The buttons work once it is read.' : `This is what was known at ${times.when(readAt, now)}.`;
    return { text: `Kindroid did not give the panel the latest. ${known}`, retry: true };
  }
  if (settingsDamaged) return { text: 'The saved choices are damaged, so nothing is sent. Choose the Kin and the interval, then press Play to save them again.', retry: false };
  return kinsNotice(view);
}

const RESULT_TEXT = {
  [RESULT.OK]: 'Reply',
  [RESULT.DISCARDED]: 'Reply not kept',
  [RESULT.INTERRUPTED]: 'Not finished',
};

/** What stands before a send to another Kin than the one shown: its name. */
function whomText(kinId, view) {
  if (kinId === null || kinId === view.kinId) return '';
  const asked = kinOf(kinId, view);
  return `${asked ? asked.name : atStart(NAMELESS)} · `;
}

/** One line of the list of sends: [when, what happened]. */
export function logLine({ slot, at, ms, result, count, kinId }, view) {
  const { now, times } = view;
  if (result === RESULT.MISSED) return [times.when(slot, now), count > 1 ? `${count} sends missed` : 'Send missed'];
  const text = RESULT_TEXT[result] || (PROBLEM_TEXT[result] || PROBLEM_TEXT[PROBLEM.FAILED])[0];
  return [times.when(at, now), whomText(kinId, view) + (result === RESULT.OK && ms !== null ? `${text} in ${took(ms)}` : text)];
}

export function replyNote(reply, { kin, now, times }) {
  return `${kin ? `${kin.name}, ` : ''}${times.when(reply.at, now)}. The reply took ${took(reply.ms)}.`;
}

/** What the app uses. `intervalMin` is null until the settings were read. */
export function costsText(intervalMin) {
  const day = intervalMin
    ? ` Sending every ${everyText(intervalMin)} makes about ${(DAY_MIN / intervalMin) * SEND_QUESTIONS} questions a day, fewer when they sleep.` : '';
  return `Each send asks your Kin two questions at most: where they are, what they are doing and if they are asleep, then what they are wearing, when they will wake up or what they dreamed.${day}`
    + ` Kindroid starts this app every ${everyText(SLOT_MIN)}, even when it is paused or stopped. Each start, each question and this panel while it is open use a little of your credits.`;
}
