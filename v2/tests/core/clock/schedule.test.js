// The rules of the clock, one by one. Whole days of them are in tests/run/days.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { INTERVALS, REST_MAX } from '../../../src/core/clock/config.js';
import { PROBLEM } from '../../../src/core/clock/failures.js';
import { countedSince, isDue, isNewCount, isResting, missedSends, nextSlot, slotOf } from '../../../src/core/clock/schedule.js';
import { at, due, next, settings, state } from '../../helpers/clock.js';

test('a start belongs to the quarter hour before it', () => {
  assert.equal(slotOf(new Date(at('10:16'))), at('10:15'));
  assert.equal(slotOf(new Date(at('10:15'))), at('10:15'));
  assert.equal(slotOf(at('10:14:59')), at('10:00'));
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
  const moved = (changedAt) => settings({ intervalMin: 15, since: at('08:50'), changedAt });
  assert.equal(due(moved(at('10:29')), st, '10:15'), false);
  assert.equal(due(moved(at('10:31')), st, '10:15'), true, 'further ahead it is ignored');
  assert.equal(due(settings({ intervalMin: 60, since: at('10:31') }), st, '10:15'), true);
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

test('while nothing is sent, nothing is missed', () => {
  for (const run of ['paused', 'stopped']) assert.equal(missedSends(settings({ run }), state(), new Date(at('15:01'))), 0);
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

test('a new count: the last send was before another Kin or a Play after Stop', () => {
  const isNew = (since, lastSlot, time = '10:50') => isNewCount(settings({ since }), state({ lastSlot }), new Date(at(time)));
  assert.equal(isNew(at('10:46'), at('10:45')), true, 'also in the same quarter hour');
  assert.equal(isNew(at('10:45'), at('10:45')), true);
  assert.equal(isNew(at('10:44'), at('10:45')), false);
  assert.equal(isNew(at('11:05'), at('10:45')), true, 'a phone that is ahead');
  assert.equal(isNew(at('11:06'), at('10:45')), false, 'too far ahead to be believed');
  assert.equal(isNew(null, at('10:45')), false);
  assert.equal(isNew(at('10:46'), null), false, 'nothing was sent, so nothing is left behind');
  assert.equal(isNew(at('10:46'), '2027-03-01T10:00:00.000Z'), false, 'a last send that cannot be right tells nothing');
});

// Each kind of time comes from two files (settings.js)

/** The same for a time in the one file and in the other. */
function inEither(times, check) {
  check(times);
  check([...times].reverse());
}

test('of two times the later one counts, whichever file it is in', () => {
  const st = state({ lastSlot: at('10:15'), retrySlot: at('11:15'), failures: 3 });
  inEither([at('09:50'), at('10:20')], (since) => {
    assert.equal(countedSince(settings({ since }), new Date(at('10:21'))), at('10:20'));
    assert.equal(next(settings({ since }), st, '10:21'), at('10:30'), 'another Kin, or a Play after Stop');
  });
  inEither([at('10:16'), at('10:40')], (changedAt) => {
    assert.equal(next(settings({ intervalMin: 15, changedAt }), state({ lastSlot: at('10:15') }), '10:41'), at('10:45'), 'a Play after Pause, or the slider');
  });
});

test('one time alone counts, and with none the count began before all that is known', () => {
  const since = (times) => countedSince(settings({ since: times }), new Date(at('10:21')));
  inEither([null, at('10:20')], (times) => assert.equal(since(times), at('10:20')));
  assert.equal(since([null, null]), null);
});

test('a time from a wrong clock in one file never hides the good one in the other', () => {
  const st = state({ lastSlot: at('10:15'), retrySlot: at('11:15'), failures: 3 });
  inEither([at('11:20'), at('10:20')], (since) => { // a Kin chosen on a phone that is an hour fast, then Stop and Play on a right one
    const s = settings({ since });
    assert.equal(countedSince(s, new Date(at('10:21'))), at('10:20'));
    assert.equal(isNewCount(s, st, new Date(at('10:21'))), true);
    assert.equal(next(s, st, '10:21'), at('10:30'));
  });
  inEither([at('11:40'), at('10:40')], (changedAt) => {
    assert.equal(next(settings({ intervalMin: 15, changedAt }), state({ lastSlot: at('10:15') }), '10:41'), at('10:45'));
  });
  const wrong = [at('11:20'), '2027-03-01T10:00:00.000Z'];
  assert.equal(countedSince(settings({ since: wrong }), new Date(at('10:21'))), null, 'two wrong ones say nothing');
  assert.equal(countedSince(settings({ since: [at('10:36'), at('10:20')] }), new Date(at('10:21'))), at('10:36'), 'a phone that is a little ahead');
});

// The rest: from a send at 10:15 on, until 17:30

const RESTING = state({ lastSlot: at('10:15'), restUntil: at('17:30') });
const rests = (s, st, time) => isResting(s, st, new Date(at(time)));

test('nothing is asked until the rest is over, whatever the interval, and none of it is missed', () => {
  for (const intervalMin of INTERVALS) {
    const s = settings({ intervalMin });
    assert.equal(next(s, RESTING, '10:20'), at('17:30'));
    assert.deepEqual(['10:30', '17:15'].map((time) => due(s, RESTING, time)), [false, false]);
    assert.equal(due(s, RESTING, '17:31'), true);
    assert.equal(missedSends(s, RESTING, new Date(at('17:31'))), 0);
  }
  const s = settings({ intervalMin: 15 });
  assert.equal(next(s, state({ lastSlot: at('10:15'), restUntil: at('10:30') }), '10:20'), at('10:30'));
  assert.equal(missedSends(s, RESTING, new Date(at('18:16'))), 3, 'only what came after it');
});

test('the next send is at the end of the rest, also when the interval is over earlier or later', () => {
  const short = state({ lastSlot: at('10:15'), restUntil: at('10:45') });
  assert.equal(next(settings({ intervalMin: 60 }), short, '10:20'), at('10:45'), 'the interval would be over later');
  assert.equal(next(settings({ intervalMin: 15 }), short, '10:20'), at('10:45'), 'or earlier');
});

test('a retry comes before a rest', () => {
  assert.equal(next(settings(), { ...RESTING, retrySlot: at('10:45') }, '10:20'), at('10:45'));
  assert.equal(rests(settings(), { ...RESTING, retrySlot: at('10:45') }, '10:20'), false);
});

test('a new count ends a rest; a pause and the slider keep it', () => {
  const played = settings({ since: at('13:05') }); // also Stop and Play, or another Kin
  assert.equal(next(played, RESTING, '13:06'), at('13:15'));
  assert.equal(rests(played, RESTING, '13:06'), false);
  assert.equal(rests(settings({ since: at('17:32') }), RESTING, '17:20'), false, 'also by a phone that is ahead, near the end');
  const kept = settings({ changedAt: at('13:20') });
  assert.equal(next(kept, RESTING, '13:21'), at('17:30'));
  assert.equal(rests(kept, RESTING, '13:21'), true);
  assert.equal(next(settings({ changedAt: at('19:05') }), RESTING, '19:06'), at('19:15'), 'a pause that lasted longer');
});

test('resting: from the send that began it until its end, and only while the app runs', () => {
  assert.deepEqual(['10:16', '17:29:59', '17:30', '17:32'].map((time) => rests(settings(), RESTING, time)), [true, true, false, false]);
  assert.equal(rests(settings(), state({ lastSlot: at('10:15') }), '10:16'), false);
  for (const run of ['paused', 'stopped']) assert.equal(rests(settings({ run }), RESTING, '10:16'), false);
});

test('a rest from a wrong clock never holds the app', () => {
  const start = Date.parse(at('10:15'));
  const after = (minutes) => new Date(start + minutes * 60000).toISOString();
  const longest = state({ lastSlot: at('10:15'), restUntil: after(REST_MAX) });
  assert.equal(next(settings(), longest, '10:15'), after(REST_MAX));
  assert.equal(next(settings(), longest, '10:00'), after(REST_MAX), 'the clock is a little behind the one before');
  const tooFar = state({ lastSlot: at('10:15'), restUntil: after(REST_MAX + 30) });
  assert.equal(next(settings(), tooFar, '10:20'), at('10:45'));
  assert.equal(rests(settings(), tooFar, '10:20'), false);
  const jumped = { lastSlot: '2026-12-25T10:15:00.000Z', restUntil: '2026-12-25T17:30:00.000Z' }; // three days ahead, and back
  assert.equal(due(settings(), state(jumped), '10:30'), true);
  assert.equal(rests(settings(), state(jumped), '10:30'), false);
});
