// The panel is closed right after a tap, or the whole page around it goes away, over real HTTP and by the real clock. What
// was chosen must be in the files all the same. Two things are told apart. Two or three choices of one kind, up to a second
// and a half apart: Kindroid asks for a second between two saves of a file, so the last one may be lost, but only while the
// panel says "Saving". And a page that goes away at the tap itself. The panel has sent everything by
// then, as is seen where only the panel is closed, but some browsers end the requests of a page with it. How many of the
// buttons get lost so is held to a limit.
/* global window */
import { setTimeout as pause } from 'node:timers/promises';
import { FILES } from '../../src/core/saved.js';
import { ENGINES, openNetPanel } from './browser.mjs';
import { inParallel } from './parallel.mjs';
import { APP, chance, openPart } from './part.mjs';
import { openPlatform } from './platform.mjs';
import { KINS } from './world.mjs';

const part = openPart({ app: APP, engine: ENGINES, times: 3, seed: 1 });

const SAVED_MS = 2000; // from the tap to the file, on a busy computer
const ROOMS = 2; // panels at the same time: Firefox loses requests of its own on a busy computer
/**
 * The share of the buttons that may get lost with a page that goes at the tap itself, when it was at rest before that.
 * The browser decides it: the panel before the three files lost as many or more. Measured of 90, twice: Chromium 2 and 0,
 * WebKit 8 and 9, Firefox 58 and 66. A panel that waits 20 ms before it saves loses all of them.
 */
const LOST_AT_ONCE = { chromium: 0.05, webkit: 0.3, firefox: 0.85 };
/** The same for a page that goes later. Firefox loses some there too, 2 of 240 also when the page saves without a panel. */
const LOST_LATER = { chromium: 0, webkit: 0, firefox: 0.05 };
const REST_MS = 200; // while a page is still busy with the choice before, the share hangs on how fast this computer draws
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
/** Each kind of choice: how it is made, and what the file holds then. */
const KINDS = {
  run: [['running', play], ['paused', (panel) => panel.tap('pause')], ['stopped', stop]],
  intervalMin: [[15, (panel) => panel.slide('Home')], [60, slide]],
  kinId: [[ISA.id, (panel) => panel.frame.selectOption('#kin', ISA.id)], [BO.id, chooseKin]],
};
const GAP_MS = 1500; // the longest between two of them, and from the last one to the end
const CLOSE_MS = 2500;
const ROWS = 40; // for each time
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

const total = { 'panels closed': 0, 'choices in a row': 0 };
const SAVING = 'Saving';
const more = { 'closed while saving': 0, 'of them lost': 0 };

/** What a file holds of a choice; a file that is missing, or was cut off, holds nothing. */
const valueIn = (text, key) => { try { return JSON.parse(text)[key]; } catch { return null; } };

/** One panel that is closed. Returns the choices that are not in the files. */
async function closing({ before, taps, after, kins = KINS }, { way, wait, callMs, rest = 0 }, wrong) {
  const platform = await openPlatform({ files: before ? filesOf(before) : {}, kins });
  const panel = await openNetPanel(part.app, platform, { engine: part.engine, onError: (message) => wrong(`an error in the page: ${message}`) });
  await panel.settled();
  platform.fault = () => ({ ms: callMs });
  for (const tap of taps) {
    await pause(rest);
    await tap(panel);
  }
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

/** Only the panel is closed: then everything is saved, always. */
async function panelClosed({ name, one, how }) {
  const wrong = wrongIn(name, how);
  const lost = await closing(one, how, wrong);
  total['panels closed'] += 1;
  if (lost.length) wrong(`not saved: ${lost.join(', ')}`);
}

/** Pages that go away. The share that takes a button with it is held to a limit; the other choices are only counted. */
async function pagesGone(when, all, { most, rooms }) {
  let [buttons, others] = [0, 0];
  await inParallel(all, async ({ name, one, how }) => {
    const lost = await closing(one, how, wrongIn(name, how));
    buttons += lost.includes('run');
    others += lost.filter((key) => key !== 'run').length;
  }, rooms);
  total[`pages gone ${when}`] = all.length;
  Object.assign(more, { [`buttons lost ${when}`]: buttons, [`other choices lost ${when}`]: others });
  const share = buttons / all.length;
  if (share > most) part.note(0, `${Math.round(share * 100)}% of the buttons were lost with a page that went ${when}, at most ${most * 100}% may be`);
}

/** Closes the panel and tells what it said at that moment. */
const closeAndTell = ({ page }) => page.evaluate(() => {
  const frame = window.document.querySelector('iframe');
  const said = frame.contentWindow.document.getElementById('title').textContent;
  frame.remove();
  return said;
});

/** Choices of one kind in a row: the last one is saved, or the panel said "Saving" when it was closed. */
async function inARow(seed) {
  const random = chance(seed);
  const key = random.pick(Object.keys(KINDS));
  const callMs = random.pick([0, 100, 300]);
  const platform = await openPlatform({ files: filesOf(random.pick([RUNNING, STOPPED])), kins: KINS });
  const did = [];
  const wrong = (what) => part.note(seed, `${did.join(', ')}, calls of ${callMs} ms: ${what}`);
  const panel = await openNetPanel(part.app, platform, { engine: part.engine, onError: (message) => wrong(`an error in the page: ${message}`) });
  await panel.settled();
  platform.fault = () => ({ ms: callMs });
  let last;
  for (let n = 2 + random.below(2); n > 0; n -= 1) {
    const [value, choose] = random.pick(KINDS[key].filter(([one]) => one !== last && one !== 'paused'));
    last = value;
    await choose(panel);
    const ms = random.below(n > 1 ? GAP_MS : CLOSE_MS);
    did.push(value, `${ms} ms`);
    await pause(ms);
  }
  const said = await closeAndTell(panel);
  await pause(callMs + 200); // a save that is under way
  const isSaved = valueIn(platform.files.get(FILE_OF[key]), key) === last;
  if (said === SAVING) {
    more['closed while saving'] += 1;
    more['of them lost'] += !isSaved;
  } else if (!isSaved) wrong(`closed while it said ${said}, and the file holds ${platform.files.get(FILE_OF[key])}`);
  total['choices in a row'] += 1;
  await panel.close();
  platform.close();
}

const cases = Object.entries(CASES);
const isPage = ({ way }) => way === AT_ONCE.way;
const atOnce = plan(cases, [{ ...AT_ONCE, rest: REST_MS }], part.times * 3);
await pagesGone('at the tap', atOnce, { most: LOST_AT_ONCE[part.engine], rooms: 1 });
await pagesGone('later', plan(cases, HOWS.filter(isPage), part.times), { most: LOST_LATER[part.engine], rooms: ROOMS });
await inParallel(plan(cases, HOWS.filter((how) => !isPage(how)), part.times), panelClosed, ROOMS);
await inParallel(Array.from({ length: ROWS * part.times }, (_, i) => part.seed + i), inARow, ROOMS);
part.finish(total, more);
