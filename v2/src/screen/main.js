// Joins the page, the store and Kindroid: taps, the slider and when to read again.
/* global document, window */
import { RUN } from '../core/clock/config.js';
import { connect } from './bridge.js';
import { Store } from './store.js';
import { LATE_MS, nextSend, stateNow, timesIn } from './texts.js';
import { $, draw, drawClock, drawInterval, setText } from './draw.js';

const READ_EVERY_MS = 60000;
const MOVED_PX = 8; // a finger that moved less than this is a tap
const AFTER_SEND_MS = [30000, 2 * 60000, LATE_MS]; // extra readings after a planned send

/** The Kin a send would ask: the chosen one or, before any choice, the one of this chat or the only one. */
function kinToAsk({ kins, current }, settings) {
  if (settings && settings.kinId) return settings.kinId;
  if (!kins) return null;
  if (kins.some((kin) => kin.id === current)) return current;
  return kins.length === 1 ? kins[0].id : null;
}

let times = timesIn(null);
function viewOf(store) {
  const now = Date.now();
  const state = stateNow(store.state, { readAt: store.readAt, now });
  const { kins, failed, settingsDamaged, readFailed, readAt } = store;
  if (state && state.tz && state.tz !== times.asked) times = timesIn(state.tz);
  const settings = store.settings();
  const kinId = kinToAsk(store, settings);
  const kin = (kins || []).find(({ id }) => id === kinId) || null;
  return { settings, state, kins, kinId, kin, failed, settingsDamaged, readFailed, readAt, now, times };
}

/** Every minute and at set times after a planned send. A clock that went back counts as due. */
function readingDue({ triedAt }, view) {
  const passed = view.now - triedAt;
  if (passed < 0 || passed >= READ_EVERY_MS) return true;
  const next = nextSend(view);
  return next !== null && AFTER_SEND_MS.map((ms) => Date.parse(next) + ms).some((at) => triedAt < at && at <= view.now);
}

function listenToButtons(store) {
  const press = (id, patch) => $(id).addEventListener('click', () => {
    // After a change that was not confirmed, the button that looks pressed may still be needed.
    const useful = $(id).getAttribute('aria-pressed') === 'false' || store.failed;
    if ($(id).getAttribute('aria-disabled') === 'false' && useful) store.change(patch());
  });
  press('play', () => (store.settings().kinId ? { run: RUN.RUNNING } : { run: RUN.RUNNING, kinId: viewOf(store).kinId }));
  press('pause', () => ({ run: RUN.PAUSED }));
  press('stop', () => ({ run: RUN.STOPPED }));
  $('kin').addEventListener('change', () => { if ($('kin').value) store.change({ kinId: $('kin').value }); });
  $('retry').addEventListener('click', () => {
    $('status').focus(); // the button goes away
    store.retry();
  });
}

/** The interval under a finger. The centre of the thumb runs from 18px to 18px before the end. */
function intervalAt(x) {
  const { left, width } = $('interval').getBoundingClientRect();
  const share = Math.min(1, Math.max(0, (x - left - 18) / (width - 36)));
  return 15 + 15 * Math.round(share * 3);
}

const showInterval = (value) => { $('interval').value = value; drawInterval(); };

/**
 * The browser's own slider takes a finger that only scrolls past for a choice, so its box listens instead: a tap or a
 * sideways drag chooses, a finger that goes up or down scrolls the page.
 */
function listenToFinger({ hold, choose, giveUp }) {
  const box = $('track');
  let finger = null; // { id, x, y, dragging }
  const listen = (name, react) => box.addEventListener(name, (event) => { if (finger && event.pointerId === finger.id) react(event); });
  box.addEventListener('pointerdown', ({ button, pointerId, clientX, clientY }) => {
    if ($('interval').disabled || finger || button !== 0) return;
    finger = { id: pointerId, x: clientX, y: clientY, dragging: false };
    hold(true);
    box.setPointerCapture(pointerId);
  });
  listen('pointermove', ({ clientX, clientY }) => {
    const across = Math.abs(clientX - finger.x);
    const along = Math.abs(clientY - finger.y);
    if (!finger.dragging && Math.max(across, along) < MOVED_PX) return;
    if (finger.dragging || across > along) {
      finger.dragging = true;
      showInterval(intervalAt(clientX));
    } else {
      finger = null;
      giveUp();
    }
  });
  listen('pointerup', ({ clientX }) => {
    finger = null;
    $('interval').focus({ preventScroll: true });
    showInterval(intervalAt(clientX));
    choose();
  });
  listen('pointercancel', () => {
    finger = null;
    giveUp();
  });
  // For a browser that does not know touch-action: a sideways drag must not scroll.
  box.addEventListener('touchmove', (event) => { if (finger && finger.dragging && event.cancelable) event.preventDefault(); }, { passive: false });
}

function listenToSlider(store, hold) {
  const slider = $('interval');
  const choose = () => {
    hold(false);
    const intervalMin = Number(slider.value);
    if (intervalMin !== store.settings().intervalMin || store.failed) store.change({ intervalMin });
  };
  const giveUp = () => {
    hold(false);
    showInterval(store.settings().intervalMin);
  };
  listenToFinger({ hold, choose, giveUp });
  // The keyboard and a screen reader use the slider itself.
  slider.addEventListener('input', () => { hold(true); drawInterval(); });
  slider.addEventListener('change', choose);
}

export function start() {
  let held = false;
  let store = null;
  const bridge = connect(window, (kins, current) => store.setKins(kins, current));
  if (!bridge) {
    drawClock({ now: Date.now(), times });
    setText('title', 'Open it in Kindroid');
    setText('sentence', 'This panel works only inside Kindroid. Open it from Apps.');
    return;
  }
  const redraw = () => draw(viewOf(store), held);
  store = new Store({ bridge, now: Date.now, changed: redraw });
  listenToButtons(store);
  listenToSlider(store, (on) => { held = on; });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) store.refresh(); });
  setInterval(() => {
    if (document.hidden) return;
    redraw();
    if (readingDue(store, viewOf(store))) store.refresh();
  }, 1000);
  redraw();
  store.refresh();
}
