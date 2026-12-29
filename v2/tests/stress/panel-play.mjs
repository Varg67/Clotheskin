// Play on the real panel for records of every kind: after failures of each sort, after a reply, with a send that was cut off,
// running, paused or stopped. Which button looks pressed, how often a tap saves, what the file holds then and the next send
// must be the ones of model.mjs: during the safety lock or a rest one tap begins a new count, else it changes nothing there.
import { FILES } from '../../src/core/saved.js';
import { ENGINES, openPanel, readTexts } from './browser.mjs';
import { clockOf } from './day.mjs';
import { LOCK } from './light-model.mjs';
import { EVERY, MINUTE, Model, QUARTER } from './model.mjs';
import { inParallel } from './parallel.mjs';
import { APP, chance, iso, openPart } from './part.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 150, engine: ENGINES });
const PLAYED = Date.parse('2026-08-01T06:00:30Z');
const LONGEST_REST = 48; // quarter hours
const TOGETHER = 8;
const GAPS = [0, 0, 300, 1300]; // between two taps on Play
const SENT = { ok: null, slow: 'other', connection: 'other', updating: 'updating', denied: 'person', no_kin: 'person' };

const total = { panels: 0, 'with a lock': 0, 'with a rest': 0, 'ended by a tap': 0, 'without a change': 0, 'a second tap': 0 };
const isoOrNull = (t) => (t === null ? null : iso(t));

/** A model after some sends, and the log that the app would have of them. */
function lived(random) {
  const model = new Model({ every: random.pick(EVERY) });
  model.play(PLAYED);
  const log = [];
  let problem = null;
  for (let n = 1 + random.below(6); n > 0; n -= 1) {
    const slot = model.next();
    const result = random.pick(random.is(0.5) ? Object.keys(SENT) : ['slow', 'slow', 'denied']);
    model.began(slot);
    if (SENT[result]) model.failed(slot, SENT[result]);
    else model.replied();
    problem = SENT[result] ? result : null;
    log.unshift({ slot: iso(slot), at: iso(slot + 20000), ms: 4000, result, kinId: model.kin });
  }
  if (random.is(0.3)) { // the last one began a rest
    model.replied();
    model.rest = model.last + QUARTER * (1 + random.below(LONGEST_REST));
    log[0].result = 'ok';
    problem = null;
  }
  return { model, log, problem };
}

/** The record as the app saves it. The last send may have been cut off. */
function recordOf({ model, log, problem }, sending) {
  return JSON.stringify({
    v: 1, tz: 'UTC', lastStartAt: iso(model.last + 20000), sending, lastSlot: iso(sending ? model.cut : model.last), failures: model.failures,
    retrySlot: isoOrNull(model.retry), restUntil: sending ? null : isoOrNull(model.rest), problem, reply: null, log,
  });
}

/** What was chosen since the last send, up to `t`. */
function choices(random, model, t) {
  const between = () => Math.min(t, model.last + random.below(t - model.last + 1));
  const at = [between(), between()].sort((a, b) => a - b);
  random.pick([() => {}, () => {}, () => model.pause(), () => { model.pause(); model.play(at[1]); }, () => model.stop(),
    () => { model.stop(); model.play(at[1]); }, () => model.slide(random.pick(EVERY), at[0])])();
}

/** Some hours of the app and what was chosen since: the model of now, the files, and the moment. */
function begin(random) {
  const life = lived(random);
  const { model } = life;
  let sending = null;
  if (random.is(0.2)) {
    model.cutOff(model.next(), model.kin);
    sending = { slot: iso(model.cut), at: iso(model.cut + 20000), kinId: model.kin };
  }
  const t = (model.cut ?? model.last) + 4 * MINUTE + random.below(8 * MINUTE); // no send lives four minutes
  const record = recordOf(life, sending);
  model.closeCut();
  choices(random, model, t);
  return { model, t, files: { ...model.files(), [FILES.STATE]: record } };
}

class Taps {
  constructor(seed) {
    const random = chance(seed);
    Object.assign(this, { seed, random, ...begin(random) });
  }

  wrong(what) { part.note(this.seed, what); }

  async pass(ms) { await this.panel.pass(ms); this.t += ms; }

  /** Whether the model runs in a count that the lock holds. */
  get isLocked() { return this.model.run === 'running' && this.model.lockHolds(); }

  get isResting() { return this.model.run === 'running' && this.model.isResting(this.t); }

  /** Whether a tap on Play alone begins a new count. */
  get isHeld() { return this.isLocked || this.isResting; }

  async checkPlay(when) {
    const read = (name) => this.panel.frame.getAttribute('#play', name);
    const right = String(this.model.run === 'running' && !this.isHeld);
    const said = await read('aria-pressed');
    if (said !== right) this.wrong(`${when}, Play looks pressed: ${said}, right is ${right}. ${this.files[FILES.STATE]}`);
    if (await read('aria-disabled') === 'true') this.wrong(`${when}, Play cannot be pressed`);
  }

  /** Taps so many times. Returns how many of them change something. */
  async tap(times) {
    let changes = 0;
    for (let n = 1; n <= times; n += 1) {
      const before = JSON.stringify(this.model.files());
      await this.panel.tap('play');
      this.model.play(this.t);
      changes += JSON.stringify(this.model.files()) !== before;
      await this.checkPlay(`after tap ${n}`);
      if (n < times) await this.pass(this.random.pick(GAPS));
    }
    for (let n = 0; n < 6; n += 1) await this.pass(500);
    return changes;
  }

  async checkFiles(changes) {
    const saves = (await this.panel.heard()).filter(({ kin }) => kin === 'files.write');
    const { size } = new Set(saves.map(({ body }) => body)); // one that is refused within the second goes again
    if (size !== changes) this.wrong(`${size} choices were saved, right is ${changes}`);
    const [saved, right] = [await this.panel.choices(), this.model.files()].map((files) => JSON.stringify(files));
    if (saved !== right) this.wrong(`the files hold ${saved}, right is ${right}`);
  }

  async checkTexts() {
    const { title, sentence, next: said } = await readTexts(this.panel);
    if ((title === LOCK) !== this.isLocked) this.wrong(`the lock holds: ${this.isLocked}, and it says ${title}: ${sentence}`);
    const next = this.model.next();
    if (next > this.t && !said.endsWith(clockOf(next))) this.wrong(`next send: ${said}, right is ${clockOf(next)}`);
  }

  async live() {
    const onError = (message) => this.wrong(`an error in the page: ${message}`);
    this.panel = await openPanel(part.app, { t: this.t, files: this.files, engine: part.engine, onError });
    await this.pass(3000);
    await this.checkPlay('before');
    const { isLocked, isResting, isHeld } = this;
    await this.panel.heard();
    const times = 1 + this.random.below(2);
    const changes = await this.tap(times);
    await this.checkFiles(changes);
    await this.checkTexts();
    await this.panel.close();
    total.panels += 1;
    total['with a lock'] += isLocked;
    total['with a rest'] += isResting;
    total['ended by a tap'] += isHeld && !this.isHeld;
    total['without a change'] += changes === 0;
    total['a second tap'] += times - 1;
  }
}

await inParallel(Array.from({ length: part.worlds }, (_, i) => part.seed + i), (seed) => new Taps(seed).live(), TOGETHER);
part.finish(total);
