// The panel is closed right after a tap, or the whole page around it goes away, over real HTTP and by the real clock. What
// was chosen must be in the files all the same. Two things are told apart: a second choice of the same kind within the
// second that Kindroid asks between two saves of a file, a known limit (docs/decisoes.md), and a page that goes away at the
// tap itself. The panel has sent everything by then, as is seen where only the panel is closed, but some browsers end the
// requests of a page with it. How many of the buttons get lost so is held to a limit.
/* global window */
import { setTimeout as pause } from 'node:timers/promises';
import { FILES } from '../../src/core/saved.js';
import { ENGINES, openNetPanel } from './browser.mjs';
import { inParallel } from './parallel.mjs';
import { APP, openPart } from './part.mjs';
import { openPlatform } from './platform.mjs';
import { KINS } from './world.mjs';

const part = openPart({ app: APP, engine: ENGINES, times: 3 });

const SAVED_MS = 2000; // from the tap to the file, on a busy computer
const ROOMS = 2; // panels at the same time: Firefox loses requests of its own on a busy computer
/**
 * The share of the buttons that may get lost with a page that goes at the tap itself: on a page at rest, and right after
 * another choice, while the page is still busy with that one. The browser decides it: the panel before the three files lost
 * as many or more. Measured: Chromium 0 of 40 and 18 of 48, WebKit 4 of 40 and 1 of 48, Firefox 19 of 40 and 31 of 48.
 */
const LOST_AT_ONCE = { chromium: [0.05, 0.65], webkit: [0.35, 0.35], firefox: [0.75, 0.85] };
const REST_MS = 200;
const ALONE = 40; // buttons on a page at rest: enough for a share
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
};
/** Two of one kind, where the second may be lost. */
const SAME_KIND = { 'Play, then Stop at once': { before: STOPPED, taps: [play, stop], after: { run: 'stopped' } } };
const CALLS_MS = [0, 300]; // how long each call takes
const AT_ONCE = { way: 'the page gone', wait: 0 };
const HOWS = [['the panel closed', 0], ['the panel closed', 30], ['the panel closed', 300], [AT_ONCE.way, 30], [AT_ONCE.way, 300]]
  .map(([way, wait]) => ({ way, wait }));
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

const total = { closings: 0, 'choices to be saved': 0, 'pages gone at the tap': 0 };
const more = { 'second choices of a kind at once': 0, 'of them lost': 0 };

/** What a file holds of a choice; a file that is missing, or was cut off, holds nothing. */
const valueIn = (text, key) => { try { return JSON.parse(text)[key]; } catch { return null; } };

/** One panel that is closed. Returns the choices that are not in the files. */
async function closing({ before, taps, after, kins = KINS }, { way, wait, callMs, rest = 0 }, wrong) {
  const platform = await openPlatform({ files: before ? filesOf(before) : {}, kins });
  const panel = await openNetPanel(part.app, platform, { engine: part.engine, onError: (message) => wrong(`an error in the page: ${message}`) });
  await panel.settled();
  await pause(rest);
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

const wrongIn = (name, { way, wait, callMs }) => (what) => part.note(0, `${name}, ${way} after ${wait} ms, calls of ${callMs} ms: ${what}`);

/** Every case in each of these ways, so many times. */
const plan = (cases, hows, times) => Array.from({ length: times }, () => cases.flatMap(([name, one]) => (
  hows.flatMap((how) => CALLS_MS.map((callMs) => ({ name, one, how: { ...how, callMs } })))))).flat();

/** What must be saved always. */
async function always({ name, one, how }) {
  const wrong = wrongIn(name, how);
  const lost = await closing(one, how, wrong);
  total.closings += 1;
  total['choices to be saved'] += Object.keys(one.after).length;
  if (lost.length) wrong(`not saved: ${lost.join(', ')}`);
}

/** The buttons that get lost with a page that goes at the tap, held to a limit; `others` are the choices before them. */
async function atOnce(what, all, limit) {
  const lost = { button: 0, others: 0 };
  await inParallel(all, async ({ name, one, how }) => {
    const names = await closing(one, how, wrongIn(name, how));
    lost.button += names.includes('run');
    lost.others += names.filter((key) => key !== 'run').length;
  }, 1);
  total['pages gone at the tap'] += all.length;
  more[`buttons lost of ${all.length} ${what}`] = lost.button;
  more[`other choices lost ${what}`] = lost.others;
  const share = lost.button / all.length;
  if (share > limit) part.note(0, `${Math.round(share * 100)}% of the buttons ${what} went with their page, at most ${limit * 100}% may`);
}

async function twice({ name, one, how }) {
  more['second choices of a kind at once'] += 1;
  more['of them lost'] += (await closing(one, how, wrongIn(name, how))).length;
}

const { Stop, ...others } = CASES;
const cases = Object.entries(CASES);
const [aloneMost, afterMost] = LOST_AT_ONCE[part.engine];
await atOnce('at rest', plan([['Stop', Stop]], [{ ...AT_ONCE, rest: REST_MS }], ALONE / CALLS_MS.length), aloneMost);
await atOnce('after another choice', plan(Object.entries(others), [AT_ONCE], part.times * 2), afterMost);
await inParallel(plan(cases, HOWS, part.times), always, ROOMS);
await inParallel(plan(Object.entries(SAME_KIND), [...HOWS, AT_ONCE], 1), twice, ROOMS);
part.finish(total, more);
