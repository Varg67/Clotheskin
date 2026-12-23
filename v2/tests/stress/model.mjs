// The rules of the clock, written a second time from docs/modules/clock.md, in numbers. It imports nothing of the app,
// not even a constant: what it shares with the app it could not check.
export const MINUTE = 60000;
export const QUARTER = 15 * MINUTE;
export const EVERY = [15, 30, 45, 60];
export const LOG_LENGTH = 24;
/** A saved time in the future blocks sending no longer than this, in minutes. */
export const BLOCKED_MAX = 75;

/** Minutes to wait after the first, the second and every later failure in a row. */
const WAIT = { updating: [30, 60, 60], denied: [60, 60, 60], other: [15, 30, 60] };

export const quarterOf = (t) => t - (t % QUARTER);
const quarterAfter = (t) => quarterOf(t) + QUARTER;
const isoOrNull = (t) => (t === null ? null : new Date(t).toISOString());

/** The person's choices and what the clock must remember. Every time is in ms. */
export class Model {
  constructor(fields) {
    Object.assign(this, { run: 'stopped', kin: 'k1', every: 30, since: null, changed: null }); // chosen
    Object.assign(this, { last: null, retry: null, failures: 0, cut: null }, fields); // `cut`: the quarter hour of a send that was cut off
  }

  // What the person does

  play(t) {
    if (this.run === 'stopped') this.since = t;
    else if (this.run === 'paused') this.changed = t;
    this.run = 'running';
  }

  pause() { if (this.run === 'running') this.run = 'paused'; }

  stop() { this.run = 'stopped'; }

  slide(every, t) { Object.assign(this, { every, changed: t }); }

  choose(kin, t) {
    if (this.run !== 'stopped' && kin !== this.kin) this.since = t;
    this.kin = kin;
  }

  /** settings.json as the panel would save it. */
  file() {
    const { kin, run, every, since, changed } = this;
    return JSON.stringify({ v: 1, kinId: kin, run, intervalMin: every, since: isoOrNull(since), changedAt: isoOrNull(changed) });
  }

  // When it sends

  isNewCount() { return this.last === null || (this.since !== null && this.last <= this.since); }

  next() {
    if (this.run !== 'running') return null;
    const next = this.isNewCount() ? quarterAfter(this.since) : this.retry ?? this.last + this.every * MINUTE;
    return this.changed === null ? next : Math.max(next, quarterAfter(this.changed));
  }

  isDue(t) {
    const next = this.next();
    return next !== null && next <= quarterOf(t) && this.last !== quarterOf(t);
  }

  // What a send leaves behind

  /** A new start notes a send that was cut off as a failure. */
  closeCut() {
    if (this.cut === null) return;
    this.last = this.cut;
    this.cut = null;
    this.failed(this.last, 'other');
  }

  began(t) {
    if (this.isNewCount()) this.replied();
    this.last = quarterOf(t);
  }

  replied() { Object.assign(this, { failures: 0, retry: null }); }

  failed(slot, kind) {
    this.failures += 1;
    this.retry = slot + WAIT[kind][Math.min(this.failures, WAIT[kind].length) - 1] * MINUTE;
  }

  memory() {
    const { last, retry, failures, cut } = this;
    return { last, retry, failures, cut };
  }
}
