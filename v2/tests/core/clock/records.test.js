import test from 'node:test';
import assert from 'node:assert/strict';
import { PROBLEM } from '../../../src/core/clock/failures.js';
import { closeCutOff, readSettings, readState } from '../../../src/core/clock/records.js';
import { DamagedFile } from '../../../src/core/saved.js';
import { at, next, settings, state } from '../../helpers/clock.js';

test('no file gives the defaults', () => {
  assert.deepEqual(readSettings(null), { v: 1, kinId: null, run: 'stopped', intervalMin: 30, since: null, changedAt: null });
  assert.deepEqual(readState(null), {
    v: 1, version: null, tz: null, lastStartAt: null, sending: null, lastSlot: null,
    failures: 0, retrySlot: null, problem: null, reply: null, log: [],
  });
  readState(null).log.push('x');
  assert.deepEqual(readState(null).log, [], 'the defaults are never shared');
});

test('a damaged file is said to be damaged, never read as empty', () => {
  for (const text of ['', 'x', 'null', '[]', '3', '{}', '{"v":2}', '{"v":1,"run":"on"}', '{"v":1,"intervalMin":20}',
    '{"v":1,"since":"soon"}', '{"v":1,"changedAt":5}', '{"v":1,"kinId":7}']) {
    assert.throws(() => readSettings(text), DamagedFile, text);
  }
  for (const text of ['', '{"v":1,', '{"v":1,"lastSlot":"2026-12-22T10:16:00.000Z"}', '{"v":1,"failures":-1}', '{"v":1,"problem":"odd"}',
    '{"v":1,"log":{}}', '{"v":1,"log":[null]}', '{"v":1,"sending":{}}', '{"v":1,"reply":{"text":1}}']) {
    assert.throws(() => readState(text), DamagedFile, text);
  }
});

test('a file with fields missing opens with their defaults', () => {
  const old = readSettings(`{"v":1,"kinId":"k1","run":"running","intervalMin":15,"since":"${at('10:00')}"}`);
  assert.deepEqual(old, settings({ intervalMin: 15, since: at('10:00') }), 'a settings file from before changedAt');
  assert.equal(next(old, state(), '10:05'), at('10:15'));
  assert.deepEqual(readState('{"v":1}'), readState(null));
});

test('a send that was cut off counts as a failure, and the state given is left alone', () => {
  const st = state({ sending: { slot: at('10:15'), at: at('10:16') }, lastSlot: at('10:15'), failures: 1, problem: PROBLEM.SLOW });
  const before = JSON.stringify(st);
  const closed = closeCutOff(st);
  assert.equal(JSON.stringify(st), before);
  assert.deepEqual(closed, {
    ...st, sending: null, failures: 2, problem: PROBLEM.FAILED, retrySlot: at('10:45'),
    log: [{ slot: at('10:15'), at: at('10:16'), ms: null, result: 'interrupted' }],
  });
  assert.equal(next(settings(), closed, '10:20'), at('10:45'));
  assert.equal(closeCutOff(closed), closed, 'nothing to close');
});
