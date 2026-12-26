// Everything real together, except Kindroid itself: the panel in a browser, `node main.js` and the official `kin`, all on one
// platform over HTTP. Hours of starts pass with outages, buttons and tests with the Kin. After every start the panel, the
// files and the questions that the platform received must tell the same, and what the rules in model.mjs say.
//
// Each day also has a long failure, in which Play alone ends the safety lock at any moment; hours with a panel that was opened
// from a group chat without the chosen Kin, and with one that never gets the list of Kins; and phones that sleep with a choice
// on its way while the other panel chooses. The platform, the starts and the rules of such a day are in e2e-day.mjs.
//
// With `--sleep` each life is two nights of a Kin that sleeps instead, with the rests between its answers (e2e-sleep.mjs).
// With `--notes` a pretend module wants notes for the Kin too, and the buttons must move them (e2e-notes.mjs).
import { FILES } from '../../src/core/saved.js';
import { withModule } from './app-copy.mjs';
import { officialKin, openHome } from './app-process.mjs';
import { readTexts } from './browser.mjs';
import { Day, FROM } from './e2e-day.mjs';
import { NOTE_COUNTS, moveNotes } from './e2e-notes.mjs';
import { NIGHT_COUNTS, eveningOf, liveNights } from './e2e-sleep.mjs';
import { EVERY, MINUTE, QUARTER } from './model.mjs';
import { inParallel } from './parallel.mjs';
import { APP, openPart } from './part.mjs';
import { loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 4, hours: 12, notes: false, sleep: false }, { shown: 12 });
if (part.notes && part.sleep) throw new Error('--notes replaces the note of the sleep, so it does not go with --sleep');
const QUARTERS = (part.hours * 60 * MINUTE) / QUARTER;

const SECOND = 1000;
const FASTEST_START = 5 * SECOND; // after the quarter hour
const SLOWEST_START = 110 * SECOND;
const LEFT_ALONE = 6 * MINUTE; // after a quarter hour: then the person may do something, and no start is near
const SEEN = MINUTE + SECOND; // the panel has read its files once more
const LONGEST_TRY = 8 * SECOND; // from the tap to the last try of a save
const LOOKS = 50;
const MOST_MORE = 60; // quarter hours after a day

/** What a person does one after the other. */
const HABITS = [['slide'], ['pause', 'play'], ['stop', 'play'], ['choose'], ['play']];
const BUTTONS = [['pause', 'play'], ['stop', 'play']];
const LONG_FAILURE = { names: ['denied', 'connection', 'updating'], quarters: 12 };
/** What each day has, from which share of it on. */
const PLAN = [
  [0.02, (life) => life.failForLong()], [0.2, (life) => life.fallAsleep()],
  [0.33, (life) => life.moveTo(FROM.GROUP)], [0.5, (life) => life.moveTo(FROM.NO_LIST)], [0.55, (life) => life.failForLong()],
  [0.7, (life) => life.moveTo(FROM.CHAT)], [0.72, (life) => life.fallAsleep()], [0.85, (life) => life.fallAsleep()],
];
/**
 * The choices that a phone may have on their way when it falls asleep, by what the app does. Of two buttons the first is saved,
 * and Kindroid refuses the second within the same second; one alone is refused.
 */
const ON_THEIR_WAY = {
  running: [['pause', 'stop'], ['pause'], ['stop'], ['slide'], ['choose']],
  paused: [['play'], ['stop'], ['slide'], ['choose']],
  stopped: [['play'], ['slide'], ['choose']],
};
const NOTES_FROM = 0.3; // of the day
const SLEEPS = [0, 1, 3, 8]; // quarter hours, after some seconds
const isButton = (what) => !['slide', 'choose'].includes(what);

const WITH_PLACE = 'questions with the saved place';
const WITHOUT_PLACE = 'questions without it, because place.json came too late';
const timesOf = (presses) => Object.fromEntries(presses.map((what) => [`times "${what}"`, 0]));
/** What only a usual day has. */
const DAY_COUNTS = {
  'tests with the Kin': 0, ...timesOf([...new Set(HABITS.flat())]),
  'choices from a group chat': 0, 'choices without a list of Kins': 0, 'phones that slept': 0,
};
const totals = {
  hours: 0, starts: 0, sends: 0, questions: 0, 'starts in trouble': 0,
  ...(part.sleep ? { ...timesOf(['play', 'pause', 'slide']), ...NIGHT_COUNTS } : DAY_COUNTS),
  [WITH_PLACE]: 0, [WITHOUT_PLACE]: 0, ...(part.notes && NOTE_COUNTS),
};
/** When the person presses Play to end a lock. */
const WHEN = { ANY: 'any time', BEFORE: 'just before a quarter hour', AFTER: 'just after one', TRY: 'while a try is out' };
/** In every other lock it is while a try is out, the one that waits the longest, and in the rest it is one of these after the other. */
const WISHES = [WHEN.ANY, WHEN.BEFORE, WHEN.AFTER, 'never'];
const plays = Object.fromEntries(Object.values(WHEN).map((when) => [`of them ${when}`, 0]));
const FROM_ELSEWHERE = { [FROM.GROUP]: 'choices from a group chat', [FROM.NO_LIST]: 'choices without a list of Kins' };

/** When to press Play, lock by lock. */
function* wishesOf(seed) {
  for (let n = seed; ; n += 1) {
    yield WHEN.TRY;
    yield WISHES[n % WISHES.length];
  }
}

class Life extends Day {
  constructor(seed, stage) {
    super(seed, stage);
    // `toPress`: what the person is about to press. `wish`: when to press Play in this lock, of the `wishes`. `phone`: the one
    // that sleeps, if any. `plan`: what is still to come
    const acts = part.notes ? [...PLAN, [NOTES_FROM, (life) => life.moveNotes()]].sort(([a], [b]) => a - b) : PLAN;
    const plan = acts.map(([share, act]) => ({ from: Math.floor(share * QUARTERS), act }));
    Object.assign(this, { toPress: [], wish: null, wishes: wishesOf(seed), phone: null, plan });
  }

  // What the person does

  /** Another Kin than the chosen one, as the panel offers it, or none. */
  otherKin() {
    if (this.from === FROM.NO_LIST) return null;
    const isOffered = ({ id }) => this.from !== FROM.GROUP || this.group.includes(id);
    return this.platform.kins.filter(isOffered).find(({ id }) => id !== this.model.kin) ?? null;
  }

  canPress(what) {
    if (what === 'choose') return this.otherKin() !== null;
    return what !== 'play' || this.isAttachedOnPanel() !== false; // the panel asks to choose an attached Kin first
  }

  /** The next thing on a panel: a button, the slider by one step, or the other Kin. Returns what it is in the model. */
  async touch(panel, what) {
    const { model, t } = this;
    if (what === 'slide') {
      const isUp = model.every === EVERY[0] || (model.every < EVERY.at(-1) && this.random.is(0.5));
      await panel.slide(isUp ? 'ArrowRight' : 'ArrowLeft');
      const every = EVERY[EVERY.indexOf(model.every) + (isUp ? 1 : -1)];
      return () => model.slide(every, t);
    }
    if (what === 'choose') {
      const { id } = this.otherKin();
      await panel.frame.selectOption('#kin', id);
      return () => model.choose(id, t);
    }
    await panel.tap(what);
    return () => model[what](t);
  }

  async press(what) {
    const choose = await this.touch(this.panel, what);
    choose();
    totals[`times "${what}"`] += 1;
    if (this.from in FROM_ELSEWHERE) totals[FROM_ELSEWHERE[this.from]] += 1;
    await this.panel.settled(); // what is saved at the press itself
    for (let n = 0; n < 3; n += 1) await this.pass(this.t + SECOND); // what Kindroid refused is saved a moment later
    await this.check();
  }

  async pressNext() {
    if (this.toPress.length === 0) this.toPress = this.random.pick(HABITS).slice();
    if (this.canPress(this.toPress[0])) await this.press(this.toPress.shift());
  }

  /** Whether the person now presses Play alone, because the lock holds. Each lock has its own moment for it, or none. */
  wantsPlay(when) {
    if (this.model.run !== 'running' || !this.model.lockHolds()) {
      this.wish = null;
      return false;
    }
    this.wish ??= this.wishes.next().value;
    return this.wish === when && !this.trouble.isPanelLost && this.canPress('play') && (when === WHEN.TRY || this.random.is(0.7));
  }

  async playAgain(when) {
    await this.press('play');
    this.notePlay(when);
  }

  notePlay(when) { plays[`of them ${when}`] += 1; }

  async pressTest() {
    const before = this.platform.files.get(FILES.STATE);
    totals['tests with the Kin'] += 1;
    await this.panel.tap('test-kin');
    const light = await this.soon(this.panel, async () => (await readTexts(this.panel))['test-kin-result']);
    this.same('state.json after a test', this.platform.files.get(FILES.STATE), before);
    this.same('the light of the test', light, this.lightOfTest());
  }

  /** What `look` finds once it finds something. On a busy computer a tap takes a while to reach the platform. */
  async soon(panel, look) {
    for (let n = 0; n < LOOKS; n += 1) {
      await panel.settled();
      const found = await look();
      if (found) return found;
    }
    return null;
  }

  lightOfTest() {
    const { leaves } = this.troubleNow();
    if (!leaves) return 'green';
    return leaves === 'person' ? 'red' : 'yellow';
  }

  // The plan of the day

  /** Every question fails for hours while the app runs. */
  async failForLong() {
    if (this.model.run !== 'running' && this.canPress('play')) await this.press('play');
    await this.begin(this.random.pick(LONG_FAILURE.names), LONG_FAILURE.quarters);
  }

  /** The buttons move the notes, with nothing wrong meanwhile. */
  async moveNotes() {
    await this.begin('none', MOST_MORE);
    await this.pass(this.t + SEEN); // the panel sees that the trouble is over
    await moveNotes(this);
    this.left = 0;
  }

  async moveTo(from) {
    await this.openFrom(from);
    await this.check();
    if (from === FROM.CHAT) return;
    this.toPress = this.model.run === 'running' ? this.random.pick(BUTTONS).slice() : ['play', 'pause'];
    while (this.toPress.length) await this.pressNext();
  }

  /** Another device falls asleep with a choice on its way, and meanwhile the person chooses the same kind of thing on the panel. */
  async fallAsleep() {
    const { model, random } = this;
    const [first, second] = random.pick(ON_THEIR_WAY[model.run].filter(([what]) => this.canPress(what)));
    const panel = await this.openAnother();
    this.isRefusing = !second;
    const choose = await this.sendFrom(panel, first);
    this.isRefusing = false;
    if (second) {
      choose();
      await this.sendFrom(panel, second);
    }
    await panel.sleep();
    this.phone = { panel, what: second ?? first, sleepsFor: random.pick(SLEEPS) };
    await this.pass(this.t + SEEN); // the other panel has read what was saved of it
    await this.chooseElsewhere(first);
    await this.pass(this.t + LONGEST_TRY + random.below(MINUTE));
    await this.wakeInTime();
  }

  /** A choice on another panel, until its first try has come to the platform. */
  async sendFrom(panel, what) {
    const { calls } = this.platform;
    const before = calls.length;
    const choose = await this.touch(panel, what);
    const isSent = await this.soon(panel, () => calls.slice(before).some(({ call }) => call === 'write'));
    if (!isSent) this.wrong(`"${what}" on a second panel was not sent at the tap`);
    await panel.settled();
    return choose;
  }

  async chooseElsewhere(what) {
    const buttons = this.model.run === 'running' ? ['pause', 'stop'] : ['play'];
    const same = isButton(what) ? this.random.pick(buttons) : what;
    if (this.canPress(same)) await this.press(same);
  }

  /** The phone wakes up when its time has come and Kindroid answers it. */
  async wakeInTime() {
    if (!this.phone) return;
    this.phone.sleepsFor -= 1;
    if (this.phone.sleepsFor < 0 && !this.trouble.isPanelLost) await this.wakePhone();
  }

  async wakePhone() {
    const { panel, what } = this.phone;
    const { calls, files } = this.platform;
    const [before, saved] = [calls.length, JSON.stringify([...files])];
    await panel.wake(this.t);
    for (let ms = 0; ms < 2 * LONGEST_TRY; ms += SECOND) await panel.jump(SECOND);
    const late = calls.slice(before).filter(({ call }) => call === 'write').map(({ path, body }) => `${path} ${body}`);
    if (late.length) this.wrong(`a phone that slept with "${what}" on its way saved ${late}`);
    if (JSON.stringify([...files]) !== saved) this.wrong(`a phone that slept with "${what}" on its way changed the files`);
    if (!this.trouble.isPanelLost) await this.checkChoice(panel, ` of the phone that slept with "${what}" on its way`);
    await panel.close();
    this.phone = null;
    totals['phones that slept'] += 1;
  }

  // The hours

  /** The quarter hour itself: the start, and a Play that may come just before it, just after it, or while its try is out. */
  async start() {
    const { random } = this;
    const slot = this.t - (this.t % QUARTER) + QUARTER;
    if (this.wantsPlay(WHEN.BEFORE)) {
      await this.pass(slot - SECOND);
      await this.playAgain(WHEN.BEFORE);
    }
    await this.pass(slot);
    const isKnown = await this.changeTrouble();
    if (isKnown && this.wantsPlay(WHEN.AFTER)) {
      await this.pass(slot + random.pick([0, SECOND]));
      await this.playAgain(WHEN.AFTER);
    }
    await this.pass(slot + FASTEST_START + random.below(SLOWEST_START - FASTEST_START));
    const isTry = isKnown && this.model.isDue(this.t) && this.wantsPlay(WHEN.TRY);
    await super.start(isTry ? { call: this.name === 'detached' ? 'kins' : random.pick(['kins', 'ask']), act: () => this.playDuringTry() } : {});
    await this.pass(this.t + SEEN);
    await this.check();
    await this.pass(slot + LEFT_ALONE);
  }

  async playDuringTry() {
    const choose = await this.touch(this.panel, 'play');
    await this.panel.settled();
    this.notePlay(WHEN.TRY);
    return choose;
  }

  async quarter(n) {
    this.notes?.mayChange();
    await this.start();
    if (this.trouble.isPanelLost) return;
    await this.wakeInTime();
    if (this.wantsPlay(WHEN.ANY)) await this.playAgain(WHEN.ANY);
    if (this.random.is(0.35)) await this.pressNext();
    if (this.random.is(0.1)) { await this.pressTest(); await this.check(); }
    if (this.plan.length && n >= this.plan[0].from && !this.phone) await this.plan.shift().act(this);
  }

  /** The day goes on, with nothing wrong, until the Kin was asked about a saved place with it and without it. */
  async askOfPlace() {
    if (this.places.late > 0) return;
    await this.begin('none', MOST_MORE);
    await this.pass(this.t + SEEN); // the panel sees that the trouble is over
    if (this.model.run !== 'running') await this.press('play');
    for (let n = 0; n < MOST_MORE - 1 && this.places.late === 0; n += 1) await this.start();
  }

  /** The day goes on until a Play ended a lock, when none did in any day so far: that is not left to chance. */
  async endLock() {
    const hasEnded = () => Object.values(plays).some((times) => times > 0);
    if (hasEnded()) return;
    await this.begin('denied', MOST_MORE);
    await this.pass(this.t + SEEN); // the panel sees that the trouble before is over
    if (this.model.run !== 'running') await this.press('play');
    for (let n = 0; n < MOST_MORE - 1 && !hasEnded(); n += 1) {
      await this.start();
      if (this.model.lockHolds()) await this.playAgain(WHEN.ANY);
    }
  }

  async live() {
    await this.open();
    await this.press('play');
    for (let n = 0; n < QUARTERS; n += 1) await this.quarter(n);
    if (this.phone) await this.wakePhone();
    await this.endLock();
    await this.askOfPlace();
    totals.hours += part.hours;
  }

  async sleepTwice() {
    await this.open();
    await liveNights(this);
  }

  async close() {
    await this.phone?.panel.close();
    await super.close();
  }
}

const app = await loadApp(part.app);
const kin = officialKin();
const copy = part.notes ? await withModule(part.app) : null;
let [judged, knownDays] = [0, 0];
await inParallel(Array.from({ length: part.worlds }, (_, i) => part.seed + i), async (seed) => {
  const home = openHome(kin);
  const folder = copy?.folder ?? part.app;
  const evening = part.sleep ? eveningOf(seed) : null;
  const life = new Life(seed, { app, folder, home, totals, withNotes: part.notes, evening, note: (what) => part.note(seed, what) });
  await (part.sleep ? life.sleepTwice() : life.live()).catch((error) => life.wrong(`it threw ${error.stack}`));
  await life.close();
  home.remove();
  judged += life.judged;
  knownDays += life.sleep?.knownDays ?? 0;
  totals[WITH_PLACE] += life.places.known;
  totals[WITHOUT_PLACE] += life.places.late;
});
copy?.remove();
const ended = Object.values(plays).reduce((a, b) => a + b);
const byWords = { 'answers judged without a yes or no': judged };
if (part.sleep) part.finish(totals, { ...byWords, 'of the statuses with the day before midnight, which is known': knownDays });
else part.finish({ ...totals, 'Plays that ended a lock': ended }, { ...plays, ...byWords });
