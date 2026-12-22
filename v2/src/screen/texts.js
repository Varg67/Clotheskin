// Every sentence of the panel: what happens next and when. No page elements here.
import { RUN, SLOT_MS } from '../core/clock/config.js';
import { PROBLEM } from '../core/clock/failures.js';
import { RESULT, closeCutOff } from '../core/clock/records.js';
import { nextSlot, slotOf } from '../core/clock/schedule.js';
import { HOUR_MS, MINUTE_MS, SECOND_MS } from '../core/time.js';
import { CUT_OFF_MS, LATE_MS } from './config.js';

const HOUR_MIN = HOUR_MS / MINUTE_MS;
const MINUTE_S = MINUTE_MS / SECOND_MS;

const PROBLEM_TEXT = {
  [PROBLEM.CONNECTION]: ['Lost connection', 'The question did not get through.'],
  [PROBLEM.UPDATING]: ['Kindroid is updating', 'It could not take the question.'],
  [PROBLEM.BUSY]: ['Kindroid is busy', 'It asked to wait.'],
  [PROBLEM.SLOW]: ['Slow reply', 'The reply did not come in time.'],
  [PROBLEM.DENIED]: ['No access', 'Kindroid did not let the app ask. Check what the app is allowed to do in its settings.'],
  [PROBLEM.NO_KIN]: ['Kin not attached', 'The app cannot ask a Kin it is not attached to. Attach the Kin in the app\'s settings.'],
  [PROBLEM.EMPTY]: ['Empty reply', 'The Kin answered without any text.'],
  [PROBLEM.FAILED]: ['The send failed', 'Something went wrong while asking.'],
};

export const everyText = (minutes) => (minutes === HOUR_MIN ? '1 hour' : `${minutes} minutes`);
/** The same under the slider, where there is little room. */
export const tickText = (minutes) => (minutes === HOUR_MIN ? '1 h' : String(minutes));

/** Dates and times in the zone the app runs in; an unknown zone falls back to the one of this device. */
export function timesIn(zone) {
  const format = (options) => {
    try { return new Intl.DateTimeFormat('en-GB', { timeZone: zone || undefined, ...options }); } catch {
      return new Intl.DateTimeFormat('en-GB', options);
    }
  };
  const full = format({ weekday: 'long', day: 'numeric', month: 'long' });
  const day = format({ day: 'numeric', month: 'short' });
  const clock = format({ hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const seconds = (at) => clock.format(new Date(at));
  const time = (at) => seconds(at).slice(0, 'HH:MM'.length);
  return {
    asked: zone,
    zone: clock.resolvedOptions().timeZone,
    date: (at) => full.format(new Date(at)),
    seconds,
    time,
    /** 10:15 today, "21 Dec, 10:15" on another day. */
    when: (at, now) => (day.format(new Date(at)) === day.format(new Date(now)) ? time(at) : `${day.format(new Date(at))}, ${time(at)}`),
  };
}

export function countdownText(ms) {
  if (ms <= 0) return 'due now';
  const seconds = Math.ceil(ms / SECOND_MS);
  if (seconds < MINUTE_S) return `in ${seconds} s`;
  const minutes = Math.floor(seconds / MINUTE_S);
  return `in ${minutes} min ${String(seconds % MINUTE_S).padStart(2, '0')} s`;
}

/** The run's record as it stands now: a send that is out for too long was cut off, even before the next run notes it. */
export function stateNow(state, { readAt, now }) {
  if (!state || !state.sending) return state;
  const end = Date.parse(state.sending.at) + CUT_OFF_MS;
  return Math.min(readAt, now) < end ? state : closeCutOff(state); // only a record read after that time can tell
}

/** The next send as ISO time, or null. A record that cannot be read says nothing about it. */
export function nextSend({ settings, state, now }) {
  if (!settings || !state) return null;
  const known = state.sending ? { ...state, retrySlot: null } : state; // that try is the one that is out now
  const next = nextSlot(settings, known, new Date(now));
  const soon = new Date(now + SLOT_MS);
  // Without a saved time to believe, the rule gives the quarter hour of `now`, whatever it is: the send goes at the next start.
  const isAnyStart = next !== null && next === slotOf(now) && next !== nextSlot(settings, known, soon);
  return isAnyStart ? slotOf(soon) : next;
}

/** What stands between the question and the Kin now. The list of attached Kins is newer than what the run noted. */
function problemNow({ settings, state, kins, kin }) {
  if (kins && !kin) return PROBLEM.NO_KIN;
  // A problem from before the last Play or the choice of this Kin is over: nothing is being tried again.
  const over = state.lastSlot === null || (settings.since !== null && state.lastSlot < settings.since);
  if (over || (state.problem === PROBLEM.NO_KIN && kin)) return null;
  return state.problem;
}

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
  const asking = state && state.sending && now - Date.parse(state.sending.at) < CUT_OFF_MS;
  const left = asking ? ` The question sent at ${times.time(state.sending.at)} is still out, and its reply will not be kept.` : '';
  const title = settings.run === RUN.PAUSED ? 'Paused' : 'Stopped';
  let start = playText(view);
  if (!kins) start = 'Looking up which Kins are attached.';
  else if (!kin) start = kins.length ? 'Choose a Kin below, then press Play.' : 'Attach a Kin to this app first, then press Play.';
  return said('idle', title, `Nothing is sent. ${start}${left}`);
}

function sendingText({ state, now, times }) {
  const at = times.time(state.sending.at);
  return now < Date.parse(state.sending.at) + CUT_OFF_MS
    ? said('wait', 'Waiting for the reply', `The question went out at ${at}. The app waits up to 2 minutes.`)
    : said('wait', 'Checking', `Looking up how the ${at} send ended.`);
}

function problemText(problem, { state, times }) {
  const last = state.log[0];
  return problem === PROBLEM.FAILED && last && last.result === RESULT.INTERRUPTED
    ? ['Send not finished', `The ${times.time(last.at)} send was not finished.`]
    : PROBLEM_TEXT[problem];
}

function plannedText(view) {
  const { settings, kin, readAt, now, times } = view;
  const next = nextSend(view);
  const due = Date.parse(next);
  const slot = times.when(next, now);
  if (now > due + LATE_MS) {
    // Only a record read after that moment can tell that nothing started.
    return readAt < due + LATE_MS
      ? said('wait', 'Checking', `Looking up whether the ${slot} send went out.`)
      : said('problem', 'No sign of a start', `No sign of the ${slot} start. The question goes out at the next start; one is planned every 15 minutes.`);
  }
  const problem = problemNow(view);
  if (problem) {
    const [title, sentence] = problemText(problem, view);
    return said('problem', title, `${sentence} ${now < due ? `Tries again at ${slot}.` : `Trying again now, planned for ${slot}.`}`);
  }
  if (now >= due) return said('wait', 'Starting', `The ${slot} send is about to go out. Kindroid may take up to 2 minutes to start it.`);
  return said('ok', 'Running', `Asks ${kin ? kin.name : 'your Kin'} at ${slot}, then every ${everyText(settings.intervalMin)}.`);
}

/** The state in a title and a sentence: { tone, title, sentence }. */
export function describe(view) {
  const { settings, state, readFailed } = view;
  if (!settings) return readFailed ? said('idle', 'No answer', 'The panel does not know yet what was saved.') : said('idle', 'Loading', 'Reading what was saved in Kindroid.');
  if (settings.run !== RUN.RUNNING) return idleText(view);
  if (!state) return said('problem', 'The record is damaged', 'The panel cannot tell when the last send was. The app starts a new record at its next start; one is planned every 15 minutes.');
  return state.sending ? sendingText(view) : plannedText(view);
}

/** What was not saved, in the person's words. */
function changeName(patch) {
  const names = [];
  if (patch.run) names.push({ [RUN.RUNNING]: 'Play', [RUN.PAUSED]: 'Pause', [RUN.STOPPED]: 'Stop' }[patch.run]);
  if (patch.intervalMin) names.push(`Every ${everyText(patch.intervalMin)}`);
  if (patch.kinId && !names.length) names.push('The chosen Kin');
  return names.join(' and ');
}

/** What went wrong between the panel and Kindroid, or null: { text, retry }. */
export function noticeText({ failed, settingsDamaged, readFailed, readAt, now, times }) {
  if (failed) {
    const what = changeName(failed.patch);
    return { text: `${what} was not saved: Kindroid ${failed.refused ? 'refused it' : 'did not confirm it'}. The panel shows what was saved before.`, retry: true };
  }
  if (readFailed) {
    const known = readAt === null ? 'The buttons work once it is read.' : `This is what was known at ${times.when(readAt, now)}.`;
    return { text: `Kindroid did not give the panel the latest. ${known}`, retry: true };
  }
  if (settingsDamaged) return { text: 'The saved choices are damaged, so nothing is sent. Choose the interval and press Play to save them again.', retry: false };
  return null;
}

const took = (ms) => `${Math.max(1, Math.round(ms / SECOND_MS))} s`;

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
