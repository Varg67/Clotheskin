// Buttons and the slider pressed as fast as can be while saving is refused, lost or late. When Kindroid saves again, the
// file must hold what the panel shows.
import { FILES } from '../../src/core/saved.js';
import { openPanel, readChoice } from './browser.mjs';
import { MINUTE, Model } from './model.mjs';
import { APP, chance, openPart } from './part.mjs';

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
part.finish({ rounds: part.rounds, presses: part.rounds * PRESSES });
