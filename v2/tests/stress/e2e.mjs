// Everything real together, except Kindroid itself: the panel in a browser, `node main.js` and the official `kin`, all on one
// platform over HTTP. Hours of starts pass with outages, buttons and tests with the Kin. After every start the panel, the
// files and the questions that the platform received must tell the same, and what the rules in model.mjs say.
//
// The clock of the panel stands still while the app runs. The clock of the app is moved to the same day (preload.mjs), but
// runs at its real pace: only the time between two starts is left out.
import { FILES } from '../../src/core/saved.js';
import { officialKin, openHome } from './app-process.mjs';
import { openNetPanel, readChoice, readTexts } from './browser.mjs';
import { clockOf } from './day.mjs';
import { TITLES, rightLight } from './light-model.mjs';
import { EVERY, MINUTE, Model, QUARTER } from './model.mjs';
import { inParallel } from './parallel.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { FAULTS, openPlatform } from './platform.mjs';
import { KINS, PRIVATE, loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 4, hours: 12 }, { shown: 12 });
const app = await loadApp(part.app);

const FIRST = Date.parse('2026-09-01T00:02:00Z');
const FASTEST_START = 5000; // after the quarter hour
const SLOWEST_START = 110000;
const LEFT_ALONE = 6 * MINUTE; // after a quarter hour: then the person may do something, and no start is near
const LONGEST_JUMP = 5 * MINUTE;
const SEEN = MINUTE + 1000; // the panel has read its files once more
const LONGEST_TROUBLE = 10; // quarter hours

const failing = (call, fault) => (one) => (one.call === call && one.by === 'run' ? FAULTS[fault] : null);
/**
 * What can be wrong for some quarter hours. `result`: what the log says of a send in it; `leaves`, as in rules.mjs; `asks`:
 * how many questions go out, and only one of them while the safety lock holds.
 */
const TROUBLES = {
  none: { asks: 1 },
  connection: { fault: failing('ask', 'reset'), result: 'connection', leaves: 'other', asks: 2 },
  updating: { fault: failing('ask', 503), result: 'updating', leaves: 'updating', asks: 2 },
  denied: { fault: failing('ask', 403), result: 'denied', leaves: 'person', asks: 1 },
  detached: { detaches: true, result: 'no_kin', leaves: 'person', asks: 0 },
  'all of Kindroid': { isDown: true, isPanelLost: true },
  "the panel's way": { fault: ({ by }) => (by === 'panel' ? FAULTS.reset : null), isPanelLost: true, asks: 1 },
};
const NAMES = Object.keys(TROUBLES);

const ANSWERS = {
  '"ready"': '{"ready":"yes"}',
  '"upper"': `{"same_outfit":"no","upper":"${PRIVATE} robe","lower":"one piece","shoes":"none","accessories":"none"}`,
};
const PLACE = `{"same_place":"no","place":"${PRIVATE} garden","action":"reading"}`;
const topicOf = ({ body }) => Object.keys(ANSWERS).find((word) => body.question.includes(word));
const isClockAsk = (call) => call.call === 'ask' && !topicOf(call);

/** What a person does one after the other. */
const HABITS = [['slide'], ['pause', 'play'], ['stop', 'play'], ['choose']];
const totals = {
  hours: 0, starts: 0, sends: 0, questions: 0, 'starts in trouble': 0, 'tests with the Kin': 0,
  ...Object.fromEntries([...new Set(HABITS.flat())].map((what) => [`times "${what}"`, 0])),
};

class Day {
  constructor(seed, home) {
    const random = chance(seed);
    const t = FIRST + random.below(2 * 96) * QUARTER;
    Object.assign(this, { seed, home, random, t, model: new Model({ every: 30 }), trouble: TROUBLES.none, name: 'none', left: 0, last: null, runs: 0, shiftMs: null, toPress: [], told: new Set() });
  }

  /** The same thing is told once a day. */
  wrong(what) {
    if (!this.told.has(what)) part.note(this.seed, `${iso(this.t).slice(0, 19)}, trouble: ${this.name}: ${what}`);
    this.told.add(what);
  }

  same(name, said, right) { if (String(said) !== String(right)) this.wrong(`${name}: ${said}, the rules say ${right}`); }

  async open() {
    this.platform = await openPlatform({ kins: KINS, files: { [FILES.SETTINGS]: this.model.file() } }); // the Kin is chosen already
    Object.assign(this.platform, {
      reply: (body) => ANSWERS[topicOf({ body })] ?? PLACE,
      fault: (call) => this.trouble.fault?.(call),
      onAction: (event) => this.testKin(event),
      now: () => (this.shiftMs === null ? this.t : Date.now() + this.shiftMs),
    });
    this.panel = await openNetPanel(part.app, this.platform, { t: this.t, onError: (message) => this.wrong(`an error in the page: ${message}`) });
    await this.pass(this.t + 2000);
  }

  /** Time goes by for the panel. */
  async pass(to) {
    while (this.t < to) {
      const ms = Math.min(LONGEST_JUMP, to - this.t);
      await this.panel.jump(ms);
      this.t += ms;
    }
  }

  /** A run of the app at this moment, and the calls that it made. */
  async run(event) {
    const { platform } = this;
    const name = `run-${this.runs += 1}`;
    const before = platform.calls.length;
    this.shiftMs = this.t - Date.now(); // the clock of this run, and of the platform while it lasts
    const { said } = await this.home.run(part.app, { event, env: { ...platform.envOf(name), TZ: 'UTC', STRESS_SHIFT_MS: this.shiftMs } });
    this.shiftMs = null;
    const calls = platform.calls.slice(before).filter(({ by }) => by === 'run');
    const end = calls.findLast(({ call }) => call === 'end')?.body;
    if ((said + JSON.stringify(end ?? '')).includes(PRIVATE)) this.wrong(`private text in a log or in kin end: ${said}`);
    return { calls, end };
  }

  isAttached() { return this.platform.kins.some(({ id }) => id === this.model.kin); }

  /** The trouble for the chosen Kin: another one than the detached has none. */
  troubleNow() { return this.trouble.detaches && this.isAttached() ? TROUBLES.none : this.trouble; }

  // What happens

  async changeTrouble() {
    this.left -= 1;
    if (this.left > 0) return;
    this.name = this.random.is(0.25) ? this.random.pick(NAMES) : 'none';
    this.trouble = TROUBLES[this.name];
    this.left = 1 + this.random.below(this.name === 'none' ? 4 : LONGEST_TROUBLE);
    this.platform.kins = this.trouble.detaches ? KINS.filter(({ id }) => id !== this.model.kin) : KINS;
    if (this.trouble.isDown) this.platform.down();
    else await this.platform.up();
  }

  /** What the rules make of a start now: how many questions go out. */
  follow() {
    const { model } = this;
    const trouble = this.troubleNow();
    if (trouble.isDown || !model.isDue(this.t)) return 0;
    totals.sends += 1;
    model.began(this.t);
    const asks = model.isLocked ? Math.min(1, trouble.asks) : trouble.asks;
    if (trouble.leaves) model.failed(model.last, trouble.leaves);
    else model.replied();
    this.last = { ok: !trouble.leaves, ms: 0, problem: trouble.result ?? null };
    return asks;
  }

  async start() {
    const { calls } = await this.run();
    const asked = calls.filter(isClockAsk).length;
    totals.starts += 1;
    totals.questions += asked;
    totals['starts in trouble'] += this.name !== 'none';
    this.same('questions', asked, this.follow());
    if (calls.some(({ call, body }) => call === 'ask' && body.kin !== this.model.kin)) this.wrong('it asked another Kin');
  }

  /** The person does the next thing: a button, the slider by one step, or the other Kin when it is attached. */
  async press() {
    const { model, panel, t } = this;
    if (this.toPress.length === 0) this.toPress = this.random.pick(HABITS).slice();
    if (this.toPress[0] === 'play' && !this.isAttached()) return; // the panel asks to choose an attached Kin first
    const what = this.toPress.shift();
    if (what === 'slide') {
      const isUp = model.every === EVERY[0] || (model.every < EVERY.at(-1) && this.random.is(0.5));
      await panel.slide(isUp ? 'ArrowRight' : 'ArrowLeft');
      model.slide(EVERY[EVERY.indexOf(model.every) + (isUp ? 1 : -1)], t);
    } else if (what === 'choose') {
      const other = this.platform.kins.find(({ id }) => id !== model.kin);
      if (!other) return;
      await panel.frame.selectOption('#kin', other.id);
      model.choose(other.id, t);
    } else {
      await panel.tap(what);
      model[what](t);
    }
    totals[`times "${what}"`] += 1;
    await panel.settled(); // what is saved at the press itself
    for (let n = 0; n < 3; n += 1) await this.pass(this.t + 1000); // the slider is saved a moment later
  }

  /** What the platform does with the action of the panel. */
  async testKin(event) {
    const { end } = await this.run({ trigger: 'action', action: event.name, input: event.input });
    return { ok: end?.outcome === 'done', summary: end?.summary };
  }

  async pressTest() {
    const before = this.platform.files.get(FILES.STATE);
    totals['tests with the Kin'] += 1;
    await this.panel.tap('test-kin');
    await this.panel.settled();
    this.same('state.json after a test', this.platform.files.get(FILES.STATE), before);
    const texts = await readTexts(this.panel);
    this.same('the light of the test', texts['test-kin-result'], this.lightOfTest());
  }

  lightOfTest() {
    const { leaves } = this.troubleNow();
    if (!leaves) return 'green';
    return leaves === 'person' ? 'red' : 'yellow';
  }

  // What must be the same

  async check() {
    const { model, platform, panel, trouble } = this;
    const [choice, texts] = [await readChoice(panel), await readTexts(panel)];
    const settings = app.readSettings(platform.files.get(FILES.SETTINGS) ?? null);
    const state = app.readState(platform.files.get(FILES.STATE) ?? null);
    this.same('the buttons and the slider', [choice.run, choice.every], [model.run, model.every]);
    this.same('settings.json', [settings.run, settings.intervalMin, settings.kinId], [model.run, model.every, model.kin]);
    this.same('last send in state.json', state.lastSlot, model.last && iso(model.last));
    this.same('failures in state.json', state.failures, model.failures);
    if (this.last) this.same('result in state.json', state.log[0].result, this.last.problem ?? 'ok');
    const isNew = model.isNewCount();
    if (!trouble.isPanelLost) this.same('next send on the panel', /\d\d:\d\d/.exec(texts.next)?.[0] ?? null, model.next() && clockOf(model.next()));
    this.checkLight(texts, {
      panel: { ok: !trouble.isPanelLost, ms: 0 }, isRunning: model.run === 'running', isAttached: this.isAttached(), saveFailed: false,
      isLocked: model.isLocked && !isNew, lastSend: isNew ? null : this.last,
    });
  }

  checkLight(texts, facts) {
    const [light, reasons] = rightLight(facts);
    const titles = reasons.flatMap((reason) => TITLES[reason] ?? []);
    this.same('light', texts.light, light);
    if (titles.length && !titles.includes(texts['light-title'])) this.wrong(`the light is called ${texts['light-title']}, right is ${titles.join(' or ')}`);
  }

  // The hours

  async quarter() {
    const slot = this.t - (this.t % QUARTER) + QUARTER;
    await this.pass(slot);
    await this.changeTrouble();
    await this.pass(slot + FASTEST_START + this.random.below(SLOWEST_START - FASTEST_START));
    await this.start();
    await this.pass(this.t + SEEN);
    await this.check();
    await this.pass(slot + LEFT_ALONE);
    if (this.trouble.isPanelLost) return;
    if (this.random.is(0.35)) { await this.press(); await this.check(); }
    if (this.random.is(0.1)) { await this.pressTest(); await this.check(); }
  }

  async live() {
    await this.open();
    await this.panel.tap('play');
    this.model.play(this.t);
    for (let n = 0; n < (part.hours * 60 * MINUTE) / QUARTER; n += 1) await this.quarter();
    totals.hours += part.hours;
  }

  async close() {
    await this.panel?.close();
    this.platform?.close();
  }
}

const home = openHome(officialKin());
await inParallel(Array.from({ length: part.worlds }, (_, i) => part.seed + i), async (seed) => {
  const day = new Day(seed, home);
  await day.live().catch((error) => day.wrong(`it threw ${error.stack}`));
  await day.close();
});
home.remove();
part.finish(totals);
