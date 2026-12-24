// The rules of the clock, written a second time from docs/modules/clock.md, in numbers. It imports nothing of the app,
// not even a constant: what it shares with the app it could not check.
export const MINUTE = 60000;
export const QUARTER = 15 * MINUTE;
export const EVERY = [15, 30, 45, 60];
export const LOG_LENGTH = 24;
/** A saved time in the future blocks sending no longer than this, in minutes. */
export const BLOCKED_MAX = 75;

/** Failures in a row that lock, whatever they were. One of `person` locks at once: only the person can mend it. */
const LOCKED_AFTER = 3;
/** Minutes between two tries while the safety lock holds. */
export const LOCKED_WAIT = 60;
/** Minutes to wait after the first, the second and every later failure in a row. */
const WAIT = { updating: [30, 60, 60], person: [LOCKED_WAIT, LOCKED_WAIT, LOCKED_WAIT], other: [15, 30, 60] };

/** Results in the log of a problem that only the person can mend. */
export const PERSON = ['denied', 'no_kin'];

/** Whether the safety lock holds, read from what is saved: for days in which nobody can keep a Model. */
export function isLockedIn({ failures, log }) {
  const row = log.filter(({ result }) => result !== 'missed').slice(0, failures);
  return failures >= LOCKED_AFTER || row.some(({ result }) => PERSON.includes(result));
}

/** A record as the next start finds it: a send that was cut off is one more failure. */
export function withCutOff(state) {
  if (!state.sending) return state;
  return { ...state, lastSlot: state.sending.slot, failures: state.failures + 1, log: [{ result: 'interrupted' }, ...state.log] };
}

/** Whether the lock holds for a start at `t`: a Play or another Kin after the last send has begun a new count. */
export function isLockedAt(t, record, settings) {
  if (!record.lastSlot || !isLockedIn(record)) return false;
  const since = settings?.since ? Date.parse(settings.since) : null;
  return since === null || since > t + QUARTER || Date.parse(record.lastSlot) > since;
}

export const quarterOf = (t) => t - (t % QUARTER);
const quarterAfter = (t) => quarterOf(t) + QUARTER;
const isoOrNull = (t) => (t === null ? null : new Date(t).toISOString());

/** The person's choices and what the clock must remember. Every time is in ms. */
export class Model {
  constructor(fields) {
    Object.assign(this, { run: 'stopped', kin: 'k1', every: 30, since: null, changed: null }); // chosen
    // `cut`: the quarter hour of a send that was cut off, and `cutKin` the Kin that it asked.
    // `isLocked`: the safety lock, that only a reply or a new count ends
    Object.assign(this, { last: null, retry: null, failures: 0, isLocked: false, cut: null, cutKin: null });
    this.lastQuestion = {}; // how the last question about the outfit went, by Kin
    Object.assign(this, fields);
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

  cutOff(slot, kin) { Object.assign(this, { cut: slot, cutKin: kin }); }

  /** After the question about the outfit; `how` is null when the run ended in it. After another choice the answer is thrown away. */
  noted(kin, how) { if (how && this.run === 'running' && this.kin === kin) this.lastQuestion[kin] = how; }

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

  replied() { Object.assign(this, { failures: 0, retry: null, isLocked: false }); }

  failed(slot, kind) {
    this.failures += 1;
    this.isLocked ||= kind === 'person' || this.failures >= LOCKED_AFTER;
    const minutes = this.isLocked ? LOCKED_WAIT : WAIT[kind][this.failures - 1];
    this.retry = slot + minutes * MINUTE;
  }
}
