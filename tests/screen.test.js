import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createStore } from '../src/screen/store.js';
import { deviceTimeZone } from '../src/core/time.js';
import { Channel } from '../src/screen/channel.js';
import { buildScreen, stripCommentLines } from '../scripts/build-screen.mjs';

/** The page around the frame, speaking the guide's protocol; `deaf` ignores the first n messages (not listening yet). */
function page({ deaf = 0, kins = [{ id: 'k1', name: 'Isa' }], actionDelay = () => 5 } = {}) {
  const files = new Map();
  const posted = [];
  let listener = () => {};
  const send = (m, ms = 0) => setTimeout(() => listener(m), ms);
  const p = {
    files, posted, kins,
    channel: new Channel({
      post: (m) => {
        posted.push(m);
        if (posted.length <= deaf) return;
        if (m.kin === 'kins') send({ kin: 'kins', ok: true, kins: p.kins });
        if (m.kin === 'files.read') send({ kin: 'files.read', path: m.path, body: files.has(m.path) ? files.get(m.path) : null });
        if (m.kin === 'files.write') { files.set(m.path, m.body); send({ kin: 'files.write', path: m.path, ok: true }); }
        if (m.kin === 'action') send({ kin: 'action', name: m.name, ok: true, summary: `done for ${m.input.kin}` }, actionDelay(m));
      },
      subscribe: (fn) => { listener = fn; },
      timeouts: { connect: 400, resend: 20, read: 400, readResend: 20, write: 200, action: 400 },
    }),
    push: (list) => { p.kins = list; send({ kin: 'kins', ok: true, kins: list }); },
  };
  return p;
}

test('the handshake is sent again until the page listens (it may start after the frame)', async () => {
  const p = page({ deaf: 3 });
  assert.deepEqual(await p.channel.kins(), [{ id: 'k1', name: 'Isa' }]);
  assert.ok(p.posted.filter((m) => m.kin === 'kins').length >= 4);
  assert.equal(p.channel.heard, true);
  await assert.rejects(() => page({ deaf: 1e9 }).channel.kins(100), /Kindroid did not answer/);
});

test('the Kins list is cleaned: no id, no entry; no name, the id', async () => {
  const p = page({ kins: [{ id: 'a', name: ' Ana ' }, { name: 'ghost' }, null, { id: 'b' }] });
  assert.deepEqual(await p.channel.kins(), [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'b' }]);
  const seen = [];
  p.channel.onKins((l) => seen.push(l.map((k) => k.id)));
  p.push([{ id: 'c', name: 'Cy' }]);
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(seen, [['c']]);
});

test('reads: a missing file is null; a read is sent again until answered; two reads of one path share one answer', async () => {
  const p = page({ deaf: 2 });
  assert.equal(await p.channel.read('status.json'), null);
  p.files.set('status.json', '{"v":1}');
  const [a, b] = await Promise.all([p.channel.read('status.json'), p.channel.read('status.json')]);
  assert.deepEqual([a, b], ['{"v":1}', '{"v":1}']);
});

test('writes of one path go in order, so the last one written wins', async () => {
  const p = page();
  await Promise.all([p.channel.write('settings.json', '1'), p.channel.write('settings.json', '2'), p.channel.write('settings.json', '3')]);
  assert.equal(p.files.get('settings.json'), '3');
  assert.deepEqual(p.posted.filter((m) => m.kin === 'files.write').map((m) => m.body), ['1', '2', '3']);
});

test('actions run one at a time (a reply names only the action), so each answer reaches the click it belongs to', async () => {
  const p = page({ actionDelay: (m) => (m.input.kin === 'k1' ? 60 : 5) });
  const a = p.channel.action('update_status', { kin: 'k1' });
  const b = p.channel.action('update_status', { kin: 'k2' });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(p.posted.filter((m) => m.kin === 'action').length, 1, 'the second waits for the first');
  assert.deepEqual(await a, { ok: true, summary: 'done for k1' });
  assert.deepEqual(await b, { ok: true, summary: 'done for k2' });
  await assert.rejects(() => page({ deaf: 1e9 }).channel.action('update_status', { kin: 'k1' }), /Kindroid did not answer/);
});

test('screen/app.js is the build of the sources (run npm run build after changing src/)', () => {
  assert.equal(readFileSync(new URL('../screen/app.js', import.meta.url), 'utf8'), buildScreen());
  const r = spawnSync(process.execPath, ['scripts/build-screen.mjs', '--check'], { cwd: new URL('..', import.meta.url), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});

test('the screen is one classic script that older Safari can run, and keeps no data in the browser', () => {
  const html = readFileSync(new URL('../screen/index.html', import.meta.url), 'utf8');
  assert.match(html, /<script src="app\.js"><\/script>/);
  assert.ok(!/type="module"/.test(html));
  const js = readFileSync(new URL('../screen/app.js', import.meta.url), 'utf8');
  assert.doesNotThrow(() => new Function(js));
  assert.ok(!/^\s*(import|export)\b/m.test(js), 'no module syntax left');
  for (const [re, what] of [[/this\.#/, 'private fields'], [/\.at\(/, 'Array.at'], [/localStorage|sessionStorage|document\.cookie/, 'storage'], [/<dialog|showModal/, 'dialog']]) assert.ok(!re.test(js), what);
  const css = readFileSync(new URL('../screen/styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''); // rules, not comments
  assert.ok(!/color-mix\(|:has\(|@container/.test(css), 'no CSS newer than Safari 14');
  assert.match(css, /min-height: 100vh; min-height: 100dvh/, 'dvh has a fallback');
});

test('the screen renders saved state without bundling the runtime answer readers', () => {
  const app = readFileSync(new URL('../screen/app.js', import.meta.url), 'utf8');
  for (const f of ['json.js', 'outfit.js', 'prompt.js', 'sleep.js']) {
    assert.ok(!app.includes(`__def("src/core/${f}"`), `${f} is in the screen`);
  }
  assert.ok(app.length < 80000, `screen/app.js is ${app.length} characters`);
});

test('the screen\'s one file has no comment lines, and nothing inside a line of code is taken for a comment', () => {
  const code = [
    '// a line comment', '/**', ' * a block', ' */', 'const a = 1; // after code: kept',
    '/** @type {number} */', 'const b = 2;', "const re = /\\*[^*]+\\*/g; const url = 'http://x';", '  /* a block on its line */ const c = 3;',
  ].join('\n');
  assert.equal(stripCommentLines(code), ["const a = 1; // after code: kept", 'const b = 2;', "const re = /\\*[^*]+\\*/g; const url = 'http://x';", ' const c = 3;'].join('\n'));
});

test('a screen action waits for a pending preference write and will not use a rejected save', async () => {
  const p = page();
  const save = p.channel.write('settings.json', '{"tellLook":false}');
  const action = p.channel.action('update_status', { kin: 'k1' });
  await Promise.all([save, action]);
  assert.deepEqual(p.posted.map(m => m.kin), ['files.write', 'action']);

  const offline = page({ deaf: 100 });
  const outcomes = await Promise.allSettled([offline.channel.write('settings.json', '{}'), offline.channel.action('update_status', {})]);
  assert.ok(outcomes.every(r => r.status === 'rejected'));
  assert.deepEqual(offline.posted.map(m => m.kin), ['files.write']);
});

test('the classic screen excludes run-only status transitions and outbound look policy', () => {
  const bundle = buildScreen();
  const runOnly = ['failedEntry', 'postponedEntry', 'mergeConcurrent', 'forgetOld', 'lookFacts', 'lookSummary'];
  assert.deepEqual(runOnly.filter((name) => bundle.includes('function ' + name + '(')), []);
});

test('a rejected read or missing reply body is not an absent file', async () => {
  for (const extra of [{ ok: false, body: null }, {}]) {
    const channel = new Channel({
      post: (message) => setTimeout(() => channel.onMessage({ ...message, ...extra })),
      subscribe() {},
    });
    await assert.rejects(channel.read('settings.json'), /Could not read/);
  }
});

test('a late settings reply cannot restore consent after a timeout', async () => {
  const deviceTz = deviceTimeZone();
  const otherTz = deviceTz === 'UTC' ? 'Pacific/Auckland' : 'UTC';
  let settings = { v: 1, kinId: 'k1', tz: otherTz, autoState: 'paused', tellLook: true };
  const firstReply = JSON.stringify(settings);
  const requests = [];
  const writes = [];
  let receive;
  const channel = new Channel({
    timeouts: { read: 25, readResend: 3 },
    subscribe(callback) { receive = callback; },
    post(message) {
      requests.push(message.kin);
      if (message.kin === 'files.write') {
        settings = JSON.parse(message.body);
        writes.push(settings);
        setTimeout(() => receive({ kin: 'files.write', path: message.path, ok: true }));
      }
    },
  });
  const fakeKin = { id: 'k1', name: 'Synthetic' };
  const store = createStore({
    kins: [fakeKin], clock: () => new Date('2026-12-12T01:00:00Z'), channel,
    announcer: { alertOnce() {}, forget() {}, announce() {} }, onChange() {},
  });
  await store.loadSettings();
  assert.equal(store.S.settingsUnreadable, true);
  settings = { ...settings, tellLook: false }; // Already saved by a second panel.
  const secondReply = JSON.stringify(settings);
  const recovery = store.retrySettings();
  receive({ kin: 'files.read', path: 'settings.json', body: firstReply });
  receive({ kin: 'files.read', path: 'settings.json', body: secondReply });
  await recovery;
  assert.equal(settings.tellLook, false);
  assert.equal(store.S.settingsUnreadable, true);
  assert.match(store.S.settingsError, /Close and reopen/);
  assert.deepEqual(writes, []);
  assert.deepEqual(requests, ['files.read']);
});

/** A channel whose page answers only when the test says so: `reply(n, extra)` answers the nth request, with its id. */
function manualPage(timeouts = {}) {
  const posted = [];
  let receive;
  const channel = new Channel({ post: (m) => posted.push(m), subscribe: (fn) => { receive = fn; }, timeouts });
  const echo = ({ kin, name, path, id }) => (kin === 'action' ? { kin, name, id } : { kin, path, id });
  return { channel, posted, receive: (m) => receive(m), reply: (n, extra) => receive({ ...echo(posted[n]), ...extra }) };
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

test('the late reply of an action that timed out does not answer the next action', async () => {
  const p = manualPage({ action: 40 });
  await assert.rejects(p.channel.action('update_status', { kin: 'A' }), /did not answer/);
  let settled = false;
  const b = p.channel.action('update_status', { kin: 'B' }).then((r) => { settled = true; return r; });
  await pause(5);
  p.reply(0, { ok: true, summary: 'result of A' });
  await pause(5);
  assert.equal(settled, false, 'B still waits for its own answer');
  p.reply(1, { ok: false, summary: 'refused: one is waiting' });
  assert.deepEqual(await b, { ok: false, summary: 'refused: one is waiting' });
});

test('a late save reply does not confirm the next save, and a late file does not answer the next read', async () => {
  const p = manualPage({ write: 40, read: 40, readResend: 0 });
  await assert.rejects(p.channel.write('settings.json', 'old'), /did not answer/);
  const save = p.channel.write('settings.json', 'new');
  await pause(5);
  p.reply(0, { ok: true });
  p.reply(1, { ok: false });
  await assert.rejects(save, /did not save/);

  await assert.rejects(p.channel.read('status.json'), /did not answer/);
  const read = p.channel.read('status.json');
  p.reply(2, { body: 'old' });
  p.reply(3, { body: 'new' });
  assert.equal(await read, 'new');
});

test('a read sent again keeps its id, and a second answer to it does not settle the next read', async () => {
  const p = manualPage({ read: 400, readResend: 5 });
  const first = p.channel.read('status.json');
  while (p.posted.length < 3) await pause(5);
  assert.equal(new Set(p.posted.map((m) => m.id)).size, 1);
  p.reply(2, { body: 'one' });
  assert.equal(await first, 'one');
  const next = p.channel.read('status.json');
  p.reply(0, { body: 'one' });
  p.reply(p.posted.length - 1, { body: 'two' });
  assert.equal(await next, 'two');
});

test('a reply without an id is accepted, and an id may come back as text', async () => {
  for (const id of [() => undefined, () => null, String]) {
    const p = manualPage({ action: 100 });
    const a = p.channel.action('update_status', { kin: 'A' });
    await pause(1);
    p.reply(0, { id: id(p.posted[0].id), ok: true, summary: 'done' });
    assert.deepEqual(await a, { ok: true, summary: 'done' });
  }
});

test('ids differ between two openings of the panel, so an answer to the one before is not taken', () => {
  const ids = [manualPage(), manualPage()].map((p) => { p.channel.write('x', '1').catch(() => {}); return p; });
  return pause(1).then(() => {
    assert.notEqual(ids[0].posted[0].id, ids[1].posted[0].id);
    ids.forEach((p) => p.reply(0, { ok: true }));
  });
});

test('an action waits long enough for a run going on (2 minutes) and then its own (2 minutes)', () => {
  const { run } = JSON.parse(readFileSync(new URL('../kin.json', import.meta.url), 'utf8'));
  assert.equal(run.timeout, '2m');
  assert.ok(manualPage().channel.t.action > 2 * 120000);
});

test('a long wait is said once, and only for the Kin that waits; its end takes the words away', async (t) => {
  const p = manualPage({ action: 500, read: 500 });
  const said = [];
  const kins = [{ id: 'A', name: 'Ana' }, { id: 'B', name: 'Bea' }];
  const store = createStore({ channel: p.channel, kins, clock: () => new Date('2026-12-12T01:00:00Z'), slowMs: 15,
    announcer: { alertOnce() {}, forget() {}, announce(text) { if (text) said.push(text); } }, onChange() {} });
  store.S.settings = { ...store.S.settings, kinId: 'A' };
  const a = store.update();
  await pause(1);
  assert.deepEqual(store.S.slow, {}, 'an ordinary reading shows no notice');
  await pause(30);
  assert.deepEqual(store.S.slow, { A: true });
  assert.equal(said.filter((text) => /one run at a time/.test(text)).length, 1);
  store.S.settings = { ...store.S.settings, kinId: 'B' };
  const b = store.update();
  assert.deepEqual(store.S.slow, { A: true, B: true }, 'B waits for A: said at once, nothing reads B yet');
  p.reply(0, { ok: true });
  await pause(1);
  assert.deepEqual(store.S.slow, { B: true });
  const answerReads = setInterval(() => p.posted.forEach((m, i) => { if (m.kin === 'files.read') p.reply(i, { body: null }); }), 2);
  t.after(() => clearInterval(answerReads));
  await a;
  await pause(5);
  p.reply(p.posted.findIndex((m) => m.kin === 'action' && m.input.kin === 'B'), { ok: true });
  await b;
  assert.deepEqual([store.S.slow, store.S.busy], [{}, {}]);
});
