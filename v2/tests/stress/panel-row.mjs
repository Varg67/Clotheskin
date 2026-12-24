// Two or three choices of one kind, up to a second and a half apart, and then the panel is closed at any moment, over real HTTP
// and by the real clock. Kindroid takes a save of a file only a second after the one before, so the last choice may still be
// on its way. Then the panel must have said "Saving" when it was closed. If it said anything else, the file holds the choice.
/* global window */
import { setTimeout as pause } from 'node:timers/promises';
import { ENGINES, openNetPanel, savedIn } from './browser.mjs';
import { Model } from './model.mjs';
import { inParallel } from './parallel.mjs';
import { APP, chance, openPart } from './part.mjs';
import { openPlatform } from './platform.mjs';
import { KINS } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 120, engine: ENGINES });

const TOGETHER = 4;
const SAVING = 'Saving';
const GAP_MS = 1500; // the longest between two choices
const SOON_MS = 1200; // from the last one to the end: mostly before the second try, or some time after it
const LATE_MS = 2500;
const UNDER_WAY_MS = 200; // for a save that was sent just before the end
const [ISA, BO] = KINS;

const button = (id) => (panel) => panel.tap(id);
const slider = (key) => (panel) => panel.slide(key);
const kin = ({ id }) => (panel) => panel.frame.selectOption('#kin', id);
/** Each kind of choice: what the file holds after it, and how it is made. All of them can be made at any time. */
const KINDS = {
  run: [['running', button('play')], ['stopped', button('stop')]],
  intervalMin: [[15, slider('Home')], [30, async (panel) => { await slider('Home')(panel); await slider('ArrowRight')(panel); }], [60, slider('End')]],
  kinId: [ISA, BO].map((one) => [one.id, kin(one)]),
};

const total = { panels: 0, choices: 0, 'closed while saving': 0, 'closed when saved': 0 };
const more = { 'lost while saving': 0 };

/** Closes the panel and tells what it said at that moment. */
const closeAndTell = ({ page }) => page.evaluate(() => {
  const frame = window.document.querySelector('iframe');
  const said = frame.contentWindow.document.getElementById('title').textContent;
  frame.remove();
  return said;
});

async function live(seed) {
  const random = chance(seed);
  const [key, values] = random.pick(Object.entries(KINDS));
  const callMs = random.pick([0, 100, 300]);
  const did = [];
  const wrong = (what) => part.note(seed, `${did.join(', ')}, calls of ${callMs} ms: ${what}`);
  const files = new Model({ run: random.pick(['running', 'stopped']) }).files();
  const platform = await openPlatform({ files, kins: KINS });
  const panel = await openNetPanel(part.app, platform, { engine: part.engine, onError: (message) => wrong(`an error in the page: ${message}`) });
  await panel.settled();
  platform.fault = () => ({ ms: callMs });
  let last;
  for (let left = 1 + random.below(2); left >= 0; left -= 1) {
    const [value, choose] = random.pick(values.filter(([one]) => one !== last));
    last = value;
    await choose(panel);
    const ms = random.below(left ? GAP_MS : random.pick([SOON_MS, LATE_MS]));
    did.push(value, `${ms} ms`);
    total.choices += 1;
    await pause(ms);
  }
  const isSaving = await closeAndTell(panel) === SAVING;
  await pause(callMs + UNDER_WAY_MS);
  const saved = savedIn(Object.fromEntries(platform.files))[key];
  if (!isSaving && saved !== last) wrong(`it did not say ${SAVING} when it was closed, and the file holds ${saved}`);
  total.panels += 1;
  total[isSaving ? 'closed while saving' : 'closed when saved'] += 1;
  more['lost while saving'] += saved !== last;
  await panel.close();
  platform.close();
}

await inParallel(Array.from({ length: part.worlds }, (_, i) => part.seed + i), live, TOGETHER);
part.finish(total, more);
