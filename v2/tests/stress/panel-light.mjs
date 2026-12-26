// The real panel beside the real app for hours in which everything changes at random: reads that are lost, refused or slow,
// Kins that go and come, a list of a group or none at all, lists that do not tell the chat, sends that fail, starts that do
// not come, damaged files, a phone that is locked, a Kin that sleeps. The light, its title, the next send and the notice about
// the Kins must be the ones of light-model.mjs. Then all is well again, and the light must turn green.
import { FILES } from '../../src/core/saved.js';
import { ENGINES } from './browser.mjs';
import { clockOf, openDay } from './day.mjs';
import { GOES_ON, GONE, GROUP, LOCK, NEXT_START, NO_LIST, SOONER, TITLES, countedSends, isKnownGone, isRightBlind, isUsual, rightLight } from './light-model.mjs';
import { EVERY, MINUTE, Model, QUARTER, countedAt, isLockedAt, isRestingAt, quarterOf } from './model.mjs';
import { inParallel } from './parallel.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { KINS, failure, loadApp, settingsIn } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 24, quarters: 10, engine: ENGINES });
const app = await loadApp(part.app);

const FROM = Date.parse('2026-08-06T07:00:40Z');
const TOGETHER = 10; // worlds at once: they mostly wait
const READING = 75000; // the panel has read everything again by then
const START_IS_LATE = 5 * MINUTE; // then a start counts as missing
const RUN_OVER = START_IS_LATE + READING; // after a quarter hour: its start, its send and the reading after them are done
const BACK_WITHIN = 5; // quarter hours until a send works again

const fails = (fields) => () => ({ fails: failure(fields) });
/** A Kin that sleeps, and wakes up within the hour. */
const asleep = (question, t) => ({
  text: JSON.stringify(question.includes('wake_at') ? { wake_at: clockOf(t + 45 * MINUTE) } : { place: 'bed', action: 'unknown', asleep: 'yes' }),
});
const KIN = {
  asleep,
  good: () => ({}), offline: fails({ offline: true }), updating: fails({ status: 503 }), denied: fails({ status: 403 }),
  notFound: fails({ status: 404 }), broken: fails({ status: 500 }), slow: () => ({ ms: 45000 }), silent: () => ({ ms: 10 * MINUTE }), empty: () => ({ text: '' }),
};
const LOST = [{ silent: true }, { fails: true }];
const READS = [{}, {}, {}, {}, { ms: 5000 }, ...LOST];
const DAMAGED = ['', '{', '[]', '{"v":2}', '{"v":1,"failures":-1}', '{"v":1,"log":[{}]}'];

const FROM_GROUP = { group: { id: 'g1', name: 'Friends' } };
const GROUPS = [[KINS[1]], [KINS[1]], KINS, []]; // which of the Kins are in it

/** What must not be left to chance: what is counted, and the trouble for it. */
const CERTAIN = [
  ['in a rest, outside the group', { kin: 'asleep' }],
  ['gone in a group', { kins: [KINS[1]] }], ['past sends nobody can tell of', { reads: LOST[0] }], ['missing starts', { isAway: true }],
];
const CERTAIN_WITHIN = 10; // quarter hours: longer than the lock waits, and than two sends take

const total = { readings: 0, 'outside the group': 0, 'gone in a group': 0, 'in a rest, outside the group': 0, 'without a list': 0, 'with a lock': 0, 'without the panel': 0, 'missing starts': 0,
  'past sends nobody can tell of': 0, 'green again': 0,
};
const more = { 'wrong about a lock': 0, 'left open': 0, 'quarter hours until green': 0 };

const parsed = (text) => { try { return JSON.parse(text); } catch { return null; } };
const timeOf = (text) => (text ? Date.parse(text) : null);
const isoOf = (ms) => (ms === null ? null : iso(ms));

function sendIn({ result, ms }) {
  const isReply = ['ok', 'discarded'].includes(result);
  return { ok: isReply, ms, problem: isReply ? null : result };
}

class Life {
  constructor(seed) {
    this.seed = seed;
    this.random = chance(seed);
    this.reads = {};
    this.kins = KINS;
    this.isDamaged = false;
    this.kin = 'good';
    this.group = this.random.is(0.4) ? this.random.pick(GROUPS) : null; // where the panel was opened from
    this.hasList = this.random.is(0.5); // later it comes to all
    this.hasToldChat = this.hasList; // then the lists after it need not tell the chat any more
  }

  /** What Kindroid gives the panel of the Kins that are attached. */
  get list() {
    if (!this.group) return { shown: this.kins };
    return { shown: this.kins.filter((kin) => this.group.includes(kin)), current: FROM_GROUP };
  }

  attach() {
    const isTold = !this.hasToldChat || this.random.is(0.5);
    return this.day.attach(this.kins, { ...this.list, ...(!isTold && { current: undefined }) });
  }

  setTrouble() {
    const kins = LOST.includes(this.reads) ? this.reads : this.hasList ? {} : { silent: true };
    return this.day.panel.setTrouble({ 'files.read': this.reads, kins });
  }

  /** Whether the chosen Kin is attached, as far as the panel can know: null when it cannot. */
  isAttached(kinId) {
    if (!this.hasList) return null;
    return this.list.shown.some(({ id }) => id === kinId) || (this.group ? null : false);
  }

  wrong(what) {
    const trouble = `Kin ${this.kin}, reads ${JSON.stringify(this.reads)}`;
    part.note(this.seed, `${iso(this.day?.t ?? FROM)} (${trouble}): ${what}`);
  }

  async open() {
    const choices = new Model({ every: this.random.pick(EVERY) });
    choices.play(FROM - MINUTE);
    this.day = await openDay(app, part.app, {
      t: FROM, choices: choices.files(), kins: this.list.shown, current: this.list.current,
      trouble: this.hasList ? {} : { kins: { silent: true } }, engine: part.engine, onError: (message) => this.wrong(`an error in the page: ${message}`),
    });
    this.day.delay = () => {
      if (this.isAway) return null;
      this.isDamaged = false; // the app starts a new record
      return this.random.below(2 * MINUTE);
    };
    this.day.world.onAsk = (_, question) => KIN[this.kin](question, this.day.world.t);
  }

  /** What changes until the next quarter hour. */
  async disturb() {
    const { random, day } = this;
    if (random.is(0.5)) this.kin = random.pick(['good', 'good', 'asleep', 'asleep', ...Object.keys(KIN)]);
    this.isAway = random.is(0.15);
    if (random.is(0.4)) this.reads = random.pick(READS);
    if (random.is(0.2)) this.kins = random.pick([KINS, KINS, [KINS[1]], []]);
    if (this.group && random.is(0.2)) this.group = random.pick(GROUPS);
    this.hasList ||= random.is(0.1) && !LOST.includes(this.reads);
    await this.attach();
    await this.setTrouble();
    if (random.is(0.05)) {
      this.isDamaged = true;
      await day.put(FILES.STATE, random.pick(DAMAGED));
    }
    await this.press();
    if (random.is(0.1)) await this.sleep();
  }

  /** Now and then a button, and more often while the lock holds: a Play ends it. */
  async press() {
    const { random, day } = this;
    if (LOST.includes(this.reads) || !random.is(this.isLocked ? 0.5 : 0.15)) return;
    await day.panel.tap(random.pick(['play', 'play', 'pause', 'stop']));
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
    const state = this.isDamaged ? null : { failures: 0, lastSlot: null, retrySlot: null, restUntil: null, log: [], ...parsed(text ?? '{}') };
    const { run, intervalMin: every, since, changedAt } = settings;
    const next = state && new Model({
      run, every, since: since.map(timeOf), changed: changedAt.map(timeOf), last: timeOf(state.lastSlot), retry: timeOf(state.retrySlot),
      rest: timeOf(state.restUntil),
    }).next();
    const [last] = state ? countedSends({ since: isoOf(countedAt(t, since)) }, state) : [];
    return {
      next,
      panel: { ok: !LOST.includes(this.reads), ms: this.reads.ms ?? 0 },
      isRunning: run === 'running',
      isAttached: this.isAttached(settings.kinId),
      saveFailed: false,
      isDamaged: this.isDamaged,
      log: state?.log ?? [],
      isStartMissing: next !== null && next + START_IS_LATE < t,
      isLocked: state !== null && isLockedAt(t, state, settings),
      isResting: state !== null && isRestingAt(t, state, settings),
      lastSend: last ? sendIn(last) : null,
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

  /** Whether the chosen Kin is known to be missing while there are others: by the whole list or, in a group, by the log. */
  isGone({ isAttached, panel, log }) {
    if (!panel.ok || !this.hasList || this.list.shown.length === 0) return false;
    return isAttached === false || (isAttached === null && isKnownGone({ log }));
  }

  /** What is wrong with the words for a Kin that is missing, or null. */
  kinWrong({ 'light-sentence': sentence }, facts, reasons) {
    const { isAttached, isStartMissing, next } = facts;
    const isLocked = reasons.includes('locked');
    const isGone = this.isGone(facts);
    total['gone in a group'] += isGone && isLocked && isAttached === null;
    if (isLocked && isStartMissing) return null; // then it says that instead
    if ((isGone && (isLocked || reasons.includes('not_attached'))) !== sentence.includes(GONE)) return `a chosen Kin is missing: ${isGone}, and it says ${sentence}`;
    const isWaiting = isLocked && next > this.day.t;
    return isWaiting && (isAttached !== false) !== sentence.includes(SOONER) ? `the chosen Kin is attached: ${isAttached}, and it says ${sentence}` : null;
  }

  /** What is wrong with the notice about the list of Kins, or null. Without a reading there is another one. */
  noticeWrong({ 'notice-text': text, 'notice-rest': rest }, facts) {
    const isOutside = this.hasList && this.group !== null && facts.isAttached === null;
    const right = !this.hasList ? NO_LIST : isOutside ? GROUP + (isUsual(facts) ? GOES_ON : '') : '';
    total['without a list'] += !this.hasList;
    total['outside the group'] += isOutside;
    total['in a rest, outside the group'] += isOutside && facts.isRunning && facts.isResting;
    return text + rest === right ? null : `the notice is "${text}${rest}", right is "${right}"`;
  }

  /** What stands beside the light, while the panel can read. */
  checkRest(texts, facts) {
    const isPlanned = facts.next > this.day.t;
    const next = facts.isStartMissing ? NEXT_START : clockOf(facts.next ?? 0);
    if ((isPlanned || facts.isStartMissing) && !texts.next.endsWith(next)) this.wrong(`next send: ${texts.next}, right is ${next}`);
    const notice = this.noticeWrong(texts, facts);
    if (notice) this.wrong(notice);
  }

  /** While the readings fail, the status goes by the last good one: `known`, with what was so then. */
  checkBlind(texts) {
    const { t } = this.day;
    const { next, isRunning, isDamaged, isLocked, at } = this.known;
    if (!isRunning || isDamaged || next === null || t <= next + START_IS_LATE) return;
    const readAt = [];
    for (let time = at - READING; time <= at + MINUTE; time += MINUTE / 2) readAt.push(clockOf(time));
    total['past sends nobody can tell of'] += 1;
    if (!isRightBlind(texts, { isLocked, readAt })) this.wrong(`no reading since ${readAt.at(-1)}, and it says ${texts.title}: ${texts.sentence} Next send ${texts.next} ${texts.countdown}`);
  }

  async check() {
    const facts = await this.facts();
    const texts = await this.day.texts();
    if (facts.panel.ok) this.known = { ...facts, at: this.day.t };
    else this.checkBlind(texts);
    const right = rightLight(facts);
    if (!right) { more['left open'] += 1; return null; }
    const [light, reasons] = right;
    this.isLocked = facts.isLocked; // then a Play is worth most
    const wrong = this.lightWrong(texts, facts, right) ?? this.kinWrong(texts, facts, reasons);
    if (wrong) {
      more['wrong about a lock'] += facts.isLocked;
      this.wrong(wrong);
    }
    // Without a reading the status shows the last one, and a notice says of when it is.
    const isNamed = Object.values(texts).some((text) => text.includes(LOCK));
    if (facts.panel.ok && isNamed !== reasons.includes('locked')) this.wrong(`"${LOCK}" is on the page: ${isNamed}, the light has ${reasons}`);
    if (reasons.includes('locked') && texts.sentence !== texts['light-sentence']) this.wrong(`the status says ${texts.sentence}, the light ${texts['light-sentence']}`);
    if (facts.panel.ok) this.checkRest(texts, facts);
    total.readings += 1;
    total['with a lock'] += reasons.includes('locked');
    total['without the panel'] += !facts.panel.ok;
    total['missing starts'] += facts.isStartMissing;
    return light;
  }

  /** A world beside the others with what must be seen in every run, opened from a group that has only the other Kin. */
  async liveCertain() {
    Object.assign(this, { group: GROUPS[0], hasList: true, hasToldChat: true });
    await this.open();
    for (const [counted, trouble] of CERTAIN) {
      Object.assign(this, { reads: {}, isAway: false, ...trouble });
      await this.attach();
      await this.setTrouble();
      for (let n = 0; n < CERTAIN_WITHIN && total[counted] === 0; n += 1) {
        await this.day.until(quarterOf(this.day.t) + QUARTER + RUN_OVER);
        await this.check();
      }
    }
    await this.recover();
    await this.day.panel.close();
  }

  /** Nothing fails any more. */
  async recover() {
    Object.assign(this, { reads: {}, kin: 'good', kins: KINS, isAway: false, hasList: true });
    await this.attach();
    await this.setTrouble();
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

const seeds = Array.from({ length: part.worlds }, (_, i) => part.seed + i);
await Promise.all([new Life(part.seed).liveCertain(), inParallel(seeds, (seed) => new Life(seed).live(), TOGETHER)]);
part.finish({ worlds: part.worlds, ...total }, more);
