// The traffic light and the tests in words, one state at a time. The page itself is tested in screen.browser.cjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROBLEM } from '../../src/core/clock/failures.js';
import { readSettings, readState } from '../../src/core/clock/records.js';
import { lightOf } from '../../src/core/connection/light.js';
import { kinTestText, lightText, panelTestText, replyLine } from '../../src/screen/connection-texts.js';
import { Store } from '../../src/screen/store.js';
import { describe } from '../../src/screen/texts.js';
import { timesIn } from '../../src/screen/times.js';
import { closedUntil, factsOf } from '../../src/screen/view.js';

const at = (time) => `2026-12-22T${time}:00.000Z`;
const ms = (time) => Date.parse(at(time));
const KIN = { id: 'k1', name: 'Isa' };
const entry = (slot, result = 'ok', took = 9000) => ({ slot: at(slot), at: at(slot), ms: took, result });
function light(time, { settings, state, ...rest } = {}) {
  const view = {
    settings: settings === null ? null : { ...readSettings(null), kinId: 'k1', run: 'running', since: at('08:50'), ...settings },
    state: state === null ? null : { ...readState(null), lastSlot: at('10:00'), log: [entry('10:00')], ...state },
    kins: [KIN], kin: KIN, kinId: 'k1', readAt: ms(time), now: ms(time), ping: { ok: true, ms: 100, goodAt: ms(time) }, times: timesIn('UTC'), ...rest,
  };
  const facts = factsOf(view);
  const shown = lightOf(facts);
  return { light: shown.light, text: lightText(shown.reason, facts, view).join(': '), card: describe(view), reply: replyLine(view, facts) };
}
const failed = (problem, failures = 1) => ({ problem, failures, retrySlot: at('10:15'), log: [entry('10:00', problem, 3000)] });

test('every problem of the clock has a light, a sentence and the next try', () => {
  const texts = Object.values(PROBLEM).map((problem) => {
    const once = light('10:05', { state: failed(problem), ...(problem === PROBLEM.NO_KIN && { kins: null, kin: null }) });
    assert.equal(once.light, [PROBLEM.DENIED, PROBLEM.NO_KIN].includes(problem) ? 'red' : 'yellow', problem);
    assert.match(once.text, /^The last send failed: .*The app tries again at 10:15\.$/, problem);
    assert.doesNotMatch(once.text, /undefined|null/);
    return once.text;
  });
  assert.equal(new Set(texts).size, texts.length);
  const often = light('10:05', { state: failed(PROBLEM.UPDATING, 4) });
  assert.deepEqual([often.light, often.text], ['red', 'Sends are failing: 4 in a row. Maintenance or update. The app tries again at 10:15.']);
});

test('the light says nothing about sends that do not count now', () => {
  assert.equal(light('10:05').light, 'green');
  assert.equal(light('10:05', { settings: { since: at('10:04') }, state: failed(PROBLEM.SLOW, 5) }).light, 'none', 'from before Play');
  assert.equal(light('10:05', { settings: { run: 'stopped' } }).light, 'none');
  assert.equal(light('10:05', { settings: { run: 'paused' }, state: failed(PROBLEM.SLOW, 5) }).light, 'none');
  assert.equal(light('10:05', { state: failed(PROBLEM.NO_KIN) }).light, 'none', 'attached again since then');
  assert.match(Object.values(light('10:45')).join(' '), /^yellow No sign of a start: /);
  assert.equal(light('10:05', { state: { log: [] } }).light, 'none');
  assert.match(Object.values(light('10:05', { state: null })).join(' '), /^yellow The record is damaged: /);
  assert.equal(light('10:05', { settings: null, state: null }).light, 'none');
  assert.equal(light('10:05', { ping: null }).light, 'none');
  assert.equal(light('10:05', { state: { log: [entry('10:00', 'discarded')] } }).light, 'green', 'thrown away, but it came');
  assert.equal(light('10:05', { state: { ...failed(PROBLEM.FAILED), log: [{ ...entry('10:00', 'interrupted'), ms: null }] } }).light, 'yellow');
});

test('a Kin that is gone is red, one that was not chosen yet is not', () => {
  const gone = light('10:05', { kins: [], kin: null });
  assert.match(`${gone.light} ${gone.text}`, /^red Kin not attached: The Kin was detached from this app or deleted\./);
  assert.equal(light('10:05', { kins: [KIN], kin: null, kinId: null, settings: { run: 'stopped' } }).light, 'none');
});

test('while the app asks again it says so, not the time of a later try', () => {
  const again = light('10:16', { state: { ...failed(PROBLEM.CONNECTION), lastSlot: at('10:15'), sending: { slot: at('10:15'), at: at('10:15') } } });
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
  for (const result of Object.values(PROBLEM).filter((problem) => problem !== PROBLEM.SLOW)) assert.match(kinTestText({ result, ms: 1, ready: false, wayMs: 9 })[1], /^Failed\. \w/);
  assert.equal(kinTestText({ result: 'slow', ms: 49000, ready: false, wayMs: 60000 }).join(' '), 'yellow Slow. No reply in 49 s. A send waits longer, so it may still get one.');
  assert.match(kinTestText({ result: 'ok', ms: 45000, ready: true, wayMs: 60000 }).join(' '), /^yellow Slow\. The Kin replied in 45 s/);
  assert.match(kinTestText({ result: 'ok', ms: 4000, ready: false, wayMs: 9000 }).join(' '), /^yellow Works\. /);
});

test('light and status card use the same words for the same problem', () => {
  const names = (time, fields) => { const { text, card } = light(time, fields); return [text, card]; };
  for (const problem of Object.values(PROBLEM)) {
    const [text, card] = names('10:05', { state: failed(problem), ...(problem === PROBLEM.NO_KIN && { kins: [], kin: null }) });
    assert.ok(text.includes(card.title) || text.includes(card.sentence.split('. ')[0]), `${card.title} / ${text}`);
  }
  const interrupted = { ...failed(PROBLEM.FAILED), log: [{ ...entry('10:00', 'interrupted'), ms: null }] };
  for (const [time, fields] of [['10:05', { state: interrupted }], ['10:45', {}], ['10:05', { state: null }]]) {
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
});
