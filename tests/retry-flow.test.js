import test from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../run/program.js';
import { createStore } from '../src/screen/store.js';
import { automationStatus, problemText } from '../src/screen/texts.js';
import { formatWhen } from '../src/core/format.js';
import { fakeKindroid, READING } from './support/fake-kindroid.js';

const start = '2026-12-03T02:00:00.000Z';
const retry = '2026-12-03T02:15:00.000Z';
const night = { until: '2026-12-03T09:50:00.000Z', wakeAt: '2026-12-03T10:00:00.000Z' };
const dream = '{"dream":"","remembered":"nothing"}';
const valid = READING('sitting', 'reading a book');

// The real store sends an action, then reloads the runtime's serialized file.
async function fixture(sleep = null, budgetMs = 100000) {
  const settings = { autoState: 'running', kinId: 'k1', intervalS: 900 };
  const k = fakeKindroid({ settings, now: start });
  const reading = { doing: sleep ? 'Lying in bed, sleeping.' : 'Standing.', outfit: 'Wearing pyjamas.', at: '2026-12-03T01:00:00Z' };
  k.files.set('status.json', JSON.stringify({ v: 1, kins: { k1: { reading, sleep } } }));
  const run = (event, budget) => runProgram({ event, kin: k.kin, clock: k.clock, retryAfterMs: 0, budgetMs: budget });
  let result;
  const channel = {
    read: k.kin.get,
    async action(action, input) {
      result = await run({ trigger: 'action', action, input, kin: input.kin }, budgetMs);
      return result;
    },
  };
  const announcer = { announce() {}, alertOnce() {}, forget() {} };
  const store = createStore({ channel, kins: k.kins, clock: k.clock, onChange() {}, announcer });
  await store.loadSettings();
  await store.loadStatus();
  const at = () => ({ now: k.clock(), settings: store.S.settings });
  const card = () => store.entryOf('k1');
  const panel = () => automationStatus(card(), at());
  async function tick(time) {
    k.at(time);
    const reply = await run({ trigger: 'schedule' });
    await store.loadStatus();
    return reply;
  }
  return { k, store, at, card, panel, tick, reply: () => result };
}

for (const mode of ['budget', '503', 'invalid answer']) {
  test('manual reading resumes on schedule after ' + mode, async () => {
    const f = await fixture(null, mode === 'budget' ? 20000 : 100000);
    const { k, store, card } = f;
    k.answers.reading.push(mode === '503' ? new Error('503 Service Unavailable') : 'invalid');
    await store.update('read');
    assert.equal(k.entry().retryAt, retry);
    assert.equal(card().reading.doing, 'Standing.');
    assert.equal(card().failures, mode === 'budget' ? 0 : 1);
    assert.equal(card().serverFailures, mode === '503' ? 1 : 0);
    assert.equal(f.reply().ok, mode === 'budget');
    if (mode === 'budget') assert.match(f.reply().message, /deferred/);
    else assert.match(problemText(card(), 'Isa', f.at()), mode === '503' ? /did not answer/ : /could not be read/);
    assert.ok(f.panel().text.includes(formatWhen(retry, { now: k.clock() })));
    k.answers.reading.splice(0, 1, valid);
    const before = k.asks().length;
    await f.tick(retry);
    assert.deepEqual(k.asks().slice(before), ['reading']);
    assert.equal(card().reading.doing, 'Sitting, reading a book.');
    assert.deepEqual([card().failures, card().retryAt, card().error, card().note], [0, null, null, null]);
  });
}

test('a malformed status preserves the panel and file until readable again', async () => {
  const f = await fixture();
  const previous = f.k.files.get('status.json');
  f.k.files.set('status.json', '{"kins":');
  await f.store.update();
  assert.match(f.reply().message, /Could not read/);
  assert.equal(f.k.files.get('status.json'), '{"kins":');
  assert.equal(f.card().reading.doing, 'Standing.');
  assert.deepEqual(f.k.asks(), []);
  f.k.files.set('status.json', previous);
  f.k.answers.reading.push(valid);
  await f.tick(retry);
  assert.equal(f.store.S.error, null);
  assert.equal(f.card().reading.doing, 'Sitting, reading a book.');
});

test('a rejected status write keeps the last card until a successful retry', async () => {
  const f = await fixture();
  const original = f.k.files.get('status.json');
  const put = f.k.kin.put;
  f.k.kin.put = async () => { throw new Error('write failed'); };
  f.k.answers.reading.push(valid);
  await f.store.update();
  assert.equal(f.k.files.get('status.json'), original);
  assert.equal(f.card().reading.doing, 'Standing.');
  assert.match(f.store.S.error.text, /Try again/);
  f.k.kin.put = put;
  await f.store.update();
  assert.equal(f.store.S.error, null);
  assert.equal(f.card().reading.doing, 'Sitting, reading a book.');
});

test('a failed manual read during a tracked night must not wake the Kin early', async () => {
  const f = await fixture(night);
  f.k.answers.reading.push(new Error('503 Service Unavailable'));
  await f.store.update('read');
  assert.equal(f.k.entry().retryAt, retry);
  const before = f.k.asks().length;
  assert.match(problemText(f.card(), 'Isa', f.at()), new RegExp(formatWhen(retry, { now: f.k.clock() })));
  f.k.answers.reading.splice(0, Infinity, JSON.stringify({ pose: 'lying in bed', action: 'sleeping' }));
  await f.tick(retry);
  assert.deepEqual(f.k.asks().slice(before), ['reading'], 'the reading is retried, the dream is not asked early');
  assert.equal(f.card().sleep.wakeAt, night.wakeAt);
  assert.equal(f.panel().wakeNow, true);
  f.k.answers.dream.push(dream);
  await f.tick('2026-12-03T09:45:00Z');
  assert.deepEqual(f.k.asks().slice(before), ['reading', 'dream']);
  assert.equal(f.card().sleep, null);
});

for (const mode of ['budget', '503']) {
  test('early Wake now resumes at retryAt after ' + mode, async () => {
    const f = await fixture(night, mode === 'budget' ? 20000 : 100000);
    f.k.answers.dream.push(new Error('503 Service Unavailable'));
    await f.store.update('wake');
    assert.equal(f.k.entry().retryAt, retry);
    assert.equal(f.card().reading.doing, 'Lying in bed, sleeping.');
    assert.equal(f.card().failures, mode === 'budget' ? 0 : 1);
    const panel = f.panel();
    const expectedTime = formatWhen(retry, { now: f.k.clock() });
    const before = f.k.asks().length;
    f.k.answers.dream.splice(0, 1, dream);
    const tick = await f.tick(retry);
    assert.deepEqual({
      panelShowsRetry: panel.text.includes(expectedTime), questions: f.k.asks().slice(before),
      message: tick.message, sleeping: Boolean(f.k.entry().sleep), doing: f.card().reading.doing,
    }, {
      panelShowsRetry: true, questions: ['dream'], message: 'Status updated.', sleeping: false, doing: 'Lying in bed, awake.',
    });
    assert.equal(f.panel().wakeNow, false);
    assert.equal(f.card().retryAt, null);
  });
}

test('a scheduled wake retries a failed dream question after the night deadline', async () => {
  const f = await fixture(night);
  f.k.answers.dream.push(new Error('503 Service Unavailable'));
  const failure = await f.tick('2026-12-03T09:45:00Z');
  assert.equal(failure.ok, false);
  assert.match(problemText(f.card(), 'Isa', f.at()), /dream question could not be asked/);
  assert.equal(f.card().retryAt, '2026-12-03T10:00:00.000Z');
  assert.equal(f.panel().wakeNow, true);
  const before = f.k.asks().length;
  f.k.answers.dream.splice(0, 1, dream);
  await f.tick(f.card().retryAt);
  assert.deepEqual(f.k.asks().slice(before), ['dream']);
  assert.equal(f.card().reading.doing, 'Lying in bed, awake.');
  assert.equal(f.panel().wakeNow, false);
  assert.equal(f.card().error, null);
});

test('a deferred Wake now just before a cron boundary runs on that next tick exactly once', async () => {
  const f = await fixture(night, 20000);
  f.k.at('2026-12-03T02:14:00Z');
  await f.store.update('wake');
  assert.equal(f.k.entry().retryAt, retry);
  assert.equal(f.k.entry().sleep.wakeAt, night.wakeAt);
  assert.deepEqual(f.k.asks(), []);
  f.k.answers.dream.push(dream);
  await f.tick(retry);
  await f.tick(retry);
  assert.deepEqual(f.k.asks(), ['dream']);
  assert.equal(f.card().sleep, null);
});

test('a failed Kin lookup retains an explicit wake request through the next successful lookup', async () => {
  const f = await fixture(night);
  const list = f.k.kin.kins;
  f.k.kin.kins = async () => { throw new Error('503 Service Unavailable'); };
  await f.store.update('wake');
  f.k.kin.kins = list;
  assert.equal(f.reply().ok, false);
  assert.equal(f.card().retryAt, retry);
  f.k.answers.dream.push(dream);
  await f.tick(retry);
  assert.deepEqual(f.k.asks(), ['dream']);
  assert.equal(f.card().sleep, null);
});

test('a second wake failure respects backoff before asking again', async () => {
  const f = await fixture(night);
  f.k.answers.dream.push(new Error('503 Service Unavailable'));
  await f.store.update('wake');
  await f.tick(retry);
  assert.equal(f.card().retryAt, '2026-12-03T02:45:00.000Z');
  const before = f.k.asks().length;
  f.k.answers.dream.splice(0, 1, dream);
  await f.tick('2026-12-03T02:30:00Z');
  assert.equal(f.k.asks().length, before);
  await f.tick('2026-12-03T02:45:00Z');
  assert.deepEqual(f.k.asks().slice(before), ['dream']);
  assert.equal(f.card().failures, 0);
});

test('unreadable settings prevent both triggers from changing status or asking the Kin', async () => {
  const f = await fixture();
  const before = f.k.files.get('status.json');
  f.k.files.set('settings.json', '{');
  await f.store.update();
  const tick = await f.tick(retry);
  assert.equal(f.k.files.get('status.json'), before);
  assert.deepEqual(f.k.asks(), []);
  for (const reply of [f.reply(), tick]) assert.match(reply.message, /Could not read/);
});

test('a deferred wake crosses local midnight and reloads consent from disk on restart', async () => {
  const f = await fixture(night, 20000);
  const midnight = '2026-12-03T03:00:00.000Z';
  f.k.settings({ tellDream: true, reachOut: true, tz: 'America/Sao_Paulo' });
  f.k.at('2026-12-03T02:59:00Z');
  await f.store.update('wake');
  assert.equal(f.reply().message, 'Update deferred until the next start.');
  assert.deepEqual(f.k.asks(), []);
  assert.equal(f.k.entry().retryAt, midnight);
  assert.equal(f.k.entry().sleep.wakeAt, night.wakeAt);
  f.k.settings({ tellDream: false });

  // A new host and panel receive only the files persisted by the first session.
  const resumed = await fixture();
  for (const [path, body] of f.k.files) resumed.k.files.set(path, body);
  resumed.k.at('2026-12-03T02:59:30Z');
  await resumed.store.loadSettings();
  await resumed.store.loadStatus();
  assert.equal(resumed.card().reading.doing, 'Lying in bed, sleeping.');
  const deviceTime = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(new Date(midnight));
  assert.ok(resumed.panel().text.includes(deviceTime), resumed.panel().text);
  const privateDream = 'I was flying over a silver lake.';
  resumed.k.answers.dream.push(JSON.stringify({ dream: privateDream, remembered: 'most' }));
  const result = await resumed.tick(midnight);
  assert.deepEqual(result, { ok: true, message: 'Status updated.' });
  assert.equal(resumed.k.entry().dream.dream, privateDream);
  assert.equal(resumed.card().reading.doing, 'Lying in bed, awake.');
  assert.equal(resumed.panel().wakeNow, false);
  await resumed.tick(midnight);
  assert.deepEqual(resumed.k.asks(), ['dream']);
  assert.deepEqual(resumed.k.tells(), []);
});

test('a newer status schema survives panel actions and cron until a compatible file returns', async () => {
  const f = await fixture();
  const previous = f.k.files.get('status.json');
  const future = JSON.stringify({ v: 2, futureField: ['preserve'], kins: {} });
  f.k.files.set('status.json', future);
  f.k.answers.reading.push(valid);
  await f.store.update();
  const actionReply = f.reply();
  const tickReply = await f.tick(retry);
  assert.equal(f.k.files.get('status.json'), future);
  assert.deepEqual(f.k.asks(), []);
  assert.equal(f.card().reading.doing, 'Standing.');
  for (const reply of [actionReply, tickReply]) {
    assert.equal(reply.ok, false);
    assert.match(reply.message, /status file is invalid/);
  }

  f.k.files.set('status.json', previous);
  await f.tick(retry);
  assert.deepEqual(f.k.asks(), ['reading']);
  assert.equal(f.card().reading.doing, 'Sitting, reading a book.');
});
