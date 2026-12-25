// What a Kindroid of the battery does with what it is told (`kin tell`): one fact for each Kin and key, until it ends, is
// replaced or is taken back. By the Workshop guide the same key replaces, a note without a Kin goes to every attached one, and
// without hours it lasts a day. These are assumed: telling again starts the time again, the time counts from when the note is
// received, and what is outside the limits is 400. What nobody knows can go two ways: `WAYS`, the usual one first.
const HOUR = 3600000;
const USUAL_HOURS = 24;
const LONGEST_HOURS = 168;
const TEXT_LENGTH = 1000;
const KEY = /^[A-Za-z0-9._-]{1,40}$/;
const [OK, WRONG, NOT_FOUND] = [200, 400, 404];

const WAYS = {
  noFact: [OK, NOT_FOUND], // the answer to taking back a key that is not there, or has ended
  noKin: [NOT_FOUND, OK], // the answer for a Kin that is not attached; with OK it is done like any other
  isKept: [true, false], // whether the facts of a Kin that was detached are still there when it comes back
};
/** One combination of them, so that eight seeds in a row have all. */
export const wayOf = (seed) => Object.fromEntries(Object.entries(WAYS).map(([name, ways], i) => [name, ways[(seed >> i) % ways.length]]));
const USUAL = Object.fromEntries(Object.entries(WAYS).map(([name, [usual]]) => [name, usual]));

export class Drawers {
  constructor(ways = {}) { Object.assign(this, { ...USUAL, ...ways, facts: new Map(), attached: null }); }

  /** Which Kins are attached from now on. */
  attach(ids) {
    const gone = (this.attached ?? []).filter((id) => !ids.includes(id));
    if (!this.isKept) for (const [where, { kinId }] of this.facts) if (gone.includes(kinId)) this.facts.delete(where);
    this.attached = [...ids];
  }

  /** Takes a note at `t` and returns the status of the answer. No hours is the usual time, zero hours takes it back. */
  receive({ kinId, key, text, hours = USUAL_HOURS }, t) {
    if (!KEY.test(key) || !(hours >= 0 && hours <= LONGEST_HOURS) || (hours > 0 && !(text?.length <= TEXT_LENGTH))) return WRONG;
    if (kinId && this.noKin !== OK && !this.attached.includes(kinId)) return this.noKin;
    const statuses = (kinId ? [kinId] : this.attached).map((id) => this.change({ kinId: id, key, text, hours }, t));
    return Math.max(...statuses);
  }

  change({ kinId, key, text, hours }, t) {
    const where = `${kinId} ${key}`;
    if (hours > 0) {
      this.facts.set(where, { kinId, key, text, until: t + hours * HOUR });
      return OK;
    }
    const isThere = this.facts.get(where)?.until > t;
    this.facts.delete(where);
    return isThere ? OK : this.noFact;
  }

  /** The facts at `t`: { kinId, key, text, until }. */
  at(t) { return [...this.facts.values()].filter(({ until }) => until > t); }
}
