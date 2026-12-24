// Buttons and the slider pressed as fast as can be while saving is refused, lost or late. When Kindroid saves again, the
// file must hold what the panel shows. Then two devices that choose in turn, each before it has read what the other one
// chose: the file must hold the choices of both.
import { FILES } from '../../src/core/saved.js';
import { openPanel, readChoice } from './browser.mjs';
import { MINUTE, Model, QUARTER } from './model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { KINS } from './world.mjs';

const part = openPart({ app: APP, seed: 1, rounds: 40 });
const random = chance(part.seed);
const START = Date.parse('2026-08-01T10:02:00Z');
const PRESSES = 12;
const PAUSES = [0, 20, 300, 2000, 9000];

const model = new Model();
model.play(START - MINUTE);
let round = 0;
const wrong = (what) => part.note(part.seed, `round ${round}: ${what}`);
const panel = await openPanel(part.app, { t: START, files: { [FILES.SETTINGS]: model.file() }, onError: (message) => wrong(`an error in the page: ${message}`) });
await panel.pass(3000);

const hasNotice = () => panel.frame.isVisible('#notice');
/** Two minutes: longer than the panel waits for an answer and tries again. */
const settle = async () => { for (let n = 0; n < 8; n += 1) await panel.pass(MINUTE / 4); };

for (round = 1; round <= part.rounds; round += 1) {
  await panel.setFates(Array.from({ length: 100 }, random.next));
  for (let n = 0; n < PRESSES; n += 1) {
    const what = random.pick(['play', 'play', 'pause', 'stop', 'ArrowLeft', 'ArrowRight']);
    await (what.startsWith('Arrow') ? panel.slide(what) : panel.tap(what));
    await panel.pass(random.pick(PAUSES));
  }
  await panel.setFates([]);
  await settle();
  if (await hasNotice()) { // it gave up and offers to try again
    await panel.tap('retry');
    await settle();
  }
  if (await hasNotice()) wrong('the warning stays although saving works');
  const shown = await readChoice(panel);
  const { run, intervalMin } = JSON.parse(await panel.file(FILES.SETTINGS));
  if (run !== shown.run || intervalMin !== shown.every) wrong(`it shows ${shown.run} ${shown.every}, the file holds ${run} ${intervalMin}`);
}
await panel.close();

const TURNS = 6;
const STEPS = [200, 1000, 1800]; // after a choice: its reading, a second save and the answer to it
const LATER = 8000; // a phone and a tablet are not in step
const LAST = START - (START % QUARTER);
const total = { turns: 0, 'saved twice': 0 };

/** One choice on one of the devices, and the same in the model. A button that looks pressed or closed there chooses nothing. */
async function choose(devices, both, t) {
  const frame = random.pick(devices.frames);
  const what = random.pick(['play', 'pause', 'stop', 'slide', 'kin']);
  const read = (selector, name) => frame.getAttribute(selector, name);
  if (what === 'kin') {
    const { id } = random.pick(KINS);
    if (await frame.inputValue('#kin') === id) return what;
    await frame.selectOption('#kin', id);
    both.choose(id, t);
  } else if (what === 'slide') {
    const every = await frame.inputValue('#interval');
    await devices.slide(random.pick(['ArrowLeft', 'ArrowRight']), frame);
    const now = await frame.inputValue('#interval');
    if (now !== every) both.slide(Number(now), t);
  } else if (await read(`#${what}`, 'aria-pressed') !== 'true' && await read(`#${what}`, 'aria-disabled') === 'false') {
    if (what === 'play' && await read('#stop', 'aria-pressed') === 'true') both.run = 'stopped'; // it says there that Play begins a new count
    await devices.tap(what, frame);
    if (what === 'pause') both.run = 'paused'; // also over a Stop that this device has not read yet
    else both[what](t);
  }
  return what;
}

/** What the choices come to: the choices, and the next send if it runs. After a Stop, Play begins a new count anyway. */
const meaning = (choices) => {
  const next = choices.run === 'stopped' ? 'a new count' : iso(new Model({ ...choices, run: 'running' }).next());
  return `${choices.run}, ${choices.kin}, every ${choices.every}, ${next}`;
};

const timeOf = (text) => (text ? Date.parse(text) : null);
const meaningOf = (text) => {
  const { kinId: kin, run, intervalMin: every, since, changedAt } = JSON.parse(text);
  return meaning({ kin, run, every, since: timeOf(since), changed: timeOf(changedAt), last: LAST });
};

for (round = 1; round <= part.rounds; round += 1) {
  const both = new Model({ last: LAST });
  both.play(LAST - QUARTER);
  const files = { [FILES.SETTINGS]: both.file() };
  const devices = await openPanel(part.app, { t: START, files, panels: 2, onError: (message) => wrong(`two devices, an error in the page: ${message}`) });
  let t = START;
  const pass = async (ms) => { await devices.pass(ms); t += ms; };
  await pass(LATER);
  await devices.setTrouble({ 'files.write': { ms: random.pick([0, 300]) } });
  await devices.heard();
  for (let turn = 1; turn <= TURNS; turn += 1) {
    const what = await choose(devices, both, t);
    for (const ms of STEPS) await pass(ms);
    if (random.is(0.3)) await pass(LATER);
    total.turns += 1;
    total['saved twice'] += (await devices.heard()).filter(({ kin }) => kin === 'files.write').length > 1;
    const saved = meaningOf(await devices.file(FILES.SETTINGS));
    if (saved === meaning(both)) continue;
    wrong(`two devices, turn ${turn}, ${what}: the file holds ${saved}, right is ${meaning(both)}`);
    break;
  }
  await devices.close();
}
part.finish({ rounds: part.rounds, presses: part.rounds * PRESSES, ...total });
