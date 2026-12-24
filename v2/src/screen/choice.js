// One kind of choice and its file: what is saved, what is on its way and what was not saved. No page elements here.
import { SAVE_EVERY_MS } from '../core/kindroid.js';
import { DamagedFile } from '../core/saved.js';
import { ANSWER_MS } from './config.js';

/** The contents of a file, or null when it is damaged. */
export function opened(readFile, text) {
  try { return readFile(text); } catch (error) {
    if (error instanceof DamagedFile) return null;
    throw error;
  }
}

export class Choice {
  /**
   * `key` names the choice in the contents of the file at `path`, and `readFile` reads them. `isButton`: its first try does
   * not wait for the pause between two saves. `changed()` is called after a save has ended, well or not, and `lost()`
   * after one that did not work.
   */
  constructor({ key, path, readFile, isButton = false }, { bridge, now, changed, lost }) {
    this.key = key;
    this.path = path;
    this.readFile = readFile;
    this.isButton = isButton;
    this.bridge = bridge;
    this.now = now;
    this.changed = changed;
    this.lost = lost;
    this.saved = null; // the contents as last read or confirmed; null until they were read
    this.pending = null; // the contents that are being saved
    this.failed = null; // the choice that was not saved: { value, isRefused }
    this.isDamaged = false;
    this.newest = null; // the contents of the newest save that was confirmed
    this.savedAt = 0; // when the last save began
    this.sent = 0; // saves are numbered, so a late answer is told from the newest one
    this.confirmed = 0;
    this.unanswered = new Map(); // the contents of the saves without an answer yet, by number: each may still land
  }

  /** The contents as the panel shows them. */
  get content() { return this.pending || this.saved; }

  /** Whether the file is damaged and nothing is being saved over it. */
  get isUnusable() { return this.isDamaged && !this.pending; }

  /** Changes with every save and every yes: a reading that crossed one may hold the older contents. */
  get mark() { return `${this.sent}/${this.confirmed}`; }

  /** Takes what a reading brought that began at this `mark`. */
  take(text, mark) {
    if (this.pending || mark !== this.mark) return;
    const content = opened(this.readFile, text);
    this.isDamaged = content === null;
    this.saved = content || this.readFile(null);
  }

  /**
   * Saves these contents. They are sent at the tap itself, because the panel may be closed right after it. A newer save
   * ends this one. `giveUp(isRefused)` is told when it did not work.
   */
  async save(content, giveUp = (isRefused) => this.fail(content[this.key], isRefused)) {
    this.pending = content;
    const began = this.now();
    let result = 'refused';
    for (let tries = 0; tries < 2 && result === 'refused'; tries += 1) {
      const pause = this.isButton && tries === 0 ? null : this.pauseBefore();
      if (pause) await pause;
      if (this.pending !== content) return;
      result = await this.write(content, ANSWER_MS - (this.now() - began));
    }
    if (this.pending !== content) return;
    this.pending = null;
    if (result !== 'saved') {
      giveUp(result === 'refused');
      this.lost();
    }
    this.changed();
  }

  /**
   * After a save that only put back what an older one took away, a choice that had failed before is still the one that failed.
   * Without a value it was a damaged file that no Kin was chosen in: nobody made that choice.
   */
  fail(value, isRefused) {
    if (value === null) return;
    const before = this.failed || { value, isRefused: true };
    this.failed = { value: before.value, isRefused: before.isRefused && isRefused };
  }

  /** The time until Kindroid takes the next save of this file, or null when it is over. A clock that jumped never makes it longer. */
  pauseBefore() {
    const left = SAVE_EVERY_MS - Math.max(0, this.now() - this.savedAt);
    return left > 0 ? new Promise((resolve) => { setTimeout(resolve, left); }) : null;
  }

  /** 'saved', 'refused' or 'silent' within the limit. A later yes still counts: then the file does hold the choice. */
  write(content, limitMs) {
    this.savedAt = this.now();
    this.sent += 1;
    const order = this.sent;
    this.unanswered.set(order, content);
    const answer = this.bridge.write(this.path, JSON.stringify(content)).then((ok) => {
      this.unanswered.delete(order);
      if (!ok) return 'refused';
      if (order > this.confirmed) this.takeConfirmed(content, order);
      else this.save({ ...(this.pending || this.newest) }); // an older save landed after a newer one
      return 'saved';
    });
    return Promise.race([answer, new Promise((resolve) => { setTimeout(resolve, limitMs, 'silent'); })]);
  }

  takeConfirmed(content, order) {
    Object.assign(this, { confirmed: order, saved: content, newest: content, isDamaged: false });
    this.changed();
  }

  /** Whether the file holds the choice that had failed after all, and no newer save is out that may take it away again. */
  get isMended() {
    const newer = [...this.unanswered].filter(([order]) => order > this.confirmed).map(([, content]) => content);
    return [this.saved, ...newer].every((content) => content[this.key] === this.failed.value);
  }
}
