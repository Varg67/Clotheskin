// The real panel in Chromium, in a page that plays Kindroid, with a clock that runs only when it is told to.
/* global window */
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { basename, extname, join } from 'node:path';
import { KINS } from './world.mjs';

const { chromium } = createRequire(import.meta.url)('playwright'); // installed for the whole system, not in this project

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
const SETTLE_MS = 12; // messages between the page and the panel go by the real clock

// Like Kindroid it refuses to write twice within a second. While `host.fates` has numbers from 0 to 1, each save takes one
// that decides how it goes: refused, not answered (with or without the file written), late, or well.
const HOST = `<!doctype html><iframe src="/index.html" style="width:390px;height:844px;border:0"></iframe><script>
  const host = window.host = { files: {}, kins: [], fates: [], wroteAt: 0 };
  addEventListener('message', ({ source, data }) => {
    const answer = (extra) => source?.postMessage({ kin: data.kin, path: data.path, name: data.name, id: data.id, ...extra }, '*');
    if (data.kin === 'kins') answer({ ok: true, kins: host.kins });
    if (data.kin === 'files.read') answer({ ok: true, body: host.files[data.path] ?? null });
    if (data.kin !== 'files.write') return;
    if (Date.now() - host.wroteAt < 1000) return answer({ ok: false });
    host.wroteAt = Date.now();
    const land = () => { host.files[data.path] = data.body; };
    const fate = host.fates.shift() ?? 1;
    if (fate < 0.15) return answer({ ok: false });
    if (fate < 0.25) return;
    if (fate < 0.35) return land();
    if (fate < 0.6) return source.setTimeout(() => { land(); answer({ ok: true }); }, (fate - 0.35) * 48000);
    land();
    answer({ ok: true });
  });
</script>`;

function serve(screen, setup) {
  const page = HOST.replace('</script>', `Object.assign(host, ${JSON.stringify(setup)});</script>`);
  return createServer((request, response) => {
    if (request.url === '/') return response.setHeader('content-type', 'text/html').end(page);
    const file = join(screen, basename(request.url.split('?')[0]));
    if (!existsSync(file)) return response.writeHead(404).end();
    return response.setHeader('content-type', TYPES[extname(file)]).end(readFileSync(file));
  });
}

/** Opens the panel of the app in a folder, at the moment `t`. `onError` hears of every error in the page. */
export async function openPanel(app, { t, files, onError }) {
  const server = serve(join(app, 'screen'), { files, kins: KINS });
  await new Promise((resolve) => { server.listen(0, resolve); });
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ timezoneId: 'UTC' })).newPage();
  page.on('pageerror', ({ message }) => onError(message));
  await page.clock.install({ time: new Date(t - 1000) });
  await page.clock.pauseAt(new Date(t));
  await page.goto(`http://localhost:${server.address().port}/`);
  const frame = page.frames().at(-1);
  await frame.waitForSelector('#play');
  return {
    frame,
    pass: async (ms) => { await page.waitForTimeout(SETTLE_MS); await page.clock.runFor(ms); await page.waitForTimeout(SETTLE_MS); },
    tap: (id) => frame.click(`#${id}`, { force: true }), // `force`: also a button that cannot be used now
    slide: async (key) => { await frame.focus('#interval'); await page.keyboard.press(key); },
    file: (name) => page.evaluate((path) => window.host.files[path], name),
    setFile: (name, text) => page.evaluate(([path, body]) => { window.host.files[path] = body; }, [name, text]),
    setFates: (fates) => page.evaluate((all) => { window.host.fates = all; }, fates),
    close: async () => { await browser.close(); server.close(); },
  };
}

/** What the person chose, as the panel shows it. */
export const readChoice = (panel) => panel.frame.evaluate(() => {
  const RUNS = { play: 'running', pause: 'paused', stop: 'stopped' };
  const id = Object.keys(RUNS).find((name) => window.document.getElementById(name).getAttribute('aria-pressed') === 'true');
  return { run: RUNS[id], every: Number(window.document.getElementById('interval').value) };
});
