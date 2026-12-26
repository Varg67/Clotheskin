// Joins the page, the store and Kindroid: taps, the slider and when to read again.
/* global document, window */
import { INTERVALS, RUN } from '../core/clock/config.js';
import { readOutfits } from '../core/outfit/outfit.js';
import { readPlaces } from '../core/place/place.js';
import { FILES } from '../core/saved.js';
import { readSleeps } from '../core/sleep/sleep.js';
import { SECOND_MS } from '../core/time.js';
import { connect } from './bridge.js';
import { AFTER_SEND_MS, MOVED_PX, READ_EVERY_MS, SLIDER_KEYS } from './config.js';
import { Store } from './store.js';
import { $, draw, drawClock, drawFixed, drawInterval, setText } from './draw.js';
import { drawLight } from './light.js';
import { drawOutfit, drawPlace } from './cards.js';
import { drawSleep } from './sleep-card.js';
import { KinFile } from './kin-file.js';
import { Tester, drawTests, listenToTests } from './tester.js';
import { timesIn } from './times.js';
import { kindroidTime, nextSend, stateNow } from './view.js';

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
  const { settings, kins, failed, settingsDamaged, readFailed, readAt, ping, ahead } = store;
  const state = stateNow(store.state, { readAt, now, ahead });
  if (state && state.tz && state.tz !== times.asked) times = timesIn(state.tz);
  const kinId = kinToAsk(store, settings);
  const kin = (kins || []).find(({ id }) => id === kinId) || null;
  const { isGroup, areKinsMissing, savingSince } = store;
  return {
    settings, savingSince, isRunSaved: !store.run.pending, state, kins, isGroup, areKinsMissing, kinId, kin,
    failed, settingsDamaged, readFailed, readAt, ping, ahead, now, times,
  };
}

/** Every minute and at set times after a planned send. A clock that went back counts as due. */
function readingDue({ triedAt }, view) {
  const passed = view.now - triedAt;
  if (passed < 0 || passed >= READ_EVERY_MS) return true;
  const next = nextSend(view);
  const [last, now] = [triedAt, view.now].map((moment) => kindroidTime(moment, view));
  return next !== null && AFTER_SEND_MS.map((ms) => Date.parse(next) + ms).some((at) => last < at && at <= now);
}

function listenToButtons(store) {
  const press = (id, run) => $(id).addEventListener('click', () => {
    // After a change that was not confirmed, the button that looks pressed may still be needed.
    const useful = $(id).getAttribute('aria-pressed') === 'false' || store.run.failed;
    if ($(id).getAttribute('aria-disabled') === 'false' && useful) store.change({ run }, viewOf(store).kinId);
  });
  press('play', RUN.RUNNING);
  press('pause', RUN.PAUSED);
  press('stop', RUN.STOPPED);
  $('kin').addEventListener('change', () => { if ($('kin').value) store.change({ kinId: $('kin').value }); });
  const answerNotice = (id, answer) => $(id).addEventListener('click', () => {
    $('status').focus(); // the button goes away
    answer(viewOf(store).kinId);
  });
  answerNotice('retry', (kinId) => store.retry(kinId));
  answerNotice('keep-kin', (kinId) => store.change({ kinId })); // the list shows this Kin already, so it cannot be chosen there
}

/** The interval under a finger. The centre of the thumb runs from half its width to half its width before the end. */
function intervalAt(x) {
  const { left, width } = $('interval').getBoundingClientRect();
  const thumb = parseFloat(window.getComputedStyle($('interval')).getPropertyValue('--thumb'));
  const share = Math.min(1, Math.max(0, (x - left - thumb / 2) / (width - thumb)));
  return INTERVALS[Math.round(share * (INTERVALS.length - 1))];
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
    if (intervalMin !== store.settings.intervalMin || store.interval.failed) store.change({ intervalMin });
  };
  const giveUp = () => {
    hold(false);
    showInterval(store.settings.intervalMin);
  };
  listenToFinger({ hold, choose, giveUp });
  // The keyboard and a screen reader use the slider itself. After a save that failed, a key that cannot move it any further
  // gives no `change`, but it chooses what the slider shows, like a tap there.
  let still = null; // that key, from when it goes down until the slider moves
  slider.addEventListener('keydown', ({ key }) => { still = store.interval.failed && SLIDER_KEYS.includes(key) ? key : null; });
  slider.addEventListener('input', () => { still = null; hold(true); drawInterval(); });
  slider.addEventListener('change', choose);
  slider.addEventListener('keyup', ({ key }) => {
    if (key === still) choose();
    still = null;
  });
}

export function start() {
  let held = false;
  let store = null;
  drawFixed();
  const bridge = connect(window, (list) => store.setKins(list));
  if (!bridge) {
    drawClock({ now: Date.now(), times });
    setText('title', 'Open it in Kindroid');
    setText('sentence', 'This panel works only inside Kindroid. Open it from Apps.');
    return;
  }
  let tester = null;
  const redraw = () => {
    const view = viewOf(store);
    draw(view, held);
    drawLight(view);
    drawPlace(view, places);
    drawOutfit(view, outfits, drawSleep(view, sleeps));
    drawTests(view, tester);
  };
  const fileOf = (path, key, read) => new KinFile({ path, key, read, bridge, now: Date.now, changed: redraw });
  const places = fileOf(FILES.PLACE, 'places', readPlaces);
  const sleeps = fileOf(FILES.SLEEP, 'sleeps', readSleeps);
  const outfits = fileOf(FILES.OUTFIT, 'outfits', readOutfits);
  const tried = () => [places, sleeps, outfits].forEach((file) => file.follow(store.state && store.state.lastStartAt));
  store = new Store({ bridge, now: Date.now, changed: redraw, tried });
  tester = new Tester({ bridge, now: Date.now, changed: redraw, tested: (result) => store.takeTest(result), look: () => viewOf(store) });
  listenToButtons(store);
  listenToTests(tester, () => viewOf(store));
  listenToSlider(store, (on) => { held = on; });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) store.reread(); });
  setInterval(() => {
    if (document.hidden) return;
    redraw();
    if (readingDue(store, viewOf(store))) store.refresh();
  }, SECOND_MS);
  redraw();
  store.refresh();
}
