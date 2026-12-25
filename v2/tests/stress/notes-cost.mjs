// What the notes cost the clock: nothing. The same starts with and without a module that wants notes, in the same trouble: every
// question of the clock, its time, state.json, place.json and the end must be the same, however slow and refused the notes are. The
// question about the outfit comes after the notes: how often it came later for them, or not at all, is only counted.
import { START_DELAY_MS } from '../../src/core/kindroid.js';
import { FILES } from '../../src/core/saved.js';
import { WATCHDOG_MS } from '../../run/limits.js';
import { EVERY, MINUTE, Model, QUARTER, isLockedAt, withCutOff } from './model.mjs';
import { PretendModule } from './notes-module.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { isOutfit, openTrouble } from './trouble.mjs';
import { KINS, createWorld, loadApp, settingsIn } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 150 });
const app = await loadApp(part.app);
const FIRST = Date.parse('2026-07-01T00:00:00Z');
const QUARTERS = 3 * 96;
const SPEEDS = [300, 300, 3000, 8000]; // ms for a call of a note
const isNote = (call, path) => ['tell', 'takeBack'].includes(call) || path === FILES.SCENE;

const LATER = 'questions about the outfit that came later';
const LOST = 'questions about the outfit that were not asked';
const totals = { starts: 0, 'questions of the clock': 0, tells: 0, takebacks: 0, 'notes that failed': 0 };
const more = { [LATER]: 0, [LOST]: 0, 'ms later at the most': 0, 'ms in the longest run': 0 };

/** The buttons, the slider or the Kin. */
function press(model, random, { t, isLocked }) {
  const what = random.pick(['play', 'play', 'pause', 'stop', 'slide', 'choose']);
  if (what === 'play') model.play(t, isLocked);
  else if (what === 'slide') model.slide(random.pick(EVERY), t);
  else if (what === 'choose') model.choose(random.pick(KINS).id, t);
  else model[what]();
}

/** One start of a world: what it told, asked and saved, but for the notes. */
async function startOf(world, { t, files, wantedNotes }) {
  Object.assign(world, { t, files, wantedNotes, asks: [], notes: [] });
  const end = await world.start();
  const [asks, outfit] = [false, true].map((isIt) => world.asks.filter(({ question }) => isOutfit(question) === isIt));
  more['ms in the longest run'] = Math.max(more['ms in the longest run'], world.t - t);
  return { end, asks, outfit, ms: world.t - t, files: [FILES.STATE, FILES.PLACE].map((path) => files.get(path)) };
}

function compare(told, plain, wrong) {
  // a run that is cut off in what follows the send has no end, in one of the two worlds alone
  const isCut = told.end === null || plain.end === null;
  const asText = ({ end, asks, files }) => JSON.stringify([isCut ? null : end, asks, files]);
  if (asText(told) !== asText(plain)) wrong(`it is not the same\n    with notes ${asText(told)}\n    without    ${asText(plain)}`);
  if (told.ms > WATCHDOG_MS) wrong(`a run of ${told.ms} ms`);
  if (isCut || plain.outfit.length === 0) return;
  const later = (told.outfit[0]?.at ?? Infinity) - plain.outfit[0].at;
  if (told.outfit.length === 0) more[LOST] += 1;
  else if (later > 0) more[LATER] += 1;
  if (later < Infinity) more['ms later at the most'] = Math.max(more['ms later at the most'], later);
}

async function live(seed) {
  const random = chance(seed);
  const from = FIRST + random.below(100 * 96) * QUARTER;
  const trouble = openTrouble(seed, random.next() * 0.25);
  const module = new PretendModule(random);
  const model = new Model({ every: random.pick(EVERY) });
  const [told, plain] = [0, 1].map(() => Object.assign(createWorld(app, { t: from, withOutfit: true }), { onAsk: trouble.onAsk }));
  let ms = 0;
  const plan = (call, path, nth) => {
    const { kill, ...one } = trouble.plan(call, path, nth);
    return isNote(call, path) ? { ...one, ms } : { ...one, kill };
  };
  Object.assign(told, { plan });
  Object.assign(plain, { plan });
  model.play(from);
  for (let n = 1; n <= QUARTERS; n += 1) {
    const slot = from + n * QUARTER;
    trouble.n = n;
    ms = random.pick(SPEEDS);
    const state = JSON.parse(told.files.get(FILES.STATE) ?? '{"failures":0,"log":[]}');
    const at = slot - random.below(10 * MINUTE);
    const settings = told.files.has(FILES.RUN) ? settingsIn(app, told.files) : null;
    if (random.is(0.12)) press(model, random, { t: at, isLocked: isLockedAt(at, withCutOff(state), settings) });
    if (random.is(0.3)) module.change();
    told.save(model.files());
    const t = slot + random.below(START_DELAY_MS + 1);
    const withoutNotes = new Map([...told.files].filter(([path]) => path !== FILES.SCENE));
    const second = await startOf(plain, { t, files: withoutNotes, wantedNotes: undefined });
    const first = await startOf(told, { t, files: told.files, wantedNotes: () => module.give() });
    compare(first, second, (what) => part.note(seed, `${iso(t)} ${what}`));
    totals.starts += 1;
    totals['questions of the clock'] += first.asks.length;
    totals.tells += told.notes.filter(({ hours }) => hours > 0).length;
    totals.takebacks += told.notes.filter(({ hours }) => hours === 0).length;
    totals['notes that failed'] += told.notes.filter(({ end }) => end === 'failed').length;
  }
}

for (let seed = part.seed; seed < part.seed + part.worlds; seed += 1) {
  await live(seed).catch((error) => part.note(seed, `it threw ${error.stack}`));
}
part.finish({ worlds: part.worlds, ...totals }, more);
