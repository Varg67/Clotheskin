// Joins the page, the store and Kindroid: taps, the slider and when to read again.
/* global document, window */
import { connect } from './bridge.js';
import { Store } from './store.js';
import { LATE_MS, nextSend, timesIn } from './texts.js';
import { $, draw, drawClock, drawInterval, setText } from './draw.js';

const READ_EVERY_MS = 60000;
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
  const { state, kins, failed, settingsDamaged, readFailed, readAt } = store;
  if (state && state.tz && state.tz !== times.asked) times = timesIn(state.tz);
  const settings = store.settings();
  const kinId = kinToAsk(store, settings);
  const kin = (kins || []).find(({ id }) => id === kinId) || null;
  return { settings, state, kins, kinId, kin, failed, settingsDamaged, readFailed, readAt, now: Date.now(), times };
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
    if ($(id).getAttribute('aria-disabled') === 'false' && $(id).getAttribute('aria-pressed') === 'false') store.change(patch());
  });
  press('play', () => ({ run: 'running', kinId: viewOf(store).kinId }));
  press('pause', () => ({ run: 'paused' }));
  press('stop', () => ({ run: 'stopped' }));
  $('kin').addEventListener('change', () => { if ($('kin').value) store.change({ kinId: $('kin').value }); });
  $('retry').addEventListener('click', () => {
    $('status').focus(); // the button goes away
    store.retry();
  });
}

function listenToSlider(store, hold) {
  const slider = $('interval');
  slider.addEventListener('pointerdown', () => hold(true));
  slider.addEventListener('input', () => { hold(true); drawInterval(); });
  slider.addEventListener('change', () => {
    hold(false);
    const intervalMin = Number(slider.value);
    if (intervalMin !== store.settings().intervalMin) store.change({ intervalMin });
  });
  // Let go where it was: no change event comes. When one does come, it is before this timer.
  ['pointerup', 'touchend', 'touchcancel', 'blur'].forEach((name) => slider.addEventListener(name, () => setTimeout(hold, 0, false)));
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
