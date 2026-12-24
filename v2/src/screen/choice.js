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
   * not wait for the pause between two saves. `changed()` is called after a save has ended, well or not, and `reread()`
   * when only the file can tell what it holds.
   */
  constructor({ key, path, readFile, isButton = false }, { bridge, now, changed, reread }) {
    this.key = key;
    this.path = path;
    this.readFile = readFile;
    this.isButton = isButton;
    this.bridge = bridge;
    this.now = now;
    this.changed = changed;
    this.reread = reread;
    this.saved = null; // the contents as last read or confirmed; null until they were read
    this.pending = null; // the contents that are being saved
    this.tappedAt = 0; // when the person made that choice
    // the choice that was not saved: { content, isRefused }, and `isNeeded()` when nobody tapped it (saveAfter)
    this.failed = null;
    this.isDamaged = false;
    this.newest = null; // the newest save that was confirmed: { content, tappedAt }
    this.savedAt = 0; // when the last save began
    this.sent = 0; // saves are numbered, so a late answer is told from the newest one
    this.confirmed = 0;
    this.unanswered = new Map(); // the contents of the saves without an answer yet, by number: each may still land
  }

  /** The contents as the panel shows them. */
  get content() { return this.pending || this.saved; }

  /** Whether a choice of that time may not be sent any more. A clock that went back says nothing, so then it may not. */
  isOver(tappedAt) {
    const passed = this.now() - tappedAt;
    return passed < 0 || passed >= ANSWER_MS;
  }

  /** Whether the file is damaged and nothing is being saved over it. */
  get isUnusable() { return this.isDamaged && !this.pending; }

  /** Changes with every save and every yes: a reading that crossed one may hold the older contents. */
  get mark() { return `${this.sent}/${this.confirmed}`; }

  /** Takes what a reading brought that began at this `mark`. */
  take(text, mark) {
    if (mark !== this.mark) return;
    const content = opened(this.readFile, text);
    this.isDamaged = content === null;
    this.saved = content || this.readFile(null);
  }

  /** Saves what the person chose now. A newer save ends this one. `giveUp(isRefused)` is told when it did not work. */
  save(content, giveUp) { return this.send({ content, tappedAt: this.now() }, giveUp); }

  /**
   * Saves what goes along with a tap of another kind after `reading`, which gives whether the files were read. It is shown at
   * once, but it goes only when `isNeeded()` by what the files hold then: another device may have chosen since.
   */
  async saveAfter(reading, { content, giveUp, isNeeded }) {
    const tappedAt = this.now();
    Object.assign(this, { pending: content, tappedAt });
    const isRead = await reading;
    if (this.pending !== content) return;
    if (isRead && isNeeded()) {
      this.send({ content, tappedAt }, giveUp);
      return;
    }
    this.pending = null;
    if (!isRead) giveUp(false);
    this.changed();
  }

  /**
   * Sends these contents at the tap itself, because the panel may be closed right after it. No try goes out when the choice
   * is over: after a sleep of the phone, another device may have chosen since.
   */
  async send({ content, tappedAt }, giveUp = (isRefused) => this.fail(content, isRefused)) {
    Object.assign(this, { pending: content, tappedAt });
    let result = 'silent';
    for (let tries = 0; tries < 2 && (tries === 0 || result === 'refused'); tries += 1) {
      const pause = this.isButton && tries === 0 ? null : this.pauseBefore();
      if (pause) await pause;
      if (this.pending !== content) return;
      if (this.isOver(tappedAt)) break;
      result = await this.write({ content, tappedAt });
    }
    if (this.pending !== content) return;
    this.pending = null;
    if (result !== 'saved') {
      giveUp(result === 'refused');
      this.reread();
    }
    this.changed();
  }

  /** After a save that only put back what an older one took away, a choice that had failed before is still the one that failed. */
  fail(content, isRefused, isNeeded = null) {
    const before = this.failed || { content, isRefused: true, isNeeded };
    this.failed = { ...before, isRefused: before.isRefused && isRefused };
  }

  /** The time until Kindroid takes the next save of this file, or null when it is over. A clock that jumped never makes it longer. */
  pauseBefore() {
    const left = SAVE_EVERY_MS - Math.max(0, this.now() - this.savedAt);
    return left > 0 ? new Promise((resolve) => { setTimeout(resolve, left); }) : null;
  }

  /**
   * 'saved', 'refused' or 'silent' within the limit. A later yes still counts: then the file did hold the choice, and it is
   * read again, because that may be long ago.
   */
  write(choice) {
    const { content, tappedAt } = choice;
    this.savedAt = this.now();
    this.sent += 1;
    const order = this.sent;
    this.unanswered.set(order, content);
    const answer = this.bridge.write(this.path, JSON.stringify(content)).then((ok) => {
      this.unanswered.delete(order);
      if (!ok) return 'refused';
      if (order > this.confirmed) this.takeConfirmed(choice, order);
      else this.putBack();
      if (this.isOver(tappedAt)) this.reread();
      return 'saved';
    });
    return Promise.race([answer, new Promise((resolve) => { setTimeout(resolve, ANSWER_MS - (this.now() - tappedAt), 'silent'); })]);
  }

  takeConfirmed(choice, order) {
    Object.assign(this, { confirmed: order, saved: choice.content, newest: choice, isDamaged: false });
    this.changed();
  }

  /** An older save landed after a newer one: the newer one goes again, for as long as it may be sent. */
  putBack() {
    const { content, tappedAt } = this.pending ? { content: this.pending, tappedAt: this.tappedAt } : this.newest;
    if (!this.isOver(tappedAt)) this.send({ content: { ...content }, tappedAt });
  }

  /** Whether the file holds the choice that had failed after all, and no newer save is out that may take it away again. */
  get isMended() {
    const newer = [...this.unanswered].filter(([order]) => order > this.confirmed).map(([, content]) => content);
    return [this.saved, ...newer].every((content) => content[this.key] === this.failed.content[this.key]);
  }
}
