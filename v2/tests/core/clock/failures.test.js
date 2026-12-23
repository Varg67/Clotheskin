import test from 'node:test';
import assert from 'node:assert/strict';
import { PROBLEM, classify, retryAfter } from '../../../src/core/clock/failures.js';

test('waits 15, 30, then 60 minutes; an update starts at 30; no access waits 60', () => {
  const waits = (problem) => [1, 2, 3, 9].map((n) => retryAfter(problem, n));
  assert.deepEqual(waits(PROBLEM.CONNECTION), [15, 30, 60, 60]);
  assert.deepEqual(waits(PROBLEM.UPDATING), [30, 60, 60, 60]);
  assert.deepEqual(waits(PROBLEM.DENIED), [60, 60, 60, 60]);
});

test('a Kin that is not attached waits an hour, like no access', () => {
  assert.deepEqual([1, 2, 3].map((n) => retryAfter(PROBLEM.NO_KIN, n)), [60, 60, 60]);
});

test('every kind of failure has its problem', () => {
  const cases = [
    [{ offline: true }, PROBLEM.CONNECTION], [{ status: 502 }, PROBLEM.UPDATING], [{ status: 503 }, PROBLEM.UPDATING],
    [{ status: 429 }, PROBLEM.BUSY], [{ timedOut: true }, PROBLEM.SLOW], [{ status: 504 }, PROBLEM.SLOW],
    [{ status: 401 }, PROBLEM.DENIED], [{ status: 403 }, PROBLEM.DENIED], [{ noKin: true }, PROBLEM.NO_KIN],
    [{ status: 404 }, PROBLEM.FAILED], [{ empty: true }, PROBLEM.EMPTY], [{ status: 500 }, PROBLEM.FAILED],
    [{ status: 400 }, PROBLEM.FAILED], [{}, PROBLEM.FAILED],
  ];
  for (const [failure, problem] of cases) assert.equal(classify(failure), problem, JSON.stringify(failure));
});
