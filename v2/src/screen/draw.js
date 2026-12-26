// Puts one view on the page. Everything goes in as text, never as HTML.
/* global document, Option */
import { FIRST_INTERVAL, INTERVALS, RUN } from '../core/clock/config.js';
import { RESULT } from '../core/clock/records.js';
import { LOG_LINES, QUIET_MS } from './config.js';
import { costsText, describe, logLine, noticeText, replyNote } from './texts.js';
import { countdownText, everyText, tickText } from './times.js';
import { unreadReply } from './last-reply.js';
import { canPlaySooner, hasNoSign, isGone, isOutsideGroup, isUnknown, kindroidTime, nextSend } from './view.js';

// The dial: how far a hand goes in one of its steps. The minute and the second hand both have 60.
const DIAL_HOURS = 12;
const DIAL_MINUTES = 60;
const HOUR_DEG = 360 / DIAL_HOURS;
const MINUTE_DEG = 360 / DIAL_MINUTES;

// The slider runs from the first interval to the last. It has one step, so the intervals are evenly spaced.
const SHORTEST = INTERVALS[0];
const LONGEST = INTERVALS[INTERVALS.length - 1];
const STEP = INTERVALS[1] - INTERVALS[0];

/** @type {(id: string) => any} */
export const $ = (id) => document.getElementById(id);
// Only real changes are written: a screen reader reads a changed text aloud, and a rebuilt list closes under the finger.
export const setText = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
export const setAttribute = (id, name, value) => { if ($(id).getAttribute(name) !== value) $(id).setAttribute(name, value); };
function setChildren(id, items, create) {
  const key = JSON.stringify(items);
  if ($(id).dataset.items === key) return;
  $(id).dataset.items = key;
  $(id).replaceChildren(...items.map(create));
}

export function drawClock({ now, times }) {
  const clock = times.seconds(now);
  const [hours, minutes, seconds] = clock.split(':').map(Number);
  setText('date', times.date(now));
  setText('time', times.time(now));
  setText('seconds', clock.slice(times.time(now).length));
  setText('zone', times.zone);
  $('hour-hand').style.setProperty('--angle', `${(hours % DIAL_HOURS) * HOUR_DEG + (minutes * HOUR_DEG) / DIAL_MINUTES}deg`);
  $('minute-hand').style.setProperty('--angle', `${minutes * MINUTE_DEG + (seconds * MINUTE_DEG) / DIAL_MINUTES}deg`);
  $('second-hand').style.setProperty('--angle', `${seconds * MINUTE_DEG}deg`);
}

/** What stands above the buttons keeps its height while a choice is being saved, so they stay under the finger. */
function holdHeight(id, isSaving) {
  const { style } = $(id);
  if (!isSaving) style.minHeight = '';
  else if (!style.minHeight) style.minHeight = `${$(id).getBoundingClientRect().height}px`;
}

/**
 * Every tap changes the status twice: to Saving, and to what it is then. A screen reader is told of Saving only when it takes
 * long. Returns what to do when the texts are in.
 */
function holdStatus({ savingSince, now }) {
  const isSaving = Boolean(savingSince);
  for (const id of ['status', 'notice']) holdHeight(id, isSaving);
  if (isSaving && now - savingSince < QUIET_MS) setAttribute('status', 'aria-busy', 'true');
  return () => { if (!isSaving || now - savingSince >= QUIET_MS) setAttribute('status', 'aria-busy', 'false'); };
}

function drawStatus(view) {
  const { tone, title, sentence } = describe(view);
  const tell = holdStatus(view);
  $('status').dataset.tone = tone;
  setText('title', title);
  setText('sentence', sentence);
  tell();
  const notice = noticeText(view);
  $('notice').hidden = !notice;
  $('notice').dataset.tone = notice && notice.isInfo ? 'info' : 'problem';
  setText('notice-text', notice ? notice.text : '');
  setText('notice-rest', notice && notice.rest ? notice.rest : '');
  $('retry').hidden = !(notice && notice.retry);
  const { failed, kin } = view;
  $('keep-kin').hidden = !(failed && failed.patch.kinId && kin);
  setText('keep-kin', kin ? `Keep ${kin.name}` : '');
}

function drawButtons(view) {
  const { settings, kinId } = view;
  const run = settings && settings.run;
  const usable = { play: Boolean(settings && kinId) && !isGone(view), pause: run === RUN.RUNNING, stop: Boolean(settings) };
  Object.entries({ play: RUN.RUNNING, pause: RUN.PAUSED, stop: RUN.STOPPED }).forEach(([id, value]) => {
    const isPressed = run === value && !(id === 'play' && canPlaySooner(view));
    setAttribute(id, 'aria-pressed', String(isPressed));
    setAttribute(id, 'aria-disabled', String(!usable[id] && !isPressed));
  });
}

/** What never changes: what the slider offers. Until then clock.css keeps the slider's place free. */
export function drawFixed() {
  Object.assign($('interval'), { min: SHORTEST, max: LONGEST, step: STEP, value: FIRST_INTERVAL });
  setChildren('ticks', INTERVALS, (minutes) => {
    const tick = document.createElement('span');
    tick.textContent = tickText(minutes);
    return tick;
  });
}

/** The words and the coloured part of the slider follow the thumb. */
export function drawInterval() {
  const slider = $('interval');
  const text = everyText(Number(slider.value));
  setText('interval-value', slider.disabled ? '' : text);
  setAttribute('interval', 'aria-valuetext', text);
  slider.style.setProperty('--fill', String((slider.value - SHORTEST) / (LONGEST - SHORTEST)));
}

/** What the list says when the chosen Kin is not on it. */
function noneText(view) {
  if (!view.kinId) return 'Choose a Kin';
  return `${isOutsideGroup(view) ? 'Not in this group' : 'Not attached'}. Choose another`;
}

/** The same without any Kin to choose. */
function emptyText(view) {
  if (!view.kins) return '';
  if (view.isGroup) return view.kinId ? 'Not in this group' : 'None in this group';
  return 'None. Attach one in the app\'s settings in Kindroid.';
}

function drawKin(view) {
  const { settings, kins, kinId, kin } = view;
  const choose = Boolean(kins && settings) && (kins.length > 1 || (kins.length === 1 && !kin));
  $('kin').hidden = !choose;
  $('kin-name').hidden = choose;
  setAttribute('kin-row', 'data-long', String(choose && Boolean(kinId) && !kin)); // then the list says why
  if (!choose) {
    setText('kin-name', kin ? kin.name : emptyText(view));
    return;
  }
  const none = { id: '', name: noneText(view) };
  setChildren('kin', kin ? kins : [none, ...kins], ({ id, name }) => new Option(name, id));
  $('kin').value = kin ? kinId : '';
}

/** The next send, and whether it has a time to count down to. */
function nextText(view, next) {
  if (!next) return ['\u2014', false];
  if (isUnknown(view, next)) return ['not known', false];
  return hasNoSign(view, next) ? ['at the next start', false] : [view.times.when(next, view.now), true];
}

function drawSends(view) {
  const { state, now } = view;
  const next = nextSend(view);
  const left = Date.parse(next) - kindroidTime(now, view);
  const [text, isTimed] = nextText(view, next);
  setText('next', text);
  setText('countdown', isTimed ? countdownText(left) : '');

  const log = state ? state.log : [];
  const last = log.find((entry) => entry.result !== RESULT.MISSED);
  const [when, what] = last ? logLine(last, view) : [state ? 'None yet' : '\u2014', ''];
  setText('last', when);
  setText('last-result', what);

  const reply = unreadReply(view);
  $('reply').hidden = !reply;
  setText('reply-text', reply ? reply.text : '');
  setText('reply-note', reply ? replyNote(reply, view) : '');

  $('history').hidden = !log.length;
  setChildren('log', log.slice(0, LOG_LINES).map((entry) => logLine(entry, view)), (parts) => {
    const line = document.createElement('li');
    parts.forEach((part) => { line.appendChild(document.createElement('span')).textContent = part; });
    return line;
  });
}

/** `held`: the thumb of the slider is being moved, so it stays under the finger. */
export function draw(view, held) {
  drawClock(view);
  drawStatus(view);
  drawButtons(view);
  $('interval').disabled = !view.settings;
  if (!held && view.settings) $('interval').value = view.settings.intervalMin;
  drawInterval();
  drawKin(view);
  drawSends(view);
  setText('costs', costsText(view.settings && view.settings.intervalMin));
}
