// The app reads place.json beside what it does before its question, and never waits for it (docs/modules/place.md, "In the
// run", 2). On a busy computer the question may so go without the saved place. A real run is made certain here: the platform
// answers either the read or the list of Kins, which the question needs, only when the other has gone where it should.
import { FILES } from '../../src/core/saved.js';

const LOOK_MS = 5;
const LONG_STEP_MS = 6000; // from one call to the next: the app gives up a read after 8 s, and a very busy computer needs up to 5 s
const pause = () => new Promise((resolve) => { setTimeout(resolve, LOOK_MS); });

/**
 * The read of place.json in one start. Usually it comes in time: the list of Kins waits until the app has the file. With
 * `isLate` the read waits until the question is out. `home` is the one of this run alone: each call of `kin` that is not
 * over has a folder in it, and the app removes that before it uses the answer.
 */
export class PlaceRead {
  constructor(home, isLate) {
    Object.assign(this, { home, isLate, isSeen: false, isOver: false, calledAt: 0, longestStep: 0 });
    this.asked = new Promise((resolve) => { this.ask = resolve; });
  }

  /** Whether the app still waits for a call, beside the one that the platform has now. */
  isReading() { return this.home.leftovers().length > 1; }

  /** What a call of the run must wait for, or null. */
  until({ call, path }) {
    const now = Date.now();
    if (this.isSeen) this.longestStep = Math.max(this.longestStep, now - this.calledAt);
    this.calledAt = now;
    if (call === 'read' && path === FILES.PLACE) {
      const isFirst = !this.isSeen;
      this.isSeen = true;
      return this.isLate && isFirst ? this.asked : null;
    }
    return call === 'kins' && !this.isLate ? this.known() : null;
  }

  /** The app has the file, or the start is over. */
  async known() { while (!this.isOver && (!this.isSeen || this.isReading())) await pause(); }

  /**
   * The question is out. Returns what is wrong with that, or null. An app that waits for a read that is held back does nothing
   * until it gives that up. When the read is over but no step since it began took long, only the
   * computer was slow.
   */
  question() {
    const hasWaited = this.isLate && !this.isReading() && this.longestStep > LONG_STEP_MS;
    this.ask();
    return hasWaited ? 'the question waited for place.json' : null;
  }

  /** The start is over, so nothing waits any more. */
  end() {
    this.isOver = true;
    this.ask();
  }
}
