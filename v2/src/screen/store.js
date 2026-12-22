// What the panel knows, and the saving of settings.json. No page elements here.
import { DamagedFile, readSettings, readState } from '../clock.js';
import { ANSWER_MS } from './bridge.js';

const SETTINGS = 'settings.json';
const STATE = 'state.json';
const SAVE_EVERY_MS = 1100; // Kindroid refuses to write one file more than about once a second
const READ_FIRST_MS = 3000; // how long a save waits to read what another device may have saved

/** The contents of a file, or null when it is damaged. */
function parse(readFile, text) {
  try { return readFile(text); } catch (error) {
    if (error instanceof DamagedFile) return null;
    throw error;
  }
}

export class Store {
  /** `now()` in ms; `changed()` is called after every change of what the panel knows. */
  constructor({ bridge, now, changed }) {
    this.bridge = bridge;
    this.now = now;
    this.changed = changed;
    this.saved = null; // the settings as last confirmed; null until they were read
    this.pending = null; // changes the person made that are not confirmed yet
    this.failed = null; // changes that were not saved: { patch, refused, order }
    this.settingsDamaged = false;
    this.state = null; // what the run wrote; null when never read or damaged
    this.readFailed = false;
    this.readAt = null; // when the last good reading began
    this.triedAt = null; // when the last reading began
    this.kins = null; // null until the page sent the list
    this.current = null; // the Kin whose chat the panel was opened from
    this.reading = null;
    this.saving = false;
    this.newest = null; // the settings of the newest save that was confirmed
    this.savedAt = 0; // when the last save began
    this.sent = 0; // saves are numbered, so a late answer is told from the newest one
    this.confirmed = 0;
  }

  /** The settings with the changes on their way; null until they were read. */
  settings() { return this.saved && { ...this.saved, ...this.pending }; }

  setKins(kins, current) {
    this.kins = kins;
    this.current = current;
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
      const [settings, state] = await Promise.all([this.bridge.read(SETTINGS), this.bridge.read(STATE)]);
      this.state = parse(readState, state);
      // A reading that crossed a save may hold the older settings.
      if (!this.pending && before === `${this.sent}/${this.confirmed}`) this.takeSettings(settings);
      this.readFailed = false;
      this.readAt = began;
    } catch {
      this.readFailed = true;
    }
    this.reading = null;
    this.changed();
  }

  takeSettings(text) {
    const settings = parse(readSettings, text);
    this.settingsDamaged = settings === null;
    this.saved = settings || readSettings(null);
    if (this.failed && Object.entries(this.failed.patch).every(([key, value]) => this.saved[key] === value)) this.failed = null;
  }

  // Saving

  change(patch) {
    const old = this.settings();
    if (!old) return;
    const at = new Date(this.now()).toISOString();
    this.failed = null;
    this.pending = { ...this.pending, ...patch };
    // `since` starts a new count: Play after Stop, or another Kin. `changedAt` keeps it: Play after Pause, or the slider.
    const plays = patch.run === 'running';
    if ((plays && old.run === 'stopped') || (patch.kinId && patch.kinId !== old.kinId)) this.pending.since = at;
    if ((plays && old.run !== 'stopped') || (patch.intervalMin && patch.intervalMin !== old.intervalMin)) this.pending.changedAt = at;
    this.changed();
    this.save();
  }

  /** Try again: the change that failed or, without one, the reading. */
  retry() {
    if (this.failed) this.change(this.failed.patch);
    else this.refresh();
  }

  /** One save at a time and always the newest choice, so the last tap is also the last one written. */
  async save() {
    if (this.saving) return;
    this.saving = true;
    let patch = null;
    let began = 0;
    let refused = false;
    while (this.pending) {
      await this.waitToSave();
      if (this.pending !== patch) { // tapped again meanwhile: the newer change holds the older one too
        patch = this.pending;
        began = this.now();
        refused = false;
      }
      await this.readBeforeSave();
      if (this.pending !== patch) continue;
      const result = await this.write(this.merge(patch), ANSWER_MS - (this.now() - began));
      if (this.pending !== patch) continue;
      if (result === 'refused' && !refused) {
        refused = true; // once more before saying so
        continue;
      }
      this.pending = null;
      if (result !== 'saved') {
        this.failed = { patch, refused: result === 'refused', order: this.sent };
        Promise.resolve(this.reading).then(() => this.refresh()); // what the file really holds now
      }
      this.changed();
    }
    this.saving = false;
  }

  /** Resolves when the next save may begin. A clock that jumped never makes it wait longer. */
  waitToSave() {
    const passed = Math.max(0, this.now() - this.savedAt);
    return new Promise((resolve) => { if (passed < SAVE_EVERY_MS) setTimeout(resolve, SAVE_EVERY_MS - passed); else resolve(); });
  }

  /** Another device may have saved since the last reading: only what was touched here is changed. */
  async readBeforeSave() {
    try {
      this.saved = parse(readSettings, await this.bridge.read(SETTINGS, READ_FIRST_MS)) || this.saved;
    } catch { /* what is known has to do */ }
  }

  /** The settings to save. A Stop from another device ended the count, although this panel did not show it yet. */
  merge(patch) {
    const settings = { ...this.saved, ...patch };
    const missedStop = this.saved.run === 'stopped' && settings.run !== 'stopped' && !patch.since;
    return missedStop ? { ...settings, since: new Date(this.now()).toISOString() } : settings;
  }

  /** 'saved', 'refused' or 'silent' within the limit. A later yes still counts: then the file does hold the change. */
  write(settings, limitMs) {
    this.savedAt = this.now();
    this.sent += 1;
    const order = this.sent;
    const answer = this.bridge.write(SETTINGS, JSON.stringify(settings)).then((ok) => {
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
    if (this.failed && this.failed.order === order) this.failed = null;
    this.changed();
  }

  /** An older save landed after a newer one, so the file holds the older choice. */
  saveNewestAgain() {
    this.pending = { ...this.newest, ...this.pending };
    this.save();
  }
}
