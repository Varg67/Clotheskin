// The two tests a person can start, and their part of the page. Nothing of them is saved.
import { TEST_ACTION } from '../core/connection/config.js';
import { FILES } from '../core/saved.js';
import { KIN_TEST_MS, TEST_READS } from './config.js';
import { SILENT, kinTestText, panelTestText } from './connection-texts.js';
import { $, setAttribute, setText } from './draw.js';
import { took } from './times.js';
import { closedUntil, middle } from './view.js';

const PANEL = 'test-panel'; // the tests are named after their buttons
const KIN = 'test-kin';

/** What the action answered; `result` is null when it was refused or cannot be read. */
function readAnswerOf(summary) {
  try {
    const { result, ms, ready } = JSON.parse(summary);
    if (typeof result === 'string') return { result, ms: Number.isFinite(ms) ? ms : 0, ready: ready === true };
  } catch { /* not ours */ }
  return { result: null };
}

export class Tester {
  /** `now()` in ms; `changed()` is called when a test starts or ends, `tested()` with the result of a connection test. */
  constructor({ bridge, now, changed, tested }) {
    this.bridge = bridge;
    this.now = now;
    this.changed = changed;
    this.tested = tested;
    this.last = {}; // the newest run of each test: { test, kin, at, outcome, endedAt }
  }

  isRunning(test) { return Boolean(this.last[test]) && this.last[test].outcome === null; }

  /** The connection test needs no run of the app, so it may go beside a Kin test. The Kin test waits for its three reads. */
  isBusy(test) { return this.isRunning(test) || this.isRunning(PANEL); }

  begin(test, kin = null) {
    const run = { test, kin, at: this.now(), outcome: null, endedAt: null };
    this.last[test] = run;
    this.changed();
    return run;
  }

  /** An answer that comes after the test was given up still counts, unless a newer one has begun. */
  end(run, outcome) {
    if (this.last[run.test] !== run) return;
    Object.assign(run, { outcome, endedAt: this.now() });
    this.changed();
  }

  async testPanel() {
    if (this.isBusy(PANEL)) return;
    const run = this.begin(PANEL);
    const times = [];
    let result = { ok: false, ms: null };
    try {
      while (times.length < TEST_READS) {
        const began = this.now();
        await this.bridge.read(FILES.SETTINGS);
        times.push(Math.max(0, this.now() - began));
      }
      result = { ok: true, ms: middle(times) };
    } catch { /* it failed */ }
    this.tested(result);
    this.end(run, result);
  }

  testKin(kinId, kin) {
    if (this.isBusy(KIN)) return;
    const run = this.begin(KIN, kin);
    const giveUp = setTimeout(() => this.end(run, { result: SILENT }), KIN_TEST_MS);
    this.bridge.act(TEST_ACTION, { kinId }).then((summary) => {
      clearTimeout(giveUp);
      this.end(run, { ...readAnswerOf(summary), wayMs: this.now() - run.at });
    });
  }
}

/** Why the Kin test cannot start now, or null. */
function closedText(view) {
  if (!view.kinId) return 'Choose a Kin first.';
  const until = closedUntil(view);
  return until === null ? null : `Closed until ${view.times.time(until)}: the app starts around now, and a test could make Kindroid skip that start.`;
}

function drawTest(id, { tester, view, isClosed, describeOutcome }) {
  setAttribute(id, 'aria-disabled', String(tester.isBusy(id) || isClosed));
  const run = tester.last[id];
  const isRunning = tester.isRunning(id);
  setText(`${id}-seconds`, isRunning ? `${took(Math.max(0, view.now - run.at))} so far` : '');
  const name = run && run.kin ? run.kin.name : '';
  let [light, sentence] = ['', isRunning ? `Testing${name && ` ${name}`}.` : ''];
  if (run && !isRunning) {
    [light, sentence] = describeOutcome(run.outcome, view);
    sentence = `${view.times.time(run.endedAt)}${name && `, ${name}`}: ${sentence}`; // another Kin may be chosen by now
  }
  $(`${id}-result`).dataset.light = light;
  setText(`${id}-result`, sentence);
}

export function drawTests(view, tester) {
  drawTest(PANEL, { tester, view, isClosed: false, describeOutcome: panelTestText });
  const closed = closedText(view);
  drawTest(KIN, { tester, view, isClosed: closed !== null, describeOutcome: kinTestText });
  const isShown = closed !== null && !tester.isRunning(KIN);
  $('test-kin-closed').hidden = !isShown;
  setText('test-kin-closed', isShown ? closed : '');
}

export function listenToTests(tester, look) {
  const press = (id, begin) => $(id).addEventListener('click', () => { if ($(id).getAttribute('aria-disabled') === 'false') begin(); });
  press(PANEL, () => tester.testPanel());
  press(KIN, () => {
    const view = look(); // what is on the page may be a second old
    if (closedText(view) === null) tester.testKin(view.kinId, view.kin);
  });
}
