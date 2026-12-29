// The rules of the clock, written a second time from docs/modules/clock.md, in numbers. It imports nothing of the app,
// not even a constant: what it shares with the app it could not check.
export const MINUTE = 60000;
export const QUARTER = 15 * MINUTE;
export const EVERY = [15, 30, 45, 60];
export const LOG_LENGTH = 24;
/** A saved time in the future blocks sending no longer than this, in minutes. */
export const BLOCKED_MAX = 75;
/** But for a rest, that a saved time can hold for so long. */
export const REST_BLOCKED_MAX = 12.25 * 60;

/** Failures in a row that lock, whatever they were. One of `person` locks at once: only the person can mend it. */
const LOCKED_AFTER = 3;
/** Minutes between two tries while the safety lock holds. */
export const LOCKED_WAIT = 60;
/** Minutes to wait after the first, the second and every later failure in a row. */
const WAIT = { updating: [30, 60, 60], person: [LOCKED_WAIT, LOCKED_WAIT, LOCKED_WAIT], other: [15, 30, 60] };

/** Minutes from a usual failure, the nth in a row, to the next try. */
export const usualWait = (n) => WAIT.other[Math.min(n, WAIT.other.length) - 1];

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
  const { slot, kinId } = state.sending;
  const entry = { slot, result: 'interrupted', kinId };
  return { ...state, restUntil: null, lastSlot: slot, failures: state.failures + 1, log: [entry, ...state.log].slice(0, LOG_LENGTH) };
}

/**
 * Whether the rest of a record holds at `t`: a Play or another Kin after the last send has ended it. One that is too far ahead, or
 * that belongs to a last send which is, was written by a wrong clock.
 */
export function isRestingAt(t, { restUntil, lastSlot }, settings) {
  const minutes = restUntil ? (Date.parse(restUntil) - t) / MINUTE : 0;
  if (minutes <= 0 || minutes > REST_BLOCKED_MAX || Date.parse(lastSlot) > t + QUARTER) return false;
  const since = countedAt(t, settings?.since ?? []);
  return since === null || Date.parse(lastSlot) > since;
}

/** Whether the app is held at `t` by the safety lock or by a rest. Then one tap on Play begins a new count. */
export const isHeldAt = (t, record, settings) => isLockedAt(t, record, settings) || isRestingAt(t, record, settings);

/** The latest of some times in ms, or null when there is none. */
const latest = (times) => times.reduce((a, b) => (a === null || (b !== null && b > a) ? b : a), null);

/** Of saved times the one that counts at `t`: the latest that is not further ahead than a quarter hour. */
export const countedAt = (t, times) => latest(times.map((time) => time && Date.parse(time)).filter((time) => time <= t + QUARTER));

/** Whether the lock holds for a start at `t`: a Play or another Kin after the last send has begun a new count. */
export function isLockedAt(t, record, settings) {
  if (!record.lastSlot || !isLockedIn(record)) return false;
  const since = countedAt(t, settings?.since ?? []);
  return since === null || Date.parse(record.lastSlot) > since;
}

export const quarterOf = (t) => t - (t % QUARTER);
const quarterAfter = (t) => quarterOf(t) + QUARTER;
const isoOrNull = (t) => (t === null ? null : new Date(t).toISOString());

/** One time alone is that of the buttons. */
const both = (time) => (Array.isArray(time) ? time : [time, null]);

/** The person's choices and what the clock must remember. Every time is in ms. */
export class Model {
  constructor({ since = null, changed = null, ...fields } = {}) {
    // chosen; `since`: a Play after Stop, and the Kin; `changed`: a Play after Pause, and the slider. `kin` is null until one is saved
    Object.assign(this, { run: 'stopped', kin: 'k1', every: 30, since: both(since), changed: both(changed) });
    // `cut`: the quarter hour of a send that was cut off, and `cutKin` the Kin that it asked.
    // `isLocked`: the safety lock, that only a reply or a new count ends. `rest`: until when nothing is asked
    Object.assign(this, { last: null, retry: null, rest: null, failures: 0, isLocked: false, cut: null, cutKin: null });
    this.sent = []; // the last sends as { slot, kin }, newest first, `kin` the one that was asked
    this.lastQuestion = {}; // how the last question about the outfit went, by Kin
    Object.assign(this, fields);
  }

  // What the person does

  /** While the safety lock or a rest holds the running app, Play alone begins a new count. Else it changes nothing there. */
  play(t, isHeld = this.lockHolds() || this.isResting(t)) {
    if (this.run === 'stopped' || (this.run === 'running' && isHeld)) this.since = [t, this.since[1]];
    else if (this.run === 'paused') this.changed = [t, this.changed[1]];
    this.run = 'running';
  }

  pause() { if (this.run === 'running') this.run = 'paused'; }

  stop() { this.run = 'stopped'; }

  slide(every, t) { Object.assign(this, { every, changed: [this.changed[0], t] }); }

  choose(kin, t) {
    if (this.run !== 'stopped' && kin !== this.kin) this.since = [this.since[0], t];
    this.kin = kin;
  }

  /** What run.json holds, and the same put back later: a save that a sleeping phone sent late. */
  buttons() { return { run: this.run, played: this.since[0], resumed: this.changed[0] }; }

  putBack({ run, played, resumed }) { Object.assign(this, { run, since: [played, this.since[1]], changed: [resumed, this.changed[1]] }); }

  /** The files of the choices as the panel would save them, by name. That of the Kin is missing until one is chosen. */
  files() {
    const [[played, chosen], [resumed, moved]] = [this.since, this.changed].map((times) => times.map(isoOrNull));
    return {
      'run.json': JSON.stringify({ v: 1, run: this.run, since: played, changedAt: resumed }),
      'interval.json': JSON.stringify({ v: 1, intervalMin: this.every, changedAt: moved }),
      ...(this.kin && { 'chosen-kin.json': JSON.stringify({ v: 1, kinId: this.kin, since: chosen }) }),
    };
  }

  // When it sends

  isNewCount() {
    const since = latest(this.since);
    return this.last === null || (since !== null && this.last <= since);
  }

  /** Whether the lock holds back the count that runs now, with a send that was cut off as the failure that it is. */
  lockHolds() {
    const closed = new Model(this);
    closed.closeCut();
    return closed.isLocked && !closed.isNewCount();
  }

  isResting(t) { return this.rest !== null && t < this.rest && this.cut === null && !this.isNewCount(); }

  /** Whether anybody can be asked: running, and a Kin is saved. */
  isOn() { return this.run === 'running' && this.kin !== null; }

  next() {
    if (!this.isOn()) return null;
    const next = this.isNewCount() ? quarterAfter(latest(this.since)) : this.retry ?? this.rest ?? this.last + this.every * MINUTE;
    const changed = latest(this.changed);
    return changed === null ? next : Math.max(next, quarterAfter(changed));
  }

  isDue(t) {
    const next = this.next();
    return next !== null && next <= quarterOf(t) && this.last !== quarterOf(t);
  }

  /** How many sends were lost before the one that is due at `t`. That one, however late, is not lost. */
  missed(t) { return Math.floor((quarterOf(t) - this.next()) / (this.every * MINUTE)); }

  // What a send leaves behind

  cutOff(slot, kin) { Object.assign(this, { cut: slot, cutKin: kin }); }

  /**
   * After the question about the outfit; `how` is null when the run ended in it. After another choice the answer is thrown
   * away, unless it is in the file that could not be read again: `unread` is `run` or `kin`.
   */
  noted(kin, how, unread) {
    if (how && !this.differs({ run: 'running', kin }, unread)) this.lastQuestion[kin] = how;
  }

  /** Whether the person now chose something else than `run` and `kin`, as far as it could be read. */
  differs({ run, kin }, unread) {
    return (unread !== 'run' && this.run !== run) || (unread !== 'kin' && this.kin !== kin);
  }

  /** A new start notes a send that was cut off as a failure. */
  closeCut() {
    if (this.cut === null) return;
    Object.assign(this, { last: this.cut, cut: null, rest: null });
    this.failed(this.last, 'other');
  }

  began(t) {
    if (this.isNewCount()) this.replied();
    const last = quarterOf(t);
    const sent = [{ slot: last, kin: this.kin }, ...this.sent].slice(0, LOG_LENGTH);
    Object.assign(this, { last, rest: null, sent });
  }

  replied() { Object.assign(this, { failures: 0, retry: null, isLocked: false }); }

  failed(slot, kind) {
    this.failures += 1;
    this.isLocked ||= kind === 'person' || this.failures >= LOCKED_AFTER;
    const minutes = this.isLocked ? LOCKED_WAIT : WAIT[kind][this.failures - 1];
    this.retry = slot + minutes * MINUTE;
  }
}
