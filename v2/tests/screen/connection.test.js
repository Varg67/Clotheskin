// The traffic light and the tests in words, one state at a time. The page itself is tested in screen.browser.cjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LOCKED_WAIT } from '../../src/core/clock/config.js';
import { PROBLEM } from '../../src/core/clock/failures.js';
import { readState } from '../../src/core/clock/records.js';
import { lightOf } from '../../src/core/connection/light.js';
import { settings as settingsOf } from '../helpers/clock.js';
import { kinTestText, lightText, panelTestText, replyLine } from '../../src/screen/connection-texts.js';
import { Store } from '../../src/screen/store.js';
import { describe } from '../../src/screen/texts.js';
import { timesIn } from '../../src/screen/times.js';
import { closedUntil, factsOf } from '../../src/screen/view.js';

const at = (time) => `2026-12-22T${time}:00.000Z`;
const ms = (time) => Date.parse(at(time));
const KIN = { id: 'k1', name: 'Isa' };
const entry = (slot, result = 'ok', took = 9000) => ({ slot: at(slot), at: at(slot), ms: took, result, kinId: 'k1' });
function light(time, { settings, state, ...rest } = {}) {
  const view = {
    settings: settings === null ? null : settingsOf({ since: at('08:50'), ...settings }),
    state: state === null ? null : { ...readState(null), lastSlot: at('10:00'), log: [entry('10:00')], ...state },
    kins: [KIN], kin: KIN, kinId: 'k1', readAt: ms(time), now: ms(time), ahead: 0, ping: { ok: true, ms: 100, goodAt: ms(time) }, times: timesIn('UTC'), ...rest,
  };
  const facts = factsOf(view);
  const shown = lightOf(facts);
  return { light: shown.light, text: lightText(shown.reason, view).join(': '), card: describe(view), reply: replyLine(view, facts) };
}
const failed = (problem, failures = 1) => ({ problem, failures, retrySlot: at('10:15'), log: [entry('10:00', problem, 3000)] });

const { DENIED, NO_KIN, ...OTHERS } = PROBLEM;
const NO_KINS = { kins: [], kin: null };

test('every problem of the clock has a light, a sentence and the next try', () => {
  const texts = Object.values(OTHERS).map((problem) => {
    const once = light('10:05', { state: failed(problem) });
    assert.equal(once.light, 'yellow', problem);
    assert.match(once.text, /^The last send failed: .*The app tries again at 10:15\.$/, problem);
    assert.doesNotMatch(once.text, /undefined|null/);
    return once.text;
  });
  assert.equal(new Set(texts).size, texts.length);
});

/** A lock as the light and the status show it: both must say the same. */
function lock(time, fields) {
  const { light: colour, text, card } = light(time, fields);
  assert.deepEqual([colour, card.tone, `${card.title}: ${card.sentence}`], ['red', 'problem', text]);
  const [title, sentence] = text.split(/: (.*)/s);
  assert.equal(title, 'Safety pause');
  return sentence;
}
const AN_HOUR = 'The app tries once an hour, next at 11:00.';
const SOONER = 'To try sooner, press Play.';
const locked = (problem, ...before) => ({
  problem, failures: 1 + before.length, retrySlot: at('11:00'),
  log: [entry('10:00', problem, 3000), ...before.map((result, i) => entry(`09:${45 - 15 * i}`, result, 3000))],
});

test('the safety lock says why it holds, when the app tries and how to try sooner', () => {
  assert.equal(LOCKED_WAIT, 60, 'the sentences say "once an hour"');
  assert.equal(lock('10:05', { state: locked(OTHERS.SLOW, OTHERS.SLOW, OTHERS.CONNECTION) }), `3 sends in a row failed. ${AN_HOUR} When a try works, it goes on every 30 minutes. ${SOONER}`);
  assert.equal(lock('10:05', { state: locked(DENIED) }), `Kindroid did not let the app ask. Check what the app is allowed to do, in the app's settings in Kindroid. ${AN_HOUR} ${SOONER}`);
  const gone = `The Kin was detached from this app or deleted. Attach one in the app's settings. ${AN_HOUR}`; // without a Kin, Play cannot begin
  assert.equal(lock('10:05', { state: locked(NO_KIN), ...NO_KINS }), gone);
  assert.equal(lock('10:05', { state: locked(NO_KIN), kins: null, kin: null }), `${gone} ${SOONER}`, 'before the list of Kins came');
  assert.equal(lock('10:05', { state: locked(NO_KIN) }), `The Kin is attached again. ${AN_HOUR} ${SOONER}`);
  assert.match(lock('10:05', { state: locked(OTHERS.SLOW, NO_KIN), ...NO_KINS }), /^The Kin was detached/, 'another failure does not hide it');
  assert.match(lock('10:05', { state: locked(OTHERS.SLOW, NO_KIN) }), /^2 sends in a row failed\./, 'attached again, and it failed since');
  assert.match(lock('10:05', { state: locked(OTHERS.SLOW, DENIED) }), /^Kindroid did not let the app ask\./);
  const missing = `The chosen Kin was detached or deleted. Choose another, or attach it again in the app's settings. ${AN_HOUR}`;
  const others = { kins: [{ id: 'k2', name: 'Bo' }], kin: null };
  for (const state of [locked(NO_KIN), locked(DENIED), locked(OTHERS.SLOW, OTHERS.SLOW, OTHERS.SLOW)]) assert.equal(lock('10:05', { state, ...others }), missing);
});

test('a try of the lock that is due, out or missing never keeps a time that is over', () => {
  const state = locked(OTHERS.SLOW, OTHERS.SLOW, OTHERS.SLOW);
  assert.equal(lock('11:01', { state }), '3 sends in a row failed. The app is about to try again.');
  assert.match(lock('11:20', { state }), /^No sign of the 11:00 start\. The question goes out at the next start;/);
  assert.equal(lock('11:20', { state, readAt: ms('10:59') }), '3 sends in a row failed. Looking up whether the 11:00 send went out.');
  const out = { ...state, lastSlot: at('11:00'), sending: { slot: at('11:00'), at: at('11:00'), kinId: 'k1' } };
  assert.equal(lock('11:01', { state: out }), '3 sends in a row failed. The app is asking again now.');
  assert.equal(lock('11:20', { state: out, readAt: ms('11:01') }), '3 sends in a row failed. Looking up how the 11:00 send ended.');
  const blind = 'The panel could not read anything since 10:59. The app does not need this panel.';
  const failing = { readAt: ms('10:59'), readFailed: true };
  assert.equal(lock('11:20', { state, ...failing }), `3 sends in a row failed. ${blind}`);
  assert.equal(lock('11:20', { state: out, ...failing }), `3 sends in a row failed. ${blind}`);
  assert.equal(lock('11:04', { state, ...failing }), '3 sends in a row failed. The app is about to try again.', 'up to five minutes later');
});

test('the lock is over with a new count, and not shown while nothing is sent', () => {
  const state = locked(DENIED);
  assert.match(light('10:05', { settings: { since: at('10:04') }, state }).text, /^Not known yet/);
  assert.match(light('10:05', { settings: { run: 'paused' }, state }).text, /^Sending is off/);
  assert.match(light('10:05', { ping: { ok: false, ms: null, goodAt: ms('10:01') }, state }).text, /^This panel is offline: .*does not need this panel/);
});

test('the light says nothing about sends that do not count now', () => {
  assert.equal(light('10:05').light, 'green');
  assert.equal(light('10:05', { settings: { since: at('10:04') }, state: failed(PROBLEM.SLOW, 5) }).light, 'none', 'from before Play');
  assert.equal(light('10:05', { settings: { run: 'stopped' } }).light, 'none');
  assert.equal(light('10:05', { settings: { run: 'paused' }, state: failed(PROBLEM.SLOW, 5) }).light, 'none');
  assert.match(Object.values(light('10:45')).join(' '), /^yellow No sign of a start: /);
  assert.equal(light('10:05', { state: { log: [] } }).light, 'none');
  assert.match(Object.values(light('10:05', { state: null })).join(' '), /^yellow The record is damaged: /);
  assert.equal(light('10:05', { settings: null, state: null }).light, 'none');
  assert.equal(light('10:05', { ping: null }).light, 'none');
  assert.equal(light('10:05', { state: { log: [entry('10:00', 'discarded')] } }).light, 'green', 'thrown away, but it came');
  assert.equal(light('10:05', { state: { ...failed(PROBLEM.FAILED), log: [{ ...entry('10:00', 'interrupted'), ms: null }] } }).light, 'yellow');
});

test('a Kin that is gone is red, one that was not chosen yet is not', () => {
  const gone = light('10:05', NO_KINS);
  assert.match(`${gone.light} ${gone.text}`, /^red Kin not attached: The Kin was detached from this app or deleted\./);
  assert.equal(light('10:05', { kins: [KIN], kin: null, kinId: null, settings: { run: 'stopped' } }).light, 'none');
});

test('while the app asks again it says so, not the time of a later try', () => {
  const again = light('10:16', { state: { ...failed(PROBLEM.CONNECTION), lastSlot: at('10:15'), sending: { slot: at('10:15'), at: at('10:15'), kinId: 'k1' } } });
  assert.match(again.text, /The app is asking again now\.$/);
  assert.deepEqual(again.reply, ['60 s so far', 'no reply by 10:16']);
});

test('what is usual needs three replies of this count', () => {
  const log = [entry('10:00'), entry('09:30', 'slow', 75000), entry('09:15', 'ok', 5000), entry('09:00', 'ok', 7000)];
  assert.deepEqual(light('10:05', { state: { log } }).reply, ['9 s', 'at 10:00, usually 7 s']);
  assert.deepEqual(light('10:05', { settings: { since: at('09:10') }, state: { log } }).reply, ['9 s', 'at 10:00']);
  assert.deepEqual(light('10:05', { state: { ...failed(PROBLEM.SLOW), log: [entry('10:00', 'slow', 75000)] } }).reply, ['Failed', 'at 10:00']);
});

test('the Kin test is closed from two minutes before a start until a minute after the latest moment it may come', () => {
  const until = (time, lastStartAt = null, ahead = 0) => {
    const end = closedUntil({ now: Date.parse(`2026-12-22T${time}Z`), state: { lastStartAt }, ahead });
    return end && new Date(end).toISOString().slice(11, 16);
  };
  assert.deepEqual(['10:12:59.999', '10:13:00', '10:15:00', '10:17:59.999', '10:18:00', '10:27:59.999', '10:59:00'].map((time) => until(time)),
    [null, '10:18', '10:18', '10:18', null, null, '11:03']);
  assert.equal(until('10:15:40', '2026-12-22T10:15:30.000Z'), null, 'its start was seen');
  assert.equal(until('10:15:40', '2026-12-22T10:14:59.000Z'), '10:18', 'that was the start before');
  assert.equal(until('10:28:00', '2026-12-22T10:15:30.000Z'), '10:33', 'the next one is near');
  const fast = 3 * 60000; // the phone shows 10:20 at 10:17
  assert.deepEqual(['10:13:00', '10:20:59', '10:21:00'].map((time) => until(time, null, fast)), ['10:21', '10:21', null]);
  assert.deepEqual(['10:09:59', '10:10:00', '10:17:59'].map((time) => until(time, null, -fast)), [null, '10:18', '10:18'], 'a slow phone closes earlier');
});

test('the results of the tests begin with a word, never colour alone', () => {
  assert.match(panelTestText({ ok: true, ms: 120 }).join(' '), /^green Good\. .*120 ms/);
  assert.match(panelTestText({ ok: true, ms: 2600 }).join(' '), /^yellow Slow\. .*2\.6 s/);
  assert.match(panelTestText({ ok: false, ms: null }).join(' '), /^red Failed\. /);
  for (const result of Object.values(PROBLEM).filter((problem) => problem !== PROBLEM.SLOW)) assert.match(kinTestText({ result, ms: 1, ready: false, wayMs: 9 }, NO_KINS)[1], /^Failed\. \w/);
  assert.equal(kinTestText({ result: 'slow', ms: 49000, ready: false, wayMs: 60000 }).join(' '), 'yellow Slow. No reply in 49 s. A send waits longer, so it may still get one.');
  assert.match(kinTestText({ result: 'ok', ms: 45000, ready: true, wayMs: 60000 }).join(' '), /^yellow Slow\. The Kin replied in 45 s/);
  assert.match(kinTestText({ result: 'ok', ms: 4000, ready: false, wayMs: 9000 }).join(' '), /^yellow Works\. /);
});

test('light and status card use the same words for the same problem', () => {
  const names = (time, fields) => { const { text, card } = light(time, fields); return [text, card]; };
  for (const problem of Object.values(OTHERS)) {
    const [text, card] = names('10:05', { state: failed(problem) });
    assert.ok(text.includes(card.title) || text.includes(card.sentence.split('. ')[0]), `${card.title} / ${text}`);
  }
  const interrupted = { ...failed(PROBLEM.FAILED), log: [{ ...entry('10:00', 'interrupted'), ms: null }] };
  for (const [time, fields] of [['10:05', { state: interrupted }], ['10:05', NO_KINS], ['10:45', {}], ['10:05', { state: null }]]) {
    const [text, card] = names(time, fields);
    assert.ok(text.includes(card.title), `${card.title} / ${text}`);
  }
  assert.match(names('10:05', { state: failed(PROBLEM.UPDATING) }).map((said) => said.sentence || said).join(' '), /Kindroid is in maintenance or updating/);
});

test('what the panel can know about the clock of the phone', async () => {
  let now = ms('10:14');
  let lastStartAt = at('10:00');
  const bridge = { askKins() {}, read: async (path) => (path === 'state.json' ? JSON.stringify({ ...readState(null), lastStartAt }) : null) };
  const store = new Store({ bridge, now: () => now, changed() {} });
  const readAt = async (time) => { now = ms(time); await store.refresh(); return store.ahead / 60000; };
  assert.equal(await readAt('10:14'), 0);
  lastStartAt = at('10:15');
  assert.equal(await readAt('10:16'), 0, 'it started between two readings: the clock may be right');
  assert.equal(await readAt('10:33'), 0);
  lastStartAt = at('10:30');
  assert.equal(await readAt('10:34'), 3, 'at 10:33 there was no start of 10:30 yet: at least three minutes fast');
  lastStartAt = at('10:45');
  assert.equal(await readAt('10:43'), -2, 'a start that is still to come: at least two minutes slow');
  await readAt('10:57');
  lastStartAt = at('11:00');
  assert.equal(await readAt('10:59'), -2, 'what is known stays while it can be so');
  await readAt('11:14');
  lastStartAt = at('11:15');
  assert.equal(await readAt('11:16'), -1, 'the clock was set right: the bounds come closer');
  now = ms('11:30') + 40000;
  await store.refresh();
  lastStartAt = at('11:30');
  assert.equal(await readAt('11:31'), 0, 'less than a minute is a start that was saved late');
});

test('a panel that opens on a slow phone knows it from the last start', async () => {
  const lastStartAt = at('10:15');
  const saves = [];
  const bridge = {
    askKins() {},
    read: async (path) => (path === 'state.json' ? JSON.stringify({ ...readState(null), lastStartAt }) : null),
    write: async (path, text) => { saves.push(JSON.parse(text)); return true; },
  };
  let now = ms('09:56');
  const store = new Store({ bridge, now: () => now, changed() {} });
  await store.refresh();
  now = ms('10:01');
  store.change({ run: 'running' });
  assert.equal(saves[0].since, at('10:20'), 'Play begins a new count, after the last send');
});

test('a damaged file of the Kin that cannot be saved is still damaged, and no choice of the person has failed', async () => {
  const isKin = (path) => path === 'chosen-kin.json';
  const bridge = { askKins() {}, read: async (path) => (isKin(path) ? '{' : null), write: async (path) => !isKin(path) };
  let ended;
  const end = new Promise((resolve) => { ended = resolve; });
  const store = new Store({ bridge, now: Date.now, changed() { if (store.interval.newest && !store.chosenKin.pending) ended(); } });
  await store.refresh();
  store.change({ intervalMin: 45 });
  await end;
  assert.deepEqual([store.failed, store.settingsDamaged, store.settings.intervalMin], [null, true, 45]);
});
