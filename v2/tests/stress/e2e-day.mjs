// A day of e2e.mjs: one platform with the panel in a browser, `node main.js` and the official `kin`, what can go wrong with
// them, and what the rules in model.mjs make of it. What the person does in that day is in e2e.mjs.
//
// The clock of the panel stands still while the app runs. The clock of the app is moved to the same day (preload.mjs), but
// runs at its real pace: only the time between two starts is left out.
import { FILES } from '../../src/core/saved.js';
import { answersOf } from './answers.mjs';
import { nameIn, openNetPanel, promisesIn, readChoice, readTexts, whoseSend } from './browser.mjs';
import { NotesOfDay } from './e2e-notes.mjs';
import { SleepOfDay, habitOf } from './e2e-sleep.mjs';
import { TITLES, isKnownGone, rightLight } from './light-model.mjs';
import { MINUTE, Model, QUARTER } from './model.mjs';
import { chance, iso } from './part.mjs';
import { PlaceRead } from './place-read.mjs';
import { FAULTS, openPlatform } from './platform.mjs';
import { DREAMING, WAKING, clockAt, topicOf as subjectOf } from './sleep-model.mjs';
import { KINS, PRIVATE, settingsIn } from './world.mjs';

const FIRST = Date.parse('2026-09-01T00:02:00Z');
const LONGEST_JUMP = 5 * MINUTE;
const LIST_LATE = 9000; // the panel waits 8 s for the list of Kins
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

/** Where a panel is opened from. In a group it is told only of the group's Kins; without a list it is never told of any. */
export const FROM = { CHAT: 'chat', GROUP: 'group', NO_LIST: 'no list' };
const GROUP = { group: { id: 'g1', name: `${PRIVATE} friends` } };
/** What the panel says of the Kins in its notice when it cannot know whether the chosen one is attached. */
const UNKNOWN_KINS = { [FROM.GROUP]: 'only sees the Kins of that group that use this app', [FROM.NO_LIST]: 'did not give the list of Kins' };
const GONE = 'The chosen Kin was detached';

const READY = '{"ready":"yes"}';
const topicOf = (question) => (question.includes('"ready"') ? 'test' : subjectOf(question));
const isClockAsk = ({ call, body }) => call === 'ask' && topicOf(body.question) === 'place';
/** How the panel calls what is saved of the place or the outfit, by its `status`. */
const CARDS = { confirmed: 'confirmed', unconfirmed: 'not confirmed', changed: 'changed' };
const LONGEST_RUN = 2 * MINUTE;
const NO_BUTTON = 'no button'; // while the lock or a rest holds, none looks pressed

const isoOrNull = (t) => t && iso(t);

export class Day {
  /**
   * `app`: the parts of the app (loadApp) in `folder`. `home`: where it runs, and nothing else does. `note(what)` tells of a
   * failure, `totals` counts. `withNotes`: whether a pretend module wants notes; then `folder` is a copy of the app that has it.
   * `evening`: { tz, t }, for a Kin that sleeps: its zone, and when the life begins.
   */
  constructor(seed, { app, folder, home, note, totals, withNotes = false, evening = null }) {
    const random = chance(seed);
    const { tz, t } = evening ?? { tz: 'UTC', t: FIRST + random.below(2 * 96) * QUARTER };
    Object.assign(this, { app, folder, home, note, totals, random, tz, t, model: new Model({ every: 30 }), told: new Set() });
    Object.assign(this, { trouble: TROUBLES.none, name: 'none', left: 0, runs: 0, shiftMs: null, from: FROM.CHAT, group: [] });
    // `answers`: what the Kin says and what is saved of it. `said`: its answers in this start. `placeRead`: how place.json is
    // read in this start, null in a test with the Kin. `places`: the questions about a saved place, with it and without it.
    Object.assign(this, { answers: answersOf(seed), said: {}, placeRead: null, places: { known: 0, late: 0 } });
    // `last`: the last send. `isHeldOnPanel`: whether the lock or a rest held when the panel last read its files. `isRefusing`: whether
    // no save of a panel is taken. `onCall(call)`: a promise that this call of the run waits for, or null.
    Object.assign(this, { last: null, isHeldOnPanel: false, isRefusing: false, onCall: () => null });
    this.notes = withNotes ? new NotesOfDay(chance(seed), { totals, wrong: (what) => this.wrong(what) }) : null;
    this.sleep = evening ? new SleepOfDay(this) : null;
    if (evening) this.answers.place.habit = habitOf(seed);
  }

  /** The same thing is told once a day. */
  wrong(what) {
    if (!this.told.has(what)) this.note(`${iso(this.t).slice(0, 19)}, trouble: ${this.name}, from a ${this.from}: ${what}`);
    this.told.add(what);
  }

  same(name, said, right) { if (String(said) !== String(right)) this.wrong(`${name}: ${said}, the rules say ${right}`); }

  async open() {
    this.platform = await openPlatform({ kins: KINS, files: this.model.files() }); // the Kin is chosen already
    Object.assign(this.platform, {
      reply: (body) => this.answer(body),
      fault: (call) => this.faultOf(call),
      given: (kins) => (this.from === FROM.GROUP ? { kins: kins.filter(({ id }) => this.group.includes(id)), current: GROUP } : { kins }),
      onAction: (event) => this.testKin(event),
      now: () => (this.shiftMs === null ? this.t : Date.now() + this.shiftMs),
    });
    await this.openFrom(FROM.CHAT);
  }

  /** The panel is closed, and opened again from another place. The group that it may be opened from is one without the chosen Kin. */
  async openFrom(from) {
    Object.assign(this, { from, group: KINS.map(({ id }) => id).filter((id) => id !== this.model.kin) });
    const before = this.panel;
    this.panel = await this.openAnother();
    await before?.close();
    await this.pass(this.t + LIST_LATE);
  }

  /** A panel on another device, that shows the same. */
  async openAnother() {
    const onError = (message) => this.wrong(`an error in the page: ${message}`);
    const panel = await openNetPanel(this.folder, this.platform, { t: this.t, look: { timezoneId: this.tz }, onError });
    await panel.settled();
    return panel;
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
    const env = { ...platform.envOf(name), ...this.notes?.env(), TZ: this.tz, STRESS_SHIFT_MS: this.shiftMs };
    const { said } = await this.home.run(this.folder, { event, env });
    this.shiftMs = null;
    const calls = platform.calls.slice(before).filter(({ by }) => by === 'run');
    const end = calls.findLast(({ call }) => call === 'end')?.body;
    if ((said + JSON.stringify(end ?? '')).includes(PRIVATE)) this.wrong(`private text in a log or in kin end: ${said}`);
    return { calls, end };
  }

  // The trouble

  faultOf(call) {
    if (call.by === 'panel') {
      if (call.call === 'kins' && this.from === FROM.NO_LIST) return FAULTS[500];
      if (call.call === 'write' && this.isRefusing) return FAULTS[503];
    }
    const fault = this.trouble.fault?.(call);
    const waits = call.by === 'run' ? [this.onCall(call.call), this.placeRead?.until(call)].filter(Boolean) : [];
    return waits.length ? { ...fault, until: Promise.all(waits) } : fault;
  }

  isAttached() { return this.platform.kins.some(({ id }) => id === this.model.kin); }

  /** Whether the chosen Kin is attached, as far as the panel can know: null when it cannot. */
  isAttachedOnPanel() {
    const isAttached = this.isAttached();
    const isListed = isAttached && this.group.includes(this.model.kin);
    if (this.from === FROM.NO_LIST || (this.from === FROM.GROUP && !isListed)) return null;
    return isAttached;
  }

  /** The trouble for the chosen Kin: another one than the detached has none. */
  troubleNow() { return this.trouble.detaches && this.isAttached() ? TROUBLES.none : this.trouble; }

  /** Another trouble, or none, for so many quarter hours. */
  async begin(name, left) {
    Object.assign(this, { name, left, trouble: TROUBLES[name] });
    this.platform.kins = this.trouble.detaches ? KINS.filter(({ id }) => id !== this.model.kin) : KINS;
    if (this.trouble.isDown) this.platform.down();
    else await this.platform.up();
  }

  /** Returns whether the panel still knows all that it can: not when Kindroid or the list of Kins became another one now. */
  async changeTrouble() {
    this.left -= 1;
    const before = this.trouble;
    if (this.left <= 0) {
      const name = this.random.is(0.25) ? this.random.pick(NAMES) : 'none';
      await this.begin(name, 1 + this.random.below(name === 'none' ? 4 : LONGEST_TROUBLE));
    }
    return before === this.trouble || ![before, this.trouble].some(({ isPanelLost, detaches }) => isPanelLost || detaches);
  }

  // A start, and what the rules make of it

  answer({ question, kin }) {
    const topic = topicOf(question);
    if (topic === 'test') return READY;
    if ([WAKING, DREAMING].includes(topic)) return this.sleep.second(question, topic);
    if (topic === 'place') this.checkPlaceRead(kin);
    const what = this.answers[topic].wrongWith(question, kin, topic === 'place' && this.placeRead.isLate);
    if (what) this.wrong(what);
    this.said[topic] = this.answers[topic].answer(kin, topic === 'place' ? this.sleep?.asleep(question) : undefined);
    return this.said[topic].text;
  }

  checkPlaceRead(kin) {
    const what = this.placeRead.question();
    if (what) this.wrong(what);
    if (this.answers.place.isAsked(kin)) this.places[this.placeRead.isLate ? 'late' : 'known'] += 1;
  }

  /**
   * Whether place.json comes too late in the start that begins now: every other time that there is a saved place to ask about,
   * and a send that works. When the person does something during the start, it comes in time.
   */
  isPlaceLate(isAlone) {
    const { isDown, detaches, leaves } = this.troubleNow();
    const { known, late } = this.places;
    const isAsked = this.model.isDue(this.t) && this.answers.place.isAsked(this.model.kin);
    return isAlone && isAsked && !isDown && !detaches && !leaves && known > late;
  }

  /** What the answers of a send that worked leave in the files. */
  checkSaved() {
    for (const [topic, answers] of Object.entries(this.answers)) {
      if (this.said[topic]) answers.after(this.model.kin, this.said[topic], topic === 'place' && this.placeRead.isLate);
      const what = answers.wrongIn(this.platform.files, { from: this.t, to: this.t + LONGEST_RUN });
      if (what) this.wrong(what);
    }
    this.said = {};
  }

  /** How many questions go out. `during()`: what the person did in the model while the try was out. */
  follow(during) {
    const { model } = this;
    const trouble = this.troubleNow();
    if (trouble.isDown || !model.isDue(this.t)) return 0;
    this.totals.sends += 1;
    model.began(this.t);
    const asks = model.isLocked ? Math.min(1, trouble.asks) : trouble.asks;
    during();
    if (trouble.leaves) model.failed(model.last, trouble.leaves);
    else {
      model.replied();
      this.sleep?.replied();
    }
    this.last = { ok: !trouble.leaves, ms: 0, problem: trouble.result ?? null };
    return asks;
  }

  /** A start. While its `call` of Kindroid is out, if one is named, the person does `act()`, which returns what it is in the model. */
  async start({ call: wanted, act } = {}) {
    let acting = null;
    this.onCall = (call) => {
      if (acting || call !== wanted) return null;
      acting = act();
      return acting.catch(() => {}); // it is thrown below
    };
    this.placeRead = new PlaceRead(this.home, this.isPlaceLate(!act));
    this.notes?.before(this.platform);
    this.sleep?.begin();
    const { calls } = await this.run();
    this.notes?.check(this.platform, this.model, calls);
    this.placeRead.end();
    this.onCall = () => null;
    const during = await acting;
    const asked = calls.filter(isClockAsk).length;
    this.totals.starts += 1;
    this.totals.questions += asked;
    this.totals['starts in trouble'] += this.name !== 'none';
    this.same('questions', asked, this.follow(during ?? (() => {})));
    this.checkSaved();
    this.sleep?.end(calls);
    this.placeRead = null;
    if (calls.some(({ call, body }) => call === 'ask' && body.kin !== this.model.kin)) this.wrong('it asked another Kin');
  }

  /** What the platform does with the action of the panel. */
  async testKin(event) {
    const { end } = await this.run({ trigger: 'action', action: event.name, input: event.input });
    return { ok: end?.outcome === 'done', summary: end?.summary };
  }

  // What must be the same

  /** What the buttons and the slider of a panel show. */
  async checkChoice(panel, name) {
    const { model } = this;
    const choice = await readChoice(panel);
    if (!this.trouble.isPanelLost) this.isHeldOnPanel = model.lockHolds() || model.isResting(this.t);
    const run = model.run === 'running' && this.isHeldOnPanel ? NO_BUTTON : model.run;
    this.same(`the buttons and the slider${name}`, [choice.run ?? NO_BUTTON, choice.every], [run, model.every]);
  }

  async check() {
    const { app, model, platform, panel, trouble } = this;
    await this.checkChoice(panel, '');
    const texts = await readTexts(panel);
    const settings = settingsIn(app, platform.files);
    const state = app.readState(platform.files.get(FILES.STATE) ?? null);
    this.same('the choices', [settings.run, settings.intervalMin, settings.kinId], [model.run, model.every, model.kin]);
    this.same('last send in state.json', state.lastSlot, isoOrNull(model.last));
    this.same('failures in state.json', state.failures, model.failures);
    this.same('rest in state.json', state.restUntil, isoOrNull(model.rest));
    if (this.last) this.same('result in state.json', state.log[0].result, this.last.problem ?? 'ok');
    if (this.last) this.same('its Kin in state.json', state.log[0].kinId, model.sent[0].kin);
    const isNew = model.isNewCount();
    if (!trouble.isPanelLost) {
      this.same('next send on the panel', /\d\d:\d\d/.exec(texts.next)?.[0] ?? null, model.next() && clockAt(model.next(), this.tz));
      this.checkKins(texts, state);
      this.checkCards(texts);
      this.checkName(texts);
      this.sleep?.checkPanel(texts);
    }
    this.checkLight(texts, {
      panel: { ok: !trouble.isPanelLost, ms: 0 }, isRunning: model.run === 'running', isAttached: this.isAttachedOnPanel(), saveFailed: false,
      isLocked: model.isLocked && !isNew, isResting: model.isResting(this.t), lastSend: isNew ? null : this.last,
    });
  }

  /** The cards of the place and the outfit tell what is saved. A run that saved it is never said to have failed at that. */
  checkCards(texts) {
    const { place, outfit } = this.answers;
    const [is, wears] = [place, outfit].map(({ byKin }) => byKin[this.model.kin]);
    const titleOf = (record, name) => (record ? `${name} ${CARDS[record.status]}` : `No ${name.toLowerCase()} yet`);
    const cardOf = (id) => `the card of the ${id}, which says "${texts[`${id}-sentence`]}"`; // whether a read failed, or it is only old
    this.same(cardOf('place'), [texts['place-title'], texts.place], [is && !is.place ? 'Place not known' : titleOf(is, 'Place'), is ? is.place?.text ?? 'Not known' : '']);
    this.same(cardOf('outfit'), [texts['outfit-title'], texts.upper], [titleOf(wears, 'Outfit'), wears ? wears.upper?.text ?? 'Not known' : '']);
  }

  /** The last send has the name of its Kin when that is another than the chosen one. A card promises a question only while the app runs. */
  checkName(texts) {
    const { model, platform } = this;
    const { kins } = this.from === FROM.NO_LIST ? { kins: [] } : platform.given(platform.kins);
    if (model.sent.length) this.same('the name in the last send', nameIn(texts['last-result']), whoseSend(model.sent[0].kin, { chosen: model.kin, kins }));
    if (model.run !== 'running') this.same('promises of an app that does not run', promisesIn(texts), []);
  }

  /** What the panel says of the chosen Kin: that it is gone only when it or the record knows it, and what it cannot know. */
  checkKins(texts, state) {
    const isAttached = this.isAttachedOnPanel();
    const isKnown = isAttached === false || (this.from === FROM.GROUP && isAttached === null && isKnownGone(state));
    if (!isKnown && Object.values(texts).some((text) => text.includes(GONE))) this.wrong('the Kin is said to be gone');
    const right = isAttached === null ? UNKNOWN_KINS[this.from] : '';
    const notice = texts['notice-text'];
    if (right ? !notice.includes(right) : notice) this.wrong(`the notice is "${notice}", right is one with "${right}"`);
  }

  checkLight(texts, facts) {
    const [light, reasons] = rightLight(facts);
    const titles = reasons.flatMap((reason) => TITLES[reason] ?? []);
    this.same('light', texts.light, light);
    if (titles.length && !titles.includes(texts['light-title'])) this.wrong(`the light is called ${texts['light-title']}, right is ${titles.join(' or ')}`);
  }

  /** How many answers were no right JSON. */
  get slipped() { return this.answers.place.slipped + this.answers.outfit.slipped; }

  /** How many answers counted by what the Kin wrote, because they left out whether it was the same. */
  get judged() { return this.answers.place.judged + this.answers.outfit.judged; }

  async close() {
    await this.panel?.close();
    this.platform?.close();
  }
}
