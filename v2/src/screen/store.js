// What the panel knows: the three choices of the person, the record of the run, and the connection. No page elements here.
import { RUN } from '../core/clock/config.js';
import { readState } from '../core/clock/records.js';
import { joined, readChosenKin, readInterval, readRun } from '../core/clock/settings.js';
import { FILES } from '../core/saved.js';
import { Choice, opened } from './choice.js';
import { ANSWER_MS } from './config.js';
import { aheadBy, isHeld, kindroidTime, stateNow } from './view.js';

// The kinds of choice, by what they are called in a patch, and the contents of each file after a choice at a time.
// `since` starts a new count: Play after Stop or during the safety lock, or another Kin. `changedAt` keeps it: Play after
// Pause, or the slider.
const RUN_KIND = { key: 'run', path: FILES.RUN, readFile: readRun, isButton: true };
const INTERVAL_KIND = { key: 'intervalMin', path: FILES.INTERVAL, readFile: readInterval };
const KIN_KIND = { key: 'kinId', path: FILES.CHOSEN_KIN, readFile: readChosenKin };
const AFTER = {
  run: (old, run, at, isLocked) => {
    if (run !== RUN.RUNNING) return { ...old, run };
    return { ...old, run, [isLocked || old.run === RUN.STOPPED ? 'since' : 'changedAt']: at };
  },
  intervalMin: (old, intervalMin, at) => ({ ...old, intervalMin, ...(intervalMin !== old.intervalMin && { changedAt: at }) }),
  kinId: (old, kinId, at) => ({ ...old, kinId, ...(kinId !== old.kinId && { since: at }) }),
};

export class Store {
  /** `now()` in ms; `changed()` is called after every change of what the panel knows, `tried()` after every reading. */
  constructor({ bridge, now, changed, tried = () => {} }) {
    this.bridge = bridge;
    this.now = now;
    this.tried = tried;
    this.changed = () => { this.settle(); changed(); };
    // A reading that is on its way may have begun too early.
    const reread = () => { Promise.resolve(this.reading).then(() => this.refresh()); };
    const choiceOf = (kind) => new Choice(kind, { bridge, now, changed: () => this.changed(), reread });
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

  /** Whether the safety lock holds the sends now. */
  get isLocked() {
    const { settings, readAt, ahead } = this;
    const now = this.now();
    return isHeld({ settings, state: stateNow(this.state, { readAt, now, ahead }), now, ahead });
  }

  setKins({ kins, current, isGroup }) {
    Object.assign(this, { kins, current, isGroup });
    const { failed } = this.chosenKin;
    const isDetached = failed && !isGroup && !kins.some(({ id }) => id === failed.content.kinId);
    if (isDetached) this.chosenKin.failed = null; // it cannot be chosen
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
   * along when none was saved yet, and begins a new count while the safety lock holds. All three are saved, as they are shown,
   * when the app cannot go by the files as they are: one is damaged, or it runs without a Kin.
   */
  change(patch, shownKinId = null) {
    const { settings, isLocked } = this;
    if (!settings) return;
    const at = new Date(kindroidTime(this.now(), this)).toISOString();
    const isPlay = patch.run === RUN.RUNNING;
    const isAll = this.settingsDamaged || settings.run !== this.run.content.run;
    const shown = (choice) => ({ ...choice.content, [choice.key]: settings[choice.key] });
    // A Play goes last, and anything else after a Stop: nothing is sent by choices that are only half saved.
    for (const choice of isPlay ? [...this.choices].reverse() : this.choices) {
      const { key } = choice;
      if (key in patch) {
        choice.failed = null; // a new choice replaces only one of its own kind
        choice.save(AFTER[key](shown(choice), patch[key], at, isLocked));
      } else if (choice === this.chosenKin && isPlay && !settings.kinId && shownKinId) {
        choice.save(AFTER.kinId(shown(choice), shownKinId, at), (isRefused) => this.failPlay(isRefused));
      } else if (isAll) choice.save(shown(choice));
    }
    this.changed();
  }

  /** The Kin that a Play took along was not saved: then it is the Play that failed, unless another button came after it. */
  failPlay(isRefused) {
    if (this.run.content.run === RUN.RUNNING) this.run.fail(this.run.content, isRefused);
  }

  /** Forgets the choices that failed and are saved after all. */
  settle() {
    for (const choice of this.choices) {
      if (choice.failed && choice.isMended && !(choice === this.run && this.isPlayMissing)) choice.failed = null;
    }
  }

  /** Whether a Play that failed did nothing yet in a file that says running: without a Kin, or in the count that is locked. */
  get isPlayMissing() {
    const { failed, saved } = this.run;
    if (failed.content.run !== RUN.RUNNING) return false;
    return !this.chosenKin.saved.kinId || (this.isLocked && failed.content.since !== saved.since);
  }

  /** Try again: the choices that failed or, without one, the reading. */
  retry(shownKinId) {
    if (this.failed) {
      this.change(this.failed.patch, shownKinId);
      return;
    }
    this.kinsAskedAt = null;
    this.refresh();
    this.changed();
  }
}
