// Puts one view on the page. Everything goes in as text, never as HTML.
/* global document, Option */
import { RUN } from '../core/clock/config.js';
import { RESULT } from '../core/clock/records.js';
import { countdownText, describe, everyText, logLine, nextSend, noticeText, replyNote } from './texts.js';

const LINES = 6; // of the list of sends

/** @type {(id: string) => any} */
export const $ = (id) => document.getElementById(id);
// Only real changes are written: a screen reader reads a changed text aloud, and a rebuilt list closes under the finger.
export const setText = (id, text) => { if ($(id).textContent !== text) $(id).textContent = text; };
const setAttribute = (id, name, value) => { if ($(id).getAttribute(name) !== value) $(id).setAttribute(name, value); };
function setChildren(id, items, create) {
  const key = JSON.stringify(items);
  if ($(id).dataset.items === key) return;
  $(id).dataset.items = key;
  $(id).replaceChildren(...items.map(create));
}

export function drawClock({ now, times }) {
  const [hours, minutes, seconds] = times.seconds(now).split(':').map(Number);
  setText('date', times.date(now));
  setText('time', times.time(now));
  setText('seconds', times.seconds(now).slice(5));
  setText('zone', times.zone);
  $('hour-hand').style.setProperty('--angle', `${(hours % 12) * 30 + minutes / 2}deg`);
  $('minute-hand').style.setProperty('--angle', `${minutes * 6 + seconds / 10}deg`);
  $('second-hand').style.setProperty('--angle', `${seconds * 6}deg`);
}

function drawStatus(view) {
  const { tone, title, sentence } = describe(view);
  $('status').dataset.tone = tone;
  setText('title', title);
  setText('sentence', sentence);
  const notice = noticeText(view);
  $('notice').hidden = !notice;
  setText('notice-text', notice ? notice.text : '');
  $('retry').hidden = !(notice && notice.retry);
}

function drawButtons({ settings, kin }) {
  const run = settings && settings.run;
  const usable = { play: Boolean(settings && kin), pause: run === RUN.RUNNING, stop: Boolean(settings) };
  Object.entries({ play: RUN.RUNNING, pause: RUN.PAUSED, stop: RUN.STOPPED }).forEach(([id, value]) => {
    setAttribute(id, 'aria-pressed', String(run === value));
    setAttribute(id, 'aria-disabled', String(!usable[id] && run !== value));
  });
}

/** The words and the coloured part of the slider follow the thumb. */
export function drawInterval() {
  const slider = $('interval');
  const text = everyText(Number(slider.value));
  setText('interval-value', slider.disabled ? '' : text);
  setAttribute('interval', 'aria-valuetext', text);
  slider.style.setProperty('--fill', `${((slider.value - 15) / 45) * 100}%`);
}

function drawKin({ settings, kins, kinId, kin }) {
  const choose = Boolean(kins && settings) && (kins.length > 1 || (kins.length === 1 && !kin));
  $('kin').hidden = !choose;
  $('kin-name').hidden = choose;
  if (!choose) {
    setText('kin-name', kin ? kin.name : kins ? 'None. Attach one in the app\'s settings in Kindroid.' : '');
    return;
  }
  const none = { id: '', name: kinId ? 'Not attached. Choose another' : 'Choose a Kin' };
  setChildren('kin', kin ? kins : [none, ...kins], ({ id, name }) => new Option(name, id));
  $('kin').value = kin ? kinId : '';
}

function drawSends(view) {
  const { state, kinId, now, times } = view;
  const next = nextSend(view);
  const left = Date.parse(next) - now;
  setText('next', next ? times.when(next, now) : '\u2014');
  setText('countdown', next ? countdownText(left) : '');

  const log = state ? state.log : [];
  const last = log.find((entry) => entry.result !== RESULT.MISSED);
  const [when, what] = last ? logLine(last, view) : [state ? 'None yet' : '\u2014', ''];
  setText('last', when);
  setText('last-result', what);

  const reply = state && state.reply && state.reply.kinId === kinId ? state.reply : null;
  $('reply').hidden = !reply;
  setText('reply-text', reply ? reply.text : '');
  setText('reply-note', reply ? replyNote(reply, view) : '');

  $('history').hidden = !log.length;
  setChildren('log', log.slice(0, LINES).map((entry) => logLine(entry, view)), (parts) => {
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
}
