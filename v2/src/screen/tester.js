// The two tests a person can start, one at a time, and their part of the page. Nothing of them is saved.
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
  /** `now()` in ms; `changed()` is called when a test starts or ends. */
  constructor({ bridge, now, changed }) {
    this.bridge = bridge;
    this.now = now;
    this.changed = changed;
    this.running = null; // { test, at }
    this.last = {}; // the newest run of each test: { test, at, outcome, endedAt }
  }

  begin(test) {
    this.running = { test, at: this.now(), outcome: null, endedAt: null };
    this.last[test] = this.running;
    this.changed();
    return this.running;
  }

  /** An answer that comes after the test was given up still counts, unless a newer one has begun. */
  end(run, outcome) {
    if (this.last[run.test] !== run) return;
    Object.assign(run, { outcome, endedAt: this.now() });
    if (this.running === run) this.running = null;
    this.changed();
  }

  async testPanel() {
    if (this.running) return;
    const run = this.begin(PANEL);
    const times = [];
    try {
      while (times.length < TEST_READS) {
        const began = this.now();
        await this.bridge.read(FILES.SETTINGS);
        times.push(Math.max(0, this.now() - began));
      }
      this.end(run, { ok: true, ms: middle(times) });
    } catch {
      this.end(run, { ok: false, ms: null });
    }
  }

  testKin(kinId) {
    if (this.running) return;
    const run = this.begin(KIN);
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
  const { running, last } = tester;
  const isRunning = running !== null && running.test === id;
  setAttribute(id, 'aria-disabled', String(running !== null || isClosed));
  setText(`${id}-seconds`, isRunning ? `${took(Math.max(0, view.now - running.at))} so far` : '');
  const run = last[id];
  const [light, sentence] = run && run.outcome ? describeOutcome(run.outcome) : ['', isRunning ? 'Testing.' : ''];
  $(`${id}-result`).dataset.light = light;
  setText(`${id}-result`, run && run.outcome ? `${view.times.time(run.endedAt)}: ${sentence}` : sentence);
}

export function drawTests(view, tester) {
  drawTest(PANEL, { tester, view, isClosed: false, describeOutcome: panelTestText });
  const closed = closedText(view);
  drawTest(KIN, { tester, view, isClosed: closed !== null, describeOutcome: kinTestText });
  const isShown = closed !== null && !(tester.running && tester.running.test === KIN);
  $('test-kin-closed').hidden = !isShown;
  setText('test-kin-closed', isShown ? closed : '');
}

export function listenToTests(tester, look) {
  const press = (id, begin) => $(id).addEventListener('click', () => { if ($(id).getAttribute('aria-disabled') === 'false') begin(); });
  press(PANEL, () => tester.testPanel());
  press(KIN, () => {
    const view = look(); // what is on the page may be a second old
    if (closedText(view) === null) tester.testKin(view.kinId);
  });
}
