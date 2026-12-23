// What the panel knows, and the saving of settings.json. No page elements here.
import { RUN } from '../core/clock/config.js';
import { readSettings, readState } from '../core/clock/records.js';
import { SAVE_EVERY_MS } from '../core/kindroid.js';
import { DamagedFile, FILES } from '../core/saved.js';
import { ANSWER_MS, READ_FIRST_MS } from './config.js';
import { aheadBy } from './view.js';

/** The contents of a file, or null when it is damaged. */
export function opened(readFile, text) {
  try { return readFile(text); } catch (error) {
    if (error instanceof DamagedFile) return null;
    throw error;
  }
}

/** `since` starts a new count: Play after Stop, or another Kin. `changedAt` keeps it: Play after Pause, or the slider. */
function stampsOf({ run, kinId, intervalMin }, old, at) {
  const plays = run === RUN.RUNNING;
  const starts = (plays && old.run === RUN.STOPPED) || (kinId && kinId !== old.kinId);
  const goesOn = (plays && old.run !== RUN.STOPPED) || (intervalMin && intervalMin !== old.intervalMin);
  return { ...(starts && { since: at }), ...(goesOn && { changedAt: at }) };
}

export class Store {
  /** `now()` in ms; `changed()` is called after every change of what the panel knows, `tried()` after every reading. */
  constructor({ bridge, now, changed, tried = () => {} }) {
    this.bridge = bridge;
    this.now = now;
    this.changed = changed;
    this.tried = tried;
    this.saved = null; // the settings as last confirmed; null until they were read
    this.pending = null; // what is being saved: the choices and the times that belong to them
    this.choices = {}; // the person's choices in it: { run, intervalMin, kinId }, only those that were made
    this.failed = null; // the choices that were not saved: { patch, refused }
    this.saveFailed = false; // no save worked since one failed
    this.settingsDamaged = false;
    this.state = null; // what the run wrote; null when never read or damaged
    this.readFailed = false;
    this.readAt = null; // when the last good reading began
    this.triedAt = null; // when the last reading began
    this.ping = null; // the last reading: { ok, ms, goodAt }, with the time of the last good one; null before the first
    this.ahead = 0; // how far the phone's clock is known to be ahead of Kindroid's, in ms
    this.kins = null; // null until the page sent the list
    this.current = null; // the Kin whose chat the panel was opened from
    this.reading = null;
    this.newest = null; // the settings of the newest save that was confirmed
    this.savedAt = 0; // when the last save began
    this.sent = 0; // saves are numbered, so a late answer is told from the newest one
    this.confirmed = 0;
    this.unanswered = new Map(); // the settings of the saves without an answer yet, by number: each may still land
  }

  /** The settings with the changes on their way; null until they were read. */
  settings() { return this.saved && { ...this.saved, ...this.pending }; }

  setKins(kins, current) {
    this.kins = kins;
    this.current = current;
    this.settleFailed(([key, value]) => key !== 'kinId' || kins.some(({ id }) => id === value)); // one that is detached cannot be chosen
    this.changed();
  }

  // Reading

  refresh() {
    if (!this.reading) this.reading = this.readFiles();
    return this.reading;
  }

  async readFiles() {
    const began = this.now();
    const before = `${this.sent}/${this.confirmed}`;
    this.triedAt = began;
    this.bridge.askKins();
    try {
      const [settings, state] = await Promise.all([this.bridge.read(FILES.SETTINGS), this.bridge.read(FILES.STATE)]);
      this.takeState(opened(readState, state));
      // A reading that crossed a save may hold the older settings.
      if (!this.pending && before === `${this.sent}/${this.confirmed}`) this.takeSettings(settings);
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
    const isNew = startAt && this.readAt !== null && startAt !== (this.state && this.state.lastStartAt);
    if (isNew) this.ahead = aheadBy(startAt, { missingAt: this.readAt, seenAt: this.now() });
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

  takeSettings(text) {
    const settings = opened(readSettings, text);
    this.settingsDamaged = settings === null;
    this.saved = settings || readSettings(null);
    this.settleFailed((choice) => this.isMissing(choice));
  }

  // Saving

  /** `shownKinId`: the Kin on the screen. A Play takes it along when none was saved yet. */
  change(patch, shownKinId = null) {
    const old = this.settings();
    if (!old) return;
    this.keepFailed(([key]) => !(key in patch)); // a new choice replaces only one of its own kind
    this.choices = { ...this.choices, ...patch };
    const wanted = patch.run === RUN.RUNNING && !old.kinId ? { kinId: shownKinId, ...patch } : patch;
    this.pending = { ...this.pending, ...wanted, ...stampsOf(wanted, old, new Date(this.now()).toISOString()) };
    this.changed();
    this.save(Boolean(patch.run));
  }

  /** Try again: the choices that failed or, without one, the reading. */
  retry(shownKinId) {
    if (this.failed) this.change(this.failed.patch, shownKinId);
    else this.refresh();
  }

  /**
   * Saves every change that is not confirmed yet. A newer change holds the older ones too, so an older save stops there.
   * `atOnce`: a button. It is sent at the tap itself, because the panel may be closed right after it.
   */
  async save(atOnce) {
    const patch = this.pending;
    const began = this.now();
    let result = 'refused';
    for (let tries = 0; tries < 2 && result === 'refused'; tries += 1) {
      if (!atOnce || tries > 0) await this.waitToSave();
      if (!atOnce) await this.readBeforeSave(patch);
      if (this.pending !== patch) return;
      result = await this.write({ ...this.saved, ...patch }, ANSWER_MS - (this.now() - began));
      if (this.pending !== patch) return;
    }
    const { choices } = this;
    this.pending = null;
    this.choices = {};
    if (result !== 'saved') {
      const before = this.failed || { patch: {}, refused: true };
      this.failed = { patch: { ...before.patch, ...choices }, refused: before.refused && result === 'refused' };
      this.saveFailed = true;
      Promise.resolve(this.reading).then(() => this.refresh()); // what the file really holds now
    }
    this.changed();
  }

  /**
   * Resolves when the next save may begin. A clock that jumped never makes it wait longer.
   * @returns {Promise<void>}
   */
  waitToSave() {
    const passed = Math.max(0, this.now() - this.savedAt);
    return new Promise((resolve) => { if (passed < SAVE_EVERY_MS) setTimeout(resolve, SAVE_EVERY_MS - passed); else resolve(); });
  }

  /** Another device may have saved since the last reading: only what was touched here is changed. */
  async readBeforeSave(patch) {
    try {
      const settings = opened(readSettings, await this.bridge.read(FILES.SETTINGS, READ_FIRST_MS));
      if (settings && this.pending === patch) this.saved = settings;
    } catch { /* what is known has to do */ }
  }

  /** 'saved', 'refused' or 'silent' within the limit. A later yes still counts: then the file does hold the change. */
  write(settings, limitMs) {
    this.savedAt = this.now();
    this.sent += 1;
    const order = this.sent;
    this.unanswered.set(order, settings);
    const answer = this.bridge.write(FILES.SETTINGS, JSON.stringify(settings)).then((ok) => {
      this.unanswered.delete(order);
      if (!ok) return 'refused';
      if (order > this.confirmed) this.takeConfirmed(settings, order);
      else this.saveNewestAgain();
      return 'saved';
    });
    return Promise.race([answer, new Promise((resolve) => { setTimeout(resolve, limitMs, 'silent'); })]);
  }

  takeConfirmed(settings, order) {
    this.confirmed = order;
    this.saved = settings;
    this.newest = settings;
    this.settingsDamaged = false;
    this.saveFailed = false;
    this.keepFailed((choice) => this.isMissing(choice));
    this.changed();
  }

  /** Whether the file does not hold this choice, or a newer save that is still out may take it away again. */
  isMissing([key, value]) {
    const newer = [...this.unanswered].filter(([order]) => order > this.confirmed).map(([, settings]) => settings);
    return [this.saved, ...newer].some((settings) => settings[key] !== value);
  }

  /** Forgets the failed choices that no save is needed for any more. Without one left, there is no trouble to show. */
  settleFailed(isKept) {
    if (!this.failed) return;
    this.keepFailed(isKept);
    if (!this.failed) this.saveFailed = false;
  }

  keepFailed(isKept) {
    if (!this.failed) return;
    const patch = Object.fromEntries(Object.entries(this.failed.patch).filter(isKept));
    this.failed = Object.keys(patch).length ? { ...this.failed, patch } : null;
  }

  /** An older save landed after a newer one, so the file holds the older choice. */
  saveNewestAgain() {
    const { run, intervalMin, kinId } = this.newest;
    this.choices = { run, intervalMin, ...(kinId && { kinId }), ...(this.failed && this.failed.patch), ...this.choices };
    this.pending = { ...this.newest, ...this.pending };
    this.save(true);
  }
}
