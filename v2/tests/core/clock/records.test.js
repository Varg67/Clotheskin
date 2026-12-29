import test from 'node:test';
import assert from 'node:assert/strict';
import { PROBLEM } from '../../../src/core/clock/failures.js';
import { LOCKED_AFTER, LOCKED_WAIT, LOG_LENGTH } from '../../../src/core/clock/config.js';
import { RESULT, closeCutOff, isLocked, personProblem, readState, withEntry, withFailure, withRest, withSending, withoutFailures } from '../../../src/core/clock/records.js';
import { DamagedFile } from '../../../src/core/saved.js';
import { at, next, settings, state } from '../../helpers/clock.js';

test('no file gives the defaults', () => {
  assert.deepEqual(readState(null), {
    v: 1, version: null, tz: null, lastStartAt: null, sending: null, lastSlot: null,
    failures: 0, retrySlot: null, problem: null, restUntil: null, reply: null, log: [],
  });
  readState(null).log.push('x');
  assert.deepEqual(readState(null).log, [], 'the defaults are never shared');
});

test('a damaged file is said to be damaged, never read as empty', () => {
  for (const text of ['', 'x', 'null', '[]', '3', '{}', '{"v":2}', '{"v":1,', '{"v":1,"lastSlot":"2026-12-22T10:16:00.000Z"}', '{"v":1,"restUntil":"2026-12-22T10:16:00.000Z"}', '{"v":1,"failures":-1}', '{"v":1,"problem":"odd"}',
    '{"v":1,"log":{}}', '{"v":1,"log":[null]}', '{"v":1,"sending":{}}', `{"v":1,"sending":{"slot":"${at('10:15')}","at":"${at('10:16')}"}}`, '{"v":1,"reply":{"text":1}}']) {
    assert.throws(() => readState(text), DamagedFile, text);
  }
});

test('a file with fields missing opens with their defaults', () => {
  assert.deepEqual(readState('{"v":1}'), readState(null));
});

test('a send that was cut off counts as a failure, and the state given is left alone', () => {
  const st = state({ sending: { slot: at('10:15'), at: at('10:16'), kinId: 'k1' }, lastSlot: at('10:15'), failures: 1, problem: PROBLEM.SLOW });
  const before = JSON.stringify(st);
  const closed = closeCutOff(st);
  assert.equal(JSON.stringify(st), before);
  assert.deepEqual(closed, {
    ...st, sending: null, failures: 2, problem: PROBLEM.FAILED, retrySlot: at('10:45'),
    log: [{ slot: at('10:15'), at: at('10:16'), ms: null, result: 'interrupted', kinId: 'k1' }],
  });
  assert.equal(next(settings(), closed, '10:20'), at('10:45'));
  assert.equal(closeCutOff(closed), closed, 'nothing to close');
});

/** The record after these results, oldest first, a quarter hour apart from 10:00 on. */
function after(...results) {
  let st = state();
  results.forEach((result, i) => {
    const entry = { slot: new Date(Date.parse(at('10:00')) + i * 15 * 60000).toISOString(), at: at('10:00'), ms: 1, result, kinId: result === RESULT.MISSED ? null : 'k1' };
    if (Object.values(PROBLEM).includes(result)) st = withFailure(st, entry, result);
    else st = result === RESULT.MISSED ? withEntry(st, entry) : withoutFailures(withEntry(st, entry));
  });
  return st;
}
/** Minutes from the last send to the next try. */
const waitOf = (st) => (Date.parse(st.retrySlot) - Date.parse(st.log[0].slot)) / 60000;

test('the safety lock holds from the third failure in a row on, and a reply ends it', () => {
  const { CONNECTION, SLOW, UPDATING } = PROBLEM;
  assert.equal(isLocked(state()), false);
  assert.equal(isLocked(after(CONNECTION, SLOW)), false);
  const locked = after(CONNECTION, SLOW, UPDATING);
  assert.equal(locked.failures, LOCKED_AFTER);
  assert.equal(isLocked(locked), true);
  assert.equal(personProblem(locked), null, 'the way may mend itself');
  assert.equal(isLocked(after(CONNECTION, SLOW, RESULT.OK, UPDATING)), false, 'three, but not in a row');
  assert.equal(isLocked(after(CONNECTION, SLOW, SLOW, RESULT.DISCARDED)), false, 'a reply that is thrown away is a reply');
  assert.equal(isLocked(withoutFailures(locked)), false, 'a new count');
});

test('a problem that only the person can mend locks at once, and no other failure after it hides it', () => {
  const { CONNECTION, DENIED, NO_KIN } = PROBLEM;
  for (const problem of [DENIED, NO_KIN]) {
    for (const st of [after(problem), after(problem, CONNECTION), after(problem, RESULT.MISSED, CONNECTION), after(CONNECTION, problem)]) {
      assert.deepEqual([isLocked(st), personProblem(st), waitOf(st)], [true, problem, LOCKED_WAIT]);
    }
    assert.equal(isLocked(after(problem, RESULT.OK, CONNECTION)), false, 'one from before the last reply');
  }
  assert.equal(personProblem(after(DENIED, CONNECTION, NO_KIN)), NO_KIN, 'the latest');
  assert.equal(personProblem(after(DENIED, ...Array(LOG_LENGTH).fill(CONNECTION))), null, 'out of the log');
});

test('the third wait is an hour, and so is every one while locked', () => {
  const { CONNECTION, UPDATING } = PROBLEM;
  const waits = (problem) => [1, 2, 3, 4].map((n) => waitOf(after(...Array(n).fill(problem))));
  assert.deepEqual(waits(CONNECTION), [15, 30, 60, 60]);
  assert.deepEqual(waits(UPDATING), [30, 60, 60, 60]);
});

test('a try that was cut off while locked is one more failure, and keeps the lock', () => {
  const locked = after(PROBLEM.DENIED);
  const closed = closeCutOff({ ...locked, sending: { slot: at('11:00'), at: at('11:01'), kinId: 'k1' }, lastSlot: at('11:00') });
  assert.deepEqual([closed.failures, isLocked(closed), personProblem(closed), closed.retrySlot], [2, true, PROBLEM.DENIED, at('12:00')]);
});

test('an open send holds the Kin that was asked, or null when none was chosen', () => {
  for (const kinId of ['k1', null]) {
    const sending = { slot: at('10:15'), at: at('10:16'), kinId };
    assert.deepEqual(readState(JSON.stringify({ v: 1, sending })).sending, sending);
  }
});

test('the log says which Kin each send asked, or null, and an entry without it is damaged', () => {
  const entry = { slot: at('10:15'), at: at('10:16'), ms: 1, result: RESULT.OK };
  const file = (more) => JSON.stringify({ v: 1, log: [{ ...entry, ...more }] });
  for (const kinId of ['k1', null]) assert.deepEqual(readState(file({ kinId })).log, [{ ...entry, kinId }]);
  for (const more of [{}, { kinId: '' }, { kinId: 7 }]) assert.throws(() => readState(file(more)), DamagedFile, JSON.stringify(more));
  const none = closeCutOff(state({ sending: { slot: at('10:15'), at: at('10:16'), kinId: null } }));
  assert.equal(none.log[0].kinId, null);
});

test('a record from before the rest stays valid', () => {
  const old = { ...state({ lastSlot: at('10:00') }) };
  delete old.restUntil;
  assert.deepEqual(readState(JSON.stringify(old)), { ...old, restUntil: null });
});

test('a rest ends at the first quarter hour at or after the hour it is given', () => {
  const until = (time) => withRest(state(), time).restUntil;
  assert.equal(until(at('17:20')), at('17:30'));
  assert.equal(until(at('17:30')), at('17:30'));
  assert.equal(until(at('17:30:01')), at('17:45'));
  assert.equal(until(null), null);
  assert.equal(withRest(withRest(state(), at('17:30')), null).restUntil, null);
});

test('a send ends the rest when it goes out, whatever comes of it, and so does a new count', () => {
  const sending = { slot: at('10:15'), at: at('10:16'), kinId: 'k1' };
  const resting = state({ lastSlot: at('10:00'), restUntil: at('17:30') });
  assert.deepEqual(withSending(resting, sending), { ...resting, lastSlot: at('10:15'), restUntil: null, sending });
  const failed = withFailure(resting, { slot: at('10:15'), at: at('10:16'), ms: 1, result: PROBLEM.SLOW, kinId: 'k1' }, PROBLEM.SLOW);
  assert.deepEqual([failed.restUntil, failed.retrySlot], [null, at('10:30')], 'never a rest and a retry together');
  assert.equal(closeCutOff({ ...resting, sending }).restUntil, null);
  assert.equal(withoutFailures(resting).restUntil, null);
});
