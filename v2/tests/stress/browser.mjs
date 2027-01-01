// The real panel in a browser, inside a page that plays Kindroid. Two kinds of Kindroid stand behind that page: one in the
// page itself, with a clock that runs only when it is told to (openPanel), and the platform over HTTP (openNetPanel).
/* global window */
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { basename, extname, join } from 'node:path';
import { FILES } from '../../src/core/saved.js';
import { KINS } from './world.mjs';

const CHOICES = [FILES.RUN, FILES.INTERVAL, FILES.CHOSEN_KIN];

/** What the files of the choices hold: { run, intervalMin, kinId }. */
export function savedIn(files) {
  const [{ run }, { intervalMin }, { kinId }] = CHOICES.map((path) => JSON.parse(files[path] ?? '{}'));
  return { run, intervalMin, kinId };
}

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
const LOADING_MS = 60000; // more than a busy computer needs between two orders to the browser
const SETTLE_MS = 12; // messages between the page and the panel go by the real clock
const PHONE = { width: 390, height: 844 };

// The page around the panels. `host.take(message, panel)` is what Kindroid does with a message: what it answers, or nothing
// for no answer. `host.heard` holds every message that came, `host.count` how many there were.
const HOST = `
  const host = window.host = { heard: [], count: 0 };
  addEventListener('message', async ({ source, data }) => {
    host.heard.push({ ...data, at: Date.now() });
    host.count += 1;
    const said = await host.take(data, source);
    if (said) source?.postMessage({ kin: data.kin, path: data.path, name: data.name, id: data.id, ...said }, '*');
  });`;

// Kindroid in the page. `trouble` holds, by the kind of a message, { ms, fails, silent }: late, refused, or never answered. Or
// { late }: done at once, and answered so many ms later. `current`: the chat that the panel was opened from.
// For the app's action also the `summary` that it ends with.
// Like the real one it refuses to write a file twice within a second. While `fates` has numbers from 0 to 1, each save takes one
// that decides how it goes: refused, not answered (with or without the file written), late, or well.
const IN_MEMORY = `
  Object.assign(host, { files: {}, kins: [], current: undefined, trouble: {}, fates: [], wroteAt: {} });
  const later = (panel, ms) => new Promise((resolve) => { (panel ?? window).setTimeout(resolve, ms); }); // by the clock of the panel, if it is still there
  async function write({ path, body }, panel) {
    if (Date.now() - (host.wroteAt[path] ?? 0) < 1000) return { ok: false };
    host.wroteAt[path] = Date.now();
    const fate = host.fates.shift() ?? 1;
    if (fate < 0.15) return { ok: false };
    if (fate < 0.25) return null;
    if (fate >= 0.35 && fate < 0.6) await later(panel, (fate - 0.35) * 48000);
    host.files[path] = body;
    return fate < 0.35 ? null : { ok: true };
  }
  const effects = {
    kins: () => ({ ok: true, kins: host.kins, current: host.current }),
    'files.read': ({ path }) => ({ ok: true, body: host.files[path] ?? null }),
    'files.write': write,
    action: (data, panel, { summary }) => ({ ok: true, summary }),
  };
  host.take = async (data, panel) => {
    const trouble = host.trouble[data.kin] ?? {};
    if (trouble.silent) return null;
    if (trouble.ms) await later(panel, trouble.ms);
    const said = trouble.fails ? { ok: false } : await effects[data.kin](data, panel, trouble);
    if (trouble.late) await later(panel, trouble.late);
    return said;
  };`;

// Kindroid over HTTP. What its real page does with a call that fails or never ends is not known: here it says that it was
// refused, and gives up after 10 s. Without an end, a few of them would hold every connection of the browser.
const OVER_HTTP = `
  const call = async (url, more) => {
    const answer = await fetch(url, { ...more, headers: { authorization: host.authorization }, signal: AbortSignal.timeout(10000) });
    if (!answer.ok && answer.status !== 404) throw new Error(answer.status);
    return answer;
  };
  const effects = {
    kins: async () => ({ ok: true, ...await (await call('/kin/kins')).json() }), // what the platform gives: kins, current
    'files.read': async ({ path }) => {
      const answer = await call(host.files + path);
      return { ok: true, body: answer.ok ? await answer.text() : null };
    },
    'files.write': async ({ path, body }) => ({ ok: (await call(host.files + path, { method: 'PUT', body })).ok }),
    action: async ({ name, input }) => (await call('/action', { method: 'POST', body: JSON.stringify({ name, input }) })).json(),
  };
  host.open = 0; // calls that are under way
  host.take = (data) => {
    host.open += 1;
    return effects[data.kin](data).catch(() => ({ ok: false })).finally(() => { host.open -= 1; });
  };`;

const frameTag = ({ width, height }) => `<iframe src="/index.html" style="width:${width}px;height:${height}px;border:0"></iframe>`;

/** The page around the panels, with the panel's own files: gives { type, body } for an address, or null. */
export function pageOf(app, { script, setup, screen = PHONE, panels = 1 }) {
  const host = `<!doctype html><meta charset="utf-8"><style>body { margin: 0; display: flex } iframe { flex: none }</style>${frameTag(screen).repeat(panels)}
    <script>${HOST}${script}Object.assign(host, ${JSON.stringify(setup).replaceAll('<', '\\u003c')});</script>`;
  return (url) => {
    if (url === '/') return { type: 'text/html', body: host };
    const file = join(app, 'screen', basename(url.split('?')[0]));
    return existsSync(file) ? { type: TYPES[extname(file)], body: readFileSync(file) } : null;
  };
}

async function serve(page) {
  const server = createServer(({ url }, response) => {
    const file = page(url);
    if (file) response.setHeader('content-type', file.type).end(file.body);
    else response.writeHead(404).end();
  });
  await new Promise((resolve) => { server.listen(0, resolve); });
  return server;
}

export const ENGINES = ['chromium', 'webkit', 'firefox'];

/**
 * The browser for the parts, installed for the whole system and not in this project. WebKit and Firefox are looked for in
 * the folder that ENGINES_PATH names. Playwright reads the folder once, so a process has one engine.
 */
function engineOf(engine) {
  if (engine !== 'chromium') process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.ENGINES_PATH;
  return createRequire(import.meta.url)('playwright')[engine];
}

/** Whether a part can run in this engine here. */
export const hasEngine = (engine) => engine === 'chromium' || Boolean(process.env.ENGINES_PATH);

let shared = null; // one browser for all panels of a part: { browser, users }

/** A page of its own, as on a device of its own. `close()` ends the browser with its last page. */
async function openPage({ engine = 'chromium', screen = PHONE, panels = 1, look = {}, prepare = async () => {}, onError }) {
  if (!hasEngine(engine)) throw new Error(`${engine} is not here: ENGINES_PATH must name its folder`);
  shared ??= { browser: engineOf(engine).launch(), users: 0 };
  shared.users += 1;
  const browser = await shared.browser;
  const viewport = { ...screen, width: screen.width * panels }; // a panel that is out of sight is held back by WebKit
  const context = await browser.newContext({ timezoneId: 'UTC', viewport, ...look });
  // Whether the phone shows the panel is up to the part: see sleep() and wake().
  await context.addInitScript(() => {
    Object.defineProperty(window.document, 'hidden', { get: () => window.top.isAsleep === true });
  });
  await prepare(context);
  const page = await context.newPage();
  page.on('pageerror', ({ message }) => onError(message));
  const close = async () => {
    await context.close();
    shared.users -= 1;
    if (shared.users) return;
    shared = null;
    await browser.close();
  };
  return { page, close };
}

/** What a part does with a panel, whatever Kindroid it has. */
function handlesOf(page) {
  const frames = page.frames().slice(1);
  const [first] = frames;
  return {
    page, frames, frame: first,
    tap: (id, frame = first) => frame.click(`#${id}`, { force: true }), // `force`: also a button that cannot be used now
    slide: async (key, frame = first) => { await frame.focus('#interval'); await page.keyboard.press(key); },
    /** The messages since the last call, oldest first. */
    heard: () => page.evaluate(() => window.host.heard.splice(0)),
  };
}

const showAll = (page, isAsleep) => page.evaluate((value) => {
  window.isAsleep = value;
  for (const { document } of Array.from(window.frames)) document.dispatchEvent(new window.Event('visibilitychange'));
}, isAsleep);

/**
 * Opens the panel of the app in a folder, at the moment `t` of the phone. `onError` hears of every error in the page.
 * `trouble`: see setTrouble. `kins` and `current`: see setKins. `panels`: so many beside each other, with the same files.
 * `screen`: { width, height }. `look`: what else the page is opened with, as Playwright has it. `prepare(context)` comes
 * before the page. `hasRealClock`: time goes by itself, from now.
 */
export async function openPanel(app, { t, files, kins = KINS, current, trouble = {}, onError, panels, hasRealClock = false, ...how }) {
  const setup = { files, kins, current, trouble };
  const server = await serve(pageOf(app, { script: IN_MEMORY, setup, screen: how.screen, panels }));
  const { page, close } = await openPage({ ...how, panels, onError });
  if (!hasRealClock) await stopClock(page, t);
  await page.goto(`http://localhost:${server.address().port}/`);
  const handles = handlesOf(page);
  for (const frame of handles.frames) await frame.waitForSelector('#play');
  /** Until no message has come for a moment: on a busy computer one moment alone is too short for an answer. */
  const settled = async () => {
    let [before, count] = [null, await page.evaluate(() => window.host.count)];
    while (count !== before) {
      before = count;
      await page.waitForTimeout(SETTLE_MS);
      count = await page.evaluate(() => window.host.count);
    }
  };
  return {
    ...handles,
    pass: async (ms) => { await settled(); await page.clock.runFor(ms); await settled(); },
    /** The same, but each timer runs once, at the end: how a browser treats a page that it holds back. */
    jump: async (ms) => { await page.clock.fastForward(ms); await settled(); },
    /** The phone is locked: its page is hidden and nothing in it runs until `wake`, at the moment `at`. */
    sleep: () => showAll(page, true),
    wake: async (at) => { await page.clock.setSystemTime(new Date(at)); await showAll(page, false); await settled(); },
    file: (name) => page.evaluate((path) => window.host.files[path], name),
    /** The files of what the person chose, by name; one that was never saved is missing. */
    choices: async () => {
      const saved = await page.evaluate(() => window.host.files);
      return Object.fromEntries(CHOICES.filter((path) => path in saved).map((path) => [path, saved[path]]));
    },
    setFile: (name, text) => page.evaluate(([path, body]) => { window.host.files[path] = body; }, [name, text]),
    /** The list that Kindroid gives from now on, and the chat that the panel was opened from, as Kindroid names it. */
    setKins: (attached, from) => page.evaluate((list) => { Object.assign(window.host, list); }, { kins: attached, current: from }),
    setFates: (fates) => page.evaluate((all) => { window.host.fates = all; }, fates),
    /** How each kind of message goes from now on: see IN_MEMORY. */
    setTrouble: (next) => page.evaluate((all) => { window.host.trouble = all; }, next),
    close: async () => { await close(); server.close(); },
  };
}

/** Stops the clock of a page at the moment `t`. */
async function stopClock(page, t) {
  await page.clock.install({ time: new Date(t - LOADING_MS) }); // it runs until it is told to stand still
  await page.clock.pauseAt(new Date(t));
}

/**
 * Opens the panel with the platform (platform.mjs) as its Kindroid, by the real clock. With `t` its clock stands still at
 * that moment and goes on only with `jump`. Its calls take real time, so none of them is ever slow to the panel.
 */
export async function openNetPanel(app, platform, { t, onError, ...how }) {
  platform.page = pageOf(app, { script: OVER_HTTP, setup: platform.panel, screen: how.screen });
  const { page, close } = await openPage({ ...how, onError });
  if (t) await stopClock(page, t);
  await page.goto(`${platform.address}/`);
  await page.frames().at(-1).waitForSelector('#play');
  /**
   * Waits until every call has its answer and the panel asks nothing more: two quiet looks in a row. One is not enough, because
   * the panel reads the place and the outfit only after the answers of its other files, and between them no call is open.
   */
  const settled = async () => {
    let [quiet, before] = [0, null];
    while (quiet < 2) {
      await page.waitForTimeout(SETTLE_MS);
      const { open, count } = await page.evaluate(() => ({ open: window.host.open, count: window.host.count }));
      quiet = open === 0 && count === before ? quiet + 1 : 0;
      before = count;
    }
  };
  return {
    ...handlesOf(page), close, settled,
    jump: async (ms) => { await page.clock.fastForward(ms); await settled(); },
    /** What a phone does when its owner comes back to the panel. */
    comeBack: () => showAll(page, false),
    /** The phone is locked: nothing in the panel runs until `wake`, at the moment `at`, and then its timers are still to come. */
    sleep: () => showAll(page, true),
    wake: async (at) => { await page.clock.setSystemTime(new Date(at)); await showAll(page, false); await settled(); },
  };
}

/** What the person chose, as a panel shows it. */
export const readChoice = ({ frame }) => frame.evaluate(() => {
  const RUNS = { play: 'running', pause: 'paused', stop: 'stopped' };
  const id = Object.keys(RUNS).find((name) => window.document.getElementById(name).getAttribute('aria-pressed') === 'true');
  return { run: RUNS[id], every: Number(window.document.getElementById('interval').value) };
});

/** The dream on a line of its own, in the texts of a panel, and the small line below it that says from which sleep it is. */
export const [DREAM_LINE, DREAM_FROM] = ['line Dream', 'from which sleep'];
/** The texts and lights on a panel, by the id of their element, and each line with a name as `line <name>`. A text that is hidden is ''. */
export const readTexts = ({ frame }) => frame.evaluate(() => {
  const said = (element) => (element.closest('[hidden]') ? '' : element.dataset.light ?? element.textContent);
  const all = (selector, nameOf) => [...window.document.querySelectorAll(selector)].map((element) => [nameOf(element), element]);
  const texts = all('[id]', ({ id }) => id).map(([name, element]) => [name, said(element)]);
  const lines = all('dt', (name) => `line ${name.textContent}`).map(([name, element]) => [name, said(element.nextElementSibling)]);
  const small = [...window.document.querySelectorAll('body *')]
    .find((element) => !element.childElementCount && element.textContent.startsWith('From the sleep that ended'));
  return Object.fromEntries([...texts, ...lines, ['from which sleep', small ? said(small) : '']]);
});

/** What a panel says of the Kin that a send went to: nothing for the `chosen` one, `kins` being the list that the panel has. */
export const whoseSend = (kin, { chosen, kins }) => (kin === chosen ? '' : `${kins.find(({ id }) => id === kin)?.name ?? 'Another Kin'} \u00b7 `);
/** The name in front of a line about a send, as whoseSend() gives it. */
export const nameIn = (line) => /^.* \u00b7 /.exec(line)?.[0] ?? '';
/** What promises on a panel that the app asks again. The panel itself asks for its list again: that is no such promise. */
export const promisesIn = (texts) => Object.values(texts).filter((text) => /The app asks again|, and asks again/.test(text));
