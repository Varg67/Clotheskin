// The notes in a day of e2e.mjs: a pretend module that wants them, and what the platform must have received after each start,
// by the rules in notes-model.mjs. The buttons and the Kin are the ones that the person chose on the panel.
import { FILES } from '../../src/core/saved.js';
import { notesEnv } from './app-copy.mjs';
import { QUARTER, quarterOf } from './model.mjs';
import { DREAM, FORGET, SLEEP, isBeforeQuestion, stepsOf, wishesIn, wrongBelief } from './notes-model.mjs';
import { PretendModule } from './notes-module.mjs';
import { PRIVATE } from './world.mjs';

/** What a run finds when the module fails: no JSON, so that it breaks, or an answer without notes by key. */
const BREAKS = ['a module that breaks', 'null', '[]', '"asleep"'];
const toldIn = (platform) => JSON.parse(platform.files.get(FILES.SCENE) ?? '{"told":{}}').told;
const asCall = ({ kinId, key, text, hours }) => `${kinId} ${key} ${hours ? text : 'taken back'}`;

/** What must have happened in the days: each a kind of start. */
const TOLD = 'notes told';
const AFTER = { stopped: 'notes taken back after a Stop', paused: 'notes that a Pause left alone', running: 'notes taken back while it runs' };
const MOVED = 'notes that moved to another Kin';
const FIRST = 'notes taken back before a question';
const LEFT = 'notes that a failing module left alone';
/** The two of them that a part may count by themselves. */
export const NOTES = { TOLD, TAKEN_BACK: AFTER.running };
export const NOTE_COUNTS = Object.fromEntries([TOLD, ...Object.values(AFTER), MOVED, FIRST, LEFT].map((name) => [name, 0]));

export class NotesOfDay {
  /** `module`: whose notes these are. Its `wishes()` are what it wants in the start that is judged. */
  constructor(random, { totals, wrong, module = new PretendModule(random) }) { Object.assign(this, { random, totals, wrong, module }); }

  /** The module changes its mind now and then. */
  mayChange() { if (this.random.is(0.25)) this.module.change(); }

  /** The module wants these from now on. */
  want(...keys) {
    this.module.isBroken = false;
    this.module.wanted = Object.fromEntries(keys.map((key) => [key, { text: `${PRIVATE} ${key} ${this.random.next()}`, hours: 8 }]));
  }

  env() { return this.module.isBroken ? { STRESS_NOTES: this.random.pick(BREAKS) } : notesEnv(this.module.wanted); }

  /** Before a run: what is written, and what the Kins know. */
  before(platform) { Object.assign(this, { told: toldIn(platform), known: platform.drawers.at(platform.now()) }); }

  /** After a run, with the `calls` that it made: they are what the rules say, and the Kins know what they should. */
  check(platform, { run, kin }, calls) {
    const read = calls.find(({ call, path }) => call === 'read' && path === FILES.SCENE);
    const made = calls.filter(({ call }) => call === 'tell').map(({ body, at }) => ({ ...body, at, kinId: body.kin, hours: body.ttl_hours }));
    const isAttached = ({ kinId }) => platform.kins.some(({ id }) => id === kinId);
    const ask = calls.find(({ call }) => call === 'ask');
    const stepsAt = (t) => stepsOf({ run, kin, wanted: this.module.wishes(), told: this.told, t }).filter((step) => step.do !== FORGET);
    const first = read && ask ? stepsAt(read.at).filter((step) => isBeforeQuestion(step, kin)) : [];
    const isFirst = (step) => first.some(({ kinId, key }) => kinId === step.kinId && key === step.key);
    const sendEnds = calls.findLast(({ call, path }) => call === 'write' && path === FILES.STATE)?.at ?? read?.at;
    const then = read ? stepsAt(ask ? sendEnds : read.at).filter((step) => !isFirst(step)) : [];
    // whether a Kin that is not attached is told is open in the documents
    const asText = (list) => [...new Set(list.filter(isAttached).map(asCall))];
    const isEarly = ({ at }) => Boolean(ask) && at < ask.at;
    this.compare('before the question', asText(made.filter(isEarly)).sort(), asText(first).sort()); // these go side by side
    this.compare('in this start', asText(made.filter((one) => !isEarly(one))), asText(then));
    if (read) this.checkKnown(platform, { run, kin, isAttached }, read.at);
    this.count([...first, ...then].filter(isAttached), { run, kin });
    this.totals[FIRST] += first.filter(isAttached).length;
  }

  compare(when, is, right) {
    if (is.join() !== right.join()) this.wrong(`the notes ${when}: "${is.join(', ')}", the rules say "${right.join(', ')}"`);
  }

  checkKnown(platform, { run, kin, isAttached }, t) {
    const told = toldIn(platform);
    const belief = wrongBelief(platform.drawers, told, platform.now());
    if (belief) this.wrong(belief);
    if (Object.values(told).some((notes) => Object.values(notes).some(({ failed }) => failed))) return; // it waits for its next try
    const kept = this.known.filter(({ kinId, until }) => kinId === kin && until > t);
    const { good, unknown } = wishesIn(this.module.wishes());
    const wanted = Object.entries(good).map(([key, { text }]) => ({ kinId: kin, key, text }));
    const left = kept.filter(({ key }) => unknown.includes(key));
    const right = { running: [...wanted, ...left], paused: kept, stopped: [] }[run];
    const asText = (facts) => facts.filter(isAttached).map(({ kinId, key, text }) => `${kinId} ${key} ${text}`).sort().join(', ');
    const known = asText(platform.drawers.at(t));
    if (known !== asText(right)) this.wrong(`the Kins know "${known}", right is "${asText(right)}"`);
    if (run === 'paused') this.totals[AFTER.paused] += kept.length;
    if (run === 'running') this.totals[LEFT] += left.length;
  }

  count(steps, { run, kin }) {
    const tells = steps.filter(({ hours }) => hours);
    const back = steps.filter(({ hours }) => !hours);
    this.totals[TOLD] += tells.length;
    this.totals[AFTER[run]] += back.filter(({ kinId }) => kinId === kin && run !== 'paused').length;
    this.totals[MOVED] += Number(tells.length > 0 && back.some(({ kinId }) => kinId !== kin));
  }
}

/** Starts until the next one sends, while the module wants a note: then it fails in that one, and in the one after it drops the note. */
async function failAndDrop(life) {
  const { notes } = life;
  for (const change of [() => { notes.module.isBroken = true; }, () => notes.want()]) {
    notes.want(SLEEP);
    do await life.start(); while (!life.model.isDue(quarterOf(life.t) + QUARTER));
    change();
    await life.start();
  }
}

/** The buttons and the Kin, one after the other, each with a start, while the module wants something: so that each happens once. */
export async function moveNotes(life) {
  const { notes } = life;
  notes.want(SLEEP);
  if (life.model.run !== 'running') await life.press('play');
  for (const [what, ...keys] of [['pause', SLEEP], ['play', DREAM], ['choose', DREAM], ['stop', DREAM], ['play', SLEEP]]) {
    await life.start();
    await life.press(what);
    notes.want(...keys);
  }
  await life.start();
  await failAndDrop(life);
}
