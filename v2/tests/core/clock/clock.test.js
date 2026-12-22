// The rules of the clock, one by one. Whole days of them are in tests/run/days.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  INTERVALS, PROBLEM, classify, closeCutOff, isDue, missedSends, nextSlot, readSettings, readState,
  retryAfter, slotOf,
} from '../../../src/core/clock/clock.js';
import { DamagedFile } from '../../../src/core/saved.js';
import { VERSION } from '../../../src/core/version.js';

const at = (time) => `2026-12-22T${time.length === 5 ? `${time}:00` : time}.000Z`;
const settings = (fields) => ({ ...readSettings(null), run: 'running', kinId: 'k1', since: at('09:50'), ...fields });
const state = (fields) => ({ ...readState(null), ...fields });
const next = (s, st, time) => nextSlot(s, st, new Date(at(time)));
const due = (s, st, time) => isDue(s, st, new Date(at(time)));

test('the version is the one of package.json', () => {
  assert.equal(JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')).version, VERSION);
});

test('a start belongs to the quarter hour before it', () => {
  assert.equal(slotOf(new Date(at('10:16'))), at('10:15'));
  assert.equal(slotOf(new Date(at('10:15'))), at('10:15'));
  assert.equal(slotOf(at('10:14:59')), at('10:00'));
});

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

test('paused and stopped never send', () => {
  for (const run of ['paused', 'stopped']) {
    assert.equal(next(settings({ run, changedAt: at('10:00') }), state(), '10:15'), null);
    assert.equal(due(settings({ run }), state(), '10:15'), false);
  }
});

test('the first send after Play is the first quarter hour after it', () => {
  assert.equal(next(settings(), state(), '09:51'), at('10:00'));
  assert.equal(next(settings({ since: at('10:15') }), state(), '10:15'), at('10:30'));
  assert.equal(next(settings({ since: at('10:20') }), state({ lastSlot: at('10:15'), retrySlot: at('11:15') }), '10:21'), at('10:30'),
    'Play and Resume leave an earlier send and its waiting behind');
  assert.equal(due(settings({ since: at('10:15:30') }), state(), '10:16'), false);
});

test('then every interval counts from the last send, so the slider applies at once', () => {
  for (const intervalMin of INTERVALS) {
    const slot = next(settings({ intervalMin }), state({ lastSlot: at('10:00') }), '10:05');
    assert.equal(Date.parse(slot) - Date.parse(at('10:00')), intervalMin * 60000);
  }
});

test('after the slider moved, the next send is never before the next quarter hour', () => {
  const moved = (fields, st) => next(settings(fields), state({ lastSlot: at('10:00'), ...st }), '10:41');
  assert.equal(moved({ intervalMin: 15, changedAt: at('10:40') }), at('10:45'), 'moved from 1 h to 15 min');
  assert.equal(moved({ intervalMin: 60, changedAt: at('10:40') }), at('11:00'), 'the later of the two');
  assert.equal(moved({ intervalMin: 15, changedAt: at('09:58') }), at('10:15'), 'a change before the last send');
  assert.equal(moved({ intervalMin: 15 }), at('10:15'), 'never changed');
  assert.equal(moved({ intervalMin: 15, changedAt: at('10:40') }, { retrySlot: at('10:30') }), at('10:45'), 'also a retry');
  assert.equal(moved({ intervalMin: 15, changedAt: at('10:20') }, { retrySlot: at('11:00') }), at('11:00'), 'a retry still ahead keeps its time');
  assert.equal(moved({ since: at('10:05'), changedAt: at('10:40') }), at('10:45'), 'also the first send');
});

test('a slider moved at 10:15:30 promises 10:30, and a start delayed to 10:16 keeps that', () => {
  const s = settings({ intervalMin: 15, changedAt: at('10:15:30') });
  const st = state({ lastSlot: at('10:00') });
  assert.equal(next(s, st, '10:15:31'), at('10:30'));
  assert.equal(due(s, st, '10:16'), false);
  assert.equal(due(s, st, '10:30'), true);
});

test('a phone up to 15 minutes ahead: its times count as they are', () => {
  const st = state({ lastSlot: at('09:00') });
  const played = settings({ intervalMin: 60, since: at('10:15:05') }); // tapped at 10:14:58, 7 s ahead
  assert.equal(next(played, st, '10:14:58'), at('10:30'));
  assert.equal(due(played, st, '10:15'), false);
  assert.equal(due(played, st, '10:30'), true);
  const moved = settings({ intervalMin: 15, since: at('08:50'), changedAt: at('10:29') });
  assert.equal(due(moved, st, '10:15'), false);
  assert.equal(due({ ...moved, changedAt: at('10:31') }, st, '10:15'), true, 'further ahead it is ignored');
  assert.equal(due({ ...played, since: at('10:31') }, st, '10:15'), true);
});

test('a phone a little behind the run still shows the right next send', () => {
  const st = state({ lastSlot: at('10:15') });
  assert.equal(next(settings({ intervalMin: 60 }), st, '10:14:50'), at('11:15'));
  assert.equal(next(settings(), { ...st, retrySlot: at('11:15') }, '10:14:50'), at('11:15'), 'nor a retry after an hour');
});

test('a problem decides when to try again, whatever the slider says', () => {
  const waiting = state({ lastSlot: at('10:00'), retrySlot: at('10:30'), failures: 2, problem: PROBLEM.CONNECTION });
  for (const intervalMin of INTERVALS) assert.equal(next(settings({ intervalMin }), waiting, '10:05'), at('10:30'));
});

test('due once per quarter hour, and an overdue send still goes out', () => {
  const s = settings({ intervalMin: 15 });
  assert.equal(due(s, state({ lastSlot: at('10:15') }), '10:16'), false, 'the same quarter hour');
  assert.equal(due(s, state({ lastSlot: at('10:15'), retrySlot: at('10:00') }), '10:16'), false, 'whatever else is saved');
  assert.equal(due(s, state({ lastSlot: at('10:15') }), '10:30'), true);
  assert.equal(due(s, state({ lastSlot: at('10:15') }), '15:31'), true);
});

test('missed sends are counted by the chosen interval', () => {
  const missed = (intervalMin, lastSlot, time) => missedSends(settings({ intervalMin }), state({ lastSlot }), new Date(at(time)));
  assert.equal(missed(15, at('10:15'), '10:31'), 0);
  assert.equal(missed(15, at('10:15'), '10:46'), 1);
  assert.equal(missed(60, at('10:00'), '11:46'), 0, 'late, not lost');
  assert.equal(missed(60, at('10:00'), '15:01'), 4);
  assert.equal(missed(30, null, '11:00'), 2, 'nothing started since Play');
  assert.equal(missed(30, at('15:00'), '11:00'), 0, 'the clock went back');
});

test('a slider moved to a shorter interval invents no missed sends', () => {
  const s = settings({ intervalMin: 15, changedAt: at('10:40') });
  assert.equal(missedSends(s, state({ lastSlot: at('10:00') }), new Date(at('10:46'))), 0);
});

test('a stored time in the future never blocks sending', () => {
  const later = '2027-03-01T10:00:00.000Z';
  assert.equal(due(settings(), state({ lastSlot: later }), '10:15'), true);
  assert.equal(due(settings(), state({ lastSlot: later, retrySlot: later }), '10:15'), true);
  assert.equal(due(settings(), state({ lastSlot: at('10:00'), retrySlot: later }), '11:00'), true);
  assert.equal(due(settings({ since: later }), state(), '10:15'), true);
  assert.equal(due(settings({ since: later }), state({ lastSlot: at('10:00') }), '10:15'), false, 'and keeps the interval');
  assert.equal(due(settings({ since: later }), state({ lastSlot: at('10:00') }), '10:30'), true);
  assert.equal(due(settings({ changedAt: later }), state({ lastSlot: at('10:00') }), '10:30'), true);
  assert.equal(next(settings({ since: at('10:20') }), state({ lastSlot: later }), '10:21'), at('10:30'), 'a Play after it counts');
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

test('waits 15, 30, then 60 minutes; an update starts at 30; no access waits 60', () => {
  const waits = (problem) => [1, 2, 3, 9].map((n) => retryAfter(problem, n));
  assert.deepEqual(waits(PROBLEM.CONNECTION), [15, 30, 60, 60]);
  assert.deepEqual(waits(PROBLEM.UPDATING), [30, 60, 60, 60]);
  assert.deepEqual(waits(PROBLEM.DENIED), [60, 60, 60, 60]);
});

test('every kind of failure has its problem', () => {
  const cases = [
    [{ offline: true }, PROBLEM.CONNECTION], [{ status: 502 }, PROBLEM.UPDATING], [{ status: 503 }, PROBLEM.UPDATING],
    [{ status: 429 }, PROBLEM.BUSY], [{ timedOut: true }, PROBLEM.SLOW], [{ status: 504 }, PROBLEM.SLOW],
    [{ status: 401 }, PROBLEM.DENIED], [{ status: 403 }, PROBLEM.DENIED], [{ noKin: true }, PROBLEM.NO_KIN],
    [{ status: 404 }, PROBLEM.NO_KIN], [{ empty: true }, PROBLEM.EMPTY], [{ status: 500 }, PROBLEM.FAILED],
    [{ status: 400 }, PROBLEM.FAILED], [{}, PROBLEM.FAILED],
  ];
  for (const [failure, problem] of cases) assert.equal(classify(failure), problem, JSON.stringify(failure));
});

test('what the panel promises at any moment is when the run sends, also with a phone 14 minutes ahead or 1 behind', () => {
  const minute = (n) => new Date(Date.parse(at('10:00')) + n * 60000);
  const check = (intervalMin, change, ahead, tap) => {
    const st = state({ lastSlot: slotOf(minute(tap - 2)) }); // every start comes 2 minutes late
    const s = settings({ intervalMin, [change]: minute(tap + ahead).toISOString() });
    const promised = nextSlot(s, st, minute(tap + ahead));
    const starts = [0, 1, 2, 3, 4, 5, 6].map((n) => minute((Math.floor(tap / 15) + n) * 15 + 2));
    const sent = starts.find((start) => isDue(s, st, start));
    assert.equal(sent && slotOf(sent), promised, `${change} at minute ${tap}, ${ahead} ahead, every ${intervalMin}`);
  };
  for (const intervalMin of INTERVALS) for (const ahead of [-1, 0, 1, 14]) for (let tap = 1; tap < 60; tap += 1) {
    check(intervalMin, 'since', ahead, tap);
    check(intervalMin, 'changedAt', ahead, tap);
  }
});
