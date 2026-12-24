// The real panel beside the real app for hours in which everything changes at random: reads that are lost, refused or slow,
// Kins that go and come, sends that fail, starts that do not come, damaged files, a phone that is locked. The light, its
// title and the next send must be the ones of light-model.mjs. Then all is well again, and the light must turn green.
import { FILES } from '../../src/core/saved.js';
import { ENGINES } from './browser.mjs';
import { clockOf, openDay } from './day.mjs';
import { GONE, LOCK, SOONER, TITLES, countedSends, rightLight } from './light-model.mjs';
import { EVERY, MINUTE, Model, QUARTER, countedAt, isLockedAt, quarterOf } from './model.mjs';
import { inParallel } from './parallel.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { KINS, failure, loadApp, settingsIn } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 16, quarters: 10, engine: ENGINES });
const app = await loadApp(part.app);

const FROM = Date.parse('2026-08-06T07:00:40Z');
const TOGETHER = 10; // worlds at once: they mostly wait
const READING = 75000; // the panel has read everything again by then
const START_IS_LATE = 5 * MINUTE; // then a start counts as missing
const RUN_OVER = START_IS_LATE + READING; // after a quarter hour: its start, its send and the reading after them are done
const BACK_WITHIN = 5; // quarter hours until a send works again

const fails = (fields) => () => ({ fails: failure(fields) });
const KIN = {
  good: () => ({}), offline: fails({ offline: true }), updating: fails({ status: 503 }), denied: fails({ status: 403 }),
  notFound: fails({ status: 404 }), broken: fails({ status: 500 }), slow: () => ({ ms: 45000 }), silent: () => ({ ms: 10 * MINUTE }), empty: () => ({ text: '' }),
};
const LOST = [{ silent: true }, { fails: true }];
const READS = [{}, {}, {}, {}, { ms: 5000 }, ...LOST];
const DAMAGED = ['', '{', '[]', '{"v":2}', '{"v":1,"failures":-1}', '{"v":1,"log":[{}]}'];

const total = { readings: 0, 'with a lock': 0, 'without the panel': 0, 'missing starts': 0, 'green again': 0 };
const more = { 'wrong about a lock': 0, 'left open': 0, 'quarter hours until green': 0 };

const parsed = (text) => { try { return JSON.parse(text); } catch { return null; } };
const timeOf = (text) => (text ? Date.parse(text) : null);
const isoOf = (ms) => (ms === null ? null : iso(ms));

class Life {
  constructor(seed) {
    this.seed = seed;
    this.random = chance(seed);
    this.reads = {};
    this.kins = KINS;
    this.isDamaged = false;
    this.kin = 'good';
  }

  wrong(what) {
    const trouble = `Kin ${this.kin}, reads ${JSON.stringify(this.reads)}`;
    part.note(this.seed, `${iso(this.day?.t ?? FROM)} (${trouble}): ${what}`);
  }

  async open() {
    const choices = new Model({ every: this.random.pick(EVERY) });
    choices.play(FROM - MINUTE);
    this.day = await openDay(app, part.app, {
      t: FROM, choices: choices.files(), engine: part.engine, onError: (message) => this.wrong(`an error in the page: ${message}`),
    });
    this.day.delay = () => {
      if (this.isAway) return null;
      this.isDamaged = false; // the app starts a new record
      return this.random.below(2 * MINUTE);
    };
    this.day.world.onAsk = () => KIN[this.kin]();
  }

  /** What changes until the next quarter hour. */
  async disturb() {
    const { random, day } = this;
    if (random.is(0.5)) this.kin = random.pick(['good', 'good', ...Object.keys(KIN)]);
    this.isAway = random.is(0.15);
    if (random.is(0.4)) this.reads = random.pick(READS);
    if (random.is(0.2)) this.kins = random.pick([KINS, KINS, [KINS[1]], []]);
    await day.attach(this.kins);
    await day.panel.setTrouble({ 'files.read': this.reads, kins: LOST.includes(this.reads) ? this.reads : {} });
    if (random.is(0.05)) {
      this.isDamaged = true;
      await day.put(FILES.STATE, random.pick(DAMAGED));
    }
    if (random.is(0.15) && !LOST.includes(this.reads)) await day.panel.tap(random.pick(['play', 'play', 'pause', 'stop']));
    if (random.is(0.1)) await this.sleep();
  }

  async sleep() {
    await this.day.sleep();
    await this.day.until(quarterOf(this.day.t) + this.random.below(4) * QUARTER + RUN_OVER);
    await this.day.wake();
  }

  /** What is so now, from the files and the trouble: the facts of the light, and when the next send is. */
  async facts() {
    const { panel, t } = this.day;
    const settings = settingsIn(app, new Map(Object.entries(await panel.choices())));
    const text = await panel.file(FILES.STATE);
    const state = this.isDamaged ? null : { failures: 0, lastSlot: null, retrySlot: null, log: [], ...parsed(text ?? '{}') };
    const { run, intervalMin: every, since, changedAt } = settings;
    const next = state && new Model({
      run, every, since: since.map(timeOf), changed: changedAt.map(timeOf), last: timeOf(state.lastSlot), retry: timeOf(state.retrySlot),
    }).next();
    const [last] = state ? countedSends({ since: isoOf(countedAt(t, since)) }, state) : [];
    const isReply = ['ok', 'discarded'].includes(last?.result);
    return {
      next,
      panel: { ok: !LOST.includes(this.reads), ms: this.reads.ms ?? 0 },
      isRunning: run === 'running',
      isAttached: this.kins.some(({ id }) => id === settings.kinId),
      saveFailed: false,
      isDamaged: this.isDamaged,
      isStartMissing: next !== null && next + START_IS_LATE < t,
      isLocked: state !== null && isLockedAt(t, state, settings),
      lastSend: last ? { ok: isReply, ms: last.ms, problem: isReply ? null : last.result } : null,
    };
  }

  /** What is wrong with the light and its words, or null. */
  lightWrong(texts, facts, [light, reasons]) {
    const [title, sentence] = [texts['light-title'], texts['light-sentence']];
    const shown = `${texts.light}, ${title}: ${sentence}`;
    const titles = reasons.flatMap((reason) => TITLES[reason] ?? title);
    if (texts.light !== light || !titles.includes(title)) return `${shown} Right is ${light}, ${reasons}`;
    if (reasons.includes('locked') && facts.isStartMissing !== sentence.startsWith(`No sign of the ${clockOf(facts.next)} start.`)) {
      return `a start of ${clockOf(facts.next)} is missing: ${facts.isStartMissing}, and it says ${shown}`;
    }
    const isTrying = reasons.includes('locked') || reasons.includes(facts.lastSend?.problem);
    return isTrying && facts.next > this.day.t && !sentence.includes(clockOf(facts.next)) ? `it does not say ${clockOf(facts.next)}: ${shown}` : null;
  }

  /** What is wrong with the words for a Kin that is missing, or null. */
  kinWrong({ 'light-sentence': sentence }, { isAttached, isStartMissing, panel, next }, reasons) {
    const isLocked = reasons.includes('locked');
    const isGone = panel.ok && !isAttached && this.kins.length > 0;
    if (isLocked && isStartMissing) return null; // then it says that instead
    if ((isGone && (isLocked || reasons.includes('not_attached'))) !== sentence.includes(GONE)) return `a chosen Kin is missing: ${isGone}, and it says ${sentence}`;
    const isWaiting = isLocked && next > this.day.t;
    return isWaiting && isAttached !== sentence.includes(SOONER) ? `Play can begin: ${isAttached}, and it says ${sentence}` : null;
  }

  async check() {
    const facts = await this.facts();
    const texts = await this.day.texts();
    const right = rightLight(facts);
    if (!right) { more['left open'] += 1; return null; }
    const [light, reasons] = right;
    const wrong = this.lightWrong(texts, facts, right) ?? this.kinWrong(texts, facts, reasons);
    if (wrong) {
      more['wrong about a lock'] += facts.isLocked;
      this.wrong(wrong);
    }
    // Without a reading the status shows the last one, and a notice says of when it is.
    const isNamed = Object.values(texts).some((text) => text.includes(LOCK));
    if (facts.panel.ok && isNamed !== reasons.includes('locked')) this.wrong(`"${LOCK}" is on the page: ${isNamed}, the light has ${reasons}`);
    if (reasons.includes('locked') && texts.sentence !== texts['light-sentence']) this.wrong(`the status says ${texts.sentence}, the light ${texts['light-sentence']}`);
    if (facts.panel.ok && facts.next > this.day.t && !texts.next.endsWith(clockOf(facts.next))) {
      this.wrong(`next send: ${texts.next}, right is ${clockOf(facts.next)}`);
    }
    total.readings += 1;
    total['with a lock'] += reasons.includes('locked');
    total['without the panel'] += !facts.panel.ok;
    total['missing starts'] += facts.isStartMissing;
    return light;
  }

  /** Nothing fails any more. */
  async recover() {
    Object.assign(this, { reads: {}, kin: 'good', kins: KINS, isAway: false });
    await this.day.attach(KINS);
    await this.day.panel.setTrouble({});
    await this.day.wait(READING);
    await this.day.panel.tap('play');
    await this.day.wait(READING);
    for (let n = 1; n <= BACK_WITHIN; n += 1) {
      await this.day.until(quarterOf(this.day.t) + QUARTER + RUN_OVER);
      if (await this.check() !== 'green') continue;
      total['green again'] += 1;
      more['quarter hours until green'] = Math.max(more['quarter hours until green'], n);
      return;
    }
    this.wrong(`not green ${BACK_WITHIN} quarter hours after all was well`);
  }

  async live() {
    await this.open();
    for (let n = 0; n < part.quarters; n += 1) {
      await this.day.until(quarterOf(this.day.t) + QUARTER + RUN_OVER);
      await this.check();
      await this.disturb();
      await this.day.wait(READING);
      await this.check();
    }
    await this.recover();
    await this.day.panel.close();
  }
}

await inParallel(Array.from({ length: part.worlds }, (_, i) => part.seed + i), (seed) => new Life(seed).live(), TOGETHER);
part.finish({ worlds: part.worlds, ...total }, more);
