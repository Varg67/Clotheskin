// Buttons and the slider pressed as fast as can be while saving is refused, lost or late. When Kindroid saves again, the
// files must hold what the panel shows, and the last tap of each kind, or the notice names it. Then an older choice that
// Kindroid carries out long after a newer one, with or without an answer, while another device may choose too: the notice
// must name the newer one when the older one took it away, and only then. Then two devices, each before it has read what the
// other one chose. With kinds of choice of their own, at the same moment, in any order, however slow Kindroid saves and
// reads, nothing is undone: the files hold the choices of both, and the next send that follows from them. With the same
// kinds the later choice holds.
import { FILES } from '../../src/core/saved.js';
import { openPanel, readChoice, readTexts, savedIn } from './browser.mjs';
import { CERTAIN, LatePhone, totals } from './late-phone.mjs';
import { MINUTE, Model, QUARTER } from './model.mjs';
import { inParallel } from './parallel.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { SAID_OF } from './tap-model.mjs';
import { KINS } from './world.mjs';

const part = openPart({ app: APP, seed: 1, rounds: 40 });
const random = chance(part.seed);
const START = Date.parse('2026-08-01T10:02:00Z');
const PRESSES = 12;
const PHONES = 6; // at the same time
const PAUSES = [0, 20, 300, 2000, 9000];

const model = new Model();
model.play(START - MINUTE);
let round = 0;
const wrong = (what) => part.note(part.seed, `round ${round}: ${what}`);
const panel = await openPanel(part.app, { t: START, files: model.files(), onError: (message) => wrong(`an error in the page: ${message}`) });
await panel.pass(3000);

const hasNotice = () => panel.frame.isVisible('#notice');
/** Two minutes: longer than the panel waits for an answer and tries again. */
const settle = async () => { for (let n = 0; n < 8; n += 1) await panel.pass(MINUTE / 4); };

/** What was tapped last must be in its file, or in the notice. `wanted`: by its key there. */
async function checkLast(wanted) {
  const holds = savedIn(await panel.choices());
  const { 'notice-text': notice } = await readTexts(panel);
  for (const [key, value] of Object.entries(wanted)) {
    if (holds[key] !== value && !notice.includes(SAID_OF[key](value))) wrong(`${value} was tapped last, the file holds ${holds[key]}, and the notice is "${notice}"`);
  }
}

const RUN_OF = { play: 'running', pause: 'paused', stop: 'stopped' };
/** What this press chooses, by its key in the file. One on a button that cannot be used now chooses nothing. */
async function press(what) {
  if (!(what in RUN_OF)) {
    await panel.slide(what);
    return { intervalMin: (await readChoice(panel)).every };
  }
  const isUsable = await panel.frame.getAttribute(`#${what}`, 'aria-disabled') === 'false';
  await panel.tap(what);
  return isUsable ? { run: RUN_OF[what] } : {};
}

for (round = 1; round <= part.rounds; round += 1) {
  const wanted = {};
  await panel.setFates(Array.from({ length: 100 }, random.next));
  for (let n = 0; n < PRESSES; n += 1) {
    const what = random.pick(['play', 'play', 'pause', 'stop', 'ArrowLeft', 'ArrowRight']);
    Object.assign(wanted, await press(what));
    await panel.pass(random.pick(PAUSES));
  }
  await panel.setFates([]);
  await settle();
  await checkLast(wanted);
  if (await hasNotice()) { // it gave up and offers to try again
    await panel.tap('retry');
    await settle();
  }
  if (await hasNotice()) wrong('the warning stays although saving works');
  const shown = await readChoice(panel);
  const { run, intervalMin } = savedIn(await panel.choices());
  if (run !== shown.run || intervalMin !== shown.every) wrong(`it shows ${shown.run} ${shown.every}, the file holds ${run} ${intervalMin}`);
}
await panel.close();

const byChance = Array.from({ length: part.rounds }, (_, i) => ({ seed: part.seed + i }));
await inParallel([...CERTAIN.map((certain) => ({ seed: part.seed, certain })), ...byChance], ({ seed, certain }) => {
  const how = { app: part.app, certain, note: (what) => part.note(seed, `an older save that lands late: ${what}`) };
  return new LatePhone(chance(seed), how).live();
}, PHONES);

const TURNS = 6;
const STEPS = [200, 1000, 1800]; // after a choice: its save, a second one and the answer to it
const LATER = 8000; // a phone and a tablet are not in step
const LAST = START - (START % QUARTER);
const TOGETHER = [0, 20, 300, 900]; // between the choices of the two
const SLOW = [0, 300, 700]; // a save or a reading; what is read is what the file holds at its end, so a save may go first
const KINDS = [['play', 'pause', 'stop'], ['slide'], ['kin']];
const total = { turns: 0, 'choices together': 0, 'saved twice': 0 };

/** One choice on one of the devices, and the same in the model. A button that looks pressed or closed there chooses nothing. */
async function choose({ devices, both, now }, frame, what) {
  const read = (selector, name) => frame.getAttribute(selector, name);
  if (what === 'kin') {
    const { id } = random.pick(KINS);
    if (await frame.inputValue('#kin') === id) return false;
    await frame.selectOption('#kin', id);
    both.choose(id, now());
  } else if (what === 'slide') {
    const every = await frame.inputValue('#interval');
    await devices.slide(random.pick(['ArrowLeft', 'ArrowRight']), frame);
    const moved = await frame.inputValue('#interval');
    if (moved === every) return false;
    both.slide(Number(moved), now());
  } else {
    if (await read(`#${what}`, 'aria-pressed') === 'true' || await read(`#${what}`, 'aria-disabled') === 'true') return false;
    if (what === 'play' && await read('#stop', 'aria-pressed') === 'true') both.run = 'stopped'; // it says there that Play begins a new count
    await devices.tap(what, frame);
    if (what === 'pause') both.run = 'paused'; // also over a Stop that this device has not read yet
    else both[what](now());
  }
  return true;
}

/** The choices alone. When both devices pressed buttons, the next send goes by what the later one showed (docs/decisoes.md). */
const chosenOf = ({ run, kin, every }) => `${run}, ${kin}, every ${every}`;

/** What the choices come to: the choices, and the next send if it runs. After a Stop, Play begins a new count anyway. */
const meaning = (choices) => {
  const next = choices.run === 'stopped' ? 'a new count' : iso(new Model({ ...choices, run: 'running' }).next());
  return `${chosenOf(choices)}, ${next}`;
};

const timeOf = (text) => (text ? Date.parse(text) : null);
const modelOf = (files) => {
  const [run, interval, chosenKin] = [FILES.RUN, FILES.INTERVAL, FILES.CHOSEN_KIN].map((path) => JSON.parse(files[path]));
  const { run: button, intervalMin: every, kinId: kin } = savedIn(files);
  const since = [run, chosenKin].map((file) => timeOf(file.since));
  const changed = [run, interval].map((file) => timeOf(file.changedAt));
  return { kin, run: button, every, since, changed, last: LAST };
};

/**
 * Two devices with the same files. `turn({ devices, both, now, pass })` is what is done on them, `both` the same in the model,
 * and `sayOf(choices)` what must be the same in both.
 */
async function twoDevices(turn, sayOf) {
  const both = new Model({ last: LAST });
  both.play(LAST - QUARTER);
  const onError = (message) => wrong(`two devices, an error in the page: ${message}`);
  const devices = await openPanel(part.app, { t: START, files: both.files(), panels: 2, onError });
  let t = START;
  const pass = async (ms) => { await devices.pass(ms); t += ms; };
  await pass(LATER);
  for (let n = 1; n <= TURNS; n += 1) {
    await devices.setTrouble({ 'files.write': { ms: random.pick(SLOW) }, 'files.read': { ms: random.pick(SLOW) } });
    await devices.heard();
    const [what, chosen] = await turn({ devices, both, now: () => t, pass });
    for (const ms of STEPS) await pass(ms);
    const saves = (await devices.heard()).filter(({ kin }) => kin === 'files.write').length;
    if (saves !== chosen) wrong(`two devices, turn ${n}, ${what}: ${chosen} choices, and ${saves} saves`);
    total['saved twice'] += saves > chosen;
    const saved = sayOf(modelOf(await devices.choices()));
    if (saved === sayOf(both)) continue;
    wrong(`two devices, turn ${n}, ${what}: the files hold ${saved}, right is ${sayOf(both)}`);
    break;
  }
  await devices.close();
}

async function inTurn(day) {
  const what = random.pick(['play', 'pause', 'stop', 'slide', 'kin']);
  const isChosen = await choose(day, random.pick(day.devices.frames), what);
  if (random.is(0.3)) await day.pass(LATER);
  total.turns += 1;
  return [what, Number(isChosen)];
}

/** Each device has kinds of choice of its own: `kinds` holds those of the first and of the second. */
const togetherWith = (kinds) => async (day) => {
  const order = random.pick([[0, 1], [1, 0]]);
  const names = [];
  let chosen = 0;
  for (const i of order) {
    const what = random.pick(random.pick(kinds[i]));
    names.push(what);
    chosen += await choose(day, day.devices.frames[i], what);
    await day.pass(random.pick(TOGETHER));
  }
  if (chosen === 2) total['choices together'] += 2;
  return [names.join(' and '), chosen];
};

for (round = 1; round <= part.rounds; round += 1) {
  await twoDevices(inTurn, chosenOf);
  const others = [...KINDS];
  const own = others.splice(random.below(others.length), 1);
  await twoDevices(togetherWith(random.pick([[own, others], [others, own]])), meaning);
}
const { 'saved twice': twice, ...checked } = total;
part.finish({ rounds: part.rounds, presses: part.rounds * PRESSES, ...totals, ...checked }, { 'saved twice': twice });
