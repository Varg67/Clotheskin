// The panel is closed right after a tap, or the whole page around it goes away, over real HTTP and by the real clock. What
// was chosen must be in the files all the same. Two things are not wrong, but told apart: a second choice of the same kind
// within the second that Kindroid asks between two saves of a file, a known limit (docs/decisoes.md), and a page that goes
// away at the tap itself: its own requests may end with it. That the panel had sent everything by then is seen where only the
// panel is closed.
/* global window */
import { setTimeout as pause } from 'node:timers/promises';
import { FILES } from '../../src/core/saved.js';
import { ENGINES, openNetPanel } from './browser.mjs';
import { inParallel } from './parallel.mjs';
import { APP, openPart } from './part.mjs';
import { openPlatform } from './platform.mjs';
import { KINS } from './world.mjs';

const part = openPart({ app: APP, engine: ENGINES, times: 4 });

const SAVED_MS = 3000; // from the tap to the file, on a busy computer
const ROOMS = 6; // panels at the same time: they mostly wait
const LONG_AGO = '2026-01-01T10:00:00.000Z';
const [ISA, BO] = KINS;

const stop = (panel) => panel.tap('stop');
const play = (panel) => panel.tap('play');
const slide = (panel) => panel.slide('End');
const chooseKin = (panel) => panel.frame.selectOption('#kin', BO.id);

const RUNNING = { run: 'running', intervalMin: 30, kinId: ISA.id };
const STOPPED = { ...RUNNING, run: 'stopped' };

/** What is chosen, one after the other, over what was saved before (nothing: the first use), and what the files must hold. */
const CASES = {
  Stop: { before: RUNNING, taps: [stop], after: { run: 'stopped' } },
  'the slider, then Stop': { before: RUNNING, taps: [slide, stop], after: { run: 'stopped', intervalMin: 60 } },
  'another Kin, then Stop': { before: RUNNING, taps: [chooseKin, stop], after: { run: 'stopped', kinId: BO.id } },
  'Play with a Kin that was never saved': { kins: [ISA], taps: [play], after: { run: 'running', kinId: ISA.id } },
  'the slider, another Kin, then Play': { before: STOPPED, taps: [slide, chooseKin, play], after: { run: 'running', intervalMin: 60, kinId: BO.id } },
  'Play, then Stop at once': { before: STOPPED, taps: [play, stop], after: { run: 'stopped' }, isKnownLimit: true },
};
const WAITS = [0, 30, 300];
const CALLS_MS = [0, 300]; // how long each call takes
const WAYS = {
  'the panel closed': ({ page }) => page.evaluate(() => { window.document.querySelector('iframe').remove(); }),
  'the page gone': ({ page }) => page.goto('about:blank'),
};

const filesOf = ({ run, intervalMin, kinId }) => ({
  [FILES.RUN]: JSON.stringify({ v: 1, run, since: LONG_AGO, changedAt: null }),
  [FILES.INTERVAL]: JSON.stringify({ v: 1, intervalMin, changedAt: null }),
  [FILES.CHOSEN_KIN]: JSON.stringify({ v: 1, kinId, since: LONG_AGO }),
});
const FILE_OF = { run: FILES.RUN, intervalMin: FILES.INTERVAL, kinId: FILES.CHOSEN_KIN };

const total = { closings: 0, 'choices to be saved': 0 };
const more = { 'choices lost with a page that went at once': 0,  'second choices of a kind at once': 0, 'of them lost': 0 };

/** What a file holds of a choice; a file that is missing, or was cut off, holds nothing. */
const valueIn = (text, key) => { try { return JSON.parse(text)[key]; } catch { return null; } };

/** One panel that is closed. Returns the choices that are not in the files. */
async function closing({ before, taps, after, kins = KINS }, { way, wait, callMs }, wrong) {
  const platform = await openPlatform({ files: before ? filesOf(before) : {}, kins });
  const panel = await openNetPanel(part.app, platform, { engine: part.engine, onError: (message) => wrong(`an error in the page: ${message}`) });
  await panel.settled();
  platform.fault = () => ({ ms: callMs });
  for (const tap of taps) await tap(panel);
  if (wait) await pause(wait);
  await WAYS[way](panel);
  const lost = () => Object.keys(after).filter((key) => valueIn(platform.files.get(FILE_OF[key]), key) !== after[key]);
  for (const until = Date.now() + SAVED_MS; lost().length && Date.now() < until;) await pause(50);
  await panel.close();
  platform.close();
  return lost();
}

const all = [];
for (const [name, one] of Object.entries(CASES)) {
  for (const way of Object.keys(WAYS)) {
    const hows = WAITS.flatMap((wait) => CALLS_MS.map((callMs) => ({ name, one, way, wait, callMs })));
    for (let n = 0; n < part.times; n += 1) all.push(...hows);
  }
}
await inParallel(all, async ({ name, one, ...how }) => {
  const wrong = (what) => part.note(0, `${name}, ${how.way} after ${how.wait} ms, calls of ${how.callMs} ms: ${what}`);
  const lost = await closing(one, how, wrong);
  if (one.isKnownLimit) {
    more['second choices of a kind at once'] += 1;
    more['of them lost'] += lost.length;
    return;
  }
  total.closings += 1;
  total['choices to be saved'] += Object.keys(one.after).length;
  if (how.way === 'the page gone' && how.wait === 0) more['choices lost with a page that went at once'] += lost.length;
  else if (lost.length) wrong(`not saved: ${lost.join(', ')}`);
}, ROOMS);
part.finish(total, more);
