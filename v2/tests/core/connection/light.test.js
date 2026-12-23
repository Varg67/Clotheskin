import test from 'node:test';
import assert from 'node:assert/strict';
import { PROBLEM } from '../../../src/core/clock/failures.js';
import { LIGHT, NEEDS_PERSON, REASON, RED_AFTER, SLOW_READ_MS, SLOW_REPLY_MS } from '../../../src/core/connection/config.js';
import { lightOf, lightOfRead, lightOfTest } from '../../../src/core/connection/light.js';

const { GREEN, YELLOW, RED, NONE } = LIGHT;
const GOOD = {
  panel: { ok: true, ms: 200 }, isRunning: true, isAttached: true, lastSend: { ok: true, ms: 9000, problem: null }, failures: 0,
};
const light = (facts) => { const { light: colour, reason } = lightOf({ ...GOOD, ...facts }); return [colour, reason]; };
const failed = (problem, failures = 1) => ({ lastSend: { ok: false, ms: 100, problem }, failures });

test('green only when both ways were quick and worked', () => {
  assert.deepEqual(light({}), [GREEN, REASON.GOOD]);
  assert.deepEqual(light({ panel: { ok: true, ms: SLOW_READ_MS + 1 } }), [YELLOW, REASON.SLOW_READ]);
  assert.deepEqual(light({ lastSend: { ok: true, ms: SLOW_REPLY_MS + 1, problem: null } }), [YELLOW, REASON.SLOW_REPLY]);
  const nearly = { panel: { ok: true, ms: SLOW_READ_MS }, lastSend: { ok: true, ms: SLOW_REPLY_MS, problem: null } };
  assert.deepEqual(light(nearly), [GREEN, REASON.GOOD]);
});

test('every problem of the clock has a light: yellow while it is tried again, red after three or when only the person can mend it', () => {
  assert.deepEqual(NEEDS_PERSON, [PROBLEM.DENIED, PROBLEM.NO_KIN], 'the same words as the clock');
  for (const problem of Object.values(PROBLEM)) {
    const isRed = NEEDS_PERSON.includes(problem);
    assert.deepEqual(light(failed(problem)), [isRed ? RED : YELLOW, problem]);
    assert.deepEqual(light(failed(problem, RED_AFTER - 1)), [isRed ? RED : YELLOW, problem]);
    assert.deepEqual(light(failed(problem, RED_AFTER)), [RED, problem]);
    assert.deepEqual(lightOfTest({ result: problem, ms: 100, ready: false }), { light: isRed ? RED : YELLOW, reason: problem });
  }
});

test('the panel that cannot read is red, whatever the app did; so is a Kin that is not attached', () => {
  const lost = { panel: { ok: false, ms: 8000 } };
  for (const facts of [{}, failed(PROBLEM.SLOW), { lastSend: null }, { isRunning: false }, { isAttached: false }]) {
    assert.deepEqual(light({ ...facts, ...lost }), [RED, REASON.PANEL_LOST]);
  }
  for (const facts of [{}, { lastSend: null }, { isRunning: false }]) {
    assert.deepEqual(light({ ...facts, isAttached: false }), [RED, REASON.NOT_ATTACHED]);
  }
  assert.deepEqual(light({ isAttached: null }), [GREEN, REASON.GOOD], 'the list of Kins did not come yet');
});

test('while sending: no sign of a start, or a damaged record, is yellow and says why', () => {
  assert.deepEqual(light({ lastSend: null, isStartMissing: true }), [YELLOW, REASON.NO_START]);
  assert.deepEqual(light({ lastSend: null, isDamaged: true }), [YELLOW, REASON.DAMAGED]);
  assert.deepEqual(light({ lastSend: null, isDamaged: true, isRunning: false }), [NONE, REASON.OFF]);
  assert.deepEqual(light({ lastSend: null, isStartMissing: true, isAttached: false }), [RED, REASON.NOT_ATTACHED]);
});

test('a save that did not work is trouble of the panel, also when nothing is sent, but it hides nothing worse', () => {
  for (const facts of [{}, { isRunning: false }, { lastSend: null }, failed(PROBLEM.SLOW)]) {
    assert.deepEqual(light({ ...facts, saveFailed: true }), [YELLOW, REASON.NOT_SAVED]);
  }
  assert.deepEqual(light({ ...failed(PROBLEM.SLOW, RED_AFTER), saveFailed: true }), [RED, PROBLEM.SLOW]);
  assert.deepEqual(light({ panel: { ok: false, ms: null }, saveFailed: true }), [RED, REASON.PANEL_LOST]);
});

test('a slow panel hides neither a locked app nor that nothing is sent', () => {
  const slow = { panel: { ok: true, ms: SLOW_READ_MS + 1 } };
  assert.deepEqual(light({ ...slow, ...failed(PROBLEM.DENIED, RED_AFTER), isLocked: true }), [RED, PROBLEM.DENIED]);
  assert.deepEqual(light({ ...slow, isRunning: false }), [NONE, REASON.OFF]);
  assert.deepEqual(light({ ...slow, lastSend: null }), [NONE, REASON.NO_SEND]);
});

test('no light while nothing is known, or nothing is being sent', () => {
  assert.deepEqual(light({ panel: null }), [NONE, REASON.UNKNOWN]);
  assert.deepEqual(light({ lastSend: null }), [NONE, REASON.NO_SEND]);
  assert.deepEqual(light({ isRunning: false }), [NONE, REASON.OFF]);
  assert.deepEqual(light({ isRunning: false, ...failed(PROBLEM.UPDATING, 5) }), [NONE, REASON.OFF], 'nothing is tried again');
});

test('the two tests: a read, and a question to the Kin', () => {
  assert.deepEqual(lightOfRead({ ok: true, ms: 100 }), { light: GREEN, reason: REASON.GOOD });
  assert.deepEqual(lightOfRead({ ok: true, ms: SLOW_READ_MS + 1 }), { light: YELLOW, reason: REASON.SLOW_READ });
  assert.deepEqual(lightOfRead({ ok: false, ms: 1 }), { light: RED, reason: REASON.PANEL_LOST });
  assert.deepEqual(lightOfTest({ result: 'ok', ms: 5000, ready: true }), { light: GREEN, reason: REASON.GOOD });
  assert.deepEqual(lightOfTest({ result: 'ok', ms: SLOW_REPLY_MS + 1, ready: true }), { light: YELLOW, reason: REASON.SLOW_REPLY });
  assert.deepEqual(lightOfTest({ result: 'ok', ms: 5000, ready: false }), { light: YELLOW, reason: REASON.NOT_READY });
});
