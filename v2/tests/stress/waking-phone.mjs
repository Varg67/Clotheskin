// A tap in the moment after waking, for panel-asleep.mjs: the panel has not read again yet, and another device may have chosen
// since. The tapped choice must be in its file at once. What else goes out, and when, says tap-model.mjs.
import { openPanel, readChoice, readTexts } from './browser.mjs';
import { EVERY, MINUTE, Model } from './model.mjs';
import { KINDS, TOLD, isRight, nameOf, savedAlong, shownOf, toldAbout, withSaved } from './tap-model.mjs';
import { KINS } from './world.mjs';

const START = Date.parse('2026-08-01T10:02:00Z');
const SECOND = 1000;
const HOUR = 60 * MINUTE;
const LONGEST_TRY = 8 * SECOND;
const DAMAGED = '{';
const [ISA] = KINS;
const RUNS = ['running', 'paused', 'stopped'];

/**
 * What happens before the tap. After more than a minute and some seconds a reading is old, and also when a newer one failed.
 * `null`: awake, but no reading works.
 */
const SLEEPS = { fresh: [5 * SECOND, 30 * SECOND], old: [2 * MINUTE, 2 * HOUR, 26 * HOUR, -HOUR, null, null] };
/** How the readings go from the waking on. `at`: when the first good one has its answer, `then`: from then on they work. */
const READS = {
  'at once': { trouble: {}, at: 0 },
  slow: { trouble: { ms: 700 }, at: 700 },
  'very slow': { trouble: { ms: 7 * SECOND }, at: 7 * SECOND },
  'fail for 2 s': { trouble: { fails: true }, at: 3 * SECOND, then: 2 * SECOND },
  fail: { trouble: { fails: true }, at: Infinity },
  'never answered': { trouble: { silent: true }, at: Infinity },
};
const ELSEWHERE_AT = 300; // after the tap: before the first reading that is not at once
const CLOSED_AT = [0, 400, 5 * SECOND]; // after the tap
const MOMENT = 100;

export const totals = {
  'taps after waking': 0, 'on an old reading': 0, 'a good reading and a newer one that failed': 0,
  'with something along': 0, 'files that needed it no more': 0, 'without a reading': 0, 'closed after the tap': 0,
};

/** Files as one device saves them all. */
function chosen(random, t) {
  const model = new Model({ every: random.pick(EVERY), kin: random.pick(KINS).id });
  model.play(t);
  model.run = random.pick(RUNS);
  return model.files();
}

/** What the panel reads before it sleeps. */
function firstFiles(random) {
  const files = chosen(random, START - MINUTE);
  const how = random.pick(['fine', 'damaged', 'damaged', 'damaged', 'none', 'no Kin']);
  if (how === 'none') return {};
  if (how === 'no Kin') delete files[nameOf('kin')];
  if (how === 'damaged') for (let n = random.pick([1, 1, 2]); n > 0; n -= 1) files[nameOf(random.pick(KINDS))] = DAMAGED;
  return files;
}

/** Another device: nothing, all of the files, or some. */
function elsewhere(random, t) {
  const share = random.pick([0, 0, 1, 1, 0.5]);
  return Object.fromEntries(Object.entries(chosen(random, t)).filter(() => random.is(share)));
}

const closeAndTell = ({ page }) => page.evaluate(() => {
  const frame = globalThis.document.querySelector('iframe');
  const said = frame.contentWindow.document.getElementById('title').textContent;
  frame.remove();
  return said;
});

export class WakingPhone {
  /** `note(what)` hears of everything that is not as it should be. */
  constructor(random, { app, engine, note }) {
    Object.assign(this, { random, app, engine, t: START, did: [] });
    this.wrong = (what) => note(`${this.did.join(', ')}: ${what}`);
  }

  async pass(ms) { if (ms > 0) await this.panel.pass(ms); this.t += Math.max(0, ms); }

  async put(files, when) {
    for (const [name, text] of Object.entries(files)) await this.panel.setFile(name, text);
    if (Object.keys(files).length) this.did.push(`elsewhere ${when} ${Object.values(files).join(' ')}`);
  }

  async live() {
    const { random } = this;
    this.seen = firstFiles(random);
    this.did.push(`read ${JSON.stringify(this.seen)}`);
    this.panel = await openPanel(this.app, {
      t: START, files: this.seen, current: ISA.id, engine: this.engine, onError: (message) => this.wrong(`an error in the page: ${message}`),
    });
    await this.pass(3 * SECOND);
    this.isFresh = random.is(0.3);
    const [name, reads] = random.pick(Object.entries(READS));
    await this.sleep(random.pick(SLEEPS[this.isFresh ? 'fresh' : 'old']), { name, reads });
    await this.panel.heard();
    await this.tap(reads);
    await this.panel.close();
  }

  async sleep(ms, { name, reads }) {
    const { panel, random } = this;
    const between = elsewhere(random, START + MINUTE);
    if (ms === null) {
      await panel.setTrouble({ 'files.read': { fails: true } });
      await this.pass(3 * MINUTE);
      await this.put(between, 'meanwhile');
      await panel.setTrouble({ 'files.read': reads.trouble });
    } else {
      await panel.sleep();
      await this.put(between, 'meanwhile');
      await panel.setTrouble({ 'files.read': reads.trouble });
      if (ms > 0 && random.is(0.5)) await panel.jump(ms);
      this.t += ms;
      await panel.wake(this.t);
    }
    this.did.push(ms === null ? 'readings failed for 3 minutes' : `asleep for ${ms / SECOND} s`, `then they are: ${name}`);
    this.hasFailed = ms === null || reads.trouble.fails === true; // the one of the waking fails at once
    totals['a good reading and a newer one that failed'] += this.isFresh && this.hasFailed;
    this.isFresh &&= !this.hasFailed;
    this.held = { ...this.seen, ...between };
    if (ms === null || reads.at > 0) return;
    this.seen = this.held; // it has read again before the tap
    this.isFresh = true;
  }

  /** Another choice than the one that is shown, as { kind, value }. */
  async choose() {
    const { random, panel } = this;
    const shown = shownOf(this.seen, ISA.id);
    const kind = random.pick(['run', 'run', 'every', 'kin']);
    let value;
    if (kind === 'run') {
      value = random.pick(shown.run === 'running' ? ['paused', 'stopped'] : shown.run === 'paused' ? ['running', 'stopped'] : ['running']);
      await panel.tap({ running: 'play', paused: 'pause', stopped: 'stop' }[value]);
    } else if (kind === 'every') {
      value = shown.every === 15 ? 60 : 15;
      await panel.slide(value === 15 ? 'Home' : 'End');
    } else {
      value = KINS.find(({ id }) => id !== shown.kin).id;
      await panel.frame.selectOption('#kin', value);
    }
    this.did.push(`tapped ${value}`);
    return { kind, value, current: ISA.id };
  }

  /** What may happen after the tap: when the panel is closed, if it is, and what another device chooses. */
  planOf(reads) {
    const { random } = this;
    return {
      reads,
      closedAt: reads.at > 0 && random.is(0.35) ? random.pick(CLOSED_AT) : Infinity,
      between: reads.at > ELSEWHERE_AT && random.is(0.4) ? elsewhere(random, START + 2 * MINUTE) : {},
    };
  }

  /** The tap, and the 9 s after it with all that happens in them. */
  async tap(reads) {
    const { seen, isFresh } = this;
    const plan = this.planOf(reads);
    const { closedAt, between } = plan;
    const tap = await this.choose();
    const tappedAt = this.t;
    const isWaiting = !isFresh && Object.keys(savedAlong(tap, { seen, isFresh: true })).length > 0;
    await this.follow([
      [closedAt, () => this.closePanel(isWaiting && reads.at > closedAt)],
      [MOMENT, () => this.checkMoment(tap, { isWaiting: isWaiting && reads.at > MOMENT, isClosed: closedAt < MOMENT })],
      [ELSEWHERE_AT, () => this.put(between, 'after the tap')],
      [reads.then ?? Infinity, () => this.panel.setTrouble({})],
      [LONGEST_TRY + SECOND, () => {}],
    ]);
    const { right, names } = this.rightAfter(tap, plan);
    await this.check(tap, { right, names, tappedAt });
    if (closedAt < Infinity) return;
    const isLost = isWaiting && reads.at === Infinity;
    // Without a reading that a save waits for, the next one comes a minute after the one before.
    const isUnread = isLost || (!isWaiting && (this.hasFailed || reads.at === Infinity));
    const known = isUnread ? withSaved(seen, { ...(isFresh && savedAlong(tap, { seen, isFresh })), [tap.kind]: tap.value }) : right;
    await this.checkNotice(toldAbout(tap, { seen, known, isLost, isUnread }));
    await this.panel.setTrouble({});
    for (let n = 0; n < 3; n += 1) await this.pass(25 * SECOND);
    await this.check(tap, { right, names: [], tappedAt });
    await this.checkNotice(toldAbout(tap, { seen, known: right, knownThen: known, isLost, isUnread: false }));
    await this.checkShown(right);
  }

  /** What the files must hold in the end, and the names of those that the panel saves. */
  rightAfter(tap, { reads, closedAt, between }) {
    const { seen, held, isFresh } = this;
    const along = savedAlong(tap, { seen, isFresh: true });
    const tapped = { [tap.kind]: tap.value };
    const files = { ...withSaved(held, isFresh ? { ...along, ...tapped } : tapped), ...between };
    const isRead = reads.at < closedAt; // never read: both without an end
    const later = isFresh ? {} : savedAlong(tap, { seen, isFresh, found: isRead ? files : null });
    this.count({ along, later, isRead, isClosed: closedAt < Infinity });
    return { right: withSaved(files, later), names: Object.keys({ ...tapped, ...(isFresh ? along : later) }).map(nameOf) };
  }

  /** Things that happen so many ms after now. */
  async follow(events) {
    const from = this.t;
    for (const [at, happen] of events.filter((event) => event[0] < Infinity).sort((a, b) => a[0] - b[0])) {
      while (this.t < from + at) await this.pass(Math.min(SECOND, from + at - this.t));
      await happen();
    }
  }

  async closePanel(isWaiting) {
    const said = await closeAndTell(this.panel);
    this.did.push('closed');
    if (isWaiting && said !== 'Saving') this.wrong(`it said "${said}" when it was closed, and not all was saved`);
  }

  async checkMoment({ kind, value }, { isWaiting, isClosed }) {
    const files = await this.panel.choices();
    if (!isRight(kind, { files, right: withSaved({}, { [kind]: value }) })) this.wrong(`the tapped choice did not go out at the tap: ${JSON.stringify(files)}`);
    if (isClosed || !isWaiting) return;
    const { title } = await readTexts(this.panel);
    if (title !== 'Saving') this.wrong(`it says "${title}" while something may still have to be saved`);
  }

  count({ along, later, isRead, isClosed }) {
    const rest = this.isFresh ? 0 : Object.keys(along).length;
    totals['taps after waking'] += 1;
    totals['on an old reading'] += !this.isFresh;
    totals['with something along'] += rest > 0;
    totals['files that needed it no more'] += isRead ? rest - Object.keys(later).length : 0;
    totals['without a reading'] += rest > 0 && !isRead;
    totals['closed after the tap'] += isClosed;
  }

  /** What went out since the last look, and what the files hold. */
  async check({ kind }, { right, names, tappedAt }) {
    const sent = (await this.panel.heard()).filter(({ kin }) => kin === 'files.write');
    const paths = sent.map(({ path }) => path);
    if (String([...paths].sort()) !== String([...names].sort())) this.wrong(`it saved ${paths}, right is ${names}`);
    if (!this.isFresh && paths.length && paths[0] !== nameOf(kind)) this.wrong(`${paths[0]} went out before the tapped choice`);
    for (const { path, at } of sent) if (at > tappedAt + LONGEST_TRY) this.wrong(`${path} went out ${(at - tappedAt) / SECOND} s after the tap`);
    const files = await this.panel.choices();
    const wrong = KINDS.filter((one) => !isRight(one, { files, right }));
    if (wrong.length) this.wrong(`${wrong.map(nameOf)} hold ${JSON.stringify(files)}, right is ${JSON.stringify(right)}`);
  }

  async checkNotice(told) {
    const { title, 'notice-text': notice } = await readTexts(this.panel);
    if (title === 'Saving') this.wrong('it says Saving, and nothing more goes out');
    const says = Object.values(TOLD).find((words) => notice.includes(words));
    if (says !== told || (!told && notice)) this.wrong(`the notice is "${notice}", right is one with "${told}"`);
  }

  async checkShown(files) {
    const { run, every, kin } = shownOf(files, ISA.id);
    const shown = { ...await readChoice(this.panel), kin: await this.panel.frame.inputValue('#kin') };
    if (JSON.stringify(shown) !== JSON.stringify({ run, every, kin })) this.wrong(`it shows ${JSON.stringify(shown)}, the files hold ${JSON.stringify({ run, every, kin })}`);
  }
}
