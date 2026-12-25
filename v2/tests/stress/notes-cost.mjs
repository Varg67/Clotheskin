// What the notes cost the clock: nothing, unless one is taken back first. The same starts with and without a module that wants
// notes, in the same trouble: every question of the clock, its time, state.json, place.json and the end must be the same, however
// slow and refused the notes are. Where something was to be taken back, the same question may go out later, by at most 8 seconds.
// The question about the outfit comes after the notes: how often it came later for them, or not at all, is only counted.
// With `--calls usual` nothing goes wrong and every call takes 0.3 to 1 second: so much later is a question on a usual day.
import { START_DELAY_MS } from '../../src/core/kindroid.js';
import { FILES } from '../../src/core/saved.js';
import { WATCHDOG_MS } from '../../run/limits.js';
import { EVERY, MINUTE, Model, QUARTER, isLockedAt, withCutOff } from './model.mjs';
import { LATER_MAX, isBeforeQuestion, stepsOf } from './notes-model.mjs';
import { PretendModule } from './notes-module.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { chanceOf, isOutfit, openTrouble } from './trouble.mjs';
import { KINS, createWorld, loadApp, settingsIn } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 150, calls: ['in trouble', 'usual'] });
const isUsual = part.calls === 'usual';
const app = await loadApp(part.app);
const FIRST = Date.parse('2026-07-01T00:00:00Z');
const QUARTERS = 3 * 96;
const SPEEDS = [300, 300, 3000, 8000]; // ms for a call of a note, each one by itself
const SEND_SPEEDS = [300, 300, 300, 3000]; // and for what comes before the question in both worlds
const isOfSend = (call, path) => call === 'kins' || (call === 'write' && path === FILES.STATE);
/** On a usual day a call takes this long, the same one in both worlds. */
const usualMs = (...names) => 300 + chanceOf(...names).below(701);
const isNote = (call, path) => ['tell', 'takeBack'].includes(call) || path === FILES.SCENE;

const LATER = 'questions about the outfit that came later';
const LOST = 'questions about the outfit that were not asked';
const FAILED = 'notes that failed';
const totals = { starts: 0, 'questions of the clock': 0, 'of them with a note to take back first': 0, tells: 0, takebacks: 0, ...(!isUsual && { [FAILED]: 0 }) };
const NOT_FIRST = 'notes that nobody tried to take back first, for scene.json was read or saved too late'; // or not at all
const more = { [LATER]: 0, [LOST]: 0, 'ms later at the most': 0, 'replies that came too late for that': 0, [NOT_FIRST]: 0, 'ms in the longest run': 0 };
const delays = []; // ms that a question of the clock went out later, where a note was to be taken back first
let leastTime = Infinity; // ms that such a question left for the reply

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

const SLOW = 'The Kin took too long to reply.';
/** What a later question may change: the minute that it tells, and the times that are saved of it. */
const withoutTimes = (text) => text.replace(/, \d\d:\d\d\./g, '').replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '');

/** The start with notes to take back: the same questions, each at most so much later, and all the rest the same. */
function compareLater(told, plain, wrong) {
  const later = told.asks.map(({ at }, n) => at - plain.asks[n]?.at);
  if (told.asks.length !== plain.asks.length || !later.every((ms) => ms >= 0 && ms <= LATER_MAX)) {
    wrong(`the questions go out ${later} ms later, ${told.asks.length} in place of ${plain.asks.length}`);
  }
  delays.push(...later.slice(0, 1));
  leastTime = Math.min(leastTime, ...told.asks.map(({ timeoutMs }) => timeoutMs));
  const isTooLate = told.end?.message === SLOW && told.asks.some(({ timeoutMs }, n) => timeoutMs < plain.asks[n]?.timeoutMs);
  if (isTooLate && plain.end?.message !== told.end.message) { more['replies that came too late for that'] += 1; return; }
  const asText = ({ end, asks, files }) => {
    const [state, place] = files.map((text) => JSON.parse(text ?? 'null'));
    const log = state?.log.map((entry) => (entry.result === 'slow' ? { ...entry, ms: null } : entry)); // so long as there was time
    return withoutTimes(JSON.stringify([end, asks.map(({ kinId, question }) => [kinId, question]), { ...state, log }, place]));
  };
  if (told.end && plain.end && asText(told) !== asText(plain)) wrong(`more than the time is not the same\n    with notes ${asText(told)}\n    without    ${asText(plain)}`);
}

function compare(told, plain, wrong) {
  // a run that is cut off in what follows the send has no end, in one of the two worlds alone
  const isCut = told.end === null || plain.end === null;
  const asText = ({ end, asks, files }) => JSON.stringify([isCut ? null : end, asks, files]);
  if (told.hasFirst) compareLater(told, plain, wrong);
  else if (asText(told) !== asText(plain)) wrong(`it is not the same\n    with notes ${asText(told)}\n    without    ${asText(plain)}`);
  if (told.ms > WATCHDOG_MS) wrong(`a run of ${told.ms} ms`);
  if (isCut || plain.outfit.length === 0) return;
  const later = (told.outfit[0]?.at ?? Infinity) - plain.outfit[0].at;
  if (told.outfit.length === 0) more[LOST] += 1;
  else if (later > 0) more[LATER] += 1;
  if (later < Infinity) more['ms later at the most'] = Math.max(more['ms later at the most'], later);
}

/** The notes of a start: when they were called for beside the question of the clock, and how many. */
function checkNotes(told, { asks, hasFirst }, { kin, wrong }) {
  const isDuring = ({ at }) => asks.some((ask) => at >= ask.at && at < ask.endedAt);
  if (told.notes.some(isDuring)) wrong('a note was told or taken back while the Kin replied');
  const isFirst = ({ hours, kinId, at }) => hours === 0 && kinId === kin && at < asks[0]?.at;
  if (hasFirst && !told.notes.some(isFirst)) more[NOT_FIRST] += 1;
  totals['of them with a note to take back first'] += hasFirst;
  totals.tells += told.notes.filter(({ hours }) => hours > 0).length;
  totals.takebacks += told.notes.filter(({ hours }) => hours === 0).length;
  if (!isUsual) totals[FAILED] += told.notes.filter(({ end }) => end === 'failed').length;
}

/** The same start without the notes and with them. */
async function startBoth({ told, plain }, { t, model: { run, kin }, module, wrong }) {
  const withoutNotes = new Map([...told.files].filter(([path]) => path !== FILES.SCENE));
  const second = await startOf(plain, { t, files: withoutNotes, wantedNotes: undefined });
  const written = JSON.parse(told.files.get(FILES.SCENE) ?? '{"told":{}}').told;
  const steps = stepsOf({ run, kin, wanted: module.wishes(), told: written, t }).filter((step) => isBeforeQuestion(step, kin));
  const first = await startOf(told, { t, files: told.files, wantedNotes: () => module.give() });
  Object.assign(first, { hasFirst: steps.length > 0 && first.asks.length > 0 });
  checkNotes(told, first, { kin, wrong });
  compare(first, second, wrong);
  totals.starts += 1;
  totals['questions of the clock'] += first.asks.length;
}

async function live(seed) {
  const random = chance(seed);
  const from = FIRST + random.below(100 * 96) * QUARTER;
  const trouble = openTrouble(seed, random.next() * 0.25);
  const module = new PretendModule(random);
  const model = new Model({ every: random.pick(EVERY) });
  const onAsk = isUsual ? () => ({ ms: 5000 }) : trouble.onAsk;
  const [told, plain] = [0, 1].map(() => Object.assign(createWorld(app, { t: from, withOutfit: true }), { onAsk }));
  const plan = (call, path, nth) => {
    if (isUsual) return { ms: usualMs(seed, trouble.n, call, path, nth) };
    const { kill, ...one } = trouble.plan(call, path, nth);
    const own = chanceOf(seed, trouble.n, call, path, nth);
    if (isNote(call, path)) return { ...one, ms: own.pick(SPEEDS) };
    return { ...one, kill, ...(isOfSend(call, path) && { ms: own.pick(SEND_SPEEDS) }) };
  };
  Object.assign(told, { plan });
  Object.assign(plain, { plan });
  model.play(from);
  for (let n = 1; n <= QUARTERS; n += 1) {
    const slot = from + n * QUARTER;
    trouble.n = n;
    const state = JSON.parse(told.files.get(FILES.STATE) ?? '{"failures":0,"log":[]}');
    const at = slot - random.below(10 * MINUTE);
    const settings = told.files.has(FILES.RUN) ? settingsIn(app, told.files) : null;
    if (random.is(0.12)) press(model, random, { t: at, isLocked: isLockedAt(at, withCutOff(state), settings) });
    if (random.is(0.3)) module.change();
    told.save(model.files());
    const t = slot + random.below(START_DELAY_MS + 1);
    await startBoth({ told, plain }, { t, model, module, wrong: (what) => part.note(seed, `${iso(t)} ${what}`) });
  }
}

for (let seed = part.seed; seed < part.seed + part.worlds; seed += 1) {
  await live(seed).catch((error) => part.note(seed, `it threw ${error.stack}`));
}
delays.sort((a, b) => a - b);
const [middle, most] = [delays[Math.floor(delays.length / 2)], delays.at(-1)];
part.finish({ worlds: part.worlds, ...totals }, {
  ...more,
  'ms that a question went out later for a note, in the middle': middle,
  'at the most': most,
  'without a delay': delays.filter((ms) => ms === 0).length,
  'ms left for the reply then, at the least': leastTime,
});
