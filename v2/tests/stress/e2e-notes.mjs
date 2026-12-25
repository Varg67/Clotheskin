// The notes in a day of e2e.mjs: a pretend module that wants them, and what the platform must have received after each start,
// by the rules in notes-model.mjs. The buttons and the Kin are the ones that the person chose on the panel.
import { FILES } from '../../src/core/saved.js';
import { notesEnv } from './app-copy.mjs';
import { DREAM, FORGET, SLEEP, isGoodNote, stepsOf, wrongBelief } from './notes-model.mjs';
import { PretendModule } from './notes-module.mjs';
import { PRIVATE } from './world.mjs';

const BREAKS = { STRESS_NOTES: 'a module that breaks' };
const toldIn = (platform) => JSON.parse(platform.files.get(FILES.SCENE) ?? '{"told":{}}').told;
const asCall = ({ kinId, key, text, hours }) => `${kinId} ${key} ${hours ? text : 'taken back'}`;

/** What must have happened in the days: each a kind of start. */
const TOLD = 'notes told';
const AFTER = { stopped: 'notes taken back after a Stop', paused: 'notes that a Pause left alone', running: 'notes taken back while it runs' };
const MOVED = 'notes that moved to another Kin';
export const NOTE_COUNTS = Object.fromEntries([TOLD, ...Object.values(AFTER), MOVED].map((name) => [name, 0]));

export class NotesOfDay {
  constructor(random, { totals, wrong }) { Object.assign(this, { random, totals, wrong, module: new PretendModule(random) }); }

  /** The module changes its mind now and then. */
  mayChange() { if (this.random.is(0.25)) this.module.change(); }

  /** The module wants these from now on. */
  want(...keys) {
    this.module.isBroken = false;
    this.module.wanted = Object.fromEntries(keys.map((key) => [key, { text: `${PRIVATE} ${key} ${this.random.next()}`, hours: 8 }]));
  }

  env() { return this.module.isBroken ? BREAKS : notesEnv(this.module.wanted); }

  /** What the app may count on: nothing of a module that breaks, and none of its mistakes. */
  good() {
    if (this.module.isBroken) return {};
    return Object.fromEntries(Object.entries(this.module.wanted).filter(([key, note]) => isGoodNote(key, note)));
  }

  /** Before a run: what is written, and what the Kins know. */
  before(platform) { Object.assign(this, { told: toldIn(platform), known: platform.drawers.at(platform.now()) }); }

  /** After a run, with the `calls` that it made: they are what the rules say, and the Kins know what they should. */
  check(platform, { run, kin }, calls) {
    const read = calls.find(({ call, path }) => call === 'read' && path === FILES.SCENE);
    const made = calls.filter(({ call }) => call === 'tell').map(({ body }) => ({ ...body, kinId: body.kin, hours: body.ttl_hours }));
    const isAttached = ({ kinId }) => platform.kins.some(({ id }) => id === kinId);
    const steps = read ? stepsOf({ run, kin, wanted: this.good(), told: this.told, t: read.at }).filter((step) => step.do !== FORGET) : [];
    // whether a Kin that is not attached is told is open in the documents
    const [is, right] = [made, steps].map((list) => [...new Set(list.filter(isAttached).map(asCall))].join(', '));
    if (is !== right) this.wrong(`the notes of this start: "${is}", the rules say "${right}"`);
    if (read) this.checkKnown(platform, { run, kin, isAttached }, read.at);
    this.count(steps.filter(isAttached), { run, kin });
  }

  checkKnown(platform, { run, kin, isAttached }, t) {
    const told = toldIn(platform);
    const belief = wrongBelief(platform.drawers, told, platform.now());
    if (belief) this.wrong(belief);
    if (Object.values(told).some((notes) => Object.values(notes).some(({ failed }) => failed))) return; // it waits for its next try
    const kept = this.known.filter(({ kinId, until }) => kinId === kin && until > t);
    const wanted = Object.entries(this.good()).map(([key, { text }]) => ({ kinId: kin, key, text }));
    const right = { running: wanted, paused: kept, stopped: [] }[run];
    const asText = (facts) => facts.filter(isAttached).map(({ kinId, key, text }) => `${kinId} ${key} ${text}`).sort().join(', ');
    const known = asText(platform.drawers.at(t));
    if (known !== asText(right)) this.wrong(`the Kins know "${known}", right is "${asText(right)}"`);
    if (run === 'paused') this.totals[AFTER.paused] += kept.length;
  }

  count(steps, { run, kin }) {
    const tells = steps.filter(({ hours }) => hours);
    const back = steps.filter(({ hours }) => !hours);
    this.totals[TOLD] += tells.length;
    this.totals[AFTER[run]] += back.filter(({ kinId }) => kinId === kin && run !== 'paused').length;
    this.totals[MOVED] += Number(tells.length > 0 && back.some(({ kinId }) => kinId !== kin));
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
}
