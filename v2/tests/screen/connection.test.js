// The traffic light and the tests in words, one state at a time. The page itself is tested in screen.browser.cjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROBLEM } from '../../src/core/clock/failures.js';
import { readSettings, readState } from '../../src/core/clock/records.js';
import { lightOf } from '../../src/core/connection/light.js';
import { kinTestText, lightText, panelTestText, replyLine } from '../../src/screen/connection-texts.js';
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
    kins: [KIN], kin: KIN, kinId: 'k1', readAt: ms(time), now: ms(time), ping: { ok: true, ms: 100 }, times: timesIn('UTC'), ...rest,
  };
  const facts = factsOf(view);
  const shown = lightOf(facts);
  return { light: shown.light, text: lightText(shown.reason, facts, view).join(': '), reply: replyLine(view, facts) };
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
  assert.deepEqual([often.light, often.text], ['red', 'Sends are failing: 4 in a row. Kindroid is in maintenance or updating a model. The app tries again at 10:15.']);
});

test('the light says nothing about sends that do not count now', () => {
  assert.equal(light('10:05').light, 'green');
  assert.equal(light('10:05', { settings: { since: at('10:04') }, state: failed(PROBLEM.SLOW, 5) }).light, 'none', 'from before Play');
  assert.equal(light('10:05', { settings: { run: 'stopped' } }).light, 'none');
  assert.equal(light('10:05', { settings: { run: 'paused' }, state: failed(PROBLEM.SLOW, 5) }).light, 'none');
  assert.equal(light('10:05', { state: failed(PROBLEM.NO_KIN) }).light, 'none', 'attached again since then');
  assert.equal(light('10:45').light, 'none', 'no sign of the last start');
  assert.equal(light('10:05', { state: { log: [] } }).light, 'none');
  assert.equal(light('10:05', { state: null }).light, 'none', 'a damaged record');
  assert.equal(light('10:05', { settings: null, state: null }).light, 'none');
  assert.equal(light('10:05', { ping: null }).light, 'none');
  assert.equal(light('10:05', { state: { log: [entry('10:00', 'discarded')] } }).light, 'green', 'thrown away, but it came');
  assert.equal(light('10:05', { state: { ...failed(PROBLEM.FAILED), log: [{ ...entry('10:00', 'interrupted'), ms: null }] } }).light, 'yellow');
});

test('a Kin that is gone is red, one that was not chosen yet is not', () => {
  const gone = light('10:05', { kins: [], kin: null });
  assert.match(`${gone.light} ${gone.text}`, /^red No Kin to ask: The Kin was detached from this app or deleted\./);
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

test('the Kin test is closed from two minutes before a start until the latest moment it may come', () => {
  const until = (time, lastStartAt = null) => {
    const end = closedUntil({ now: Date.parse(`2026-12-22T${time}Z`), state: { lastStartAt } });
    return end && new Date(end).toISOString().slice(11, 16);
  };
  assert.deepEqual(['10:12:59.999', '10:13:00', '10:15:00', '10:16:59.999', '10:17:00', '10:27:59.999', '10:59:00'].map((time) => until(time)),
    [null, '10:17', '10:17', '10:17', null, null, '11:02']);
  assert.equal(until('10:15:40', '2026-12-22T10:15:30.000Z'), null, 'its start was seen');
  assert.equal(until('10:15:40', '2026-12-22T10:14:59.000Z'), '10:17', 'that was the start before');
  assert.equal(until('10:28:00', '2026-12-22T10:15:30.000Z'), '10:32', 'the next one is near');
});

test('the results of the tests begin with a word, never colour alone', () => {
  assert.match(panelTestText({ ok: true, ms: 120 }).join(' '), /^green Good\. .*120 ms/);
  assert.match(panelTestText({ ok: true, ms: 2600 }).join(' '), /^yellow Slow\. .*2\.6 s/);
  assert.match(panelTestText({ ok: false, ms: null }).join(' '), /^red Failed\. /);
  for (const result of Object.values(PROBLEM)) assert.match(kinTestText({ result, ms: 1, ready: false, wayMs: 9 })[1], /^Failed\. \w/);
  assert.match(kinTestText({ result: 'ok', ms: 45000, ready: true, wayMs: 60000 }).join(' '), /^yellow Slow\. The Kin replied in 45 s/);
  assert.match(kinTestText({ result: 'ok', ms: 4000, ready: false, wayMs: 9000 }).join(' '), /^yellow Works\. /);
});
