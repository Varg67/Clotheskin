// The two test buttons of the panel, pressed at random near a quarter hour while answers are quick, slow, refused, no JSON,
// late or never come, the Kin is changed, and the clock of the phone is off. A test must never change a file, never be in the
// way of a start of the app, and always name the Kin that it asked.
import { FILES } from '../../src/core/saved.js';
import { ENGINES, savedIn } from './browser.mjs';
import { openDay } from './day.mjs';
import { MINUTE, Model, QUARTER, quarterOf } from './model.mjs';
import { inParallel } from './parallel.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { KINS, loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 32, engine: ENGINES });
const app = await loadApp(part.app);

// From docs/modules/connection.md
const CLOSED = { before: 2 * MINUTE, after: 3 * MINUTE }; // around a quarter hour, until the start was seen
const TEST_MAX = MINUTE;
const GIVES_UP = 3.5 * MINUTE;
const READS = 3; // of the connection test

const SECOND = 1000;
const NEAR = 3 * SECOND; // this close to a limit either is right: the panel looks once a second
const SILENCE = 8 * SECOND; // a read without an answer
// The clock here goes on by whole seconds and does not wait for the messages between them, so each read that takes time can
// end this much later than its own time. By a real clock three reads of 3 s take 9 s.
const READ_LAG = 2 * SECOND;
const LENGTH = 14 * MINUTE;
const TOGETHER = 10; // worlds at once: they mostly wait
const FROM = Date.parse('2026-08-05T09:10:30Z');

const summary = (ms, ready = true) => JSON.stringify({ result: 'ok', ms, ready });
const ANSWERS = {
  quick: { ms: 6000, summary: summary(4000), light: ['green'] },
  slow: { ms: 50000, summary: summary(45000), light: ['yellow'] },
  otherwise: { ms: 7000, summary: summary(4000, false), light: ['yellow'] },
  refused: { ms: 300, fails: true, light: ['red', 'yellow'] },
  garbage: { ms: 9000, summary: '<html>', light: ['red', 'yellow'] },
  late: { ms: 4 * MINUTE, summary: summary(3000), light: ['red', 'green'] }, // given up, and then either is right
  never: { silent: true, ms: Infinity, light: ['red'] },
};
const READINGS = [{}, {}, {}, { ms: 3000 }, { ms: 500, fails: true }, { silent: true }];

const total = { 'Kin tests': 0, 'connection tests': 0, results: 0, 'presses while closed': 0, 'presses while busy': 0 };
const more = { 'starts skipped by a phone that is 20 minutes off': 0 };

/** One panel around a quarter hour. */
class Round {
  constructor(seed) {
    this.seed = seed;
    this.random = chance(seed);
    this.ahead = this.random.pick([0, 0, MINUTE, -MINUTE, 20 * MINUTE, -20 * MINUTE]);
    this.kin = KINS[0];
    this.asked = []; // the Kin tests that went out: { at, kin, answer }
    this.starts = [];
    this.looks = 0; // at what was heard
    this.panelEnds = 0; // when the connection test is over
    this.panelLag = 0; // and how much later it can be here
    this.reading = {};
  }

  wrong(what) { part.note(this.seed, `${iso(this.day?.t ?? FROM)}, phone ${this.ahead / MINUTE} min ahead: ${what}`); }

  async open() {
    const choices = new Model();
    choices.play(FROM - MINUTE);
    const t = FROM + this.random.below(2 * MINUTE);
    this.day = await openDay(app, part.app, {
      t, choices: choices.files(), ahead: this.ahead, engine: part.engine, onError: (message) => this.wrong(`an error in the page: ${message}`),
    });
    this.day.delay = (quarter) => {
      const delay = this.random.below(2 * MINUTE);
      this.starts.push(quarter + delay);
      return delay;
    };
    await this.day.wait(3 * SECOND);
    this.choices = await this.day.panel.choices();
    await this.day.panel.heard();
  }

  get last() { return this.asked.at(-1); }

  /** Whether a Kin test is still waited for, `margin` ms before or after now. */
  isAsking(margin = 0) { return Boolean(this.last) && this.day.t + margin < this.last.at + Math.min(this.last.answer.ms, GIVES_UP); }

  isReading(margin = 0) { return this.day.t + margin < this.panelEnds + (margin < 0 ? this.panelLag : 0); }

  /** Whether the button of the Kin test must be closed, by the clock of the phone. */
  async isClosed(margin = 0) {
    const phone = this.day.t + this.ahead + margin;
    const quarter = quarterOf(phone + CLOSED.before);
    if (phone >= quarter + CLOSED.after) return false;
    const state = await this.day.panel.file(FILES.STATE);
    return !(state && Date.parse(JSON.parse(state).lastStartAt) >= quarter);
  }

  /** Whether a press must begin a test, must not, or, close to a limit, may do either (null). */
  async kinTestRight() {
    const isShut = async (margin) => this.isAsking(margin) || this.isReading(margin) || this.isClosed(margin);
    const [before, now, after] = [await isShut(-NEAR), await isShut(0), await isShut(NEAR)];
    if (before && now && after) return false;
    // The panel sees a start at its next reading, and a phone that is off may close the button for longer.
    const hasSeen = this.starts.every((start) => this.day.t < start || this.day.t > start + CLOSED.after);
    return !before && !now && !after && this.ahead === 0 && hasSeen ? true : null;
  }

  /** The Kin tests that went out since the last look. Nothing else may be written meanwhile. */
  async heardTests() {
    await this.day.panel.frame.evaluate((id) => new Promise((resolve) => { // messages keep their order: this one comes last
      const { window } = globalThis;
      window.addEventListener('message', ({ data }) => { if (data.id === id) resolve(null); });
      window.parent.postMessage({ kin: 'kins', id }, '*');
    }), `heard-${this.looks += 1}`);
    const heard = await this.day.panel.heard();
    for (const { kin, path } of heard) if (kin === 'files.write') this.wrong(`it wrote ${path}`);
    return heard.filter(({ kin }) => kin === 'action');
  }

  async pressKin() {
    const answer = ANSWERS[this.random.pick(Object.keys(ANSWERS))];
    const { ms, fails, silent, summary: said } = answer;
    await this.day.panel.setTrouble({ 'files.read': this.reading, action: { ms: silent ? 0 : ms, fails, silent, summary: said } });
    const isRight = await this.kinTestRight();
    if (await this.isClosed()) total['presses while closed'] += 1;
    if (this.isAsking() || this.isReading()) total['presses while busy'] += 1;
    await this.day.panel.tap('test-kin');
    const began = await this.heardTests();
    if (began.length > 1) this.wrong(`${began.length} tests of one press`);
    if (isRight !== null && Boolean(began.length) !== isRight) this.wrong(`a press ${isRight ? 'begins no' : 'begins a'} test`);
    for (const { input } of began) {
      if (input.kinId !== this.kin.id) this.wrong(`it asks ${input.kinId}, chosen is ${this.kin.id}`);
      this.asked.push({ at: this.day.t, kin: this.kin, answer });
      total['Kin tests'] += 1;
    }
  }

  async pressPanel() {
    // Close to its end only the page knows whether the last connection test is over, and so whether this press begins one.
    const isFree = await this.day.panel.frame.getAttribute('#test-panel', 'aria-disabled') === 'false';
    const isNearEnd = this.isReading(-NEAR) !== this.isReading(NEAR);
    if (!isNearEnd && isFree === this.isReading()) this.wrong(`the connection test is ${isFree ? '' : 'not '}free`);
    if (isFree) this.reading = this.random.pick(READINGS);
    await this.day.panel.setTrouble({ 'files.read': this.reading });
    await this.day.panel.tap('test-panel');
    if (!isFree) return;
    const { ms = 0, fails, silent } = this.reading;
    this.panelEnds = this.day.t + (silent ? SILENCE : fails ? ms : READS * ms);
    this.panelLag = ms ? READS * READ_LAG : 0;
    total['connection tests'] += 1;
  }

  async chooseKin() {
    await this.day.panel.setTrouble({});
    this.reading = {};
    this.kin = KINS.find((kin) => kin !== this.kin);
    await this.day.panel.frame.selectOption('#kin', this.kin.id);
    await this.day.wait(3 * SECOND); // it saves
    this.panelEnds = Math.min(this.panelEnds, this.day.t); // without the trouble, a connection test that was out is over too
    this.choices = await this.day.panel.choices();
    if (savedIn(this.choices).kinId !== this.kin.id) this.wrong('the other Kin was not saved');
    await this.day.panel.heard();
  }

  async checkFiles() {
    const { panel, world } = this.day;
    if (JSON.stringify(await panel.choices()) !== JSON.stringify(this.choices)) this.wrong('the choices changed');
    const [shown, saved] = [await panel.file(FILES.STATE), world.files.get(FILES.STATE)];
    if (shown !== saved && !this.day.isWaiting()) this.wrong('state.json changed');
  }

  /** What the panel shows of the last Kin test. */
  async checkResult() {
    const { kin, answer } = this.last;
    const text = await this.day.panel.frame.textContent('#test-kin-result');
    const { 'test-kin-result': light } = await this.day.texts();
    if (!text.includes(kin.name)) this.wrong(`the result does not name ${kin.name}: ${text}`);
    if (this.isAsking(NEAR) !== this.isAsking(-NEAR)) return;
    if (this.isAsking() !== (light === '')) this.wrong(`the test is ${this.isAsking() ? '' : 'not '}under way, and it shows ${light}: ${text}`);
    if (light !== '' && !answer.light.includes(light)) this.wrong(`${JSON.stringify(answer)} shows ${light}: ${text}`);
    total.results += light !== '';
  }

  /** No start of the app may come while a test runs: Kindroid would skip it. */
  checkStarts() {
    const isInTheWay = ({ at, answer }, start) => at <= start && start < at + Math.min(answer.ms, TEST_MAX);
    const skipped = this.starts.filter((start) => this.asked.some((test) => isInTheWay(test, start)));
    if (Math.abs(this.ahead) > QUARTER) more['starts skipped by a phone that is 20 minutes off'] += skipped.length;
    else for (const start of skipped) this.wrong(`a test was in the way of the start at ${iso(start)}`);
  }

  async live() {
    await this.open();
    const end = this.day.t + LENGTH;
    while (this.day.t < end) {
      const what = this.random.next();
      if (what < 0.55) await this.pressKin();
      else if (what < 0.8) await this.pressPanel();
      else if (what < 0.85) await this.chooseKin();
      await this.day.wait(this.random.pick([0, 0, 1, 5, 20, 60]) * SECOND);
      if ((await this.heardTests()).length) this.wrong('a test began without a press');
      await this.checkFiles();
      if (this.last) await this.checkResult();
    }
    this.checkStarts();
    await this.day.panel.close();
  }
}

await inParallel(Array.from({ length: part.worlds }, (_, i) => part.seed + i), (seed) => new Round(seed).live(), TOGETHER);
part.finish({ worlds: part.worlds, ...total }, more);
