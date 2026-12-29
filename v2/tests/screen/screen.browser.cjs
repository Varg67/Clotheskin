// The real panel (v2/screen/) in Chromium, inside a stand-in for the Workshop frame, with a controlled clock.
//   node v2/tests/screen/screen.browser.cjs [folder for screenshots, or ''] [part of a test's name]
/* global window, document */
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const SCREEN = path.join(__dirname, '../../screen');
const [, , SHOTS, ONLY = ''] = process.argv;
const WORKERS = 4;
const LONGEST = 'left open for hours';
const NOW = '2026-12-22T10:05:00Z';
const at = (time) => `2026-12-22T${time.length === 5 ? `${time}:00` : time}.000Z`;
const ISA = { id: 'k1', name: 'Isa' };
const BEA = { id: 'k2', name: 'Bea' };
const SETTINGS = { run: 'running', intervalMin: 30, kinId: 'k1', since: at('08:50'), changedAt: null };
/** The three files of what the person chose. Both times are those of the run. */
const filesOf = ({ run, intervalMin, kinId, since, changedAt }) => ({
  'run.json': { v: 1, run, since, changedAt },
  'interval.json': { v: 1, intervalMin, changedAt: null },
  'chosen-kin.json': { v: 1, kinId, since: null },
});
const latest = (...times) => times.filter(Boolean).sort().pop() ?? null;
/** What was chosen in the Kindroid of the run's tests, as `open` takes it. */
const chosenIn = (world) => {
  const { since, changedAt, ...rest } = world.settings();
  return { ...rest, since: latest(...since), changedAt: latest(...changedAt) };
};
const LOG = [
  { slot: at('10:00'), at: at('10:01'), ms: 9200, result: 'ok', kinId: 'k1' },
  { slot: at('09:30'), at: at('09:30:40'), ms: 75000, result: 'slow', kinId: 'k1' },
  { slot: at('09:00'), at: at('09:01'), ms: 6100, result: 'ok', kinId: 'k1' },
];
const STATE = {
  v: 1, version: '1.0.0', tz: 'UTC', lastStartAt: at('10:01'), sending: null, lastSlot: at('10:00'), failures: 0, retrySlot: null, problem: null,
  reply: { kinId: 'k1', at: at('10:01'), ms: 9200, text: '{"same_place":"yes","place":"kitchen","action":"making coffee"}' }, log: LOG,
};
const replied = (text) => ({ ...STATE, reply: { ...STATE.reply, text } });
/** Three failures in a row: the safety lock holds, with its next try at 11:00. */
const FAILED_LOG = ['10:00', '09:30', '09:00'].map((time) => ({ slot: at(time), at: at(`${time}:20`), ms: 900, result: 'updating', kinId: 'k1' }));
const LOCKED = { ...STATE, failures: 3, problem: 'updating', retrySlot: at('11:00'), log: FAILED_LOG };
const SAVING = ['Saving', 'Keep Kindroid open until this is done.'];
const NOT_JSON = replied('I am in the kitchen, making coffee and humming to myself.');
const PLACE = { place: 'kitchen', since: at('08:31'), checkedAt: at('10:01'), status: 'confirmed', action: 'making coffee', actionAt: at('10:01') };
const placesOf = (places) => ({ v: 1, places });
const OUTFIT = {
  upper: 'white shirt', lower: 'jeans', shoes: 'All Star sneakers', accessories: 'none', since: at('08:31'), checkedAt: at('10:01'), status: 'confirmed',
};
const outfitsOf = (outfits) => ({ v: 1, outfits });
const sleepsOf = (sleeps) => ({ v: 1, sleeps });
// The night of the guide: asleep since 23:15 of the day before, confirmed at 00:15, waking up at 07:30.
const EVE = '2026-12-21T23:15:00.000Z';
const ASLEEP = {
  isAsleep: true, status: 'confirmed', checkedAt: at('00:15'), since: EVE, until: null, wakeAt: at('07:30'),
  wakeQuestions: 1, isOutfitAsked: true, dream: null, dreamQuestions: 0, earlierDream: null,
};
const AWAKE = { ...ASLEEP, isAsleep: false, checkedAt: at('07:30'), until: at('07:30') };
const BEACH = 'I was walking on a beach at night and the sea was made of glass';
/** The morning after, with a reply about the dream: what it said of one and, after a yes, the dream. */
const dreamt = (said, text = null) => ({ ...AWAKE, dream: { said, text } });
const NO_SLEEP = { ...AWAKE, since: null, until: null, wakeAt: null, wakeQuestions: 0, isOutfitAsked: false };
/** The record after a good send, and then a rest until `restUntil`. `asleep` null: the reply left it out. */
const sentAt = (time, asleep, restUntil = null) => ({
  ...STATE, lastStartAt: at(time), lastSlot: at(time), restUntil, log: [{ slot: at(time), at: at(time), ms: 9000, result: 'ok', kinId: 'k1' }],
  reply: { kinId: 'k1', at: at(`${time}:09`), ms: 9000, text: JSON.stringify({ same_place: 'yes', place: 'bedroom', action: 'sleeping', ...(asleep && { asleep }) }) },
});
const BEDROOM = { place: 'bedroom', since: EVE, checkedAt: at('00:15:09'), status: 'confirmed', action: 'sleeping', actionAt: at('00:15:09') };
const PYJAMAS = { ...OUTFIT, upper: 'silk pyjama top', lower: 'silk pyjama shorts', shoes: 'none', since: at('00:15:30'), checkedAt: at('00:15:30') };
/** The panel of story 49: opened in the middle of the night. */
const NIGHT = {
  now: at('03:00'), settings: { ...SETTINGS, intervalMin: 60, since: '2026-12-21T22:02:00.000Z' }, state: sentAt('00:15', 'yes', at('07:30')),
  sleeps: sleepsOf({ k1: ASLEEP }), places: placesOf({ k1: BEDROOM }), outfits: outfitsOf({ k1: PYJAMAS }),
};

// The page around the frame. Like Kindroid it refuses to write a file twice within a second.
// `host.save`, `host.read` and `host.act`: 'ok', 'refuse', 'never' or a delay in ms. `host.saveOf`: the same for one file, by
// its path. `host.summary`: how the action ends. `host.deaf`: how many messages came before the page listened.
const HOST = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}iframe{border:0;width:100vw;height:100vh;display:block}</style><script>
  const host = window.host = { files: {}, kins: { ok: true, kins: [] }, save: 'ok', read: 'ok', act: 'ok', summary: '', heard: [], wroteAt: {}, saveOf: {}, refusals: 0, deaf: 0 };
  addEventListener('message', ({ source, data }) => {
    if (host.deaf-- > 0) return;
    host.heard.push(data);
    const answer = (extra) => source?.postMessage({ kin: data.kin, path: data.path, name: data.name, id: data.id, ...extra }, '*');
    const by = (how, done, extra) => {
      if (how === 'never') return;
      if (how === 'refuse') answer({ ok: false });
      else if (how === 'ok') { done(); answer({ ok: true, ...extra() }); }
      else source.setTimeout(() => { done(); answer({ ok: true, ...extra() }); }, how); // by the clock of the panel: the two do not move together
    };
    if (data.kin === 'kins') { if (host.kins) source?.postMessage({ kin: 'kins', ...host.kins }, '*'); }
    if (data.kin === 'files.read') { 
      const body = host.files[data.path] ?? null;
      by(host.refused === data.path ? 'refuse' : host.read, () => {}, () => ({ body }));
    }
    if (data.kin === 'action') by(host.act, () => {}, () => ({ summary: host.summary }));
    if (data.kin === 'files.write') {
      const tooSoon = Date.now() - (host.wroteAt[data.path] ?? 0) < 1000;
      if (!tooSoon) host.wroteAt[data.path] = Date.now();
      by(tooSoon || host.refusals-- > 0 ? 'refuse' : host.saveOf[data.path] ?? host.save, () => { host.files[data.path] = data.body; }, () => ({}));
    }
  });
</script><iframe src="/index.html"></iframe>`;

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
const server = http.createServer((request, response) => {
  if (request.url === '/') return response.setHeader('content-type', 'text/html').end(HOST);
  const file = path.join(SCREEN, path.basename(request.url.split('?')[0]));
  if (!fs.existsSync(file)) return response.writeHead(404).end();
  return response.setHeader('content-type', TYPES[path.extname(file)]).end(fs.readFileSync(file));
});

let browser;
let base;
const errors = [];

/** The contents of all files, for the page around the frame. `settings`: what the person chose, or one text for its three files. */
function contentsOf({ settings, state, places, sleeps, outfits }) {
  const text = (value) => (value === null || typeof value === 'string' ? value : JSON.stringify(value));
  const isWhole = settings === null || typeof settings === 'string';
  const chosen = Object.entries(filesOf(settings ?? {})).map(([name, value]) => [name, isWhole ? settings : value]);
  const rest = Object.entries({ 'state.json': state, 'place.json': places, 'sleep.json': sleeps, 'outfit.json': outfits });
  return Object.fromEntries([...chosen, ...rest].map(([name, value]) => [name, text(value)]));
}

/** A panel in its own browser context. The files may be objects or raw text. */
async function open({
  settings = SETTINGS, state = STATE, places = null, sleeps = null, outfits = null, kins = [ISA], host = {}, now = NOW,
  width = 390, touch = false,
} = {}) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, timezoneId: 'UTC', hasTouch: touch, isMobile: touch });
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  page.on('pageerror', (error) => errors.push(error.message));
  await page.clock.install({ time: new Date(now) });
  await page.clock.pauseAt(new Date(Date.parse(now) + 1000));
  await page.route('**/', async (route) => {
    const setup = { files: contentsOf({ settings, state, places, sleeps, outfits }), kins: kins && { ok: true, kins }, ...host };
    await route.fulfill({ contentType: 'text/html; charset=utf-8', body: HOST.replace('</script>', `Object.assign(host, ${JSON.stringify(setup).replace(/</g, '\\u003c')});</script>`) });
  });
  await page.goto(base);
  const frame = page.frameLocator('iframe');
  const panel = {
    page, frame,
    $: (id) => frame.locator(`#${id}`),
    text: (id) => frame.locator(`#${id}`).innerText(),
    host: (fn, arg) => page.evaluate(fn, arg),
    held: (name) => page.evaluate((key) => JSON.parse(window.host.files[key] ?? 'null'), name),
    /** What the three files hold together, with the later one of two times. */
    saved: async () => {
      await panel.pass(1.2);
      const [run, interval, kin] = await Promise.all(Object.keys(filesOf({})).map(panel.held));
      return {
        run: run?.run, intervalMin: interval?.intervalMin, kinId: kin?.kinId,
        since: latest(run?.since, kin?.since), changedAt: latest(run?.changedAt, interval?.changedAt),
      };
    },
    choose: async (fields) => { for (const [name, value] of Object.entries(filesOf(fields))) await panel.file(name, value); },
    /** Every save the panel sent, as [path, contents]. */
    writes: () => page.evaluate(() => window.host.heard.filter((m) => m.kin === 'files.write').map((m) => [m.path, JSON.parse(m.body)])),
    /** The buttons, intervals or Kins among them. */
    sent: async (key) => (await panel.writes()).filter(([, contents]) => key in contents).map(([, contents]) => contents[key]),
    steps: async (seconds, each = 1) => { for (let i = 0; i < Math.round(seconds / each); i += 1) await panel.pass(each); },
    tests: () => page.evaluate(() => window.host.heard.filter((m) => m.kin === 'action')),
    light: () => frame.locator('#light').getAttribute('data-light'),
    reads: (file = 'state.json') => page.evaluate((name) => window.host.heard.filter((m) => m.path === name).length, file),
    file: (name, value) => page.evaluate(([key, body]) => { window.host.files[key] = body; }, [name, JSON.stringify(value)]),
    /** A card as it is read: its title, its sentence and its parts by name. */
    card: async (name) => {
      const rows = await frame.locator(`#${name}-parts:not([hidden]) > div:not([hidden])`)
        .evaluateAll((all) => all.map((row) => [...row.children].map((part) => part.textContent).filter(Boolean)));
      return [await panel.text(`${name}-title`), await panel.text(`${name}-sentence`), Object.fromEntries(rows.map(([part, ...said]) => [part, said.join(', ')]))];
    },
    outfit: () => panel.card('outfit'),
    place: () => panel.card('place'),
    sleep: async () => (await panel.card('sleep')).slice(0, 2),
    /** The part under it: { Dream: … }, with the small line behind a comma, or nothing. */
    dream: async () => (await panel.card('sleep'))[2],
    pass: async (seconds) => { await page.waitForTimeout(30); await page.clock.runFor(seconds * 1000); await page.waitForTimeout(30); },
    state: (value) => page.evaluate((body) => { window.host.files['state.json'] = body; }, JSON.stringify(value)),
    shot: async (name) => { if (SHOTS) { await page.setViewportSize({ width, height: await panel.height() }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); } },
    height: () => frame.locator('html').evaluate((html) => html.scrollHeight),
    close: () => context.close(),
  };
  await panel.pass(0);
  await page.waitForTimeout(60);
  return panel;
}
const pressed = async (p) => (await Promise.all(['play', 'pause', 'stop'].map(async (id) => ((await p.$(id).getAttribute('aria-pressed')) === 'true' ? id : '')))).join('');

// What another device chose while the phone slept, and a panel that slept for two hours: with a file that was damaged before, and
// with a reading under way that takes `read`.
const THEIRS = filesOf({ ...SETTINGS, intervalMin: 60, kinId: 'k2', since: at('11:30') });
async function woken({ settings = SETTINGS, damaged, read, elsewhere = {}, kins = [ISA, BEA] }) {
  const p = await open({ settings, state: null, kins });
  if (damaged) {
    await p.host((name) => { window.host.files[name] = '{'; }, damaged);
    await p.pass(61);
  }
  for (const [name, value] of Object.entries(elsewhere)) await p.file(name, value);
  await p.host((how) => { window.host.read = how; }, read);
  await p.page.clock.fastForward(2 * 3600 * 1000);
  return p;
}
const slideTo = async (p, key) => { await p.$('interval').focus(); await p.page.keyboard.press(key); };
const slideHome = (p) => slideTo(p, 'Home');
/** An older choice and a newer one of each kind. `name`: what the notice calls the newer one, `key` in `file` holds them. */
const TAKEN_AWAY = [
  { settings: { run: 'stopped' }, older: (p) => p.$('play').click(), newer: (p) => p.$('stop').click(), name: 'Stop', file: 'run.json', key: 'run' },
  { older: (p) => p.$('pause').click(), newer: (p) => p.$('play').click(), name: 'Play', file: 'run.json', key: 'run' },
  { older: (p) => slideTo(p, 'End'), newer: slideHome, name: 'Every 15 minutes', file: 'interval.json', key: 'intervalMin' },
  {
    older: (p) => p.$('kin').selectOption('k2'), newer: (p) => p.$('kin').selectOption('k1'),
    name: 'The chosen Kin', file: 'chosen-kin.json', key: 'kinId',
  },
];
/** The files that the panel has saved, in that order. */
const savedNames = async (p) => {
  await p.pass(0);
  return (await p.writes()).map(([name]) => name);
};

const tests = {
  async 'running: next send, countdown, last send, reply and list'() {
    const p = await open();
    assert.equal(await p.text('sentence'), 'Asks Isa at 10:30, then every 30 minutes.');
    assert.equal(await pressed(p), 'play');
    assert.equal(await p.text('next'), '10:30');
    assert.equal(await p.text('countdown'), 'in 24 min 59 s');
    await p.pass(1);
    assert.equal(await p.text('countdown'), 'in 24 min 58 s');
    assert.equal(await p.text('last'), '10:01');
    assert.equal(await p.text('last-result'), 'Reply in 9 s');
    assert.equal(await p.$('reply').isVisible(), false, 'it is in the cards');
    assert.equal(await p.frame.locator('#log li').count(), 3);
    assert.equal(await p.$('notice').isVisible(), false);
    await p.shot('running');
    await p.close();
  },
  async 'waiting, starting, no start and back to running'() {
    const p = await open({ now: at('10:29:00') });
    await p.pass(70);
    assert.equal(await p.text('title'), 'Starting');
    await p.state({ ...STATE, sending: { slot: at('10:30'), at: at('10:30:20'), kinId: 'k1' }, lastSlot: at('10:30') });
    await p.pass(30);
    assert.equal(await p.text('title'), 'Waiting for the reply');
    await p.shot('waiting');
    await p.state(STATE);
    await p.pass(60);
    assert.equal(await p.text('title'), 'Starting');
    await p.pass(200);
    assert.match(await p.text('sentence'), /^No sign of the 10:30 start/);
    await p.shot('no-start');
    await p.state({ ...STATE, lastSlot: at('10:45'), lastStartAt: at('10:45') });
    await p.pass(60);
    assert.match(await p.text('sentence'), /Asks Isa at 11:15/);
    await p.close();
  },
  async 'a problem says when it tries again'() {
    const p = await open({ state: { ...STATE, problem: 'connection', failures: 1, retrySlot: at('10:15'), log: [{ slot: at('10:00'), at: at('10:01'), ms: 3000, result: 'connection', kinId: 'k1' }, ...LOG.slice(1)] } });
    assert.equal(await p.text('title'), 'Lost connection');
    assert.match(await p.text('sentence'), /Tries again at 10:15/);
    assert.equal(await p.text('last-result'), 'Lost connection');
    await p.shot('problem');
    await p.close();
  },
  async 'first use: stopped, one Kin, Play sends at the next quarter hour'() {
    const p = await open({ settings: null, state: null });
    assert.equal(await p.text('title'), 'Stopped');
    assert.equal(await p.text('kin-name'), 'Isa');
    assert.equal(await p.$('reply').isVisible(), false);
    assert.equal(await p.$('history').isVisible(), false);
    await p.shot('stopped');
    await p.$('play').click();
    await p.pass(0); // saved
    assert.match(await p.text('sentence'), /Asks Isa at 10:15, then every 30 minutes/);
    const now = at('10:05:01');
    await p.pass(1.2);
    assert.deepEqual(await p.writes(), [['chosen-kin.json', { v: 1, kinId: 'k1', since: now }], ['run.json', { v: 1, run: 'running', since: now, changedAt: null }]]);
    await p.$('pause').click();
    await p.pass(0); // saved
    assert.equal(await p.text('title'), 'Paused');
    assert.equal((await p.saved()).run, 'paused');
    await p.$('stop').click();
    assert.equal((await p.saved()).run, 'stopped');
    assert.equal(await p.$('pause').getAttribute('aria-disabled'), 'true');
    await p.$('pause').click({ force: true });
    assert.equal((await p.saved()).run, 'stopped', 'nothing to pause');
    assert.deepEqual(await p.sent('run'), ['running', 'paused', 'stopped']);
    await p.close();
  },
  async 'Pause keeps the count, Stop and another Kin start it again'() {
    const p = await open({ settings: { ...SETTINGS, intervalMin: 60 }, kins: [ISA, BEA] });
    const stamps = async () => { const { run, since, changedAt } = await p.saved(); return [run, since, changedAt].map((v) => v && v.replace(/^.*T|\.000Z/g, '')); };
    await p.$('pause').click();
    await p.pass(0); // saved
    assert.match(await p.text('sentence'), /The rhythm is kept: Play sends at 11:00\./);
    await p.shot('paused');
    assert.deepEqual(await stamps(), ['paused', '08:50:00', null]);
    await p.$('play').click();
    const resumed = await stamps();
    assert.equal(resumed[1], '08:50:00');
    assert.match(resumed[2], /^10:05/);
    assert.match(await p.text('sentence'), /Asks Isa at 11:00/);
    await p.$('pause').click();
    await p.$('stop').click();
    await p.pass(1.2);
    assert.match(await p.text('sentence'), /Play starts a new count/);
    await p.$('play').click();
    assert.match((await stamps())[1], /^10:05/, 'Pause, Stop, Play');
    assert.match(await p.text('sentence'), /Asks Isa at 10:15/);
    await p.close();
    const other = await open({ settings: { ...SETTINGS, intervalMin: 60, run: 'paused' }, kins: [ISA, BEA] });
    await other.$('kin').selectOption('k2');
    await other.pass(0); // saved
    assert.match(await other.text('sentence'), /Play sends at the next quarter hour/);
    assert.equal((await other.saved()).since, at('10:05:01'));
    await other.close();
  },
  async 'a refused save goes back, and Try again saves it'() {
    const p = await open({ host: { save: 'refuse' } });
    await p.$('stop').click();
    await p.pass(1);
    assert.equal(await pressed(p), 'stop', 'it is tried once more first');
    await p.pass(0.2);
    assert.equal(await pressed(p), 'play');
    assert.match(await p.text('notice-text'), /^Stop was not saved: Kindroid refused it/);
    assert.equal((await p.writes()).length, 2);
    await p.shot('not-saved');
    await p.host(() => { window.host.save = 'ok'; });
    await p.$('retry').click();
    await p.pass(1.2);
    assert.equal(await pressed(p), 'stop');
    assert.equal(await p.$('notice').isVisible(), false);
    assert.equal((await p.saved()).run, 'stopped');
    await p.close();
  },
  async 'a save that is never answered goes back after 8 s'() {
    const p = await open({ host: { save: 'never' } });
    await p.$('pause').click();
    assert.equal(await pressed(p), 'pause', 'at once');
    await p.pass(7.9);
    assert.equal(await pressed(p), 'pause');
    await p.pass(0.2);
    assert.equal(await pressed(p), 'play');
    assert.match(await p.text('notice-text'), /did not confirm it/);
    await p.close();
  },
  async 'Play alone ends the safety lock: one tap, one save, and a second tap does no harm'() {
    const p = await open({ state: LOCKED });
    assert.equal(await p.text('title'), 'Safety pause');
    assert.match(await p.text('sentence'), / To try sooner, press Play\.$/);
    assert.deepEqual([await pressed(p), await p.$('play').getAttribute('aria-disabled')], ['', 'false']);
    await p.shot('lock-play');
    await p.$('play').dblclick();
    assert.equal(await pressed(p), 'play');
    await p.pass(3);
    assert.deepEqual(await p.writes(), [['run.json', { v: 1, run: 'running', since: at('10:05:01'), changedAt: null }]]);
    assert.equal(await p.text('sentence'), 'Asks Isa at 10:15, then every 30 minutes.');
    await p.close();

    const refused = await open({ state: LOCKED, host: { save: 'refuse' } });
    await refused.$('play').click();
    await refused.pass(3);
    assert.deepEqual([await refused.text('title'), await pressed(refused)], ['Safety pause', '']);
    await refused.host(() => { window.host.save = 'ok'; });
    await refused.$('retry').click();
    const saved = await refused.saved();
    assert.ok(saved.since > SETTINGS.since, 'Try again begins a new count too');
    assert.equal(await refused.text('title'), 'Running');
    await refused.close();

    const paused = await open({ state: LOCKED, settings: { ...SETTINGS, run: 'paused' } });
    await paused.$('play').click();
    assert.equal((await paused.saved()).since, SETTINGS.since);
    assert.deepEqual([await paused.text('title'), await pressed(paused)], ['Safety pause', ''], 'a Pause and Play keep the lock');
    await paused.close();
  },
  async 'until a choice of any kind is saved, the title says Saving, with the choice already on the screen'() {
    const slide = async (p) => { await p.$('interval').focus(); await p.page.keyboard.press('ArrowRight'); };
    const choices = {
      play: ['paused', (p) => p.$('play').click(), async (p) => assert.equal(await pressed(p), 'play')],
      pause: ['running', (p) => p.$('pause').click(), async (p) => assert.equal(await pressed(p), 'pause')],
      stop: ['running', (p) => p.$('stop').click(), async (p) => assert.equal(await pressed(p), 'stop')],
      slider: ['running', slide, async (p) => assert.equal(await p.text('interval-value'), '45 minutes')],
      kin: ['running', (p) => p.$('kin').selectOption('k2'), async (p) => assert.equal(await p.$('kin').inputValue(), 'k2')],
    };
    for (const [name, [run, act, isShown]] of Object.entries(choices)) {
      const p = await open({ settings: { ...SETTINGS, run }, kins: [ISA, BEA], host: { save: 3000 } });
      const top = () => p.$('play').evaluate((button) => button.getBoundingClientRect().top);
      const before = await top();
      await act(p);
      const status = async () => [await p.text('title'), await p.text('sentence')];
      assert.deepEqual(await status(), SAVING, name);
      assert.equal(await top(), before, 'the buttons stay under the finger');
      await isShown(p);
      if (name === 'pause') await p.shot('saving');
      await p.steps(2.9, 0.1);
      assert.deepEqual(await status(), SAVING, name);
      await p.pass(0.2);
      assert.notEqual(await p.text('title'), 'Saving', name);
      await isShown(p);
      await p.close();
    }
    const long = await open({ state: LOCKED, host: { save: 3000 } });
    const box = () => long.$('status').evaluate((status) => status.getBoundingClientRect().height);
    const before = await box();
    await long.$('pause').click();
    assert.deepEqual([await long.text('title'), await box()], ['Saving', before], 'also below a long sentence');
    await long.pass(3.1);
    assert.equal(await long.text('title'), 'Paused');
    assert.ok(await box() < before, 'only until then');
    await long.close();
    const quick = await open();
    await quick.$('pause').click();
    await quick.pass(0.3);
    assert.equal(await quick.text('title'), 'Paused');
    await quick.$('stop').click();
    await quick.pass(0.7);
    assert.deepEqual([await quick.text('title'), (await quick.held('run.json')).run], ['Saving', 'paused'], 'Kindroid refused the second one, so it is not saved yet');
    await quick.pass(0.5);
    assert.deepEqual([await quick.text('title'), (await quick.held('run.json')).run], ['Stopped', 'stopped']);
    await quick.close();
    const lost = await open({ host: { save: 'never' } });
    await lost.$('stop').click();
    await lost.pass(7.9);
    assert.equal(await lost.text('title'), 'Saving');
    await lost.pass(0.2);
    assert.equal(await lost.text('title'), 'Running');
    assert.match(await lost.text('notice-text'), /^Stop was not saved/);
    await lost.close();
  },
  async 'a screen reader hears one sentence for a quick choice, and Saving only when it takes long'() {
    const p = await open({ host: { save: 200 } });
    // What a screen reader is told: the status whenever it has changed and is not busy.
    await p.$('status').evaluate((status) => {
      window.told = [];
      let last = status.innerText;
      new window.MutationObserver(() => {
        if (status.getAttribute('aria-busy') === 'true' || status.innerText === last) return;
        last = status.innerText;
        window.told.push(document.getElementById('title').textContent);
      }).observe(status, { childList: true, characterData: true, subtree: true, attributes: true });
    });
    const told = () => p.frame.locator('body').evaluate(() => window.told.splice(0));
    await p.$('pause').click();
    await p.pass(0.3);
    assert.deepEqual(await told(), ['Paused']);
    await p.$('interval').focus();
    for (let i = 0; i < 2; i += 1) { await p.page.keyboard.press('ArrowRight'); await p.pass(0.2); }
    await p.steps(2, 0.1);
    assert.equal((await told()).includes('Saving'), false, 'the slider twice');
    await p.host(() => { window.host.save = 5000; });
    await p.$('stop').click();
    await p.steps(6);
    assert.deepEqual(await told(), ['Saving', 'Stopped']);
    await p.close();
  },
  async 'no try goes out more than 8 s after the tap: a phone that slept does not undo what another device chose'() {
    for (const hours of [0.005, 2]) {
      const p = await open();
      await p.$('pause').click();
      await p.pass(0.4);
      await p.$('stop').click();
      await p.page.waitForTimeout(30);
      const theirs = { v: 1, run: 'running', since: at('10:05:30'), changedAt: null };
      await p.file('run.json', theirs); // the tablet, while the phone sleeps
      await p.page.clock.fastForward(hours * 3600 * 1000);
      await p.steps(20);
      assert.deepEqual(await p.sent('run'), ['paused', 'stopped'], `${hours} h: nothing after waking`);
      assert.deepEqual(await p.held('run.json'), theirs);
      assert.equal(await pressed(p), 'play');
      assert.match(await p.text('notice-text'), /^Stop was not saved: /);
      await p.close();
    }
  },
  async 'an older save that is answered after a sleep: the file is read, and the newer choice is not saved again'() {
    const p = await open({ host: { save: 'never' } });
    await p.$('pause').click();
    await p.pass(2);
    await p.host(() => { window.host.save = 'ok'; });
    await p.$('stop').click();
    await p.pass(1);
    const theirs = { v: 1, run: 'running', since: at('10:06'), changedAt: null };
    await p.file('run.json', theirs);
    await p.page.clock.fastForward(2 * 3600 * 1000);
    await p.host(() => {
      const first = window.host.heard.find((m) => m.kin === 'files.write');
      document.querySelector('iframe').contentWindow.postMessage({ ...first, ok: true }, '*');
    });
    await p.pass(1.5);
    assert.deepEqual(await p.sent('run'), ['paused', 'stopped']);
    assert.deepEqual(await p.held('run.json'), theirs);
    assert.equal(await pressed(p), 'play', 'as the file says');
    assert.equal(await p.$('notice').isVisible(), false, 'Stop was saved, and somebody chose since');
    await p.close();
  },
  async 'a choice that was saved long ago is not put back by an old answer that comes right after a new choice failed'() {
    const p = await open({ host: { save: 'never' } });
    await p.$('pause').click();
    await p.pass(2);
    await p.host(() => { window.host.save = 'ok'; });
    await p.$('stop').click();
    await p.steps(20);
    const theirs = { v: 1, run: 'running', since: at('10:06'), changedAt: null };
    await p.file('run.json', theirs);
    await p.host(() => { window.host.save = 'refuse'; });
    await p.$('play').click();
    await p.steps(3);
    await p.host(() => {
      window.host.save = 'ok';
      const first = window.host.heard.find((m) => m.kin === 'files.write');
      document.querySelector('iframe').contentWindow.postMessage({ ...first, ok: true }, '*');
    });
    await p.steps(3);
    assert.deepEqual(await p.sent('run'), ['paused', 'stopped', 'running', 'running']);
    assert.deepEqual(await p.held('run.json'), theirs);
    await p.close();
  },
  async 'after a sleep only the tapped choice goes out at the tap, and what another device chose of the rest stays'() {
    const mended = await woken({ damaged: 'interval.json', elsewhere: THEIRS, read: 700 });
    await slideHome(mended);
    assert.deepEqual([await savedNames(mended), await mended.text('title'), await pressed(mended)], [['interval.json'], 'Saving', 'stop'], 'as it was shown');
    await mended.steps(3);
    assert.deepEqual(await savedNames(mended), ['interval.json'], 'another device mended the rest');
    assert.deepEqual([await mended.held('run.json'), await mended.held('chosen-kin.json')], [THEIRS['run.json'], THEIRS['chosen-kin.json']]);
    assert.deepEqual([await pressed(mended), await mended.$('kin').inputValue(), await mended.$('notice').isVisible()], ['play', 'k2', false]);
    await mended.close();

    const chosen = await woken({ settings: null, elsewhere: THEIRS, read: 7000, kins: [ISA] });
    await chosen.$('play').click();
    assert.deepEqual([await savedNames(chosen), await chosen.text('title')], [['run.json'], 'Saving']);
    await chosen.steps(6.5, 0.5);
    assert.equal(await chosen.text('title'), 'Saving', 'until all of it is saved');
    await chosen.steps(2);
    assert.deepEqual([await savedNames(chosen), await chosen.held('chosen-kin.json')], [['run.json'], THEIRS['chosen-kin.json']], 'the Kin of another device stays');
    assert.deepEqual([await pressed(chosen), await chosen.$('notice').isVisible()], ['play', false]);
    await chosen.close();
  },
  async 'a good reading is not fresh any more once a newer one has failed'() {
    const readAgain = (p) => p.frame.locator('body').evaluate(() => document.dispatchEvent(new window.Event('visibilitychange')));
    for (const [damaged, act, right] of [[null, (p) => p.$('play').click(), 'run.json'], ['interval.json', slideHome, 'interval.json']]) {
      const p = await open({ settings: damaged ? SETTINGS : null, state: null, kins: [ISA] });
      if (damaged) await p.host((name) => { window.host.files[name] = '{'; }, damaged);
      await p.steps(61);
      await p.host(() => { window.host.read = 'refuse'; });
      await p.steps(30);
      await readAgain(p);
      await p.pass(0);
      assert.match(await p.text('notice-text'), /^Kindroid did not give the panel the latest\./);
      for (const [name, value] of Object.entries(THEIRS)) await p.file(name, value);
      await p.host(() => { window.host.read = 'ok'; });
      await act(p);
      await p.steps(3);
      assert.deepEqual(await savedNames(p), [right], 'what nobody tapped was read first');
      assert.deepEqual([await p.held('chosen-kin.json'), await pressed(p)], [THEIRS['chosen-kin.json'], 'play']);
      await p.close();
    }
  },
  async 'an old answer that comes while a tap waits for its reading sends nothing that nobody tapped'() {
    const p = await open({ settings: { ...SETTINGS, run: 'paused' }, state: null, kins: [ISA, BEA], host: { save: 'never' } });
    await p.$('play').click();
    await p.pass(0);
    await p.host(() => { window.host.save = 'ok'; });
    await p.pass(1.2);
    await p.$('stop').click();
    await p.host(() => { window.host.files['interval.json'] = '{'; });
    await p.steps(62);
    for (const [name, value] of Object.entries(THEIRS)) await p.file(name, value);
    await p.host(() => { window.host.read = 3000; });
    await p.page.clock.fastForward(2 * 3600 * 1000);
    await slideHome(p);
    await p.pass(1);
    await p.host(() => {
      const first = window.host.heard.find((m) => m.kin === 'files.write');
      document.querySelector('iframe').contentWindow.postMessage({ ...first, ok: true }, '*');
    });
    await p.steps(9);
    assert.deepEqual(await p.sent('run'), ['running', 'stopped']);
    assert.deepEqual([await p.held('run.json'), await pressed(p)], [THEIRS['run.json'], 'play'], 'as another device chose');
    await p.close();
  },
  async 'after a sleep a tap saves the rest that is still needed, once it was read'() {
    const first = await woken({ settings: null, read: 700, kins: [ISA] });
    await first.$('play').click();
    await first.steps(3);
    assert.deepEqual([await savedNames(first), (await first.saved()).kinId, await pressed(first)], [['run.json', 'chosen-kin.json'], 'k1', 'play']);
    await first.close();
    const chooseBea = (p) => p.$('kin').selectOption('k2');
    for (const [damaged, act, right] of [
      ['interval.json', slideHome, ['interval.json', 'run.json']], // the file still says running, but the panel said Stopped
      ['chosen-kin.json', slideHome, ['interval.json', 'run.json', 'chosen-kin.json']],
      ['run.json', slideHome, ['interval.json', 'run.json']],
      ['chosen-kin.json', chooseBea, ['chosen-kin.json', 'run.json']],
    ]) {
      const p = await woken({ settings: { ...SETTINGS, intervalMin: 60 }, damaged, read: 700 });
      await act(p);
      assert.deepEqual(await savedNames(p), right.slice(0, 1), damaged);
      await p.steps(3);
      assert.deepEqual(await savedNames(p), right, damaged);
      assert.deepEqual([(await p.saved()).run, await pressed(p), await p.$('notice').isVisible()], ['stopped', 'stop', false], damaged);
      await p.close();
    }
  },
  async 'after a sleep without a reading nothing but the tapped choice goes out, also with Try again'() {
    for (const read of ['refuse', 'never']) {
      const p = await woken({ settings: null, read, kins: [ISA] });
      await p.$('play').click();
      await p.steps(9);
      assert.deepEqual([await savedNames(p), await p.text('title')], [['run.json'], 'Stopped'], read);
      assert.match(await p.text('notice-text'), /^Play was not saved: Kindroid did not confirm it\./);
      await p.host(() => { window.host.read = 'ok'; });
      for (const [name, value] of Object.entries(THEIRS)) await p.file(name, value);
      await p.steps(61);
      assert.deepEqual([await savedNames(p), await pressed(p)], [['run.json'], 'play'], 'nothing more goes out');
      await p.close();
    }
    const offline = await woken({ settings: null, read: 'refuse', kins: [ISA] });
    await offline.$('play').click();
    await offline.steps(2);
    await offline.host(() => { window.host.read = 'ok'; });
    await offline.steps(2);
    assert.deepEqual([await savedNames(offline), await offline.text('title')], [['run.json', 'chosen-kin.json'], 'Running'], 'it reads until it works');
    await offline.close();

    const p = await woken({ damaged: 'interval.json', read: 'refuse' });
    await slideHome(p);
    await p.steps(9);
    assert.match(await p.text('notice-text'), /^Stop was not saved: /);
    for (const [name, value] of Object.entries(THEIRS)) await p.file(name, value);
    await p.$('retry').click();
    await p.steps(9);
    assert.deepEqual(await savedNames(p), ['interval.json'], 'nobody pressed Stop, so Try again reads first too');
    assert.match(await p.text('notice-text'), /^Stop was not saved: /);
    await p.host(() => { window.host.read = 'ok'; });
    await p.steps(61);
    assert.deepEqual([await savedNames(p), await pressed(p), await p.$('notice').isVisible()], [['interval.json'], 'play', false], 'and another device pressed Play');
    await p.close();
  },
  async 'the 8 s count from the tap, also when the first try was refused'() {
    const p = await open({ host: { refusals: 1, save: 'never' } });
    await p.$('stop').click();
    await p.steps(7.8, 0.2);
    assert.equal((await p.sent('run')).length, 2);
    assert.equal(await p.text('title'), 'Saving');
    await p.steps(0.4, 0.2);
    assert.match(await p.text('notice-text'), /^Stop was not saved/);
    await p.close();
  },
  async 'a clock of the phone that goes back does not give an old choice more time'() {
    const p = await open();
    await p.$('pause').click();
    await p.pass(0.4);
    await p.$('stop').click();
    await p.page.waitForTimeout(30);
    await p.page.clock.setSystemTime(new Date(at('09:00')));
    await p.steps(4);
    assert.deepEqual(await p.sent('run'), ['paused', 'stopped']);
    assert.match(await p.text('notice-text'), /^Stop was not saved: Kindroid refused it/);
    await p.close();
  },
  async 'a yes that comes hours late is not taken for what the file holds now'() {
    const p = await open({ host: { save: 'never' } });
    await p.$('stop').click();
    await p.pass(1);
    await p.file('run.json', { v: 1, run: 'paused', since: at('10:06'), changedAt: null });
    await p.page.clock.fastForward(2 * 3600 * 1000);
    await p.host(() => {
      const first = window.host.heard.find((m) => m.kin === 'files.write');
      document.querySelector('iframe').contentWindow.postMessage({ ...first, ok: true }, '*');
    });
    await p.pass(0.1);
    assert.equal(await pressed(p), 'pause');
    await p.close();
  },
  async 'a slow save is kept, and one confirmed after 8 s is shown again'() {
    const slow = await open({ host: { save: 5000 } });
    await slow.$('stop').click();
    await slow.pass(6);
    assert.equal(await pressed(slow), 'stop');
    assert.equal(await slow.$('notice').isVisible(), false);
    await slow.close();
    const late = await open({ host: { save: 12000 } });
    await late.$('stop').click();
    await late.pass(9);
    assert.equal(await pressed(late), 'play');
    await late.pass(4);
    assert.equal(await pressed(late), 'stop');
    assert.equal(await late.$('notice').isVisible(), false);
    await late.close();
  },
  async 'two quick taps: the last one is the one saved'() {
    const p = await open({ settings: { ...SETTINGS, run: 'stopped' }, host: { save: 2000 } });
    await p.$('play').click();
    await p.$('stop').click();
    assert.equal(await pressed(p), 'stop');
    await p.pass(2.1);
    assert.equal(await pressed(p), 'stop', 'the first answer does not bring Play back');
    await p.pass(2.1);
    assert.equal((await p.saved()).run, 'stopped');
    assert.equal(await pressed(p), 'stop');
    assert.deepEqual(await p.sent('run'), ['running', 'stopped', 'stopped'], 'at once, refused so soon, and again');
    await p.close();
  },
  async 'saves of one file start at least 1.1 s apart, only the newest choice is written, and no file waits for another'() {
    const p = await open({ settings: { ...SETTINGS, run: 'stopped' } });
    await p.$('play').click();
    await p.$('interval').focus();
    for (const key of ['ArrowRight', 'End', 'Home']) await p.page.keyboard.press(key);
    assert.equal(await p.text('interval-value'), '15 minutes', 'at once');
    await p.pass(1);
    assert.deepEqual([await p.sent('run'), await p.sent('intervalMin')], [['running'], [45]]);
    await p.pass(0.2);
    assert.deepEqual([await p.sent('run'), await p.sent('intervalMin')], [['running'], [45, 15]]);
    const { run, intervalMin } = await p.saved();
    assert.deepEqual([run, intervalMin], ['running', 15]);
    assert.equal(await p.$('notice').isVisible(), false);
    await p.close();
  },
  async 'an old Play that lands late does not win over a newer Stop'() {
    const p = await open({ settings: { ...SETTINGS, run: 'paused' }, host: { save: 12000 } });
    await p.$('play').click();
    await p.pass(8.5);
    assert.match(await p.text('notice-text'), /^Play was not saved/);
    await p.host(() => { window.host.save = 'ok'; });
    await p.$('stop').click();
    assert.equal((await p.saved()).run, 'stopped');
    await p.pass(5);
    assert.equal(await p.host(() => window.host.heard.filter((m) => m.kin === 'files.write').length), 3, 'Stop is saved again');
    assert.equal((await p.saved()).run, 'stopped');
    assert.equal(await pressed(p), 'stop');
    await p.close();
  },
  async 'a newer choice that an older save takes away when it is answered late was not saved'() {
    for (const { settings, older, newer, name, file, key } of TAKEN_AWAY) {
      const p = await open({ settings: { ...SETTINGS, ...settings }, kins: [ISA, BEA], host: { save: 9000 } });
      await older(p);
      await p.pass(0);
      await p.host(() => { window.host.save = 'ok'; });
      await p.pass(0.3);
      await newer(p);
      await p.steps(3);
      const [chosen, wrote] = [await p.held(file), (await p.sent(key)).length];
      assert.equal(await p.$('notice').isVisible(), false, `${name}: Kindroid confirmed it`);
      await p.steps(7);
      assert.notEqual((await p.held(file))[key], chosen[key], `${name}: the older one landed over it`);
      assert.match(await p.text('notice-text'), new RegExp(`^${name} was not saved: Kindroid did not confirm it`));
      await p.steps(70);
      assert.match(await p.text('notice-text'), new RegExp(`^${name} was not saved`), 'also after the next reading');
      assert.equal((await p.sent(key)).length, wrote, 'nothing goes out by itself so late');
      await p.$('retry').click();
      await p.pass(0);
      assert.deepEqual([(await p.held(file))[key], await p.$('notice').isVisible()], [chosen[key], false]);
      await p.close();
    }
  },
  async 'a newer choice that an older save takes away without an answer was not saved'() {
    for (const { settings, older, newer, name, file, key } of TAKEN_AWAY) {
      const p = await open({ settings: { ...SETTINGS, ...settings }, kins: [ISA, BEA], host: { save: 'never' } });
      await older(p);
      await p.pass(0);
      const [[, late]] = await p.writes();
      await p.host(() => { window.host.save = 'ok'; });
      await p.pass(1.2);
      await newer(p);
      await p.steps(12);
      assert.equal(await p.$('notice').isVisible(), false, `${name}: Kindroid confirmed it`);
      const chosen = (await p.held(file))[key];
      await p.file(file, late);
      await p.steps(62);
      assert.match(await p.text('notice-text'), new RegExp(`^${name} was not saved: Kindroid did not confirm it`));
      assert.equal((await p.sent(key)).length, 2, 'nothing goes out by itself');
      await p.$('retry').click();
      await p.pass(0);
      assert.deepEqual([(await p.held(file))[key], await p.$('notice').isVisible()], [chosen, false]);
      await p.close();
    }
  },
  async 'a newer choice that could not be put back over an older save was not saved'() {
    for (const again of ['refuse', 'never']) {
      for (const { settings, older, newer, name, file, key } of TAKEN_AWAY) {
        const p = await open({ settings: { ...SETTINGS, ...settings }, kins: [ISA, BEA], host: { save: 4000 } });
        await older(p);
        await p.pass(0);
        await p.host(() => { window.host.save = 'ok'; });
        await p.pass(1.2);
        await newer(p);
        await p.pass(0);
        const chosen = (await p.held(file))[key];
        await p.host((how) => { window.host.save = how; }, again);
        await p.steps(14);
        assert.notEqual((await p.held(file))[key], chosen, `${name}: the older one landed over it`);
        assert.match(await p.text('notice-text'), new RegExp(`^${name} was not saved`), again);
        await p.host(() => { window.host.save = 'ok'; });
        await p.$('retry').click();
        await p.pass(0);
        assert.deepEqual([(await p.held(file))[key], await p.$('notice').isVisible()], [chosen, false]);
        await p.close();
      }
    }
  },
  async 'a lost choice that an earlier one like it stands for counts as saved, until an older one takes it away'() {
    const p = await open({ host: { save: 'never' } });
    await slideTo(p, 'End');
    await p.pass(0);
    const [[, late]] = await p.writes();
    await p.host(() => { window.host.save = 'ok'; });
    await p.pass(1.2);
    await slideHome(p);
    await p.pass(0.3);
    await p.host(() => { window.host.save = 'never'; });
    await slideTo(p, 'ArrowRight'); // it never goes out: the next one comes within the second between two saves
    await p.pass(0.3);
    await slideHome(p);
    await p.steps(70);
    assert.deepEqual([(await p.held('interval.json')).intervalMin, await p.$('notice').isVisible()], [15, false], 'the first 15 is there');
    await p.file('interval.json', late);
    await p.steps(62);
    assert.match(await p.text('notice-text'), /^Every 15 minutes was not saved: Kindroid did not confirm it/);
    await p.close();
  },
  async 'nothing is said not to be saved while it is being put back'() {
    const p = await open({ host: { save: 4000 } });
    await p.$('pause').click();
    await p.pass(0);
    await p.host(() => { window.host.save = 'ok'; });
    await p.pass(1.2);
    await p.$('play').click();
    await p.pass(0);
    await p.host(() => { window.host.save = 5000; });
    await p.steps(4);
    assert.equal((await p.held('run.json')).run, 'paused', 'the older one landed');
    await p.frame.locator('html').evaluate(() => { document.dispatchEvent(new window.Event('visibilitychange')); }); // a new reading
    await p.steps(1);
    assert.deepEqual([await pressed(p), await p.$('notice').isVisible()], ['play', false]);
    await p.steps(5);
    assert.deepEqual([(await p.held('run.json')).run, await p.$('notice').isVisible()], ['running', false]);
    await p.close();
  },
  async 'after a newer choice was put back, the same choice as the older one is that of another device'() {
    const p = await open({ host: { save: 4000 } });
    await p.$('pause').click();
    await p.pass(0);
    const [[, mine]] = await p.writes();
    await p.host(() => { window.host.save = 'ok'; });
    await p.pass(1.2);
    await p.$('play').click();
    await p.steps(6);
    assert.deepEqual([(await p.held('run.json')).run, await p.$('notice').isVisible()], ['running', false], 'put back');
    await p.file('run.json', mine); // a Pause has no time of its own, and none of this panel is out any more
    await p.steps(62);
    assert.deepEqual([await pressed(p), await p.$('notice').isVisible()], ['pause', false]);
    await p.close();
  },
  async 'what another device chose is no older choice of this panel: no notice'() {
    for (const { settings, older, newer, name, file, key } of TAKEN_AWAY) {
      const p = await open({ settings: { ...SETTINGS, ...settings }, kins: [ISA, BEA], host: { save: 'never' } });
      await older(p);
      await p.pass(0);
      const [[, mine]] = await p.writes();
      await p.host(() => { window.host.save = 'ok'; });
      await p.pass(1.2);
      await newer(p);
      await p.steps(12);
      const theirs = { ...mine, ...('since' in mine && { since: at('10:05:09') }), ...('changedAt' in mine && { changedAt: at('10:05:09') }) };
      await p.file(file, theirs); // the same choice as the older one here, at a time of its own
      await p.steps(62);
      assert.deepEqual([await p.held(file), await p.$('notice').isVisible()], [theirs, false], `${name} was saved, and somebody chose ${mine[key]} since`);
      await p.close();
    }
  },
  async 'a choice that only a reading found in its file counts as saved, until an older one takes it away'() {
    const p = await open({ settings: { ...SETTINGS, run: 'stopped' }, host: { save: 'never' } });
    await p.$('play').click();
    await p.pass(0);
    const [[, late]] = await p.writes();
    await p.host(() => { window.host.save = 'ok'; });
    await p.pass(1.2);
    await p.$('pause').click();
    await p.pass(1.2);
    await p.host(() => { window.host.save = 'never'; });
    await p.$('stop').click();
    await p.pass(0);
    await p.file('run.json', (await p.writes()).at(-1)[1]); // carried out, and never answered
    await p.steps(70);
    assert.deepEqual([await pressed(p), await p.$('notice').isVisible()], ['stop', false], 'a reading found it');
    await p.file('run.json', late);
    await p.steps(62);
    assert.match(await p.text('notice-text'), /^Stop was not saved: Kindroid did not confirm it/);
    assert.equal(await pressed(p), 'play', 'as the file says');
    await p.close();
  },
  async 'no notice asks for a Kin that was taken away and is not attached any more'() {
    const p = await open({ kins: [ISA, BEA], host: { save: 'never' } });
    await p.$('kin').selectOption('k2');
    await p.pass(0);
    const [[, late]] = await p.writes();
    await p.host(() => { window.host.save = 'ok'; });
    await p.pass(1.2);
    await p.$('kin').selectOption('k1');
    await p.steps(10);
    await p.host((kins) => { window.host.kins = { ok: true, kins }; }, [BEA]);
    await p.file('chosen-kin.json', late);
    await p.steps(62);
    assert.deepEqual([await p.text('kin-name'), await p.$('notice').isVisible()], ['Bea', false]);
    await p.close();
  },
  async 'an older save that lands under a choice made since says nothing about the one between them'() {
    const p = await open({ settings: { ...SETTINGS, run: 'stopped' }, host: { save: 'never' } });
    await p.$('play').click();
    await p.pass(0);
    const [[, late]] = await p.writes();
    await p.host(() => { window.host.save = 'ok'; });
    await p.pass(1.2);
    await p.$('stop').click();
    await p.steps(10);
    await p.host(() => { window.host.save = 'refuse'; });
    await p.$('play').click();
    await p.steps(3);
    assert.match(await p.text('notice-text'), /^Play was not saved/);
    await p.file('run.json', late);
    await p.steps(130);
    assert.deepEqual([await pressed(p), await p.$('notice').isVisible()], ['play', false], 'it runs, as the last tap asked');
    await p.close();
  },
  async 'a Play that was not saved stays, with its notice, when the slider is moved and saved'() {
    const p = await open({ settings: { ...SETTINGS, run: 'stopped' }, host: { save: 'refuse' } });
    const slide = async (key) => { await p.$('interval').focus(); await p.page.keyboard.press(key); };
    await p.$('play').click();
    await p.pass(3);
    await p.shot('play-not-saved');
    await p.host(() => { window.host.save = 'ok'; });
    await slide('ArrowRight');
    await p.pass(3);
    assert.deepEqual(await p.sent('run'), ['running', 'running'], 'tried twice; the app does not send Play by itself');
    assert.equal(await p.text('interval-value'), '45 minutes');
    assert.equal(await pressed(p), 'stop');
    assert.match(await p.text('notice-text'), /^Play was not saved/);
    await p.pass(65);
    assert.match(await p.text('notice-text'), /^Play was not saved/, 'also after a reading');

    await p.host(() => { window.host.save = 'refuse'; });
    await slide('ArrowRight');
    await p.pass(3);
    assert.match(await p.text('notice-text'), /^Play and Every 1 hour was not saved/);
    assert.equal(await p.text('interval-value'), '45 minutes');
    await p.host(() => { window.host.save = 'ok'; });
    const tapped = await p.frame.locator('body').evaluate(() => new Date().toISOString());
    await p.$('retry').click();
    const saved = await p.saved();
    assert.deepEqual([saved.run, saved.intervalMin, saved.since], ['running', 60, tapped], 'it counts from the retry');
    assert.equal(await p.$('notice').isVisible(), false);
    await p.close();
  },
  async 'a failed choice is replaced only by one of its own kind'() {
    const p = await open({ settings: { ...SETTINGS, run: 'stopped' }, kins: [ISA, BEA], host: { save: 'refuse' } });
    const failing = async (act) => { await act(); await p.pass(3); return (await p.text('notice-text')).split(': ')[0]; };
    assert.equal(await failing(() => p.$('kin').selectOption('k2')), 'The chosen Kin was not saved');
    assert.equal(await failing(() => p.$('play').click()), 'Play was not saved');
    assert.match(await p.text('notice-text'), /The chosen Kin was not saved either\.$/);
    await p.host(() => { window.host.save = 'ok'; });
    await p.$('stop').click();
    await p.pass(3);
    assert.match(await p.text('notice-text'), /^The chosen Kin was not saved/, 'Stop replaced Play');
    await p.$('retry').click();
    const saved = await p.saved();
    assert.deepEqual([saved.run, saved.kinId], ['stopped', 'k2']);
    assert.equal(await p.$('notice').isVisible(), false);
    await p.close();
  },
  async 'a Play without a saved Kin takes the one on the screen along, also at a retry, and leaves no notice about it'() {
    const p = await open({ settings: null, state: null, host: { save: 'refuse' } });
    await p.$('play').click();
    await p.pass(3);
    await p.host(() => { window.host.save = 'ok'; });
    await p.$('retry').click();
    assert.deepEqual([(await p.saved()).run, (await p.saved()).kinId], ['running', 'k1']);
    await p.close();
    const q = await open({ settings: null, state: null, host: { save: 'refuse' } });
    await q.$('play').click();
    await q.pass(3);
    await q.host(() => { window.host.save = 'ok'; });
    await q.$('stop').click();
    await q.pass(3);
    assert.equal(await q.$('notice').isVisible(), false);
    await q.close();
  },
  async 'a Play that lands late holds, whatever was moved meanwhile'() {
    const p = await open({ settings: { ...SETTINGS, run: 'stopped' }, host: { save: 10000 } });
    await p.$('play').click();
    await p.steps(9);
    assert.match(await p.text('notice-text'), /^Play was not saved/);
    await p.$('interval').focus();
    await p.host(() => { window.host.save = 3000; });
    await p.page.keyboard.press('ArrowRight');
    await p.steps(6);
    const { run, intervalMin } = await p.saved();
    assert.deepEqual([run, intervalMin, await pressed(p)], ['running', 45, 'play']);
    assert.equal(await p.$('notice').isVisible(), false);
    await p.close();
  },
  async 'a Stop without an answer is said not to be saved for as long as an older Play may still land'() {
    const p = await open({ settings: { ...SETTINGS, run: 'paused' }, host: { save: 'never' } });
    await p.$('play').click();
    await p.pass(2);
    await p.$('stop').click();
    await p.file('run.json', { v: 1, run: 'stopped', since: SETTINGS.since, changedAt: null }); // it did land
    await p.steps(80);
    assert.equal(await pressed(p), 'stop');
    assert.match(await p.text('notice-text'), /^Stop was not saved: Kindroid did not confirm it/);
    await p.host(() => { window.host.save = 'ok'; });
    await p.$('retry').click();
    assert.equal((await p.saved()).run, 'stopped');
    assert.equal(await p.$('notice').isVisible(), false);
    await p.close();
  },
  async 'a Kin that was not saved: the one before can be kept, and one that is detached is not chosen again'() {
    const p = await open({ kins: [ISA, BEA], host: { save: 'refuse' } });
    await p.$('stop').click();
    await p.pass(3);
    assert.equal(await p.$('keep-kin').isVisible(), false, 'the buttons themselves put Stop right');
    await p.$('kin').selectOption('k2');
    await p.pass(3);
    assert.equal(await p.text('keep-kin'), 'Keep Isa');
    await p.shot('kin-not-saved');
    await p.host(() => { window.host.save = 'ok'; });
    await p.$('keep-kin').click();
    const { kinId, since } = await p.saved();
    assert.deepEqual([kinId, since], ['k1', SETTINGS.since], 'the count goes on');
    assert.match(await p.text('notice-text'), /^Stop was not saved: [^:]*before\.$/);
    await p.close();

    const q = await open({ kins: [ISA, BEA], host: { save: 'refuse' } });
    await q.$('kin').selectOption('k2');
    await q.pass(3);
    await q.host((kins) => { window.host.save = 'ok'; window.host.kins = { ok: true, kins }; }, [ISA]);
    await q.pass(65);
    assert.equal(await q.$('notice').isVisible(), false);
    assert.notEqual(await q.text('light-title'), 'A choice was not saved');
    await q.close();
  },
  async 'while the notice stands, a tap on the button that looks pressed counts too'() {
    const p = await open({ host: { save: 12000 } });
    await p.$('stop').click();
    await p.pass(8.5);
    assert.equal(await pressed(p), 'play');
    await p.host(() => { window.host.save = 'ok'; });
    await p.$('play').click();
    await p.pass(6);
    assert.equal((await p.saved()).run, 'running');
    assert.equal(await pressed(p), 'play');
    await p.close();
  },
  async 'after a Play that was not confirmed, Stop is saved even when the panel already shows Stopped'() {
    const p = await open({ settings: { ...SETTINGS, run: 'stopped' }, host: { save: 12000 } });
    await p.$('play').click();
    await p.pass(8.5);
    assert.equal(await pressed(p), 'stop');
    await p.host(() => { window.host.save = 'ok'; });
    await p.$('stop').click();
    await p.pass(6);
    assert.equal((await p.saved()).run, 'stopped');
    await p.close();
  },
  async 'two devices: each choice changes its own file only, whatever Kindroid does first'() {
    const here = { run: (p) => p.$('stop').click(), intervalMin: async (p) => { await p.$('interval').focus(); await p.page.keyboard.press('ArrowRight'); }, kinId: (p) => p.$('kin').selectOption('k2') };
    const there = { ...SETTINGS, run: 'paused', intervalMin: 60, kinId: 'k3', since: at('10:03') };
    const chosen = { run: 'stopped', intervalMin: 45, kinId: 'k2' };
    const kins = [ISA, BEA, { id: 'k3', name: 'Bo' }];
    for (const [key, act] of Object.entries(here)) {
      for (const host of [{}, { save: 700 }, { read: 700 }, { read: 'never', save: 300 }]) {
        const p = await open({ kins });
        await p.host((how) => Object.assign(window.host, how), host);
        await p.choose(there); // the panel has not read it
        await act(p);
        const saved = await p.saved();
        for (const other of Object.keys(chosen)) assert.equal(saved[other], other === key ? chosen[key] : there[other], `${key} here, ${other} there, ${JSON.stringify(host)}`);
        assert.equal((await p.writes()).length, 1);
        await p.host(() => { window.host.read = 'ok'; });
        await p.pass(70);
        assert.equal(await p.$('kin').inputValue(), key === 'kinId' ? 'k2' : 'k3', 'shown at the next reading');
        await p.close();
      }
    }
  },
  async 'a button is sent at the tap itself: closing the panel at once does not undo it'() {
    const close = (p) => p.host(() => document.querySelector('iframe').remove());
    const last = async (p) => (await p.sent('run')).pop();
    const slow = await open({ settings: { ...SETTINGS, run: 'paused' } });
    await slow.host(() => { window.host.read = 2000; });
    await slow.$('stop').click();
    await close(slow);
    assert.equal((await slow.saved()).run, 'stopped', 'a slow reading');
    await slow.close();

    const slid = await open();
    await slid.host(() => { window.host.read = 2000; });
    await slid.$('interval').focus();
    await slid.page.keyboard.press('ArrowRight');
    await slid.$('stop').click();
    await close(slid);
    const { run, intervalMin } = await slid.saved();
    assert.deepEqual([run, intervalMin], ['stopped', 45], 'right after the slider');
    await slid.close();

    const played = await open({ settings: { ...SETTINGS, run: 'stopped' } });
    await played.$('play').click();
    await played.$('stop').click();
    await close(played);
    await played.page.waitForTimeout(30);
    assert.equal(await last(played), 'stopped', 'right after a Play: Kindroid may refuse it within that second');
    await played.close();

    const unanswered = await open({ settings: { ...SETTINGS, run: 'paused' }, host: { save: 'never' } });
    await unanswered.$('play').click();
    await unanswered.pass(2);
    await unanswered.host(() => { window.host.save = 'ok'; });
    await unanswered.$('stop').click();
    await close(unanswered);
    assert.equal((await unanswered.saved()).run, 'stopped', 'behind a save without an answer');
    await unanswered.close();
  },
  async 'the slider and the choice of a Kin are sent at the tap itself too'() {
    const choose = {
      keyboard: async (p) => { await p.$('interval').focus(); await p.page.keyboard.press('ArrowRight'); },
      finger: async (p) => { const box = await p.$('track').boundingBox(); await p.page.mouse.click(box.x + box.width - 4, box.y + box.height / 2); },
      kin: (p) => p.$('kin').selectOption('k2'),
    };
    const chosen = { keyboard: [45, 'k1'], finger: [60, 'k1'], kin: [30, 'k2'] };
    for (const [how, act] of Object.entries(choose)) {
      const p = await open({ kins: [ISA, BEA], host: { read: 300 } });
      await p.pass(1);
      await act(p);
      await p.host(() => document.querySelector('iframe').remove());
      const { intervalMin, kinId } = await p.saved();
      assert.deepEqual([intervalMin, kinId], chosen[how], how);
      await p.close();
    }
  },
  async 'a choice waits for no other kind: a Kin, the slider and Stop within a moment are all saved at the tap'() {
    const p = await open({ kins: [ISA, BEA], host: { save: 5000 } });
    await p.$('kin').selectOption('k2');
    await p.$('interval').focus();
    await p.page.keyboard.press('ArrowRight');
    await p.$('stop').click();
    await p.page.waitForTimeout(30);
    assert.deepEqual((await p.writes()).map(([name]) => name), ['chosen-kin.json', 'interval.json', 'run.json']);
    await p.pass(5.5);
    const { run, intervalMin, kinId } = await p.saved();
    assert.deepEqual([run, intervalMin, kinId, await pressed(p)], ['stopped', 45, 'k2', 'stop']);
    assert.equal((await p.writes()).length, 3);
    assert.equal(await p.$('notice').isVisible(), false);
    await p.close();
  },
  async 'a Play and the Kin that it takes along: when one of the two is not saved it is the Play that failed, and nothing is sent'() {
    for (const half of ['run.json', 'chosen-kin.json']) {
      const p = await open({ settings: null, state: null });
      await p.host((name) => { window.host.saveOf[name] = 'refuse'; }, half);
      await p.$('play').click();
      assert.equal(await p.text('title'), 'Saving', 'while both are on their way');
      await p.pass(3);
      assert.equal(await p.text('title'), 'Stopped');
      assert.match(await p.text('notice-text'), /^Play was not saved: Kindroid refused it\. [^:]*before\.$/, half);
      assert.equal(await p.$('keep-kin').isVisible(), false);
      await p.pass(65);
      assert.match(await p.text('notice-text'), /^Play was not saved/, 'also after a reading');
      await p.host(() => { window.host.saveOf = {}; });
      const tapped = await p.frame.locator('body').evaluate(() => new Date().toISOString());
      await p.$('retry').click();
      const { run, kinId, since } = await p.saved();
      assert.deepEqual([run, kinId, since], ['running', 'k1', tapped], 'a Play again, with the Kin');
      assert.deepEqual([await p.text('title'), await p.$('notice').isVisible()], ['Running', false]);
      await p.close();
    }
    const late = await open({ settings: null, state: null });
    await late.host(() => { window.host.saveOf['chosen-kin.json'] = 12000; });
    await late.$('play').click();
    await late.pass(9);
    assert.match(await late.text('notice-text'), /^Play was not saved: Kindroid did not confirm it/);
    await late.pass(4);
    assert.deepEqual([await late.text('title'), await late.$('notice').isVisible()], ['Running', false], 'the Kin landed after all');
    await late.close();

    const ended = await open({ settings: null, state: null });
    await ended.host(() => { window.host.saveOf['chosen-kin.json'] = 'refuse'; });
    await ended.$('play').click();
    await ended.pass(0.5);
    await ended.$('stop').click();
    await ended.pass(3);
    assert.equal((await ended.saved()).run, 'stopped');
    assert.equal(await ended.$('notice').isVisible(), false, 'a Stop came after that Play');
    await ended.close();
  },
  async 'files that run without a Kin show Stopped, and choosing a Kin there does not start the sends'() {
    const p = await open({ settings: { ...SETTINGS, kinId: null, intervalMin: 60 }, kins: [ISA, BEA] });
    assert.deepEqual([await p.text('title'), await pressed(p), await p.$('notice').isVisible()], ['Stopped', 'stop', false]);
    await p.$('kin').selectOption('k2');
    const { run, intervalMin, kinId } = await p.saved();
    assert.deepEqual([run, intervalMin, kinId], ['stopped', 60, 'k2']);
    assert.deepEqual((await p.writes()).map(([name]) => name), ['run.json', 'interval.json', 'chosen-kin.json'], 'the Stop first');
    assert.equal(await p.text('title'), 'Stopped');
    await p.$('play').click();
    assert.equal((await p.saved()).run, 'running');
    await p.close();
  },
  async 'a choice is saved while nothing can be read, and never after the panel gave up'() {
    const p = await open({ host: { read: 'never' }, settings: null, kins: null });
    await p.host((kins) => { Object.assign(window.host, { read: 'ok', kins: { ok: true, kins } }); }, [ISA]);
    await p.pass(2);
    await p.host(() => { window.host.read = 'never'; });
    await p.$('interval').focus();
    await p.page.keyboard.press('ArrowRight');
    await p.pass(5);
    assert.equal((await p.saved()).intervalMin, 45);
    await p.host(() => { window.host.save = 'never'; });
    await p.$('stop').press('Tab');
    await p.page.keyboard.press('ArrowRight');
    await p.pass(8.2);
    assert.match(await p.text('notice-text'), /^Every 1 hour was not saved/);
    const writes = (await p.writes()).length;
    await p.pass(20);
    assert.equal((await p.writes()).length, writes);
    await p.close();
  },
  async 'a Kin attached or detached while the panel is open is noticed at the next reading'() {
    const p = await open({ kins: [] });
    assert.match(await p.text('kin-name'), /^None/);
    const list = (kins) => p.host((value) => { window.host.kins.kins = value; }, kins);
    await list([ISA]);
    await p.pass(61);
    assert.equal(await p.text('kin-name'), 'Isa');
    await list([BEA]);
    await p.pass(61);
    assert.equal(await p.text('title'), 'Kin not attached');
    await p.close();
  },
  async 'one refusal is mended without a word'() {
    const p = await open({ host: { refusals: 1 } });
    await p.$('pause').click();
    assert.equal((await p.saved()).run, 'paused');
    assert.equal(await p.$('notice').isVisible(), false);
    await p.close();
  },
  async 'a reading that began before a save does not undo it'() {
    const p = await open();
    await p.host(() => { window.host.read = 5000; });
    await p.pass(60); // the reading of every minute starts and holds the old settings
    await p.$('stop').click();
    await p.pass(6);
    assert.equal(await pressed(p), 'stop');
    await p.close();
  },
  async 'the slider follows the thumb, a refresh does not move it, and it is saved once on release'() {
    const p = await open();
    const box = await p.$('interval').boundingBox();
    assert.ok(box.height >= 48);
    const x = (share) => box.x + 18 + (box.width - 36) * share;
    const y = box.y + box.height / 2;
    await p.page.mouse.move(x(1 / 3), y);
    await p.page.mouse.down();
    await p.page.mouse.move(x(1), y, { steps: 5 });
    assert.equal(await p.text('interval-value'), '1 hour');
    assert.equal(await p.text('next'), '10:30', 'not before the release');
    await p.pass(130);
    assert.equal(await p.text('interval-value'), '1 hour', 'two readings later');
    assert.equal((await p.writes()).length, 0);
    await p.page.mouse.up();
    await p.pass(0);
    const saved = await p.saved();
    assert.equal(saved.intervalMin, 60);
    assert.equal(saved.changedAt, at('10:07:11'));
    assert.equal(saved.since, SETTINGS.since);
    assert.equal(await p.text('next'), '11:00');
    assert.equal((await p.writes()).length, 1);
    // held and let go in the same place: nothing is saved, and the slider listens to readings again
    await p.page.mouse.down();
    await p.page.mouse.up();
    await p.file('interval.json', { v: 1, intervalMin: 15, changedAt: null });
    await p.pass(61);
    assert.equal(await p.text('interval-value'), '15 minutes');
    assert.equal((await p.writes()).length, 1);
    await p.close();
  },
  async 'the slider and its ticks are the intervals of the clock, each tick under its place'() {
    const { INTERVALS } = await import('../../src/core/clock/config.js');
    const p = await open({ touch: true });
    const ticks = p.frame.locator('#ticks span');
    assert.deepEqual((await ticks.allInnerTexts()).map((text) => (text === '1 h' ? 60 : Number(text))), INTERVALS);
    for (const [i, minutes] of INTERVALS.entries()) {
      const tick = await ticks.nth(i).boundingBox();
      const box = await p.$('interval').boundingBox();
      await p.page.touchscreen.tap(tick.x + tick.width / 2, box.y + box.height / 2);
      assert.equal(await p.$('interval').inputValue(), String(minutes));
    }
    await p.$('interval').press('Home');
    for (const minutes of INTERVALS) {
      assert.match(await p.$('interval').getAttribute('aria-valuetext'), minutes === 60 ? /^1 hour$/ : new RegExp(`^${minutes} minutes$`));
      await p.$('interval').press('ArrowRight');
    }
    assert.equal(await p.$('interval').inputValue(), String(INTERVALS.at(-1)));
    await p.close();
  },
  async 'the slider by touch: one drag, one save'() {
    const p = await open({ touch: true });
    const box = await p.$('interval').boundingBox();
    const client = await p.page.context().newCDPSession(p.page);
    const y = box.y + box.height / 2;
    const point = (share) => [{ x: box.x + 18 + (box.width - 36) * share, y }];
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(1 / 3) });
    for (const share of [0.5, 0.7, 0.9, 1]) await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(share) });
    await p.pass(61);
    assert.equal(await p.text('interval-value'), '1 hour');
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p.pass(0);
    assert.deepEqual(await p.sent('intervalMin'), [60]);
    await p.close();
  },
  async 'a finger on the slider: up or down scrolls the page and changes nothing, a tap and a sideways drag choose'() {
    const p = await open({ touch: true });
    const box = await p.$('interval').boundingBox();
    const client = await p.page.context().newCDPSession(p.page);
    const x = (share) => box.x + 18 + (box.width - 36) * share;
    const touch = (type, points) => client.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    const swipe = async (from, to) => {
      const y = (await p.$('interval').boundingBox()).y + box.height / 2;
      await touch('touchStart', [{ x: from[0], y: y + from[1] }]);
      for (let i = 1; i <= 8; i += 1) {
        await p.page.waitForTimeout(16); // as a hand does: the browser decides between two moves
        await touch('touchMove', [{ x: from[0] + ((to[0] - from[0]) * i) / 8, y: y + from[1] + ((to[1] - from[1]) * i) / 8 }]);
      }
      await touch('touchEnd', []);
      await p.page.waitForTimeout(200);
      await p.pass(1.2);
    };
    const top = () => p.frame.locator('html').evaluate((html) => html.scrollTop);
    for (const share of [0, 1 / 3, 1]) {
      await swipe([x(share), 0], [x(share) + 15, -200]);
      assert.ok(await top() > 50, 'the page scrolls');
      assert.equal(await p.text('interval-value'), '30 minutes');
      await p.frame.locator('html').evaluate((html) => html.scrollTo(0, 0));
      await p.pass(0.1);
    }
    assert.equal((await p.writes()).length, 0);
    await swipe([x(1 / 3), 0], [x(1), 30]);
    assert.equal(await p.text('interval-value'), '1 hour');
    await p.page.touchscreen.tap(x(0.02), (await p.$('interval').boundingBox()).y + box.height / 2);
    assert.equal((await p.saved()).intervalMin, 15);
    assert.deepEqual(await p.sent('intervalMin'), [60, 15]);
    await p.close();
  },
  async 'keyboard: every control is reached, named and works'() {
    const p = await open({ kins: [ISA, BEA] });
    const focused = () => p.frame.locator(':focus').getAttribute('id');
    await p.$('play').focus();
    await p.page.keyboard.press('Tab');
    assert.equal(await focused(), 'pause');
    await p.page.keyboard.press('Space');
    await p.pass(0);
    assert.equal((await p.saved()).run, 'paused');
    assert.equal(await focused(), 'pause', 'the focus stays');
    await p.page.keyboard.press('Tab');
    await p.page.keyboard.press('Tab');
    assert.equal(await focused(), 'interval');
    await p.page.keyboard.press('ArrowRight');
    await p.pass(0);
    assert.equal((await p.saved()).intervalMin, 45);
    assert.equal(await p.frame.getByRole('slider', { name: 'Send every' }).getAttribute('aria-valuetext'), '45 minutes');
    await p.page.keyboard.press('Tab');
    assert.equal(await focused(), 'kin');
    assert.equal(await p.frame.getByRole('combobox', { name: 'Kin' }).count(), 1);
    for (const name of ['Play', 'Pause', 'Stop']) assert.equal(await p.frame.getByRole('button', { name, exact: true }).count(), 1);
    await p.close();
  },
  async 'a group without any Kin of the app, and none chosen: it does not say that none is attached'() {
    const group = { group: { id: 'g1', name: 'Friends' } };
    for (const [shot, width, size] of [['group-empty-390', 390], ['group-empty-320', 320], ['group-empty-text200', 390, '200%']]) {
      const p = await open({ settings: null, state: null, width, host: { kins: { ok: true, kins: [], current: group } } });
      if (size) await p.frame.locator('html').evaluate((html, value) => { html.style.fontSize = value; }, size);
      assert.equal(await p.text('sentence'), 'Nothing is sent. No Kin of this group uses this app. Open the app from Apps to choose one.');
      assert.equal(await p.text('kin-name'), 'None in this group');
      assert.deepEqual([await p.$('play').getAttribute('aria-disabled'), await p.$('notice').isVisible(), await p.light()], ['true', false, 'none']);
      assert.equal(await p.frame.locator('html').evaluate((html) => html.scrollWidth), width, 'nothing goes over the edge');
      await p.shot(shot);
      await p.close();
    }
  },
  async 'while the readings fail, no send that is past is promised, and all is back with the first reading'() {
    const words = 'The panel could not read anything since 10:33. The app does not need this panel.';
    for (const [shot, width, size] of [['no-answer-390', 390], ['no-answer-320', 320], ['no-answer-text200', 390, '200%']]) {
      const p = await open({ width, now: at('10:33') });
      if (size) await p.frame.locator('html').evaluate((html, value) => { html.style.fontSize = value; }, size);
      assert.deepEqual([await p.text('title'), await p.text('next')], ['Starting', '10:30']);
      await p.host(() => { window.host.read = 'refuse'; });
      await p.steps(118);
      assert.equal(await p.text('title'), 'Starting', 'for five minutes the start may still come');
      await p.steps(4);
      assert.deepEqual([await p.text('title'), await p.text('sentence')], ['No answer', words]);
      assert.deepEqual([await p.text('next'), await p.text('countdown')], ['not known', '']);
      assert.equal(await p.frame.locator('html').evaluate((html) => html.scrollWidth), width, 'nothing goes over the edge');
      await p.shot(shot);
      await p.host(() => { window.host.read = 'ok'; });
      await p.steps(61);
      assert.deepEqual([await p.text('title'), await p.text('next')], ['No sign of a start', 'at the next start']);
      await p.close();
    }
    const lock = await open({ now: at('11:03'), state: LOCKED });
    await lock.host(() => { window.host.read = 'refuse'; });
    await lock.steps(122);
    assert.deepEqual([await lock.text('title'), await lock.text('sentence')], ['Safety pause', `3 sends in a row failed. ${words.replace('10:33', '11:03')}`]);
    assert.equal(await lock.text('next'), 'not known');
    await lock.close();

    const slept = await open();
    await slept.host(() => { window.host.read = 3000; });
    await slept.page.clock.fastForward(2 * 3600 * 1000);
    await slept.pass(1);
    assert.deepEqual([await slept.text('title'), await slept.text('sentence')], ['Checking', 'Looking up whether the 10:30 send went out.'], 'after a sleep nothing failed yet');
    await slept.close();
  },
  async 'no Kin attached: Play waits, and a Kin attached later is used'() {
    const p = await open({ settings: null, state: null, kins: [] });
    assert.match(await p.text('kin-name'), /^None\. Attach one/);
    assert.equal(await p.$('play').getAttribute('aria-disabled'), 'true');
    assert.equal(await p.text('light-sentence'), 'No Kin is attached to this app yet. Attach one in the app\'s settings.');
    await p.shot('no-kin');
    await p.host((kins) => document.querySelector('iframe').contentWindow.postMessage({ kin: 'kins', ok: true, kins }, '*'), [ISA]);
    await p.pass(1);
    assert.equal(await p.text('kin-name'), 'Isa');
    await p.$('play').click();
    assert.equal((await p.saved()).kinId, 'k1');
    await p.close();
  },
  async 'several Kins: one is chosen before Play, and a reply stays with its Kin'() {
    const p = await open({ settings: null, state: NOT_JSON, kins: [ISA, BEA] });
    assert.equal(await p.$('play').getAttribute('aria-disabled'), 'true');
    assert.equal(await p.$('kin').evaluate((el) => el.selectedOptions[0].text), 'Choose a Kin');
    await p.$('kin').selectOption('k2');
    assert.equal((await p.saved()).kinId, 'k2');
    assert.equal(await p.$('reply').isVisible(), false, 'the reply came from Isa');
    await p.$('play').click();
    await p.pass(0); // saved
    assert.match(await p.text('sentence'), /Asks Bea/);
    await p.close();
    const chat = await open({ settings: null, kins: [ISA, BEA], host: { kins: { ok: true, kins: [ISA, BEA], current: 'k2' } } });
    await chat.$('play').click();
    assert.equal((await chat.saved()).kinId, 'k2', 'opened from the chat with Bea');
    await chat.close();
  },
  async 'a chosen Kin that is gone reads the same in the status, the light and the test'() {
    const words = 'The chosen Kin was detached or deleted. Choose another, or attach it again in the app\'s settings.';
    const host = { summary: JSON.stringify({ result: 'no_kin', ms: 300, ready: false }) };
    const p = await open({ kins: [BEA], host });
    assert.equal(await p.text('light-sentence'), words);
    assert.ok((await p.text('sentence')).startsWith(words));
    await p.$('test-kin').click();
    await p.pass(1);
    assert.equal(await p.text('test-kin-result'), '10:05: Failed. The Kin was not attached to the app.');
    await p.shot('kin-gone');
    await p.close();
    const log = [{ slot: at('10:00'), at: at('10:01'), ms: 300, result: 'no_kin', kinId: 'k1' }, ...LOG.slice(1)];
    const locked = await open({ kins: [BEA], state: { ...STATE, log, failures: 1, problem: 'no_kin', retrySlot: at('11:00') } });
    assert.equal(await locked.text('sentence'), `${words} The app tries once an hour, next at 11:00.`, 'Play cannot begin');
    assert.equal(await locked.text('light-sentence'), await locked.text('sentence'));
    await locked.shot('kin-gone-lock');
    await locked.close();
  },
  async 'opened from a group chat without the chosen Kin: it is not said to be gone, and everything works for it'() {
    const group = { group: { id: 'g1', name: 'Friends' } };
    const GROUP = 'This panel was opened from a group chat and only sees the Kins of that group that use this app. The chosen Kin is not one of them.';
    const from = (fields) => open({ kins: [BEA], now: at('10:19'), host: { kins: { ok: true, kins: [BEA], current: group }, ...fields?.host }, ...fields?.rest });
    const notice = (p) => p.text('notice');
    const p = await from({ host: { summary: JSON.stringify({ result: 'no_kin', ms: 300, ready: false }) } });
    assert.equal(await notice(p), `${GROUP} The sends go on as usual.`);
    assert.deepEqual([await p.light(), await p.text('light-title'), await p.text('next')], ['green', 'Connection good', '10:30']);
    assert.equal(await p.text('sentence'), 'Asks your Kin at 10:30, then every 30 minutes.');
    assert.equal(await p.$('kin').evaluate((el) => el.selectedOptions[0].text), 'Not in this group. Choose another');
    await p.shot('group');
    await p.$('test-kin').click();
    await p.pass(1);
    assert.deepEqual((await p.tests()).map(({ input }) => input.kinId), ['k1']);
    assert.equal(await p.text('test-kin-result'), '10:19: Failed. The Kin was not attached to the app.', 'it has no name here');
    for (const [id, run] of [['pause', 'paused'], ['play', 'running'], ['stop', 'stopped'], ['play', 'running']]) {
      await p.$(id).click();
      const saved = await p.saved();
      assert.deepEqual([saved.run, saved.kinId], [run, 'k1']);
      assert.equal(await notice(p), run === 'running' ? `${GROUP} The sends go on as usual.` : GROUP);
    }
    await p.host((kins) => { Object.assign(window.host.kins, { kins }); }, [BEA, ISA]);
    await p.pass(61);
    assert.deepEqual([await p.$('notice').isVisible(), await p.$('kin').inputValue()], [false, 'k1'], 'it joined the group');
    await p.host((kins) => { Object.assign(window.host.kins, { kins }); }, [BEA]);
    await p.pass(61);
    await p.$('kin').selectOption('k2');
    assert.equal(await p.$('notice').isVisible(), false);
    assert.equal((await p.saved()).kinId, 'k2');
    await p.close();

    const narrow = await from({ rest: { width: 320 } });
    await narrow.host(() => { window.host.save = 3000; });
    const top = () => narrow.$('play').evaluate((button) => button.getBoundingClientRect().top);
    const before = await top();
    await narrow.$('pause').click();
    assert.deepEqual([await notice(narrow), await narrow.text('title'), await top()], [GROUP, 'Saving', before], 'the buttons stay under the finger');
    await narrow.close();

    const locked = await from({ rest: { state: LOCKED } });
    assert.equal(await notice(locked), GROUP);
    assert.match(await locked.text('sentence'), /^3 sends in a row failed\. .* To try sooner, press Play\.$/);
    await locked.$('play').click();
    assert.equal((await locked.saved()).since, at('10:19:01'));
    await locked.close();
    const failed = await from({ rest: { state: { ...LOCKED, failures: 1, log: LOCKED.log.slice(0, 1), retrySlot: at('10:30') } } });
    assert.equal(await notice(failed), GROUP);
    await failed.close();
    const none = await from({ host: { kins: { ok: true, kins: [], current: group } } });
    assert.equal(await none.text('kin-name'), 'Not in this group');
    assert.equal(await none.light(), 'green');
    await none.close();
    const unsaved = await from({ host: { save: 'refuse', kins: { ok: true, kins: [BEA], current: group } } });
    await unsaved.$('kin').selectOption('k2');
    await unsaved.pass(3);
    await unsaved.host((kins) => { Object.assign(window.host.kins, { kins }); }, [{ id: 'k3', name: 'Bo' }]);
    await unsaved.pass(61);
    assert.match(await unsaved.text('notice-text'), /^The chosen Kin was not saved/, 'a list of a group cannot tell that it is detached');
    await unsaved.close();
  },
  async 'opened from a group, and the last send found the chosen Kin not attached: the words for a missing Kin, and no "as usual"'() {
    const words = 'The chosen Kin was detached or deleted. Choose another, or attach it again in the app\'s settings.';
    const log = [{ slot: at('10:00'), at: at('10:00:20'), ms: 300, result: 'no_kin', kinId: 'k1' }, ...LOG.slice(1)];
    const state = { ...STATE, log, failures: 1, problem: 'no_kin', retrySlot: at('11:00') };
    const from = (kins) => open({ state, now: at('10:19'), host: { kins: { ok: true, kins, current: { group: { id: 'g1', name: 'Friends' } } } } });
    const p = await from([BEA]);
    assert.equal(await p.text('sentence'), `${words} The app tries once an hour, next at 11:00. To try sooner, press Play.`);
    assert.equal(await p.text('light-sentence'), await p.text('sentence'));
    assert.doesNotMatch(await p.text('notice'), /as usual/);
    await p.$('play').click();
    await p.pass(3);
    assert.deepEqual([await pressed(p), await p.text('title')], ['play', 'Running']);
    assert.match(await p.text('notice'), /The chosen Kin is not one of them\.$/, 'the next send may fail in the same way');
    await p.state({ ...STATE, lastStartAt: at('10:30:20'), lastSlot: at('10:30'), log: [{ slot: at('10:30'), at: at('10:30:20'), ms: 9000, result: 'discarded', kinId: 'k1' }, ...log] });
    await p.steps(62);
    assert.match(await p.text('notice'), /The sends go on as usual\.$/, 'a reply came');
    await p.close();

    const alone = await from([]);
    assert.match(await alone.text('sentence'), /^The Kin was detached from this app or deleted\. Attach one in the app's settings\./, 'no other one to choose here');
    await alone.close();
  },
  async 'a list of Kins that does not come: a notice after 8 s with Try again, Play works for the chosen Kin, gone with the list'() {
    const NO_LIST = 'Kindroid did not give the list of Kins. The panel asks again every minute.';
    for (const kins of [null, { ok: false }]) {
      const p = await open({ kins: null, settings: { ...SETTINGS, run: 'paused' }, host: { kins } });
      assert.equal(await p.text('sentence'), 'Nothing is sent. The rhythm is kept: Play sends at 10:30.');
      assert.equal(await p.$('play').getAttribute('aria-disabled'), 'false');
      await p.steps(7);
      assert.equal(await p.$('notice').isVisible(), false);
      await p.steps(2);
      assert.deepEqual([await p.text('notice-text'), await p.$('retry').isVisible()], [NO_LIST, true]);
      await p.shot('no-list');
      await p.$('play').click();
      assert.equal((await p.saved()).run, 'running');
      assert.equal(await p.light(), 'green');
      const asked = () => p.host(() => window.host.heard.filter((m) => m.kin === 'kins').length);
      const before = await asked();
      await p.$('retry').click();
      await p.steps(2);
      assert.ok(await asked() > before);
      assert.equal(await p.$('notice').isVisible(), false, 'it is being asked for');
      await p.steps(8);
      assert.equal(await p.text('notice-text'), NO_LIST);
      await p.host((list) => { window.host.kins = { ok: true, kins: list }; }, [ISA]);
      await p.steps(60);
      assert.deepEqual([await p.$('notice').isVisible(), await p.text('kin-name')], [false, 'Isa']);
      await p.close();
    }
    const first = await open({ kins: null, settings: null, state: null });
    await first.steps(9);
    assert.equal(await first.text('sentence'), 'Nothing is sent. Looking up which Kins are attached.');
    assert.equal(await first.$('play').getAttribute('aria-disabled'), 'true');
    await first.close();
  },
  async 'the result of a Kin test keeps its words whatever is chosen, attached or read later'() {
    const p = await open({ kins: [BEA], now: at('10:18:10'), settings: { ...SETTINGS, run: 'stopped' }, host: { summary: JSON.stringify({ result: 'no_kin', ms: 300, ready: false }) } });
    await p.host((kins) => { window.host.kins.kins = kins; }, [ISA, BEA]);
    await p.pass(61);
    await p.$('test-kin').click();
    await p.pass(1);
    const words = '10:19, Isa: Failed. The Kin was not attached to the app.';
    assert.equal(await p.text('test-kin-result'), words);
    await p.$('kin').selectOption('k2');
    await p.pass(2);
    assert.equal(await p.text('test-kin-result'), words);
    await p.host((kins) => { window.host.kins.kins = kins; }, [BEA]);
    await p.state({ ...STATE, tz: 'America/Sao_Paulo' });
    await p.pass(61);
    assert.equal(await p.text('time'), '07:20', 'the zone of the app changed');
    assert.equal(await p.text('test-kin-result'), words);
    await p.close();
  },
  async 'a send without a start: Next send names no time that is over'() {
    const p = await open({ now: at('10:34') });
    assert.deepEqual([await p.text('next'), await p.text('countdown')], ['10:30', 'due now']);
    await p.steps(130);
    assert.equal(await p.text('title'), 'No sign of a start');
    assert.deepEqual([await p.text('next'), await p.text('countdown')], ['at the next start', '']);
    await p.shot('next-start');
    await p.close();
  },
  async 'a page that has answered is asked each question once, however slow it is'() {
    const p = await open();
    /** How often each question went out since the last time, by its file. */
    const asked = () => p.host(() => {
      const count = {};
      for (const { kin, path: file = kin, id = '' } of window.host.heard.splice(0)) {
        if (['kins', 'files.read'].includes(kin)) count[`${file} ${id}`] = (count[`${file} ${id}`] ?? 0) + 1;
      }
      return count;
    });
    assert.ok(Object.values(await asked()).every((times) => times === 1), 'the first reading');
    await p.host(() => { window.host.read = 2500; });
    await p.steps(68);
    const reading = await asked();
    const isOnce = (questions) => Object.values(questions).every((times) => times === 1);
    assert.deepEqual([Object.keys(reading).length, isOnce(reading)], [8, true], JSON.stringify(reading));
    assert.match(await p.text('ping'), /^2\.5 s/);
    await p.$('test-panel').click();
    await p.steps(9, 0.5);
    assert.match(await p.text('test-panel-result'), /Slow\. Of three reads, the middle one took 2\.5 s\.$/);
    const test = await asked();
    assert.deepEqual([Object.keys(test).length, isOnce(test)], [3, true], JSON.stringify(test));
    await p.close();
  },
  async 'a reading that lost its answers while the phone slept: it fails after 8 s, and the next one goes at once'() {
    const p = await open();
    await p.host(() => { window.host.read = 'never'; });
    const before = await p.reads();
    for (let n = 0; n < 60 && await p.reads() === before; n += 1) await p.pass(1);
    await p.host(() => { window.host.read = 'ok'; });
    await p.frame.locator('body').evaluate(() => document.dispatchEvent(new window.Event('visibilitychange')));
    await p.steps(8.2, 0.2);
    assert.deepEqual([await p.light(), await p.$('notice').isVisible()], ['green', false], 'not a minute later');
    assert.equal(await p.reads(), before + 2, 'each goes once');
    await p.close();
  },
  async 'a list of Kins that does not tell the chat keeps the one from before'() {
    const send = (p, list) => p.host((data) => document.querySelector('iframe').contentWindow.postMessage({ kin: 'kins', ok: true, ...data }, '*'), list);
    const inGroup = { group: { id: 'g1', name: 'Friends' } };
    const group = await open({ host: { kins: { ok: true, kins: [BEA], current: inGroup } } });
    const [notice, title] = [await group.text('notice'), await group.text('title')];
    assert.match(notice, /^This panel was opened from a group chat/);
    for (const list of [{ kins: [BEA] }, { kins: [] }, { kins: [BEA], current: null }]) {
      await send(group, list);
      await group.pass(0);
      assert.deepEqual([await group.text('notice'), await group.text('title')], [notice, title], JSON.stringify(list));
    }
    await group.close();

    const chat = await open({ settings: null, kins: null, host: { kins: { ok: true, kins: [ISA, BEA], current: 'k2' } } });
    await send(chat, { kins: [ISA, BEA] });
    await chat.pass(0);
    assert.equal(await chat.$('kin').inputValue(), 'k2', 'the Kin of the chat');
    await send(chat, { kins: [ISA, BEA], current: inGroup });
    await chat.pass(0);
    assert.equal(await chat.$('kin').inputValue(), '', 'a list that tells it counts as it says');
    await send(chat, { kins: [ISA, BEA], current: 'k1' });
    await chat.pass(0);
    assert.equal(await chat.$('kin').inputValue(), 'k1');
    await chat.close();

    const apps = await open({ settings: null, kins: [ISA, BEA] });
    await send(apps, { kins: [ISA, BEA] });
    await apps.pass(0);
    assert.deepEqual([await apps.$('kin').inputValue(), await apps.$('notice').isVisible()], ['', false], 'opened from Apps it never tells one');
    await apps.close();
  },
  async 'the closed list of Kins shows its whole sentence at every width, and stays in its row for a name'() {
    const look = (p) => p.$('kin').evaluate((list) => {
      const alone = list.cloneNode();
      alone.append(new window.Option(list.selectedOptions[0].text));
      alone.removeAttribute('id');
      Object.assign(alone.style, { position: 'absolute', width: 'max-content', maxWidth: 'none' });
      list.after(alone); // as wide as this text needs
      const [needs, box, label] = [alone, list, list.parentElement.querySelector('label')].map((el) => el.getBoundingClientRect());
      alone.remove();
      return {
        text: list.selectedOptions[0].text, isWhole: needs.width <= box.width + 0.5, isInRow: label.right <= box.left,
        font: window.getComputedStyle(list).fontSize, height: box.height,
      };
    });
    const others = [BEA, { id: 'k3', name: 'Bo' }];
    const GROUP = { ok: true, kins: others, current: { group: { id: 'g1', name: 'Friends' } } };
    for (const width of [320, 360, 390, 430]) {
      for (const [text, host] of [['Not in this group. Choose another', { kins: GROUP }], ['Not attached. Choose another', {}]]) {
        const p = await open({ width, kins: others, host });
        const { font, height, ...shown } = await look(p);
        assert.deepEqual(shown, { text, isWhole: true, isInRow: false }, `${width}`);
        assert.ok(parseFloat(font) >= (width < 390 ? 13 : 16) && height >= 48, `${width}: ${font}, ${height} high`);
        if (host.kins) await p.shot(`group-${width}`);
        await p.$('kin').selectOption('k2');
        const { font: usual, ...after } = await look(p);
        assert.deepEqual([after.text, after.isWhole, after.isInRow, usual], ['Bea', true, true, '16px'], `${width}`);
        await p.close();
      }
      const only = await open({ width, kins: [BEA] });
      await only.$('kin').selectOption('k2');
      assert.equal(await only.text('kin-name'), 'Bea');
      const [label, name] = [await only.page.frames()[1].locator('#kin-row label').boundingBox(), await only.$('kin-name').boundingBox()];
      assert.ok(name.x >= label.x + label.width && Math.abs(name.y - label.y) < 4, `${width}: the only Kin stands beside the label`);
      await only.close();
      for (const size of ['100%', '160%', '200%']) {
        const none = await open({ width, settings: null, state: null, kins: others });
        await none.frame.locator('html').evaluate((html, value) => { html.style.fontSize = value; }, size);
        const { text, isWhole, isInRow } = await look(none);
        assert.deepEqual([text, isWhole], ['Choose a Kin', true], `${width}, text at ${size}`);
        if (size === '100%') assert.equal(isInRow, true, 'it stays in its row where it fits');
        await none.close();
      }
      const long = await open({ width, kins: [{ id: 'k1', name: 'Isa '.repeat(30).trim() }, BEA] });
      assert.equal((await look(long)).isInRow, true, 'a long name may be cut');
      await long.close();
    }
  },
  async 'the chosen Kin is not attached any more'() {
    const p = await open({ kins: [BEA], state: { ...NOT_JSON, problem: 'slow', failures: 1, retrySlot: at('11:00') } });
    assert.equal(await p.text('title'), 'Kin not attached');
    assert.equal(await p.$('kin').evaluate((el) => el.selectedOptions[0].text), 'Not attached. Choose another');
    await p.$('kin').selectOption('k2');
    await p.pass(0); // saved
    assert.match(await p.text('sentence'), /Asks Bea at 10:15/, 'the wait for the old Kin is over');
    assert.equal((await p.saved()).since, at('10:05:01'));
    assert.equal(await p.$('reply').isVisible(), false);
    await p.close();
  },
  async 'text that looks like HTML stays text, long names and words fit at every width'() {
    const evil = '<img src=x onerror="parent.hacked=1"><b>bold</b>';
    const long = `${evil}${'Anastasia-Wilhelmina'.repeat(6)}`;
    for (const width of [320, 390, 1100]) {
      for (const kins of [[{ id: 'k1', name: long }], [{ id: 'k1', name: long }, BEA]]) {
        const p = await open({ width, kins, state: { ...STATE, reply: { ...STATE.reply, text: `${evil}\n${'word '.repeat(200)}${'x'.repeat(300)}` } } });
        assert.ok((await p.text('reply-text')).startsWith(evil));
        assert.equal(await p.frame.locator('#reply-text *, #sentence *').count(), 0);
        assert.equal(await p.host(() => window.hacked), undefined);
        const [scroll, client] = await p.frame.locator('html').evaluate((html) => [html.scrollWidth, html.clientWidth]);
        assert.ok(scroll <= client, `${width}: ${scroll} > ${client}`);
        await p.shot(`long-${width}-${kins.length}`);
        await p.close();
      }
    }
  },
  async 'files that cannot be read: nothing can be saved over them until they are'() {
    const p = await open({ host: { read: 'refuse' } });
    assert.equal(await p.text('title'), 'No answer');
    assert.equal(await p.$('interval').isDisabled(), true);
    await p.$('stop').click({ force: true });
    assert.equal((await p.writes()).length, 0);
    await p.host(() => { window.host.read = 'ok'; });
    await p.$('retry').click();
    await p.pass(1);
    assert.equal(await p.text('title'), 'Running');
    await p.host(() => { window.host.read = 'never'; });
    await p.pass(70);
    assert.match(await p.text('notice-text'), /known at 10:05/);
    assert.equal(await p.text('title'), 'Running');
    await p.close();
  },
  async 'the page answers the files, and the list of Kins comes late'() {
    for (const first of [null, { ok: false }]) { // no answer, or none yet
      const p = await open({ settings: null, host: { kins: first } });
      assert.match(await p.text('sentence'), /Looking up which Kins are attached/);
      assert.equal(await p.$('play').getAttribute('aria-disabled'), 'true');
      await p.host((kins) => { window.host.kins = { ok: true, kins }; }, [ISA]);
      await p.pass(1.5);
      assert.equal(await p.$('play').getAttribute('aria-disabled'), 'false', JSON.stringify(first));
      assert.match(await p.text('sentence'), /Play starts a new count/);
      const asked = () => p.host(() => window.host.heard.filter((m) => m.kin === 'kins').length);
      const before = await asked();
      await p.pass(50);
      assert.equal(await asked(), before, 'the list came');
      await p.close();
    }
  },
  async 'the page sends the list of Kins before it listens: that proves nothing about the files'() {
    const p = await open({ host: { deaf: 1000 } });
    assert.equal(await p.text('title'), 'Loading');
    await p.host((kins) => document.querySelector('iframe').contentWindow.postMessage({ kin: 'kins', ok: true, kins }, '*'), [ISA]);
    await p.pass(0);
    await p.host(() => { window.host.deaf = 0; });
    await p.pass(1.5);
    assert.deepEqual([await p.text('title'), await p.text('kin-name')], ['Running', 'Isa']);
    await p.close();
  },
  async 'the page around the frame starts to listen late'() {
    const p = await open({ settings: null, kins: null, host: { read: 'never' } });
    assert.equal(await p.text('title'), 'Loading');
    assert.equal(await p.$('play').getAttribute('aria-disabled'), 'true');
    await p.host((kins) => { Object.assign(window.host, { read: 'ok', kins: { ok: true, kins } }); }, [ISA]);
    await p.pass(1.5);
    assert.equal(await p.$('play').getAttribute('aria-disabled'), 'false');
    assert.match(await p.text('sentence'), /Play starts a new count/);
    const asked = () => p.host(() => window.host.heard.filter((m) => m.kin === 'kins').length);
    const before = await asked();
    await p.pass(70);
    assert.ok(await asked() - before <= 2, 'answered: only asked with the next readings');
    await p.close();
  },
  async 'the page starts to listen between two questions: a missed file goes once more at the first answer, the list a moment later'() {
    for (const deaf of [1, 3]) { // the list of Kins, and two files
      const p = await open({ host: { deaf } });
      await p.pass(0);
      assert.equal(await p.text('title'), 'Running', `${deaf} missed`);
      await p.pass(1.5);
      assert.deepEqual([await p.text('kin-name'), await p.$('notice').isVisible()], ['Isa', false], `${deaf} missed`);
      await p.pass(20);
      const heard = await p.host(() => window.host.heard.filter(({ kin }) => kin === 'kins').length);
      assert.equal(heard, 1, 'and not again');
      await p.close();
    }
  },
  async 'the files are read late, and a list of Kins that never comes is not asked for without end'() {
    const p = await open({ kins: null, host: { read: 'never' } });
    await p.pass(30);
    const asked = await p.host(() => window.host.heard.filter((m) => m.kin === 'kins').length);
    assert.ok(asked >= 4 && asked <= 7, String(asked));
    await p.host((kins) => { Object.assign(window.host, { read: 'ok', kins: { ok: true, kins } }); }, [ISA]);
    await p.pass(40);
    assert.equal(await p.text('title'), 'Running');
    assert.equal(await p.text('kin-name'), 'Isa');
    await p.close();
  },
  async 'damaged files: the panel says so, and Play saves the choices again'() {
    const p = await open({ settings: '{', state: '[]' });
    assert.equal(await p.text('notice-text'), 'The saved choices are damaged, so nothing is sent. Choose the Kin and the interval, then press Play to save them again.');
    assert.equal((await p.writes()).length, 0, 'not touched by itself');
    await p.$('play').click();
    await p.pass(0);
    const { run, intervalMin, kinId } = await p.saved();
    assert.deepEqual([run, intervalMin, kinId], ['running', 30, 'k1']);
    assert.equal(await p.$('notice').isVisible(), false);
    assert.equal(await p.text('title'), 'The record is damaged');
    await p.close();
  },
  async 'one damaged file: Stopped with its default, and the next choice saves all three as they are shown'() {
    const good = { ...SETTINGS, intervalMin: 60, kinId: 'k2' };
    const defaults = { 'run.json': {}, 'interval.json': { intervalMin: 30 }, 'chosen-kin.json': { kinId: null } };
    const choices = {
      play: [(p) => p.$('play').click(), { run: 'running' }],
      slide: [async (p) => { await p.$('interval').focus(); await p.page.keyboard.press('Home'); }, { intervalMin: 15 }],
      kin: [(p) => p.$('kin').selectOption('k1'), { kinId: 'k1' }],
    };
    for (const [name, lost] of Object.entries(defaults)) {
      for (const [how, [act, chosen]] of Object.entries(choices)) {
        const p = await open({ settings: good, kins: [ISA, BEA], host: {} });
        await p.host((key) => { window.host.files[key] = '{'; }, name);
        await p.pass(61);
        assert.deepEqual([await p.text('title'), await pressed(p)], ['Stopped', 'stop'], name);
        assert.match(await p.text('notice-text'), /choices are damaged, so nothing is sent/);
        assert.equal((await p.writes()).length, 0);
        if (how === 'play' && name === 'chosen-kin.json') { // with several Kins one has to be chosen first
          assert.equal(await p.$('play').getAttribute('aria-disabled'), 'true');
        } else {
          await act(p);
          const saved = await p.saved();
          const right = { ...good, run: 'stopped', ...lost, ...chosen };
          assert.deepEqual([saved.run, saved.intervalMin, saved.kinId], [right.run, right.intervalMin, right.kinId], `${name}, ${how}`);
          assert.deepEqual((await p.writes()).map(([key]) => key).sort(), Object.keys(defaults).sort());
          assert.equal(await p.$('notice').isVisible(), false);
        }
        await p.close();
      }
    }
    const p = await open({ settings: good, kins: [ISA, BEA], host: { save: 'refuse' } });
    await p.host(() => { window.host.files['chosen-kin.json'] = '{'; });
    await p.pass(61);
    await choices.slide[0](p);
    await p.pass(3);
    assert.match(await p.text('notice-text'), /^Stop and Every 15 minutes was not saved/, 'no Kin was chosen, so none is named');
    await p.close();

    const kinOnly = await open({ settings: good, kins: [ISA, BEA], host: { saveOf: { 'chosen-kin.json': 'refuse' } } });
    await kinOnly.host(() => { window.host.files['chosen-kin.json'] = '{'; });
    await kinOnly.pass(61);
    await choices.slide[0](kinOnly);
    await kinOnly.pass(3);
    assert.match(await kinOnly.text('notice-text'), /choices are damaged, so nothing is sent/, 'it still is');
    assert.deepEqual([await kinOnly.sent('run'), await kinOnly.sent('intervalMin')], [['stopped'], [15]], 'each once');
    await kinOnly.close();
  },
  async 'left open for hours: one reading a minute plus the extra ones, nothing written'() {
    const p = await open();
    const before = await p.reads();
    await p.pass(3 * 3600);
    const reads = await p.reads() - before;
    assert.ok(reads >= 150 && reads <= 185, String(reads));
    assert.equal((await p.writes()).length, 0);
    assert.equal(await p.text('title'), 'No sign of a start');
    assert.equal(await p.text('time'), '13:05');
    await p.close();
  },
  async 'the light: good, with the ping and the usual time, and no reads of its own'() {
    const p = await open({ host: { read: 120 } });
    assert.equal(await p.light(), 'none');
    await p.pass(0.12);
    assert.equal(await p.light(), 'green');
    assert.equal(await p.text('light-title'), 'Connection good');
    assert.equal(await p.text('ping'), '120 ms');
    assert.equal(await p.text('reply-time'), '9 s');
    await p.shot('light-green');
    const reads = await p.reads();
    await p.steps(120);
    assert.equal(await p.reads() - reads, 2, 'one a minute, as before');
    assert.deepEqual(await p.tests(), []);
    await p.close();
  },
  async 'the light: a slow panel, a failure that is tried again, three in a row that lock'() {
    const slow = await open({ host: { read: 3000 } });
    await slow.steps(3);
    assert.deepEqual([await slow.light(), await slow.text('light-title')], ['yellow', 'This panel is slow']);
    assert.equal(await slow.text('ping'), '3.0 s');
    await slow.close();
    const failed = (failures) => ({ ...STATE, problem: 'updating', failures, retrySlot: at('10:30'), log: [{ slot: at('10:00'), at: at('10:01'), ms: 900, result: 'updating', kinId: 'k1' }, ...LOG.slice(1)] });
    const p = await open({ state: failed(1), host: { read: 140 } });
    await p.pass(0.14);
    assert.deepEqual([await p.light(), await p.text('light-title')], ['yellow', 'The last send failed']);
    assert.equal(await p.text('light-sentence'), 'Maintenance or update. The app tries again at 10:30.');
    assert.equal(await p.text('reply-time'), 'Failed');
    await p.shot('light-yellow');
    await p.state(failed(3));
    await p.steps(59);
    await p.steps(1.4, 0.1);
    assert.deepEqual([await p.light(), await p.text('light-title')], ['red', 'Safety pause']);
    assert.deepEqual([await p.text('title'), await p.text('sentence')], ['Safety pause', await p.text('light-sentence')]);
    await p.shot('light-red');
    await p.close();
  },
  async 'the panel offline while the app goes on, and back again'() {
    const p = await open();
    await p.host(() => { window.host.read = 'never'; });
    await p.pass(70);
    assert.deepEqual([await p.light(), await p.text('light-title')], ['red', 'This panel is offline']);
    assert.match(await p.text('light-sentence'), /does not need this panel/);
    assert.equal(await p.text('ping'), 'No answer');
    assert.match(await p.text('ping-note'), /last one at 10:05/);
    assert.equal(await p.text('reply-time'), '9 s', 'the way to the Kin is told apart');
    await p.shot('panel-offline');
    await p.host(() => { window.host.read = 'ok'; });
    await p.pass(60);
    assert.equal(await p.light(), 'green');
    await p.close();
  },
  async 'a screen reader hears the light when it changes, not at every reading or second'() {
    const p = await open({ host: { read: 100 } });
    await p.pass(1);
    await p.frame.locator('body').evaluate((body) => {
      window.heard = [];
      new window.MutationObserver((changes) => changes.forEach(({ target }) => {
        const region = (target.nodeType === 1 ? target : target.parentElement).closest('[role=status],[role=alert]');
        if (region && !region.closest('#status')) window.heard.push(region.innerText);
      })).observe(body, { childList: true, characterData: true, subtree: true });
    });
    const heard = () => p.frame.locator('body').evaluate(() => window.heard);
    await p.host(() => { window.host.read = 300; });
    await p.steps(65);
    assert.equal(await p.text('ping'), '300 ms', 'there was a new reading');
    assert.deepEqual(await heard(), []);
    await p.host(() => { window.host.read = 'refuse'; });
    await p.steps(65);
    assert.deepEqual((await heard()).filter((text) => /offline/.test(text)), ['This panel is offline']);
    await p.close();
  },
  async 'during a send: the seconds so far, as of the last reading, beside the usual time'() {
    const log = [...LOG, ...['08:30', '08:00'].map((time) => ({ slot: at(time), at: at(time), ms: 8000, result: 'ok', kinId: 'k1' }))];
    const p = await open({ settings: { ...SETTINGS, since: at('07:00') }, now: at('10:30:30'), state: { ...STATE, log, lastSlot: at('10:30'), sending: { slot: at('10:30'), at: at('10:30:20'), kinId: 'k1' } } });
    assert.equal(await p.text('reply-time'), '11 s so far');
    await p.pass(5);
    assert.equal(await p.text('reply-time'), '16 s so far');
    assert.equal(await p.text('reply-time-note'), 'no reply by 10:30, usually 8 s');
    await p.close();
  },
  async 'test connection: three reads one after another, the middle time; both buttons wait'() {
    const p = await open();
    await p.host(() => { window.host.read = 500; });
    const before = await p.host(() => window.host.heard.filter((m) => m.kin === 'files.read').length);
    const reads = async () => await p.host(() => window.host.heard.filter((m) => m.kin === 'files.read').length) - before;
    await p.$('test-panel').dblclick();
    await p.pass(0.2);
    assert.equal(await reads(), 1);
    await p.pass(0.3);
    assert.equal(await p.$('test-kin').getAttribute('aria-disabled'), 'true');
    await p.steps(1, 0.5);
    assert.equal(await reads(), 3);
    assert.match(await p.text('test-panel-result'), /^10:05: Good\. Of three reads, the middle one took 500 ms/);
    assert.equal(await p.$('test-panel').getAttribute('aria-disabled'), 'false');
    await p.host(() => { window.host.read = 'never'; });
    await p.$('test-panel').click();
    await p.pass(9);
    assert.match(await p.text('test-panel-result'), /Failed\. Kindroid did not answer this panel/);
    await p.close();
  },
  async 'test Kin: asked once at a double tap, its result, and nothing saved'() {
    const summary = JSON.stringify({ result: 'ok', ms: 4000, ready: true });
    const p = await open({ now: at('10:20'), host: { act: 20000, summary } });
    await p.$('test-kin').dblclick();
    await p.steps(12);
    assert.deepEqual((await p.tests()).map(({ kin, name, input }) => [kin, name, input]), [['action', 'test_kin', { kinId: 'k1' }]]);
    assert.equal(await p.text('test-kin-result'), 'Testing Isa.');
    assert.match(await p.text('test-kin-seconds'), /^1\d s so far$/);
    await p.shot('test-running');
    await p.$('stop').click();
    await p.page.waitForTimeout(50); // the clock of the page stands still
    assert.deepEqual(await p.sent('run'), ['stopped'], 'Stop is saved in the tap itself');
    await p.steps(9);
    assert.match(await p.text('test-kin-result'), /Good\. The Kin replied in 4 s\. With the start of the app it took 20 s/);
    assert.equal((await p.writes()).length, 1);
    await p.host(() => { window.host.act = 'ok'; window.host.summary = JSON.stringify({ result: 'ok', ms: 4000, ready: false }); });
    await p.$('test-kin').click();
    await p.pass(1);
    assert.match(await p.text('test-kin-result'), /Works\. .*not in the form that was asked for/);
    await p.close();
  },
  async 'test Kin: refused, detached, damaged, never answered, and answered late'() {
    const p = await open({ now: at('10:18:10'), kins: [], host: { act: 'refuse' } });
    const result = async (seconds = 1) => { await p.$('test-kin').click(); await p.pass(seconds); return p.text('test-kin-result'); };
    assert.match(await result(), /Not done\. The app did not start the test/);
    await p.host(() => { window.host.act = 'ok'; window.host.summary = 'Sending is off.'; });
    assert.equal(await result(), '10:18: Not done. The app did not start the test. Try again later.', 'never the text as it came');
    await p.host(() => { window.host.summary = JSON.stringify({ result: 'no_kin', ms: 300, ready: false }); });
    assert.match(await result(), /Failed\. The Kin was not attached to the app\.$/);
    await p.host(() => { window.host.act = 215000; window.host.summary = JSON.stringify({ result: 'ok', ms: 5000, ready: true }); });
    assert.match(await result(211), /No answer in 3\.5 minutes/);
    assert.equal(await p.$('test-kin').getAttribute('aria-disabled'), 'false');
    await p.pass(12);
    assert.match(await p.text('test-kin-result'), /Good\. The Kin replied in 5 s/, 'late, but nothing newer was asked');
    await p.close();
  },
  async 'test Kin: a late answer does not speak for a newer test, and a reopened panel starts free'() {
    const p = await open({ now: at('10:18:10'), host: { act: 215000, summary: JSON.stringify({ result: 'ok', ms: 5000, ready: true }) } });
    await p.$('test-kin').click();
    await p.pass(211);
    await p.host(() => { window.host.act = 'never'; });
    await p.$('test-kin').click();
    await p.pass(10);
    assert.equal(await p.text('test-kin-result'), 'Testing Isa.');
    await p.host(() => { window.host.act = 'ok'; document.querySelector('iframe').src += '?again'; });
    await p.page.waitForTimeout(300);
    await p.pass(1);
    assert.equal(await p.text('test-kin-result'), '');
    assert.equal(await p.$('test-kin').getAttribute('aria-disabled'), 'false');
    await p.close();
  },
  async 'test Kin is closed around every start, also when stopped, and before a Kin was saved'() {
    const p = await open({ now: at('10:12:50'), settings: { ...SETTINGS, run: 'stopped' } });
    const closed = () => p.$('test-kin').getAttribute('aria-disabled');
    assert.equal(await closed(), 'false');
    await p.pass(12);
    assert.equal(await closed(), 'true');
    assert.match(await p.text('test-kin-closed'), /^Closed until 10:18: /);
    await p.shot('test-closed');
    assert.equal(await p.text('light-title'), 'Sending is off');
    await p.$('test-kin').click({ force: true });
    await p.pass(200);
    assert.equal(await closed(), 'true', 'a start may come two minutes late');
    await p.pass(45);
    assert.equal(await closed(), 'true', 'and the clock of the phone may be a minute fast');
    await p.pass(60);
    assert.equal(await closed(), 'false');
    assert.deepEqual(await p.tests(), []);
    await p.close();
    const first = await open({ settings: null, state: null, kins: [ISA, BEA] });
    assert.equal(await first.text('test-kin-closed'), 'Choose a Kin first.');
    await first.close();
  },
  async 'a connection test counts at once for the light and the ping, for better and for worse'() {
    const p = await open();
    await p.host(() => { window.host.read = 'refuse'; });
    await p.pass(61);
    assert.equal(await p.text('light-title'), 'This panel is offline');
    await p.host(() => { window.host.read = 'ok'; });
    await p.$('test-panel').click();
    await p.pass(1);
    assert.deepEqual([await p.text('light-title'), await p.text('ping-note')], ['Connection good', 'read at 10:06']);
    assert.equal(await p.$('notice').isVisible(), false, 'the files were read again too');
    await p.host(() => { window.host.read = 'refuse'; });
    await p.$('test-panel').click();
    await p.pass(1);
    assert.deepEqual([await p.text('light-title'), await p.text('ping')], ['This panel is offline', 'No answer']);
    await p.close();
  },
  async 'a lost Kin test leaves the connection test free'() {
    const p = await open({ now: at('10:18:10'), host: { act: 'never' } });
    await p.$('test-kin').click();
    await p.pass(20);
    await p.$('test-panel').click();
    await p.pass(1);
    assert.match(await p.text('test-panel-result'), /Good\./);
    assert.equal(await p.text('test-kin-result'), 'Testing Isa.');
    assert.match(await p.text('test-kin-seconds'), /so far/);
    await p.close();
  },
  async 'the result of the Kin test keeps the name of its Kin'() {
    const p = await open({ now: at('10:18:10'), kins: [ISA, BEA], host: { summary: JSON.stringify({ result: 'ok', ms: 4000, ready: true }) } });
    await p.$('test-kin').click();
    await p.pass(1);
    await p.$('kin').selectOption('k2');
    await p.pass(3);
    assert.match(await p.text('test-kin-result'), /^10:18, Isa: Good\./);
    await p.close();
  },
  async 'a choice that was not saved is trouble in the light until a save works'() {
    const p = await open({ host: { save: 'refuse' } });
    await p.$('pause').click();
    await p.pass(3);
    assert.match(await p.text('notice-text'), /Pause was not saved/);
    assert.deepEqual([await p.light(), await p.text('light-title')], ['yellow', 'A choice was not saved']);
    assert.equal(await p.text('light-sentence'), 'Kindroid answers this panel, but did not save a choice.');
    await p.pass(65);
    assert.equal(await p.light(), 'yellow', 'a reading does not mend it');
    await p.host(() => { window.host.save = 'ok'; });
    await p.$('retry').click();
    await p.pass(2);
    assert.deepEqual([await p.light(), await p.text('light-title')], ['none', 'Sending is off']);
    await p.close();
  },
  async 'the light is below the buttons, and what is on the page stays in its place when the light changes'() {
    const p = await open();
    const order = await p.frame.locator('main > section').evaluateAll((all) => all.map((section) => section.getAttribute('aria-label')));
    assert.deepEqual(order, ['Clock', 'Sending', 'Connection', 'Place and action', 'Sleep', 'Outfit', 'Sends', 'Tests']);
    const top = () => p.frame.locator('#test-panel').evaluate((button) => button.getBoundingClientRect().top);
    const before = await top();
    await p.state({ ...STATE, problem: 'connection', failures: 1, retrySlot: at('10:30'), log: [{ slot: at('10:00'), at: at('10:01'), ms: 900, result: 'connection', kinId: 'k1' }, ...LOG.slice(1)] });
    await p.pass(61);
    assert.equal(await p.text('light-title'), 'The last send failed');
    assert.equal(await top(), before);
    await p.close();
  },
  async 'place and action: confirmed, not confirmed, changed, only the action and nothing yet, each in words'() {
    const shown = async (places, name, rest = {}) => {
      const p = await open({ places, outfits: outfitsOf({ k1: OUTFIT }), ...rest });
      const card = await p.place();
      if (name) await p.shot(name);
      await p.close();
      return card;
    };
    const again = 'Last confirmed at 10:01. The app asks again at the next send.';
    const parts = { Place: 'kitchen', Action: 'making coffee, at 10:01' };
    assert.deepEqual(await shown(placesOf({ k1: PLACE }), 'place-normal'), ['Place confirmed', 'Confirmed at 10:01. The same since 08:31.', parts]);
    assert.deepEqual(await shown(placesOf({ k1: { ...PLACE, status: 'unconfirmed', action: null, actionAt: null } }), 'place-not-confirmed'),
      ['Place not confirmed', `The last reply was not clear about the place. ${again}`, { ...parts, Action: 'Not known' }]);
    assert.deepEqual(await shown(placesOf({ k1: { ...PLACE, status: 'changed', actionAt: at('10:02') } }), 'place-changed'),
      ['Place changed', `The new one is not known yet. This is the one from before. ${again}`, { 'Place before': 'kitchen', Action: 'making coffee, at 10:02' }]);
    assert.deepEqual(await shown(placesOf({ k1: { ...PLACE, place: null, since: null, checkedAt: null, status: 'unconfirmed' } }), 'place-only-action'),
      ['Place not known', 'The last reply was not clear about the place. The app asks again at the next send.', { ...parts, Place: 'Not known' }]);
    assert.deepEqual(await shown(null, 'place-nothing-yet', { state: null, outfits: null }), ['No place yet', 'The next send asks Isa where they are and what they are doing.', {}]);
    assert.deepEqual((await shown(null, null, { settings: null, state: null, kins: [] }))[1], 'The next send asks the Kin where they are and what they are doing.');
    for (const damaged of ['{', '{"v":2}', placesOf({ k1: { ...PLACE, status: 'maybe' } })]) {
      assert.deepEqual(await shown(damaged), ['The saved places are damaged', 'None can be shown. The app starts over, and asks again at the next send.', {}]);
    }
  },
  async 'a place that could not be saved is not shown as confirmed, once its run is over'() {
    const old = { ...PLACE, checkedAt: at('09:45'), actionAt: at('09:45') };
    const after = async (places, reply, name) => {
      const p = await open({ now: at('10:01:30'), places, state: replied(reply), outfits: outfitsOf({ k1: OUTFIT }) });
      const before = await p.place();
      await p.steps(240, 60);
      const card = await p.place();
      if (name) await p.shot(name);
      await p.close();
      return [before[0], card[0], card[1]];
    };
    const good = STATE.reply.text;
    assert.deepEqual(await after(placesOf({ k1: old }), good, 'place-not-saved'),
      ['Place confirmed', 'Place not confirmed', 'The 10:01 reply could not be saved. This is from 09:45.']);
    assert.deepEqual(await after(null, good, 'place-never-saved'), ['No place yet', 'No place yet', 'The 10:01 reply could not be saved. The app asks again at the next send.']);
    assert.equal((await after(placesOf({ k1: PLACE }), good))[1], 'Place confirmed');
    assert.equal((await after(placesOf({ k1: old }), 'I am in the kitchen.'))[1], 'Place confirmed', 'a reply that says nothing readable');
    assert.equal((await after(placesOf({ k1: old }), '{"same_place":"unknown","place":"unknown","action":"unknown"}'))[1], 'Place confirmed');
  },
  async 'place and action belong to their Kin, and choosing one reads nothing'() {
    const p = await open({ kins: [ISA, BEA], places: placesOf({ k1: PLACE, k2: { ...PLACE, place: 'park' } }) });
    const reads = await p.reads('place.json');
    await p.$('kin').selectOption('k2');
    assert.equal((await p.place())[2].Place, 'park');
    await p.$('kin').selectOption('k1');
    assert.equal((await p.place())[2].Place, 'kitchen');
    assert.equal(await p.reads('place.json'), reads);
    await p.close();
  },
  async 'place.json is read after a start, and one that is refused or damaged says so only in its own card'() {
    const p = await open({ places: placesOf({ k1: PLACE }), outfits: outfitsOf({ k1: OUTFIT }), host: { refused: 'place.json' } });
    assert.deepEqual(await p.place(), ['Place not known', 'Kindroid did not give it to the panel, which tries again within a minute.', {}]);
    assert.equal((await p.outfit())[0], 'Outfit confirmed');
    assert.deepEqual([await p.light(), await p.$('notice').isVisible()], ['green', false]);
    await p.host(() => { window.host.refused = null; });
    await p.pass(61);
    assert.equal((await p.place())[1], 'Confirmed at 10:01. The same since 08:31.');
    await p.host(() => { window.host.refused = 'place.json'; });
    await p.pass(61);
    assert.match((await p.place())[1], /same since 08:31\. Kindroid did not give the panel the latest\. This is what was known at 10:06\.$/);
    await p.host(() => { window.host.refused = null; });
    await p.pass(61);
    assert.equal((await p.place())[1], 'Confirmed at 10:01. The same since 08:31.');
    await p.pass(300);
    const before = await p.reads('place.json');
    await p.pass(600);
    assert.equal(await p.reads('place.json'), before, 'no start, no reading');
    await p.state({ ...STATE, lastStartAt: at('10:30:30') });
    await p.file('place.json', { v: 2 });
    await p.pass(61);
    assert.deepEqual([(await p.place())[0], (await p.place())[2]], ['The saved places are damaged', {}]);
    assert.equal((await p.outfit())[0], 'Outfit confirmed');
    await p.close();
  },
  async 'place and action in any language and of any length are text, and fit'() {
    const texts = { place: `<img src=x onerror="parent.hacked=1"> ${'x'.repeat(262)}`, action: '料理をしている'.repeat(43).slice(0, 300) };
    for (const width of [320, 390]) {
      const p = await open({ width, places: placesOf({ k1: { ...PLACE, ...texts } }) });
      assert.deepEqual((await p.place())[2], { Place: texts.place, Action: `${texts.action}, at 10:01` });
      assert.equal(await p.frame.locator('#place-parts dd *').count(), 0);
      assert.equal(await p.host(() => window.hacked), undefined);
      const [scroll, client] = await p.frame.locator('html').evaluate((html) => [html.scrollWidth, html.clientWidth]);
      assert.ok(scroll <= client, `${width}: ${scroll} > ${client}`);
      await p.close();
    }
  },
  async 'the last reply is shown only when nothing in it could be read'() {
    const shown = async (text) => {
      const p = await open({ state: replied(text) });
      const isShown = await p.$('reply').isVisible();
      if (isShown) assert.equal(await p.text('reply-text'), text);
      await p.close();
      return isShown;
    };
    for (const text of ['{"same_place":"yes"}', '{"place":"park"}', 'Sure! {"place":"unknown","action":"reading"} *smiles*']) assert.equal(await shown(text), false, text);
    for (const text of ['{"same_place":"unknown","place":"unknown","action":"unknown"}', '{"place":"[...]"}', '{"mood":"good"}']) assert.equal(await shown(text), true, text);
    const p = await open({ state: NOT_JSON, places: placesOf({ k1: { ...PLACE, status: 'unconfirmed', action: null, actionAt: null } }) });
    assert.match(await p.text('reply'), /^Nothing in the last reply could be used\s+I am in the kitchen/);
    assert.match(await p.text('reply-note'), /^Isa, 10:01\. The reply took 9 s\.$/);
    await p.shot('place-unreadable-reply');
    await p.close();
  },
  async 'the outfit: confirmed, not confirmed, changed and nothing yet, each in words'() {
    const parts = { Upper: 'white shirt', Lower: 'jeans', Shoes: 'All Star sneakers', Accessories: 'none' };
    const shown = async (outfits, name, rest = {}) => {
      const p = await open({ outfits, ...rest });
      const card = await p.outfit();
      if (name) await p.shot(name);
      await p.close();
      return card;
    };
    assert.deepEqual(await shown(outfitsOf({ k1: OUTFIT }), 'confirmed'), ['Outfit confirmed', 'Confirmed at 10:01. The same since 08:31.', parts]);
    assert.deepEqual((await shown(outfitsOf({ k1: { ...OUTFIT, since: at('10:01') } })))[1], 'Confirmed at 10:01.', 'described just now');
    assert.deepEqual(await shown(outfitsOf({ k1: { ...OUTFIT, shoes: null, status: 'unconfirmed', checkedAt: '2026-12-21T09:31:00.000Z' } }), 'not-confirmed'), ['Outfit not confirmed',
      'The last question had no clear answer. Last confirmed at 21 Dec, 09:31. The app asks again after the next reply.', { ...parts, Shoes: 'Not known' }]);
    assert.deepEqual(await shown(outfitsOf({ k1: { ...OUTFIT, status: 'changed' } }), 'changed'), ['Outfit changed',
      'The new one is not known yet. This is the one from before. Last confirmed at 10:01. The app asks again after the next reply.',
      { 'Upper before': parts.Upper, 'Lower before': parts.Lower, 'Shoes before': parts.Shoes, 'Accessories before': 'none' }]);
    assert.deepEqual(await shown(null, 'nothing-yet'), ['No outfit yet', 'Right after a reply, the app asks Isa what they are wearing.', {}]);
    assert.deepEqual(await shown(null, null, { settings: null, state: null, kins: [] }), ['No outfit yet', 'Right after a reply, the app asks the Kin what they are wearing.', {}]);
    for (const damaged of ['{', '{"v":2}', outfitsOf({ k1: { ...OUTFIT, status: 'maybe' } })]) {
      assert.deepEqual(await shown(damaged), ['The saved outfits are damaged', 'None can be shown. The app starts over, and asks again after the next reply.', {}]);
    }
  },
  async 'the outfit card tells a question that failed from an answer that says nothing'() {
    const shown = async (lastQuestion, outfits = {}, name = null) => {
      const p = await open({ outfits: { v: 1, outfits, lastQuestion: { k1: lastQuestion } } });
      const [title, sentence] = await p.outfit();
      if (name) await p.shot(name);
      assert.equal(await p.light(), 'green');
      await p.close();
      return `${title}: ${sentence}`;
    };
    const again = 'The app asks again after the next reply.';
    const old = { k1: { ...OUTFIT, checkedAt: at('09:15'), status: 'unconfirmed' } };
    assert.equal(await shown('failed', old, 'outfit-failed'), `Outfit not confirmed: The last outfit question did not get through. Last confirmed at 09:15. ${again}`);
    assert.equal(await shown('unreadable', old), `Outfit not confirmed: The last question had no clear answer. Last confirmed at 09:15. ${again}`);
    assert.equal(await shown('failed', { k1: { ...old.k1, status: 'changed' } }),
      `Outfit changed: The new one is not known yet. This is the one from before. The last outfit question did not get through. Last confirmed at 09:15. ${again}`);
    assert.equal(await shown('failed'), `No outfit yet: The last outfit question did not get through. ${again}`);
    assert.equal(await shown('unreadable', {}, 'outfit-unreadable'), `No outfit yet: Isa answered about the outfit, but not in a form the app can read. ${again}`);
    assert.equal(await shown('read'), `No outfit yet: The last question had no clear answer. ${again}`);
  },
  async 'one piece is one line, and a part the Kin did not say is not known'() {
    const parts = async (outfit) => {
      const p = await open({ outfits: outfitsOf({ k1: { ...OUTFIT, ...outfit } }) });
      const [, , rows] = await p.outfit();
      await p.shot(`outfit-${outfit.lower ?? 'half'}-${outfit.status ?? 'confirmed'}`.replace(' ', '-'));
      await p.close();
      return Object.entries(rows).map((row) => row.join(': '));
    };
    const rest = ['Shoes: All Star sneakers', 'Accessories: none'];
    assert.deepEqual(await parts({ upper: 'red dress', lower: 'one piece' }), ['Clothes: red dress', ...rest]);
    assert.deepEqual(await parts({ upper: 'red dress', lower: 'one piece', status: 'changed' }), ['Clothes before: red dress', ...rest.map((row) => row.replace(':', ' before:'))]);
    assert.deepEqual(await parts({ upper: 'one-piece swimsuit', lower: 'none' }), ['Upper: one-piece swimsuit', 'Lower: none', ...rest]);
    assert.deepEqual(await parts({ lower: null }), ['Upper: white shirt', 'Lower: Not known', ...rest]);
  },
  async 'the foot says what a day of the chosen interval asks'() {
    const p = await open();
    assert.match(await p.text('costs'), /every 30 minutes makes about 96 questions a day, fewer when they sleep\./);
    await p.$('interval').focus();
    await p.page.keyboard.press('Home');
    await p.pass(3);
    assert.match(await p.text('costs'), /every 15 minutes makes about 192 questions a day, fewer/);
    await p.page.keyboard.press('End');
    await p.pass(3);
    assert.match(await p.text('costs'), /every 1 hour makes about 48 questions a day, fewer/);
    await p.close();
    const unknown = await open({ host: { read: 'refuse' } });
    assert.match(await unknown.text('costs'), /^Each send asks your Kin two questions at most: where they are, what they are doing and if they are asleep, then what they are wearing, when they will wake up or what they dreamed\. Kindroid starts/);
    await unknown.close();
  },
  async 'the outfit belongs to its Kin, and choosing one reads nothing'() {
    const p = await open({ kins: [ISA, BEA], outfits: outfitsOf({ k1: OUTFIT }) });
    const reads = await p.reads('outfit.json');
    await p.$('kin').selectOption('k2');
    assert.deepEqual(await p.outfit(), ['No outfit yet', 'Right after a reply, the app asks Bea what they are wearing.', {}]);
    await p.$('kin').selectOption('k1');
    assert.equal((await p.outfit())[2].Upper, OUTFIT.upper);
    assert.equal(await p.reads('outfit.json'), reads);
    await p.close();
  },
  async 'the outfit is read after a start until its run is over, then not again'() {
    const p = await open({ outfits: outfitsOf({ k1: OUTFIT }) });
    await p.pass(300);
    const before = await p.reads('outfit.json');
    assert.ok(before <= 3, `after opening: ${before}`);
    await p.pass(1200); // 10:30
    assert.equal(await p.reads('outfit.json'), before, 'no start, no reading');
    await p.state({ ...STATE, lastStartAt: at('10:30:30') });
    await p.pass(80);
    assert.equal((await p.outfit())[1], 'Confirmed at 10:01. The same since 08:31.');
    await p.file('outfit.json', outfitsOf({ k1: { ...OUTFIT, checkedAt: at('10:32') } })); // a minute and a half after the state
    await p.pass(130);
    assert.equal((await p.outfit())[1], 'Confirmed at 10:32. The same since 08:31.');
    const after = await p.reads('outfit.json') - before;
    assert.ok(after <= 5, `after a start: ${after}`);
    await p.pass(600);
    assert.equal(await p.reads('outfit.json') - before, after);
    await p.close();
  },
  async 'an outfit that cannot be read says nothing about the connection'() {
    const p = await open({ outfits: outfitsOf({ k1: OUTFIT }), host: { refused: 'outfit.json' } });
    assert.deepEqual(await p.outfit(), ['Outfit not known', 'Kindroid did not give it to the panel, which tries again within a minute.', {}]);
    assert.equal(await p.light(), 'green');
    assert.equal(await p.$('notice').isVisible(), false);
    await p.host(() => { window.host.refused = null; });
    await p.pass(61);
    assert.equal((await p.outfit())[0], 'Outfit confirmed');
    await p.host(() => { window.host.refused = 'outfit.json'; });
    await p.pass(61);
    assert.equal((await p.outfit())[1], 'Confirmed at 10:01. The same since 08:31. Kindroid did not give the panel the latest. This is what was known at 10:06.');
    assert.equal(await p.light(), 'green');
    await p.close();
  },
  async 'a reading of the outfit that failed is forgotten after a good one'() {
    const p = await open({ outfits: outfitsOf({ k1: OUTFIT }) });
    await p.host(() => { window.host.refused = 'outfit.json'; });
    await p.pass(61);
    assert.match((await p.outfit())[1], /did not give the panel the latest/);
    await p.host(() => { window.host.refused = null; });
    await p.pass(61);
    assert.equal((await p.outfit())[1], 'Confirmed at 10:01. The same since 08:31.');
    await p.close();
  },
  async 'an outfit file that gets damaged while the panel is open takes the old outfit off the card'() {
    const p = await open({ outfits: outfitsOf({ k1: OUTFIT }) });
    assert.equal((await p.outfit())[0], 'Outfit confirmed');
    await p.file('outfit.json', { v: 2 });
    await p.pass(61);
    const [title, , parts] = await p.outfit();
    assert.deepEqual([title, parts], ['The saved outfits are damaged', {}]);
    await p.close();
  },
  async 'a damaged file that is good again shows its card again'() {
    const p = await open({ places: { v: 2 }, outfits: { v: 2 } });
    assert.deepEqual([(await p.place())[0], (await p.outfit())[0]], ['The saved places are damaged', 'The saved outfits are damaged']);
    await p.file('place.json', placesOf({ k1: PLACE }));
    await p.file('outfit.json', outfitsOf({ k1: OUTFIT }));
    await p.pass(61);
    assert.deepEqual([(await p.place())[0], (await p.outfit())[0]], ['Place confirmed', 'Outfit confirmed']);
    await p.close();
  },
  async 'the outfit in any language and of any length is text, and fits'() {
    const evil = '<img src=x onerror="parent.hacked=1"> ';
    const texts = { upper: `${evil}${'um vestido de algodão azul-marinho '.repeat(9)}`.slice(0, 300), lower: 'Hose '.repeat(60).trim(), shoes: '白いスニーカー'.repeat(43).slice(0, 300), accessories: `نظارة ${'x'.repeat(294)}` };
    for (const width of [320, 390]) {
      const p = await open({ width, outfits: outfitsOf({ k1: { ...OUTFIT, ...texts } }) });
      const [, , parts] = await p.outfit();
      assert.deepEqual(parts, { Upper: texts.upper, Lower: texts.lower, Shoes: texts.shoes, Accessories: texts.accessories });
      assert.equal(await p.frame.locator('#outfit-parts dd *').count(), 0);
      assert.equal(await p.host(() => window.hacked), undefined);
      const [scroll, client] = await p.frame.locator('html').evaluate((html) => [html.scrollWidth, html.clientWidth]);
      assert.ok(scroll <= client, `${width}: ${scroll} > ${client}`);
      await p.shot(`outfit-long-${width}`);
      await p.close();
    }
  },
  async 'the outfit from the real run: described, the same, a dress, a dress with a jacket, no clear answer, changed, and another Kin'() {
    const { createKindroid } = await import('../helpers/fake-kindroid.js');
    const { checkOutfit } = await import('../../run/check-outfit.js');
    const world = createKindroid(NOW, { tz: 'UTC' });
    world.afterSend = checkOutfit;
    world.play({ intervalMin: 15 });
    const files = (name) => JSON.parse(world.files.get(name) ?? 'null');
    const p = await open({ settings: chosenIn(world), state: null, kins: [ISA, BEA] });
    assert.equal((await p.outfit())[0], 'No outfit yet');
    /** One start at `slot`: the panel sees state.json first, and outfit.json a minute later. */
    const send = async (slot, wearing) => {
      world.jumpTo(at(`${slot}:20`));
      world.reply = (question) => (/accessories/.test(question) ? JSON.stringify(wearing) : 'At home.');
      await world.start();
      const now = await p.frame.locator('body').evaluate(() => Date.now());
      await p.pass((Date.parse(at(`${slot}:40`)) - now) / 1000);
      await p.state(files('state.json'));
      await p.pass(60);
      await p.file('outfit.json', files('outfit.json'));
      await p.pass(130);
      return p.outfit();
    };
    const robe = { upper: 'roupão azul', lower: 'none', shoes: 'none', accessories: 'unknown' };
    let [title, sentence, parts] = await send('10:15', robe);
    assert.deepEqual([title, parts], ['Outfit confirmed', { Upper: 'roupão azul', Lower: 'none', Shoes: 'none', Accessories: 'Not known' }]);
    assert.equal(sentence, 'Confirmed at 10:15.');
    [title, sentence] = await send('10:30', { ...robe, same_outfit: 'yes' });
    assert.deepEqual([title, sentence], ['Outfit confirmed', 'Confirmed at 10:30. The same since 10:15.']);
    [title, sentence, parts] = await send('10:45', { same_outfit: 'no', upper: 'red dress', lower: 'one piece', shoes: 'boots', accessories: 'none' });
    assert.deepEqual([title, sentence, parts], ['Outfit confirmed', 'Confirmed at 10:45.', { Clothes: 'red dress', Shoes: 'boots', Accessories: 'none' }]);
    [title, , parts] = await send('11:00', { same_outfit: 'no', upper: 'jacket', lower: 'red dress', shoes: 'boots', accessories: 'none' });
    assert.deepEqual([title, parts], ['Outfit confirmed', { Upper: 'jacket', Lower: 'red dress', Shoes: 'boots', Accessories: 'none' }]);
    [title, , parts] = await send('11:15', 'I just smile at you.');
    assert.deepEqual([title, parts.Upper], ['Outfit not confirmed', 'jacket']);
    [title, , parts] = await send('11:30', { same_outfit: 'no' });
    assert.deepEqual([title, parts['Lower before']], ['Outfit changed', 'red dress']);

    await p.$('kin').selectOption('k2');
    for (const name of Object.keys(filesOf({}))) world.files.set(name, JSON.stringify(await p.held(name)));
    assert.equal((await p.outfit())[0], 'No outfit yet');
    [title, , parts] = await send('11:45', robe);
    assert.deepEqual([title, parts.Upper], ['Outfit confirmed', 'roupão azul']);
    await p.$('kin').selectOption('k1');
    assert.equal((await p.outfit())[0], 'Outfit changed', 'the one of Isa is still there');
    await p.close();
  },
  async 'place and action from the real run: described, the same, changed, a reply that is not JSON, and another Kin'() {
    const { createKindroid } = await import('../helpers/fake-kindroid.js');
    const world = createKindroid(NOW, { tz: 'UTC' });
    world.play({ intervalMin: 15 });
    const files = (name) => JSON.parse(world.files.get(name) ?? 'null');
    const p = await open({ settings: chosenIn(world), state: null, kins: [ISA, BEA] });
    assert.equal((await p.place())[0], 'No place yet');
    const send = async (slot, reply) => {
      world.jumpTo(at(`${slot}:20`));
      world.reply = () => (typeof reply === 'string' ? reply : JSON.stringify(reply));
      await world.start();
      const now = await p.frame.locator('body').evaluate(() => Date.now());
      await p.pass((Date.parse(at(`${slot}:40`)) - now) / 1000);
      await p.state(files('state.json'));
      await p.file('place.json', files('place.json'));
      await p.pass(130);
      return [...await p.place(), await p.$('reply').isVisible()];
    };
    assert.deepEqual(await send('10:15', { place: 'cozinha', action: 'cooking' }), ['Place confirmed', 'Confirmed at 10:15.', { Place: 'cozinha', Action: 'cooking, at 10:15' }, false]);
    assert.deepEqual(await send('10:30', { same_place: 'yes', place: 'kitchen', action: 'eating' }),
      ['Place confirmed', 'Confirmed at 10:30. The same since 10:15.', { Place: 'cozinha', Action: 'eating, at 10:30' }, false]);
    let [title, , parts, isReplyShown] = await send('10:45', 'I just smile at you.');
    assert.deepEqual([title, parts, isReplyShown], ['Place not confirmed', { Place: 'cozinha', Action: 'Not known' }, true]);
    [title, , parts, isReplyShown] = await send('11:00', { same_place: 'no', place: 'unknown', action: 'walking' });
    assert.deepEqual([title, parts, isReplyShown], ['Place changed', { 'Place before': 'cozinha', Action: 'walking, at 11:00' }, false]);
    [title, , parts] = await send('11:15', { same_place: 'no', place: 'park', action: 'walking' });
    assert.deepEqual([title, parts.Place], ['Place confirmed', 'park']);

    await p.$('kin').selectOption('k2');
    for (const name of Object.keys(filesOf({}))) world.files.set(name, JSON.stringify(await p.held(name)));
    assert.equal((await p.place())[0], 'No place yet');
    [title, , parts] = await send('11:30', { place: 'unknown', action: 'reading' });
    assert.deepEqual([title, parts], ['Place not known', { Place: 'Not known', Action: 'reading, at 11:30' }]);
    await p.$('kin').selectOption('k1');
    assert.equal((await p.place())[2].Place, 'park', 'the one of Isa is still there');
    await p.close();
  },
  async 'story 49: opened at 03:00 the panel says asleep, until when, and the light stays'() {
    for (const [shot, width, size] of [['asleep-390', 390], ['asleep-320', 320], ['asleep-text200', 390, '200%']]) {
      const p = await open({ ...NIGHT, width });
      if (size) await p.frame.locator('html').evaluate((html, value) => { html.style.fontSize = value; }, size);
      assert.deepEqual([await p.text('title'), await p.text('sentence')], ['Asleep', 'Isa is asleep. The app asks again at 07:30. To ask sooner, press Play.']);
      assert.deepEqual([await p.text('next'), await p.text('countdown')], ['07:30', 'in 4 h 29 min']);
      assert.deepEqual([await p.light(), await p.text('light-title')], ['green', 'Connection good']);
      assert.deepEqual(await p.sleep(), ['Asleep', 'Since about 23:15. Wakes up at 07:30.']);
      assert.deepEqual([await p.$('notice').isVisible(), await p.$('reply').isVisible()], [false, false]);
      assert.equal(await p.frame.locator('html').evaluate((html) => html.scrollWidth), width, 'nothing goes over the edge');
      await p.shot(shot);
      await p.close();
    }
  },
  async 'opened from a group during the rest: the notice does not say that the sends go on'() {
    const group = { kins: { ok: true, kins: [BEA], current: { group: { id: 'g1', name: 'Friends' } } } };
    const p = await open({ ...NIGHT, host: group });
    assert.match(await p.$('notice').innerText(), /^This panel was opened from a group chat .* The chosen Kin is not one of them\.$/);
    assert.deepEqual([await p.text('title'), await p.text('next')], ['Asleep', '07:30']);
    await p.$('play').click();
    await p.pass(2);
    assert.match(await p.$('notice').innerText(), / not one of them\. The sends go on as usual\.$/, 'the rest is over');
    await p.close();
  },
  async 'the night goes on: the words and the light stay, and at the hour the send starts'() {
    const p = await open(NIGHT);
    for (let hour = 0; hour < 4; hour += 1) {
      await p.steps(3600, 600);
      assert.deepEqual([await p.text('title'), await p.light()], ['Asleep', 'green']);
    }
    await p.steps(1860, 60);
    assert.equal(await p.text('title'), 'Starting');
    await p.close();
  },
  async 'story 50: one tap on Play during the rest is one save, and shows the next quarter hour'() {
    const p = await open({ ...NIGHT, now: at('03:05') });
    assert.deepEqual([await pressed(p), await p.$('play').getAttribute('aria-disabled')], ['', 'false']);
    await p.$('play').dblclick();
    assert.equal(await pressed(p), 'play');
    await p.pass(3);
    assert.deepEqual(await p.writes(), [['run.json', { v: 1, run: 'running', since: at('03:05:01'), changedAt: null }]], 'the second tap does no harm');
    assert.deepEqual([await p.text('title'), await p.text('sentence'), await p.text('next')], ['Running', 'Asks Isa at 03:15, then every 1 hour.', '03:15']);
    assert.equal((await p.sleep())[0], 'Asleep', 'the sleep itself goes on');
    await p.state(sentAt('03:15', 'yes', at('07:30')));
    await p.file('sleep.json', sleepsOf({ k1: { ...ASLEEP, checkedAt: at('03:15') } }));
    await p.steps(840, 60);
    assert.deepEqual([await p.text('title'), await p.text('next'), await pressed(p)], ['Asleep', '07:30', ''], 'story 24: it rests again');
    await p.close();
  },
  async 'a Play during the rest that was not saved says so, and Try again begins a new count too'() {
    const p = await open({ ...NIGHT, host: { save: 'refuse' } });
    await p.$('play').click();
    await p.pass(3);
    assert.match(await p.text('notice-text'), /^Play was not saved: Kindroid refused it/);
    assert.deepEqual([await p.text('title'), await pressed(p)], ['Asleep', '']);
    await p.pass(61);
    assert.equal(await p.$('notice').isVisible(), true, 'a reading does not mend it');
    await p.host(() => { window.host.save = 'ok'; });
    await p.$('retry').click();
    assert.ok((await p.saved()).since > at('03:00'));
    assert.equal(await p.text('title'), 'Running');
    await p.close();
  },
  async 'stories 25 to 28: Pause and the slider keep the rest while the Kin is asleep, Stop ends it'() {
    const p = await open({ ...NIGHT, now: at('03:05') });
    await p.$('pause').click();
    await p.pass(2);
    assert.equal(await p.text('sentence'), 'Nothing is sent. The rhythm is kept: Play sends at 07:30.');
    await p.$('play').click();
    await p.pass(2);
    assert.deepEqual([await p.text('title'), await p.text('next'), await pressed(p)], ['Asleep', '07:30', '']);
    assert.equal((await p.saved()).since, NIGHT.settings.since);
    await slideHome(p);
    await p.pass(2);
    assert.deepEqual([await p.text('title'), await p.text('next'), (await p.saved()).intervalMin], ['Asleep', '07:30', 15]);
    await p.$('stop').click();
    await p.pass(2);
    assert.match(await p.text('sentence'), /Play starts a new count/);
    await p.$('play').click();
    await p.pass(2);
    assert.deepEqual([await p.text('title'), await p.text('next')], ['Running', '03:15']);
    await p.close();
  },
  async 'stories 29, 30 and 53: the card of the sleep is of the chosen Kin'() {
    const p = await open({ ...NIGHT, now: at('03:05'), kins: [ISA, BEA] });
    const reads = await p.reads('sleep.json');
    await p.$('kin').selectOption('k2');
    await p.pass(2);
    assert.deepEqual(await p.sleep(), ['Sleep not known', 'The next send asks Bea if they are asleep.']);
    assert.deepEqual([await p.text('title'), await p.text('next')], ['Running', '03:15']);
    await p.$('kin').selectOption('k1');
    assert.equal((await p.sleep())[0], 'Asleep');
    assert.equal(await p.reads('sleep.json'), reads, 'choosing one reads nothing');
    await p.close();
  },
  async 'the sleep in words: awake, asleep without an hour, not confirmed, nothing yet, too old and damaged'() {
    const shown = async (sleep, { shot = null, ...rest } = {}) => {
      const places = placesOf({ k1: { ...BEDROOM, checkedAt: at('07:30:09'), action: 'stretching', actionAt: at('07:30:09') } });
      const p = await open({ ...NIGHT, now: at('08:00'), state: sentAt('07:30', 'no'), places, sleeps: sleep && sleepsOf({ k1: sleep }), ...rest });
      const card = await p.sleep();
      if (shot) await p.shot(shot);
      await p.close();
      return card;
    };
    const nothing = ['Sleep not known', 'The next send asks Isa if they are asleep.'];
    const yet = 'Isa has not told a dream yet.';
    const unclear = 'The last reply did not say whether Isa is asleep. The app asks again at the next send.';
    assert.deepEqual(await shown(AWAKE, { shot: 'awake' }), ['Awake', `Slept from about 23:15 to about 07:30. ${yet}`], 'story 51');
    assert.deepEqual(await shown({ ...AWAKE, since: at('02:15') }), ['Awake', `Slept from about 02:15 to about 07:30. ${yet}`]);
    assert.deepEqual(await shown({ ...AWAKE, checkedAt: at('22:15') }, { now: at('23:14:50') }), ['Awake', 'Slept from about 23:15 to about 07:30.'], 'less than 24 hours after it');
    assert.deepEqual(await shown({ ...AWAKE, checkedAt: at('23:15') }, { now: at('23:15:30') }), ['Awake', 'Slept from about 21 Dec, 23:15 to about 07:30.']);
    assert.deepEqual(await shown(NO_SLEEP, { shot: 'awake-no-sleep' }), ['Awake', 'No sleep is known yet.']);
    assert.deepEqual(await shown({ ...ASLEEP, wakeAt: null, checkedAt: at('07:30') }, { state: sentAt('07:30', 'yes') }),
      ['Asleep', 'Since about 23:15. The time to wake up is not known.']);
    assert.deepEqual(await shown({ ...ASLEEP, status: 'unconfirmed', wakeAt: at('09:00') }, { shot: 'sleep-not-confirmed', state: sentAt('07:30', null) }),
      ['Asleep', `Since about 23:15. Wakes up at 09:00. ${unclear}`], 'story 52');
    assert.deepEqual(await shown({ ...AWAKE, status: 'unconfirmed' }, { state: sentAt('07:45', 'unknown') }), ['Awake', `Slept from about 23:15 to about 07:30. ${yet} ${unclear}`]);
    assert.deepEqual(await shown(null, { shot: 'sleep-nothing-yet', settings: null, state: null, places: null, outfits: null }), nothing);
    assert.equal((await shown(null, { settings: null, state: null, kins: [] }))[1], 'The next send asks the Kin if they are asleep.');
    assert.deepEqual(await shown(ASLEEP, { now: '2026-12-24T03:20:00Z', settings: { ...SETTINGS, run: 'stopped' }, state: sentAt('00:15', 'yes') }), nothing, 'story 31: a sleep of two days ago');
    for (const damaged of ['{', '{"v":2}', sleepsOf({ k1: { ...ASLEEP, since: null } })]) {
      assert.deepEqual(await shown(null, { sleeps: damaged, shot: 'sleep-damaged' }),
        ['The saved sleeps are damaged', 'None can be shown. The app starts over, and asks again at the next send.']);
    }
  },
  async 'story 59: an hour of waking up that is over is no promise, by the time of Kindroid'() {
    const p = await open({ ...NIGHT, now: at('10:00'), settings: { ...NIGHT.settings, run: 'paused' } });
    assert.deepEqual(await p.sleep(), ['Asleep', 'Since about 23:15. Was to wake up at 07:30.']);
    await p.shot('story-59');
    await p.close();
    const last = await open({ ...NIGHT, now: at('07:29:30') });
    assert.equal((await last.sleep())[1], 'Since about 23:15. Wakes up at 07:30.');
    await last.pass(30);
    assert.equal((await last.sleep())[1], 'Since about 23:15. Was to wake up at 07:30.', 'from the hour itself on');
    await last.close();
    const slow = await open({ ...NIGHT, now: at('07:15'), state: { ...NIGHT.state, lastStartAt: at('07:30:20') } });
    assert.equal((await slow.sleep())[1], 'Since about 23:15. Was to wake up at 07:30.', 'a phone that is behind');
    await slow.close();
  },
  async 'story 60: in a sleep in which the outfit was asked, its card promises the next question when the Kin is awake'() {
    const awake = 'The app asks again when Isa is awake.';
    const usual = 'The app asks again after the next reply.';
    const shown = async (outfits, { shot = null, ...rest } = {}) => {
      const p = await open({ ...NIGHT, outfits, ...rest });
      const [, sentence] = await p.outfit();
      if (shot) await p.shot(shot);
      await p.close();
      return sentence;
    };
    const old = { ...OUTFIT, status: 'unconfirmed', since: EVE, checkedAt: EVE };
    const failed = { v: 1, outfits: { k1: old }, lastQuestion: { k1: 'failed' } };
    const from = 'The last outfit question did not get through. Last confirmed at 21 Dec, 23:15.';
    assert.equal(await shown(failed, { shot: 'story-60' }), `${from} ${awake}`);
    assert.equal(await shown(outfitsOf({ k1: old })), `The last question had no clear answer. Last confirmed at 21 Dec, 23:15. ${awake}`);
    assert.ok((await shown(outfitsOf({ k1: { ...old, status: 'changed' } }))).endsWith(awake));
    assert.ok((await shown({ v: 1, outfits: {}, lastQuestion: { k1: 'unreadable' } })).endsWith(awake));
    assert.equal(await shown('{'), 'None can be shown. The app starts over, and asks again when Isa is awake.');
    assert.ok((await shown(failed, { kins: null })).endsWith('The app asks again when the Kin is awake.'));
    assert.equal(await shown(outfitsOf({ k1: PYJAMAS })), 'Confirmed at 00:15.');
    const others = { 'not asked yet': { ...ASLEEP, isOutfitAsked: false }, awake: { ...AWAKE, checkedAt: at('02:15') } };
    for (const [name, sleep] of Object.entries(others)) assert.equal(await shown(failed, { sleeps: sleepsOf({ k1: sleep }) }), `${from} ${usual}`, name);
    assert.ok((await shown(failed, { sleeps: null })).endsWith(usual), 'nothing is known of the sleep');
    assert.ok((await shown(failed, { now: '2026-12-22T19:30:00Z' })).endsWith(usual), 'a sleep that counts no more');
  },
  async 'story 61: the rest before midnight says the hour without its day'() {
    const sent = '2026-12-21T23:30:00.000Z';
    const p = await open({
      ...NIGHT, now: '2026-12-21T23:40:00Z', settings: { ...NIGHT.settings, intervalMin: 15 },
      state: { ...NIGHT.state, lastStartAt: sent, lastSlot: sent, reply: null, log: [{ ...LOG[0], slot: sent, at: sent }] },
      sleeps: sleepsOf({ k1: { ...ASLEEP, checkedAt: sent } }), places: placesOf({ k1: { ...BEDROOM, checkedAt: EVE, actionAt: EVE } }),
      outfits: outfitsOf({ k1: { ...PYJAMAS, since: EVE, checkedAt: EVE } }),
    });
    assert.equal(await p.text('sentence'), 'Isa is asleep. The app asks again at 07:30. To ask sooner, press Play.');
    assert.deepEqual([await p.text('next'), await p.sleep()], ['22 Dec, 07:30', ['Asleep', 'Since about 23:15. Wakes up at 07:30.']]);
    await p.shot('story-61');
    await p.close();
  },
  async 'story 62: after an interval that was not saved, a key at the end of the slider chooses what it shows, once'() {
    const kept = async ({ at: intervalMin, away, keys }) => {
      for (const key of keys) {
        const p = await open({ settings: { ...SETTINGS, intervalMin }, host: { save: 11000 } });
        await slideTo(p, away);
        await p.pass(9);
        assert.match(await p.text('notice-text'), /^Every (30|45) minutes was not saved/);
        assert.equal(await p.$('interval').inputValue(), String(intervalMin));
        await p.host(() => { window.host.save = 'ok'; });
        for (const other of ['Tab', 'Shift+Tab', 'a', 'Enter', 'Escape']) await p.page.keyboard.press(other);
        assert.equal((await p.sent('intervalMin')).length, 1, 'no slider key');
        await p.$('interval').focus();
        await p.page.keyboard.press(key);
        await p.pass(0);
        assert.deepEqual([(await p.sent('intervalMin')).slice(1), await p.$('notice').isVisible()], [[intervalMin], false], key);
        await p.page.keyboard.press(key);
        await p.steps(20);
        assert.equal((await p.saved()).intervalMin, intervalMin, `${key}: the older one that lands late does not stay`);
        await p.close();
      }
    };
    await kept({ at: 15, away: 'ArrowRight', keys: ['ArrowLeft', 'ArrowDown', 'PageDown', 'Home'] });
    await kept({ at: 60, away: 'ArrowLeft', keys: ['ArrowRight', 'ArrowUp', 'PageUp', 'End'] });
  },
  async 'a key that moves the slider saves once, also after an interval that was not saved, and at its end nothing without one'() {
    const p = await open({ settings: { ...SETTINGS, intervalMin: 45 }, host: { save: 'never' } });
    await slideTo(p, 'ArrowRight');
    await p.pass(9);
    assert.match(await p.text('notice-text'), /^Every 1 hour was not saved/);
    const before = (await p.sent('intervalMin')).length;
    await p.host(() => { window.host.save = 'ok'; });
    await slideTo(p, 'End');
    await p.pass(2);
    assert.deepEqual((await p.sent('intervalMin')).slice(before), [60]);
    for (const key of ['End', 'ArrowRight', 'ArrowUp']) await p.page.keyboard.press(key);
    await p.pass(3);
    assert.equal((await p.sent('intervalMin')).length, before + 1);
    await p.close();
  },
  async 'a key that is still down when its interval was not saved chooses nothing when it goes up'() {
    const p = await open({ settings: { ...SETTINGS, intervalMin: 45 }, host: { save: 'never' } });
    await slideTo(p, 'ArrowRight');
    for (const where of ['at the end, before the save failed', 'moved the slider, after an earlier one failed']) {
      await p.page.keyboard.down('ArrowRight');
      await p.pass(9);
      const before = await p.sent('intervalMin');
      await p.page.keyboard.up('ArrowRight');
      await p.pass(0);
      assert.deepEqual([await p.sent('intervalMin'), await p.$('interval').inputValue()], [before, '45'], where);
      assert.match(await p.text('notice-text'), /^Every 1 hour was not saved/, where);
    }
    await p.close();
  },
  async 'a sleep that could not be saved is not shown as true now, once its run is over'() {
    const after = async (sleep, asleep, shot) => {
      const p = await open({ ...NIGHT, now: at('07:30:30'), state: sentAt('07:30', asleep), sleeps: sleep && sleepsOf({ k1: sleep }) });
      const [before] = await p.sleep();
      await p.steps(240, 60);
      const card = await p.sleep();
      if (shot) await p.shot(shot);
      await p.close();
      return [before, ...card];
    };
    assert.deepEqual(await after(ASLEEP, 'no', 'sleep-not-saved'),
      ['Asleep', 'Sleep not confirmed', 'The 07:30 reply could not be saved. This is from 00:15: asleep. Since about 23:15. Was to wake up at 07:30.']);
    assert.deepEqual(await after(null, 'no', 'sleep-never-saved'), ['Sleep not known', 'Sleep not known', 'The 07:30 reply could not be saved. The app asks again at the next send.']);
    assert.equal((await after(AWAKE, 'no'))[1], 'Awake', 'checkedAt is the quarter hour, before the moment of the reply');
  },
  async 'sleep.json that is refused says so only in its own card, and is read after the next start until its run is over'() {
    const p = await open({ ...NIGHT, host: { refused: 'sleep.json' } });
    assert.deepEqual(await p.sleep(), ['Sleep not known', 'Kindroid did not give it to the panel, which tries again within a minute.']);
    assert.deepEqual([await p.text('title'), await p.light(), await p.$('notice').isVisible()], ['Asleep', 'green', false]);
    await p.host(() => { window.host.refused = null; });
    await p.steps(240, 60);
    assert.equal((await p.sleep())[0], 'Asleep');
    const reads = await p.reads('sleep.json');
    await p.steps(300, 60);
    assert.equal(await p.reads('sleep.json'), reads, 'no start, no reading');
    await p.close();
  },
  async 'a long name in the sentences of the sleep is text, and fits'() {
    const name = `<img src=x onerror="parent.hacked=1"> ${'Maximiliana'.repeat(9)}`;
    for (const width of [320, 390]) {
      const p = await open({ ...NIGHT, width, kins: [{ ...ISA, name }], sleeps: sleepsOf({ k1: { ...ASLEEP, status: 'unconfirmed' } }) });
      assert.ok((await p.text('sentence')).startsWith(`${name} is asleep.`));
      assert.ok((await p.sleep())[1].includes(`whether ${name} is asleep`));
      assert.equal(await p.host(() => window.hacked), undefined);
      assert.equal(await p.frame.locator('html').evaluate((html) => html.scrollWidth), width);
      await p.shot(`sleep-long-name-${width}`);
      await p.close();
    }
  },
  async 'a screen reader finds the card of the sleep, and hears the rest and its end by the status'() {
    const p = await open(NIGHT);
    const card = p.frame.getByRole('region', { name: 'Sleep' });
    assert.equal(await card.getByRole('heading', { name: 'Asleep' }).count(), 1);
    assert.match(await p.frame.getByRole('status').first().innerText(), /^Asleep\s+Isa is asleep\./);
    await p.$('play').focus();
    await p.page.keyboard.press('Enter');
    await p.pass(2);
    assert.match(await p.frame.getByRole('status').first().innerText(), /^Running\s+Asks Isa at 03:15/);
    await p.close();
  },
  async 'stories 38 to 44: the dream has its own line below the sentences, the others stand among them, and nothing while the Kin sleeps'() {
    const slept = 'Slept from about 23:15 to about 07:30.';
    const shown = async (sleep, { shot = null, ...rest } = {}) => {
      const places = placesOf({ k1: { ...BEDROOM, checkedAt: at('07:30:09'), action: 'stretching', actionAt: at('07:30:09') } });
      const p = await open({ ...NIGHT, now: at('08:00'), state: sentAt('07:30', 'no'), places, sleeps: sleepsOf({ k1: sleep }), ...rest });
      const [title, sentence] = await p.sleep();
      const { Dream: dream } = await p.dream();
      if (shot) await p.shot(shot);
      await p.close();
      return `${title}: ${sentence}${dream === undefined ? '' : ` / ${dream}`}`;
    };
    const beach = dreamt('yes', BEACH);
    assert.equal(await shown(beach, { shot: 'dream' }), `Awake: ${slept} / ${BEACH}.`);
    assert.equal(await shown(dreamt('no'), { shot: 'dream-none' }), `Awake: ${slept} No dream remembered.`);
    assert.equal(await shown(dreamt('unknown'), { shot: 'dream-not-known' }), `Awake: ${slept} The dream is not known.`);
    assert.equal(await shown(AWAKE, { shot: 'dream-not-yet' }), `Awake: ${slept} Isa has not told a dream yet.`);
    assert.equal(await shown(AWAKE, { kins: null }), `Awake: ${slept} The Kin has not told a dream yet.`);
    const nap = { ...AWAKE, since: at('14:15'), until: at('15:15'), checkedAt: at('15:15'), wakeAt: null };
    assert.equal(await shown(nap, { now: at('15:20'), state: sentAt('15:15', 'no') }), 'Awake: Slept from about 14:15 to about 15:15.', 'story 43');
    const again = { ...beach, isAsleep: true, until: null, checkedAt: at('08:15'), wakeAt: null };
    assert.equal(await shown(again, { now: at('08:20'), state: sentAt('08:15', 'yes') }), 'Asleep: Since about 23:15. The time to wake up is not known.', 'the same sleep goes on');
    const places = placesOf({ k1: { ...BEDROOM, checkedAt: at('08:30:09'), actionAt: at('08:30:09') } });
    assert.equal(await shown({ ...beach, status: 'unconfirmed' }, { shot: 'dream-not-confirmed', now: at('08:35'), state: sentAt('08:30', 'unknown'), places }),
      `Awake: ${slept} The last reply did not say whether Isa is asleep. The app asks again at the next send. / ${BEACH}.`);
    assert.equal(await shown(beach, { shot: 'dream-not-saved', now: at('08:35'), state: sentAt('08:30', 'yes') }),
      `Sleep not confirmed: The 08:30 reply could not be saved. This is from 07:30: awake. ${slept} / ${BEACH}.`);
    assert.equal(await shown(beach, { host: { refused: 'sleep.json' } }), 'Sleep not known: Kindroid did not give it to the panel, which tries again within a minute.');
  },
  async 'a dream that comes after the reply shows without closing the panel, and nothing else is written again'() {
    const p = await open({ ...NIGHT, now: at('07:30:10') });
    await p.state(sentAt('07:30', 'no'));
    await p.file('sleep.json', sleepsOf({ k1: AWAKE }));
    await p.steps(60);
    assert.match((await p.sleep())[1], / Isa has not told a dream yet\.$/);
    const sentence = p.$('sleep-sentence');
    assert.equal(await sentence.evaluate((node) => node.closest('[role="status"], [role="alert"], [aria-live]')), null, 'it is found, not called out');
    await sentence.evaluate((node) => {
      window.written = 0;
      new window.MutationObserver((all) => { window.written += all.length; }).observe(node.closest('section'), { subtree: true, childList: true, characterData: true, attributes: true });
    });
    await p.file('sleep.json', sleepsOf({ k1: dreamt('yes', BEACH) }));
    await p.steps(60);
    assert.deepEqual([(await p.sleep())[1], await p.dream()], ['Slept from about 23:15 to about 07:30.', { Dream: `${BEACH}.` }]);
    const written = await sentence.evaluate(() => window.written);
    await p.steps(60);
    assert.equal(await sentence.evaluate(() => window.written), written, 'only when the dream came');
    await p.state(sentAt('08:30', 'yes'));
    await p.file('sleep.json', sleepsOf({ k1: { ...dreamt('yes', BEACH), isAsleep: true, until: null, wakeAt: null, checkedAt: at('08:30') } }));
    await p.steps(60);
    assert.deepEqual([(await p.sleep())[0], await p.dream()], ['Asleep', {}], 'and it goes when the Kin sleeps again');
    await p.close();
  },
  async 'story 42: that no dream was told yet goes 3 hours after the sleep, without a reading'() {
    const p = await open({ ...NIGHT, now: at('10:27'), settings: { ...NIGHT.settings, run: 'paused' }, state: sentAt('07:30', 'no'), sleeps: sleepsOf({ k1: AWAKE }) });
    await p.steps(178);
    assert.match((await p.sleep())[1], / Isa has not told a dream yet\.$/);
    const reads = await p.reads('sleep.json');
    await p.steps(3);
    assert.deepEqual([(await p.sleep())[1], await p.reads('sleep.json')], ['Slept from about 23:15 to about 07:30.', reads]);
    await p.close();
  },
  async 'story 45: a dream in any language and of any length is text, and fits also with large letters'() {
    const dreams = {
      html: '<b>I flew</b> <img src=x onerror="parent.hacked=1"> & "fell", said \'Bea\' </p><script>parent.hacked=1</script>',
      emoji: `${'\u{1F30A}'.repeat(60)} ${'\u{1F469}\u200D\u{1F467}'.repeat(40)}`,
      rtl: 'كنت أمشي على الشاطئ في الليل وكان البحر من زجاج',
      word: 'x'.repeat(300),
      lines: 'I ran.\n\n\tThen I fell\r\ninto the sea',
      long: 'I was walking on a beach at night. '.repeat(9).slice(0, 300),
    };
    for (const [name, dream] of Object.entries(dreams)) {
      const p = await open({ ...NIGHT, width: 320, now: at('08:35'), state: sentAt('08:30', 'unknown'), sleeps: sleepsOf({ k1: { ...dreamt('yes', dream), status: 'unconfirmed' } }) });
      const line = dream.replace(/\s+/g, ' ').trim();
      assert.deepEqual(await p.dream(), { Dream: `${line}${line.endsWith('.') ? '' : '.'}` }, name);
      assert.equal(await p.frame.locator('#dream *').count(), 0, name);
      assert.equal(await p.$('dream').evaluate((node) => window.getComputedStyle(node).direction), name === 'rtl' ? 'rtl' : 'ltr', name);
      assert.equal(await p.host(() => window.hacked), undefined, name);
      for (const size of ['', '200%']) {
        await p.frame.locator('html').evaluate((html, value) => { html.style.fontSize = value; }, size);
        const [scroll, inner, box] = await p.frame.locator('html').evaluate((html) => {
          const node = document.getElementById('dream');
          return [html.scrollWidth, node.scrollWidth, node.clientWidth];
        });
        assert.deepEqual([scroll, inner <= box], [320, true], `${name} ${size}`);
        await p.shot(`dream-${name}-320${size && '-large'}`);
      }
      await p.close();
    }
  },
  async 'stories 52 and 53: after a nap the dream of the night stays, with the end of its own sleep, for 12 hours after that'() {
    const earlierDream = { text: BEACH, until: at('07:30') };
    const nap = { ...AWAKE, since: at('14:30'), until: at('15:30'), checkedAt: at('15:30'), wakeAt: null, earlierDream };
    const slept = 'Slept from about 14:30 to about 15:30.';
    const places = placesOf({ k1: { ...BEDROOM, checkedAt: at('15:30:09'), actionAt: at('15:30:09') } });
    const shown = { ...NIGHT, places, state: sentAt('15:30', 'no'), sleeps: sleepsOf({ k1: nap }) };
    const p = await open({ ...shown, now: at('15:50') });
    assert.deepEqual([(await p.sleep())[1], await p.dream()], [slept, { Dream: `${BEACH}., From the sleep that ended at about 07:30.` }]);
    await p.shot('story-52');
    await p.close();
    const last = await open({ ...shown, now: at('19:29:30'), settings: { ...NIGHT.settings, run: 'paused' } });
    assert.deepEqual(Object.keys(await last.dream()), ['Dream']);
    await last.steps(31);
    assert.deepEqual([(await last.sleep())[1], await last.dream()], [slept, {}], 'story 53');
    await last.close();
    const own = await open({ ...shown, now: at('15:50'), sleeps: sleepsOf({ k1: dreamt('yes', BEACH) }) });
    assert.deepEqual(await own.dream(), { Dream: `${BEACH}.` }, 'the dream of the last sleep itself has no such line');
    await own.close();
  },
  async 'story 54: no card says that the app asks again while nothing is sent, from the tap on'() {
    const unclear = { status: 'unconfirmed', checkedAt: at('09:31') };
    const cards = {
      places: placesOf({ k1: { ...PLACE, ...unclear } }),
      sleeps: sleepsOf({ k1: { ...NO_SLEEP, ...unclear } }),
      outfits: outfitsOf({ k1: { ...OUTFIT, ...unclear } }),
    };
    const sentences = async (p) => [await p.place(), await p.sleep(), await p.outfit()].map(([, sentence]) => sentence);
    const without = [
      'The last reply was not clear about the place. Last confirmed at 09:31.',
      'No sleep is known yet. The last reply did not say whether Isa is asleep.',
      'The last question had no clear answer. Last confirmed at 09:31.',
    ];
    const again = ['The app asks again at the next send.', 'The app asks again at the next send.', 'The app asks again after the next reply.'];
    const promised = without.map((sentence, i) => `${sentence} ${again[i]}`);
    for (const button of ['pause', 'stop']) {
      const p = await open({ ...cards, host: { save: 3000 } });
      assert.deepEqual(await sentences(p), promised);
      await p.$(button).click();
      assert.deepEqual([await p.text('title'), await sentences(p)], ['Saving', without], `${button}: from the tap on`);
      await p.pass(4);
      assert.deepEqual(await sentences(p), without, button);
      if (button === 'pause') await p.shot('story-54');
      await p.$('play').click();
      assert.deepEqual(await sentences(p), promised, `Play after ${button}`);
      await p.close();
    }
    const refused = await open({ ...cards, host: { save: 'refuse' } });
    await refused.$('stop').click();
    assert.deepEqual(await sentences(refused), without);
    await refused.pass(3);
    assert.match(await refused.text('notice-text'), /^Stop was not saved/);
    assert.deepEqual(await sentences(refused), promised, 'and back when it was not saved');
    await refused.host(() => { window.host.read = 'refuse'; });
    await refused.steps(120, 60);
    assert.ok((await sentences(refused))[0].includes('The app asks again'), 'a reading that failed: the last known choice holds');
    await refused.close();
    for (const [name, options] of Object.entries({ 'damaged choices': { settings: '{' }, 'choices that cannot be read': { host: { refused: 'run.json' } } })) {
      const p = await open({ ...cards, ...options });
      assert.deepEqual(await sentences(p), without, name);
      await p.close();
    }
  },
  async 'story 54: the same with damaged files, a reply that was not saved and the sleep in which the outfit was asked'() {
    const paused = { ...SETTINGS, run: 'paused' };
    const damaged = await open({ settings: paused, places: '{', sleeps: '{', outfits: '{' });
    for (const card of ['place', 'sleep', 'outfit']) assert.equal((await damaged.card(card))[1], 'None can be shown. The app starts over.', card);
    await damaged.shot('story-54-damaged');
    await damaged.$('play').click();
    assert.equal((await damaged.outfit())[1], 'None can be shown. The app starts over, and asks again after the next reply.');
    await damaged.close();
    const unsaved = await open({ ...NIGHT, now: at('07:35'), settings: paused, state: sentAt('07:30', 'no'), places: null, sleeps: null });
    for (const card of ['place', 'sleep']) assert.equal((await unsaved.card(card))[1], 'The 07:30 reply could not be saved.', card);
    await unsaved.close();
    const failed = { v: 1, outfits: {}, lastQuestion: { k1: 'failed' } };
    const night = await open({ ...NIGHT, settings: { ...NIGHT.settings, run: 'paused' }, outfits: failed });
    assert.equal((await night.outfit())[1], 'The last outfit question did not get through.');
    await night.close();
    const nothing = await open({ settings: paused, state: null });
    assert.deepEqual([(await nothing.place())[1], (await nothing.sleep())[1]],
      ['The next send asks Isa where they are and what they are doing.', 'The next send asks Isa if they are asleep.'], 'no promise of again');
    await nothing.close();
  },
  async 'story 55: a send to another Kin than the one shown has its name, from the tap on'() {
    const sent = (time, kinId, rest) => ({ slot: at(time), at: at(`${time}:20`), ms: 4000, result: 'ok', kinId, ...rest });
    const isas = [sent('07:45', 'k1'), sent('07:15', 'k1', { ms: 900, result: 'connection' }), { ...sent('06:45', null, { ms: null, result: 'missed' }), count: 2 }];
    const state = { ...STATE, lastStartAt: at('07:45:20'), lastSlot: at('07:45'), reply: null, log: isas };
    const p = await open({ now: at('08:00'), state, kins: [ISA, BEA], settings: { ...SETTINGS, since: at('06:00') } });
    const sends = async () => [await p.text('last-result'), await p.frame.locator('#log li').evaluateAll((all) => all.map((line) => line.lastChild.textContent))];
    assert.deepEqual(await sends(), ['Reply in 4 s', ['Reply in 4 s', 'Lost connection', '2 sends missed']]);
    await p.$('kin').selectOption('k2');
    const before = ['Isa · Reply in 4 s', 'Isa · Lost connection', '2 sends missed'];
    assert.deepEqual(await sends(), [before[0], before]);
    await p.pass(2);
    await p.shot('story-55');
    await p.state({ ...state, lastStartAt: at('08:15:20'), lastSlot: at('08:15'), log: [sent('08:15', 'k2', { ms: 6000 }), ...isas] });
    await p.steps(61);
    assert.deepEqual(await sends(), ['Reply in 6 s', ['Reply in 6 s', ...before]]);
    await p.close();
    for (const kins of [[BEA], null]) {
      const none = await open({ now: at('08:00'), state, kins, settings: { ...SETTINGS, kinId: 'k2' } });
      assert.equal(await none.text('last-result'), 'Another Kin · Reply in 4 s');
      await none.close();
    }
  },
  async 'a long name before a send is text, and fits'() {
    const names = { long: 'Maximiliana Alexandrina von Hohenberg-Lichtenstein', word: `<b>${'Maximiliana'.repeat(9)}` };
    for (const width of [320, 390]) for (const [kind, name] of Object.entries(names)) for (const size of ['', '200%']) {
      const p = await open({ width, kins: [{ ...ISA, name }, BEA], settings: { ...SETTINGS, kinId: 'k2' } });
      if (size) await p.frame.locator('html').evaluate((html, value) => { html.style.fontSize = value; }, size);
      assert.equal(await p.text('last-result'), `${name} · Reply in 9 s`);
      assert.equal(await p.frame.locator('#log b, #last-result b').count(), 0);
      assert.equal(await p.frame.locator('html').evaluate((html) => html.scrollWidth), width, `${kind} ${width} ${size}`);
      await p.shot(`send-name-${kind}-${width}${size && '-large'}`);
      await p.close();
    }
  },
  async 'opened outside Kindroid it says where to open it'() {
    const page = await browser.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${base}index.html`);
    assert.match(await page.locator('#sentence').innerText(), /Open it from Apps/);
    await page.close();
  },
};

/** In a worker: runs each test it is given, and answers with what went wrong. */
async function work() {
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
  process.on('message', async (name) => {
    let failure = null;
    try {
      errors.length = 0;
      await tests[name]();
      assert.deepEqual(errors, []);
    } catch (error) {
      failure = String(error.stack).split('\n').slice(0, 9).join('\n     ');
    }
    process.send({ failure });
  });
  process.on('disconnect', async () => {
    await browser.close();
    process.exit();
  });
  process.send('ready');
}

/** Gives every test to the next free worker, the longest first: the others are done before it ends. */
async function shareOut() {
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const names = Object.keys(tests).filter((name) => name.includes(ONLY));
  const waiting = [...names].sort((a, b) => b.includes(LONGEST) - a.includes(LONGEST));
  const failures = new Map(names.map((name) => [name, 'it never ran to its end']));
  await Promise.all(Array.from({ length: Math.min(WORKERS, names.length) }, () => new Promise((resolve) => {
    const worker = fork(__filename, process.argv.slice(2), { env: { ...process.env, SCREEN_WORKER: '1' } });
    let name = null;
    worker.on('message', ({ failure }) => {
      if (name !== null) {
        failures.set(name, failure);
        console.log(failure === null ? `ok   ${name}` : `FAIL ${name}\n     ${failure}`);
      }
      name = waiting.shift() ?? null;
      if (name === null) worker.disconnect();
      else worker.send(name);
    });
    worker.on('exit', () => {
      if (name !== null) console.log(`FAIL ${name}: its process ended`);
      resolve();
    });
  })));
  const failed = [...failures.values()].filter((failure) => failure !== null).length;
  console.log(`${names.length} tests, ${failed} failed`);
  process.exitCode = failed || !names.length ? 1 : 0;
}

if (process.env.SCREEN_WORKER) work();
else shareOut();
