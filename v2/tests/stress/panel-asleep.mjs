// A phone that is locked with choices on their way: Kindroid answered not at all, refused them, or answers only when the phone
// wakes up. Meanwhile another device chooses. After a sleep of minutes or hours nothing of the phone may go out any more, no
// try may ever go out more than 8 s after its tap, and the phone must show what the files hold or say what was not saved.
// Then taps right after waking, before the panel has read again: see waking-phone.mjs.
import { ENGINES, openPanel, readChoice, readTexts, savedIn } from './browser.mjs';
import { EVERY, MINUTE, Model } from './model.mjs';
import { inParallel } from './parallel.mjs';
import { APP, chance, openPart } from './part.mjs';
import { WakingPhone, totals } from './waking-phone.mjs';
import { KINS } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 60, engine: ENGINES });
const START = Date.parse('2026-08-01T10:02:00Z');
const SECOND = 1000;
const TOGETHER = 6;
const LONGEST_TRY = 8 * SECOND; // from the tap to the last try of it
const HOUR = 60 * MINUTE;
const SLEEPS = [2 * SECOND, 6 * SECOND, 9 * SECOND, 5 * MINUTE, 2 * HOUR, 26 * HOUR];
const GAPS = [0, 100, 400, 900, 1200, 3000];
const SAVES = [{}, {}, {}, { late: 5 * SECOND }, { silent: true }, { fails: true }];
const FILE_OF = { run: 'run.json', intervalMin: 'interval.json', kinId: 'chosen-kin.json' };
const SAID = { running: 'Play', paused: 'Pause', stopped: 'Stop' };

const total = { phones: 0, choices: 0, 'long sleeps': 0, 'chosen elsewhere meanwhile': 0, 'said not to be saved': 0 };

const shownOn = async (panel) => {
  const { every } = await readChoice(panel);
  const run = await panel.frame.evaluate(() => {
    const isPressed = (id) => globalThis.document.getElementById(id).getAttribute('aria-pressed') === 'true';
    return ['play', 'pause', 'stop'].find(isPressed);
  });
  return { run: { play: 'running', pause: 'paused', stop: 'stopped' }[run], intervalMin: every, kinId: await panel.frame.inputValue('#kin') };
};

/** What the notice must call a choice that is not in its file. */
const nameOf = (kind, value) => (kind === 'run' ? SAID[value] : kind === 'intervalMin' ? `Every ${value === 60 ? '1 hour' : `${value} minutes`}` : 'The chosen Kin');

class Phone {
  constructor(seed) { Object.assign(this, { seed, random: chance(seed), t: START, wanted: {}, tappedAt: {}, did: [] }); }

  wrong(what) { part.note(this.seed, `${this.did.join(', ')}: ${what}`); }

  async open() {
    const model = new Model();
    model.play(START - MINUTE);
    this.panel = await openPanel(part.app, {
      t: START, files: model.files(), engine: part.engine, onError: (message) => this.wrong(`an error in the page: ${message}`),
    });
    await this.pass(3 * SECOND);
    await this.panel.heard();
  }

  async pass(ms) { await this.panel.pass(ms); this.t += ms; }

  async choose() {
    const kind = this.random.pick(['run', 'run', 'intervalMin', 'kinId']);
    const { panel, random } = this;
    const saves = random.pick(SAVES);
    await panel.setTrouble({ 'files.write': saves });
    if (kind === 'run') await panel.tap(random.pick(['play', 'pause', 'stop']));
    else if (kind === 'intervalMin') await panel.slide(random.pick(['ArrowLeft', 'ArrowRight', 'Home', 'End']));
    else await panel.frame.selectOption('#kin', random.pick(KINS).id);
    this.wanted[kind] = (await shownOn(panel))[kind];
    this.tappedAt[FILE_OF[kind]] = this.t;
    this.did.push(`${this.wanted[kind]} (${JSON.stringify(saves)})`);
    total.choices += 1;
    const gap = random.pick(GAPS);
    this.did.push(`${gap} ms`);
    await this.pass(gap);
  }

  /** The other device: some of the files, each as it saves them. */
  async elsewhere() {
    const { random, panel } = this;
    const model = new Model({ run: random.pick(['running', 'paused', 'stopped']), every: random.pick(EVERY), kin: random.pick(KINS).id, since: [this.t, this.t] });
    const chosen = Object.entries(model.files()).filter(() => random.is(0.5));
    for (const [path, text] of chosen) await panel.setFile(path, text);
    if (chosen.length) this.did.push(`elsewhere ${chosen.map(([, text]) => text).join(' ')}`);
    total['chosen elsewhere meanwhile'] += chosen.length;
  }

  /** The phone wakes with every timer due, or with all of them as far away as they were. */
  async sleep(ms) {
    const { panel, random } = this;
    await panel.sleep();
    await this.elsewhere();
    const isDue = random.is(0.5);
    this.did.push(`asleep for ${ms / SECOND} s, ${isDue ? 'timers due' : 'timers held'}`);
    if (isDue) await panel.jump(ms);
    this.t += ms;
    if (random.is(0.7)) await panel.setTrouble({});
    await panel.wake(this.t);
  }

  async live() {
    await this.open();
    for (let n = 1 + this.random.below(3); n > 0; n -= 1) await this.choose();
    const saved = savedIn(await this.panel.choices());
    const before = (await this.panel.heard()).filter(({ kin }) => kin === 'files.write');
    const ms = this.random.pick(SLEEPS);
    await this.sleep(ms);
    const files = await this.panel.choices();
    // A message is dated when it comes in, at the end of a step. So the steps are small for as long as one may still go out.
    if (ms < LONGEST_TRY) for (let n = 0; n < 80; n += 1) await this.pass(SECOND / 10);
    for (let n = 0; n < 25; n += 1) await this.pass(SECOND);
    await this.panel.setTrouble({});
    for (let n = 0; n < 3; n += 1) await this.pass(25 * SECOND);
    await this.check({ saved, files, before, isLong: ms > LONGEST_TRY });
    await this.panel.close();
    total.phones += 1;
    total['long sleeps'] += ms > LONGEST_TRY;
  }

  async check({ saved, files, before, isLong }) {
    const after = (await this.panel.heard()).filter(({ kin }) => kin === 'files.write');
    for (const { path, at } of [...before, ...after]) {
      if (at > this.tappedAt[path] + LONGEST_TRY) this.wrong(`${path} went out ${(at - this.tappedAt[path]) / SECOND} s after the last tap for it`);
    }
    const now = await this.panel.choices();
    if (isLong && JSON.stringify(now) !== JSON.stringify(files)) this.wrong(`after the sleep the files became ${JSON.stringify(now)}`);
    const [shown, holds] = [await shownOn(this.panel), savedIn(now)];
    if (JSON.stringify(shown) !== JSON.stringify(holds)) this.wrong(`it shows ${JSON.stringify(shown)}, the files hold ${JSON.stringify(holds)}`);
    const { 'notice-text': notice } = await readTexts(this.panel);
    for (const [kind, value] of Object.entries(this.wanted)) {
      if (saved[kind] === value || holds[kind] === value) continue;
      total['said not to be saved'] += 1;
      if (!notice.includes(nameOf(kind, value))) this.wrong(`${value} was never saved, and the notice is "${notice}"`);
    }
  }
}

await inParallel(Array.from({ length: part.worlds }, (_, i) => part.seed + i), (seed) => new Phone(seed).live(), TOGETHER);
await inParallel(Array.from({ length: part.worlds }, (_, i) => part.seed + i), (seed) => {
  const how = { app: part.app, engine: part.engine, note: (what) => part.note(seed, `after waking: ${what}`) };
  return new WakingPhone(chance(seed), how).live();
}, TOGETHER);
part.finish({ ...total, ...totals });
