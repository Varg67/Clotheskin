// A file that holds something of each Kin, and when the panel reads it.
import { RUN_ENDS_MS } from './config.js';
import { opened } from './choice.js';

/**
 * What place.json, sleep.json or outfit.json holds. The run saves it some time after the start shows in state.json, but before the run
 * ends. So it is read with the readings of the store from the moment a start is seen until one that began after that run's
 * end, and then not again before the next start. A reading that fails says nothing about the connection.
 */
export class KinFile {
  /** `path` and `key`: the file, and the name in it that holds what is saved by Kin. `read` checks its text. */
  constructor({ path, key, read, bridge, now, changed }) {
    this.path = path;
    this.key = key;
    this.read = read;
    this.bridge = bridge;
    this.now = now;
    this.changed = changed;
    this.content = null; // the whole file as it was checked; null when never read or damaged
    this.isDamaged = false;
    this.hasFailed = false; // the last reading
    this.readAt = null; // when the last good reading began
    this.startAt = undefined; // the last start seen, as state.json has it
    this.runEndsAt = 0;
    this.isDue = true;
    this.isReading = false;
  }

  /** What is saved, by the id of the Kin; null when never read or damaged. */
  get byKin() { return this.content && this.content[this.key]; }

  /** After a reading of the store, with the last start it knows. */
  async follow(startAt) {
    const began = this.now();
    if (startAt !== this.startAt) Object.assign(this, { startAt, runEndsAt: began + RUN_ENDS_MS, isDue: true });
    if (!this.isDue || this.isReading) return;
    this.isReading = true;
    try {
      this.content = opened(this.read, await this.bridge.read(this.path));
      this.isDamaged = this.content === null;
      this.hasFailed = false;
      this.readAt = began;
      if (began >= this.runEndsAt) this.isDue = false;
    } catch {
      this.hasFailed = true;
    }
    this.isReading = false;
    this.changed();
  }
}
