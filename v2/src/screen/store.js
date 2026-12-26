// What the panel knows: the three choices of the person, the record of the run, and the connection. No page elements here.
import { RUN } from '../core/clock/config.js';
import { readState } from '../core/clock/records.js';
import { joined, readChosenKin, readInterval, readRun } from '../core/clock/settings.js';
import { FILES } from '../core/saved.js';
import { SECOND_MS } from '../core/time.js';
import { Choice, opened } from './choice.js';
import { ANSWER_MS, FRESH_MS } from './config.js';
import { aheadBy, canPlaySooner, kindroidTime, stateNow } from './view.js';

// The kinds of choice, by what they are called in a patch, and the contents of each file after a choice at a time.
// `since` starts a new count: Play after Stop, during the safety lock or during a rest, or another Kin. `changedAt` keeps
// it: Play after Pause, or the slider.
const RUN_KIND = { key: 'run', path: FILES.RUN, readFile: readRun, isButton: true };
const INTERVAL_KIND = { key: 'intervalMin', path: FILES.INTERVAL, readFile: readInterval };
const KIN_KIND = { key: 'kinId', path: FILES.CHOSEN_KIN, readFile: readChosenKin };
const AFTER = {
  run: (old, run, at, isNewCount) => {
    if (run !== RUN.RUNNING) return { ...old, run };
    return { ...old, run, [isNewCount || old.run === RUN.STOPPED ? 'since' : 'changedAt']: at };
  },
  intervalMin: (old, intervalMin, at) => ({ ...old, intervalMin, ...(intervalMin !== old.intervalMin && { changedAt: at }) }),
  kinId: (old, kinId, at) => ({ ...old, kinId, ...(kinId !== old.kinId && { since: at }) }),
};

/**
 * One file to save. What nobody tapped has `isNeeded()`: whether its file still needs it, by what was read of it last.
 * @typedef {{ choice: Choice, content: object, isNeeded?: () => boolean, giveUp?: (isRefused: boolean) => void }} Save
 */

export class Store {
  /** `now()` in ms; `changed()` is called after every change of what the panel knows, `tried()` after every reading. */
  constructor({ bridge, now, changed, tried = () => {} }) {
    this.bridge = bridge;
    this.now = now;
    this.tried = tried;
    this.changed = () => { this.settle(); changed(); };
    const choiceOf = (kind) => new Choice(kind, { bridge, now, changed: () => this.changed(), reread: () => this.reread() });
    this.run = choiceOf(RUN_KIND);
    this.interval = choiceOf(INTERVAL_KIND);
    this.chosenKin = choiceOf(KIN_KIND);
    this.choices = [this.run, this.interval, this.chosenKin];
    this.state = null; // what the run wrote; null when never read or damaged
    this.readFailed = false;
    this.readAt = null; // when the last good reading began
    this.triedAt = null; // when the last reading began
    this.ping = null; // the last reading: { ok, ms, goodAt }, with the time of the last good one; null before the first
    this.ahead = 0; // how far the phone's clock is known to be ahead of Kindroid's, in ms
    this.kins = null; // null until the page sent the list
    this.current = null; // the Kin whose chat the panel was opened from
    this.isGroup = false; // opened from a group chat: the list has only the Kins of that group
    this.kinsAskedAt = null; // when the list was asked for that has not come
    this.reading = null;
  }

  /** The settings with the choices on their way; null until they were read. */
  get settings() {
    if (!this.choices.every(({ content }) => content)) return null;
    const settings = joined({ run: this.run.content, interval: this.interval.content, chosenKin: this.chosenKin.content });
    return this.settingsDamaged ? { ...settings, run: RUN.STOPPED } : settings; // the app sends nothing then
  }

  get settingsDamaged() { return this.choices.some(({ isUnusable }) => isUnusable); }

  /** The choices that were not saved, or null: { patch, refused }. */
  get failed() {
    const failed = this.choices.filter((choice) => choice.failed);
    if (!failed.length) return null;
    return {
      patch: Object.fromEntries(failed.map((choice) => [choice.key, choice.failed.content[choice.key]])),
      refused: failed.every((choice) => choice.failed.isRefused),
    };
  }

  /** Whether the files were read a short while ago, and no newer reading failed. A clock that went back says nothing: then no. */
  get isFresh() {
    const passed = this.now() - this.readAt;
    return this.readAt !== null && !this.readFailed && passed >= 0 && passed < FRESH_MS;
  }

  /** Whether a Play begins a new count although the app runs: during the safety lock and during a rest. */
  get canPlaySooner() {
    const { settings, readAt, ahead } = this;
    const now = this.now();
    return canPlaySooner({ settings, state: stateNow(this.state, { readAt, now, ahead }), now, ahead });
  }

  /** Takes a list of Kins. The chat it was opened from never changes: a list that does not tell it keeps the one from before. */
  setKins({ kins, current = this.current, isGroup = this.isGroup }) {
    Object.assign(this, { kins, current, isGroup });
    this.changed();
  }

  /** Whether the list of Kins did not come within the longest wait, and none before it. */
  get areKinsMissing() {
    const passed = this.now() - this.kinsAskedAt;
    return this.kins === null && this.kinsAskedAt !== null && (passed < 0 || passed >= ANSWER_MS);
  }

  /** Since when a choice is being saved, or null. */
  get savingSince() {
    const saving = this.choices.filter(({ pending }) => pending);
    return saving.length ? Math.min(...saving.map(({ tappedAt }) => tappedAt)) : null;
  }

  // Reading

  refresh() {
    if (!this.reading) this.reading = this.readFiles();
    return this.reading;
  }

  /** A new reading. One that is on its way may have begun too early, or lost its answers while the phone slept. */
  reread() { Promise.resolve(this.reading).then(() => this.refresh()); }

  async readFiles() {
    const began = this.now();
    const marks = this.choices.map(({ mark }) => mark);
    this.triedAt = began;
    this.kinsAskedAt ??= began;
    this.bridge.askKins();
    try {
      const paths = [FILES.STATE, ...this.choices.map(({ path }) => path)];
      const [state, ...choices] = await Promise.all(paths.map((path) => this.bridge.read(path)));
      this.takeState(opened(readState, state));
      this.choices.forEach((choice, i) => choice.take(choices[i], marks[i]));
      this.readFailed = false;
      this.readAt = began;
      this.takePing({ ok: true, ms: Math.max(0, this.now() - began) });
    } catch {
      this.readFailed = true;
      this.takePing({ ok: false, ms: null });
    }
    this.reading = null;
    this.changed();
    this.tried();
  }

  /** Reads the files for a tap, until it works: true when they were read, false after the longest wait. */
  readNow() {
    const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
    let isOver = false;
    const read = async () => {
      await this.refresh(); // this one may have begun before the phone slept
      while (!this.isFresh && !isOver) {
        if (this.readFailed) await wait(SECOND_MS); // the phone may not be connected again yet
        await this.refresh();
      }
      return this.isFresh;
    };
    return Promise.race([read(), wait(ANSWER_MS).then(() => { isOver = true; return false; })]);
  }

  takeState(state) {
    const startAt = state && state.lastStartAt;
    const isNew = startAt && startAt !== (this.state && this.state.lastStartAt);
    if (isNew) this.ahead = aheadBy(startAt, { missingAt: this.readAt, seenAt: this.now(), ahead: this.ahead });
    this.state = state;
  }

  takePing({ ok, ms }) {
    if (ms > ANSWER_MS) return; // a phone that slept, or a clock that jumped
    this.ping = { ok, ms, goodAt: ok ? this.now() : this.ping && this.ping.goodAt };
  }

  /** The connection test read a file too. When it worked after a reading that failed, the files are read again. */
  takeTest(result) {
    this.takePing(result);
    if (result.ok && this.readFailed) this.refresh();
  }

  // Saving

  /**
   * Saves the choices in `patch`, by their keys, each in its own file. `shownKinId`: the Kin on the screen. A Play takes it
   * along when none was saved yet, and begins a new count during the safety lock and during a rest. All three are saved, as
   * they are shown, when the app cannot go by the files as they are: one is damaged, or it runs without a Kin. `again`: what
   * went along with a tap before and was not saved.
   */
  change(patch, shownKinId = null, again = []) {
    const { settings } = this;
    if (!settings) return;
    const at = new Date(kindroidTime(this.now(), this)).toISOString();
    const shown = (choice) => ({ ...choice.content, [choice.key]: settings[choice.key] });
    /** @type {Save[]} */
    const saves = this.choices.flatMap((choice) => {
      const { key, failed } = choice;
      if (key in patch) return [{ choice, content: AFTER[key](shown(choice), patch[key], at, this.canPlaySooner) }];
      if (again.includes(choice)) return [this.along(choice, failed)];
      return this.alongWith(patch, { choice, settings, content: shown(choice), shownKinId, at });
    });
    for (const choice of this.choices) {
      if (choice.key in patch || again.includes(choice)) choice.failed = null; // a new choice replaces only one of its own kind
    }
    this.saveAll(saves, patch.run === RUN.RUNNING);
  }

  /**
   * The save of a choice of another kind than the tapped one, or none. `content`: how the panel shows it.
   * @returns {Save[]}
   */
  alongWith(patch, { choice, settings, content, shownKinId, at }) {
    if (choice === this.chosenKin && patch.run === RUN.RUNNING && !settings.kinId && shownKinId) {
      const isNeeded = () => choice.isDamaged || !choice.saved.kinId;
      const giveUp = (isRefused) => this.failPlay(isRefused);
      return [{ choice, content: AFTER.kinId(content, shownKinId, at), isNeeded, giveUp }];
    }
    const isAll = this.settingsDamaged || settings.run !== this.run.content.run;
    return isAll ? [this.along(choice, { content, isNeeded: this.needOf(choice, 'kinId' in patch) })] : [];
  }

  /** The save of a choice that nobody tapped. */
  along(choice, { content, isNeeded }) {
    return { choice, content, isNeeded, giveUp: (isRefused) => choice.fail(content, isRefused, isNeeded) };
  }

  /**
   * When a file that is saved along with a tap still needs it: while it is damaged. That of the buttons also while it runs
   * without a Kin, and for as long as nobody has changed it: the panel showed Stopped, and the tap was no Play.
   */
  needOf(choice, isKinTapped) {
    if (choice !== this.run) return () => choice.isDamaged;
    const before = JSON.stringify(choice.saved);
    return () => {
      const { isDamaged, saved } = choice;
      const isWithoutKin = saved.run === RUN.RUNNING && !isKinTapped && !this.chosenKin.saved.kinId;
      return isDamaged || isWithoutKin || (saved.run !== RUN.STOPPED && JSON.stringify(saved) === before);
    };
  }

  /**
   * On a fresh reading all go at the tap: a Play last, and anything else after a Stop, so nothing is sent by choices that are
   * only half saved. On an old one only what was tapped goes, and the rest after a new reading.
   */
  saveAll(saves, isPlay) {
    const along = this.isFresh ? [] : saves.filter(({ isNeeded }) => isNeeded);
    const now = saves.filter((save) => !along.includes(save));
    for (const { choice, content, giveUp } of isPlay ? now.reverse() : now) choice.save(content, giveUp);
    const reading = along.length ? this.readNow() : null;
    for (const save of along) save.choice.saveAfter(reading, save);
    this.changed();
  }

  /** The Kin that a Play took along was not saved: then it is the Play that failed, unless another button came after it. */
  failPlay(isRefused) {
    if (this.run.content.run === RUN.RUNNING) this.run.fail(this.run.content, isRefused);
  }

  /** Whether the Kin that was not saved cannot be chosen any more: it is not attached. A group shows only its own Kins. */
  get isFailedKinGone() {
    const { failed } = this.chosenKin;
    return Boolean(failed && this.kins) && !this.isGroup && !this.kins.some(({ id }) => id === failed.content.kinId);
  }

  /**
   * Forgets the choices that failed and are saved after all, those that nobody tapped and no file needs any more, and a Kin
   * that cannot be chosen.
   */
  settle() {
    if (this.isFailedKinGone) this.chosenKin.failed = null;
    for (const choice of this.choices) {
      const { failed } = choice;
      const isMended = failed && choice.isMended && !(choice === this.run && this.isPlayMissing);
      if (isMended) choice.mend();
      else if (failed && failed.isNeeded && !failed.isNeeded()) choice.failed = null;
    }
  }

  /** Whether a Play that failed did nothing yet in a file that says running: without a Kin, or during the lock or a rest. */
  get isPlayMissing() {
    const { failed, saved } = this.run;
    if (failed.content.run !== RUN.RUNNING) return false;
    return !this.chosenKin.saved.kinId || (this.canPlaySooner && failed.content.since !== saved.since);
  }

  /** Try again: the choices that failed or, without one, the reading. */
  retry(shownKinId) {
    if (this.failed) {
      const again = this.choices.filter(({ failed }) => failed && failed.isNeeded);
      const tapped = this.choices.filter(({ failed }) => failed && !failed.isNeeded);
      this.change(Object.fromEntries(tapped.map(({ key, failed }) => [key, failed.content[key]])), shownKinId, again);
      return;
    }
    this.kinsAskedAt = null;
    this.refresh();
    this.changed();
  }
}
