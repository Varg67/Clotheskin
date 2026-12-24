// Whole days of the app with a simulated clock: every interval, every button, every problem, outages and lost starts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { INTERVALS } from '../../src/core/clock/config.js';
import { PROBLEM } from '../../src/core/clock/failures.js';
import { RESULT } from '../../src/core/clock/records.js';
import { slotOf } from '../../src/core/clock/schedule.js';
import { OFFLINE, createKindroid, failure, status } from '../helpers/fake-kindroid.js';

const at = (time, day = 22) => `2026-12-${day}T${time.length === 5 ? `${time}:00` : time}.000Z`;
const MINUTE = 60000;
const slotsOf = (world) => world.asks.map((ask) => slotOf(ask.at));
const minutesBetween = (slots) => slots.slice(1).map((slot, i) => (Date.parse(slot) - Date.parse(slots[i])) / MINUTE);
const playing = (intervalMin, options) => {
  const world = createKindroid(at('09:50'), options);
  world.play({ intervalMin });
  return world;
};
const results = (world) => world.state().log.map((entry) => entry.result).reverse();

test('every interval over 3 days sends in its rhythm, never two in one quarter hour', async () => {
  for (const intervalMin of INTERVALS) {
    const world = playing(intervalMin);
    await world.runUntil(at('09:50', 25));
    assert.equal(world.asks.length, 3 * 24 * 60 / intervalMin, `${intervalMin} min`);
    assert.equal(slotsOf(world)[0], at('10:00'));
    assert.ok(minutesBetween(slotsOf(world)).every((gap) => gap === intervalMin));
    assert.ok(world.ends.every((end) => end.ok));
    assert.equal(world.state().log.length, 24);
    assert.ok(world.writes.length === 2 * world.asks.length, 'a start that does not send writes nothing');
  }
});

test('every change of the slider counts from the last send', async () => {
  for (const from of INTERVALS) for (const to of INTERVALS) for (const minute of [1, 14, 16, 29, 44, 46, 59]) {
    const world = playing(from);
    await world.runUntil(at('13:00'));
    const last = Date.parse(slotsOf(world).at(-1));
    const movedAt = Date.parse(at('13:00')) + minute * MINUTE;
    await world.runUntil(new Date(movedAt).toISOString());
    const before = slotsOf(world);
    const lastSend = Math.max(last, Date.parse(before.at(-1)));
    world.slide(to);
    await world.runUntil(at('17:00'));
    const next = Date.parse(slotsOf(world)[before.length]);
    const firstStart = Math.ceil(movedAt / (15 * MINUTE)) * 15 * MINUTE;
    assert.equal(next, Math.max(lastSend + to * MINUTE, firstStart), `${from} to ${to} at 13:${minute}`);
    assert.ok(minutesBetween(slotsOf(world).slice(before.length)).every((gap) => gap === to));
    assert.ok(!results(world).includes(RESULT.MISSED), 'and nothing counts as missed');
  }
});

test('Pause and Stop at any minute send nothing more; Play later than the next send starts at the next quarter hour', async () => {
  for (const run of ['paused', 'stopped']) for (let minute = 0; minute < 60; minute += 1) {
    const world = playing(15);
    await world.runUntil(new Date(Date.parse(at('11:00')) + minute * MINUTE).toISOString());
    world.set({ run });
    const count = world.asks.length;
    const writes = world.writes.length;
    await world.runUntil(at('14:07'));
    assert.equal(world.asks.length, count);
    assert.equal(world.writes.length, writes);
    if (run === 'paused') world.resume(); else world.play();
    await world.runUntil(at('14:40'));
    assert.deepEqual(slotsOf(world).slice(count), [at('14:15'), at('14:30')]);
    assert.ok(!results(world).includes(RESULT.MISSED), 'time that was paused is not missed');
  }
});

// Every hour, last send 10:00, paused at 10:20. `then` may do more; returns the quarter hours of the sends after that.
async function pausedAt1020(then, { before = () => {}, until = at('13:10'), started = at('09:50') } = {}) {
  const world = createKindroid(started);
  world.play({ intervalMin: 60 });
  before(world);
  await world.runUntil(at('10:20'));
  const count = world.asks.length;
  world.set({ run: 'paused' });
  await then(world);
  await world.runUntil(until);
  assert.ok(!results(world).includes(RESULT.MISSED), 'a pause misses nothing');
  return slotsOf(world).slice(count);
}

test('Pause keeps the rhythm, Stop ends the count', async () => {
  const playAt = (time) => async (world) => { await world.runUntil(at(time)); world.resume(); };
  assert.deepEqual(await pausedAt1020(playAt('10:40')), [at('11:00'), at('12:00'), at('13:00')]);
  assert.deepEqual(await pausedAt1020(playAt('12:40'), { until: at('14:00') }), [at('12:45'), at('13:45')]);
  const stopThenPlay = async (world) => { await world.runUntil(at('10:30:30')); world.set({ run: 'stopped' }); await world.runUntil(at('10:40')); world.play(); };
  assert.deepEqual(await pausedAt1020(stopThenPlay), [at('10:45'), at('11:45'), at('12:45')], 'Pause and then Stop is a Stop');
  const slide = async (world) => { await world.runUntil(at('10:22')); world.slide(30); await playAt('10:24')(world); };
  assert.deepEqual(await pausedAt1020(slide, { until: at('11:10') }), [at('10:30'), at('11:00')], 'the slider moved while paused');
  const days = async (world) => { await world.runUntil(at('10:40', 25)); world.resume(); };
  assert.deepEqual(await pausedAt1020(days, { until: at('12:00', 25) }), [at('10:45', 25), at('11:45', 25)], 'days later');
});

test('a pause over a waiting retry keeps its time; another Kin or a Stop forgets it', async () => {
  const before = (world) => { world.reply = () => { if (world.now() < Date.parse(at('10:20'))) throw status(503); return 'At home.'; }; };
  const run = (then) => pausedAt1020(async (world) => {
    assert.equal(world.state().retrySlot, at('10:30'));
    await world.runUntil(at('10:22'));
    then(world);
  }, { before, until: at('11:20') });
  assert.deepEqual(await run((world) => world.resume()), [at('10:30')]);
  const denied = (world) => { world.reply = () => { if (world.now() < Date.parse(at('10:20'))) throw status(403); return 'At home.'; }; };
  const wait = (then) => pausedAt1020(async (world) => { await world.runUntil(at('10:22')); then(world); }, { before: denied, until: at('11:10') });
  assert.deepEqual(await wait((world) => world.resume()), [at('11:00')]);
  assert.deepEqual(await wait((world) => { world.set({ run: 'stopped' }); world.play(); }), [at('10:30')]);
  assert.deepEqual(await wait((world) => { world.set({ kinId: 'k2', since: at('10:21') }); world.resume(); }), [at('10:30')], 'another Kin while paused');
});

test('a pause before the first send, and one during a send', async () => {
  const world = playing(60);
  world.jumpTo(at('09:52'));
  world.set({ run: 'paused' });
  await world.runUntil(at('10:20'));
  world.resume();
  await world.runUntil(at('11:40'));
  assert.deepEqual(slotsOf(world), [at('10:30'), at('11:30')]);

  const during = playing(60);
  during.during = () => { during.set({ run: 'paused' }); during.during = () => {}; };
  await during.runUntil(at('10:20'));
  assert.deepEqual(results(during), [RESULT.DISCARDED]);
  during.resume();
  await during.runUntil(at('11:10'));
  assert.deepEqual(slotsOf(during), [at('10:00'), at('11:00')]);
  assert.deepEqual(results(during), [RESULT.DISCARDED, RESULT.OK]);
});

test('paused, stopped or another Kin while it replies: the reply is thrown away', async () => {
  for (const change of [{ run: 'paused' }, { run: 'stopped' }, { kinId: 'k2' }]) {
    const world = playing(15);
    world.during = () => world.set(change);
    await world.runUntil(at('10:10'));
    assert.deepEqual(results(world), [RESULT.DISCARDED]);
    assert.equal(world.state().reply, null);
    assert.equal(world.state().sending, null);
    assert.equal(world.state().failures, 0);
  }
  const world = playing(15);
  world.during = () => world.slide(60);
  await world.runUntil(at('10:10'));
  assert.deepEqual(results(world), [RESULT.OK], 'the slider alone throws nothing away');
});

test('each problem is noted, waits as agreed and returns to the rhythm once it is over', async () => {
  const cases = [
    [PROBLEM.CONNECTION, OFFLINE, [15, 30, 60, 60], 2], [PROBLEM.UPDATING, status(503), [30, 60, 60, 60], 2],
    [PROBLEM.FAILED, status(500), [15, 30, 60, 60], 2], [PROBLEM.BUSY, status(429), [15, 30, 60, 60], 1],
    [PROBLEM.DENIED, status(403), [60, 60, 60, 60], 1], [PROBLEM.FAILED, status(404), [15, 30, 60, 60], 1],
    [PROBLEM.FAILED, failure({}), [15, 30, 60, 60], 1],
  ];
  for (const [problem, error, waits, tries] of cases) {
    const world = playing(45);
    world.reply = () => { throw error; };
    await world.runUntil(at('14:20'));
    const slots = [...new Set(slotsOf(world))];
    assert.deepEqual(minutesBetween(slots).slice(0, 4), waits.slice(0, slots.length - 1), problem);
    const questions = slots.map((slot) => slotsOf(world).filter((asked) => asked === slot).length);
    assert.deepEqual(questions, slots.map((_, i) => (i < 3 ? tries : 1)), `${problem}: from the fourth send on it is locked, and asks once`);
    assert.equal(world.state().problem, problem);
    assert.equal(world.state().failures, slots.length);
    world.reply = () => 'Back.';
    const { retrySlot } = world.state();
    await world.runUntil(at('17:00'));
    const after = slotsOf(world).slice(world.asks.findIndex((ask) => slotOf(ask.at) === retrySlot));
    assert.equal(after[0], retrySlot);
    assert.ok(after.length > 2, 'enough sends to see a rhythm');
    assert.ok(minutesBetween(after).every((gap) => gap === 45), 'the chosen rhythm again');
    assert.equal(world.state().problem, null);
    assert.equal(world.state().failures, 0);
  }
});

test('before any question: a Kin that is not attached locks at once, a list of Kins that is not found after three', async () => {
  const cases = [
    [PROBLEM.NO_KIN, (world) => { world.kinIds = ['k2']; }, (world) => { world.kinIds = ['k1', 'k2']; }, [60, 60, 60]],
    [PROBLEM.FAILED, (world) => { world.broken = (call) => (call === 'kinIds' ? status(404) : null); }, (world) => { world.broken = () => null; }, [15, 30, 60, 60]],
  ];
  for (const [problem, breakIt, mendIt, waits] of cases) {
    const world = playing(45);
    breakIt(world);
    await world.runUntil(at('13:10'));
    const { log, retrySlot } = world.state();
    assert.deepEqual(minutesBetween(log.map(({ slot }) => slot).reverse()), waits);
    assert.ok(log.every(({ result }) => result === problem));
    assert.equal(world.asks.length, 0);
    mendIt(world);
    await world.runUntil(at('15:40'));
    assert.deepEqual(slotsOf(world).slice(0, 2), [retrySlot, new Date(Date.parse(retrySlot) + 45 * MINUTE).toISOString()], 'the waiting try, then the rhythm');
    assert.equal(world.state().failures, 0);
  }
});

test('a Kin that is detached after the list came: no lock at that 404, but at the next try, where it is missing from the list', async () => {
  const world = playing(45);
  world.reply = () => { world.kinIds = ['k2']; throw status(404); };
  await world.runUntil(at('10:20'));
  const { log, retrySlot } = world.state();
  assert.deepEqual(log.map(({ slot, result }) => [slot, result]), [[at('10:15'), PROBLEM.NO_KIN], [at('10:00'), PROBLEM.FAILED]]);
  assert.equal(world.asks.length, 1);
  assert.equal(retrySlot, at('11:15'), 'an hour');
});

test('a slow Kin, an empty reply and a Kin that is not attached', async () => {
  const slow = playing(15);
  slow.replyMs = 200000;
  await slow.runUntil(at('10:10'));
  assert.equal(slow.asks.length, 1, 'a slow question is not repeated in the same run');
  assert.equal(slow.asks[0].timeoutMs, 75000);
  assert.equal(slow.state().problem, PROBLEM.SLOW);

  const empty = playing(15);
  empty.reply = () => '';
  await empty.runUntil(at('10:10'));
  assert.equal(empty.state().problem, PROBLEM.EMPTY);

  for (const kinId of ['gone', null]) {
    const world = playing(15);
    world.set({ kinId });
    await world.runUntil(at('10:10'));
    assert.equal(world.asks.length, 0);
    assert.equal(world.state().problem, PROBLEM.NO_KIN);
  }
});

test('one brief failure is mended in the same run', async () => {
  const world = playing(15);
  let failures = 1;
  world.reply = () => { if (failures-- > 0) throw OFFLINE; return 'Here.'; };
  await world.runUntil(at('10:10'));
  assert.equal(world.asks.length, 2);
  assert.deepEqual(results(world), [RESULT.OK]);
  assert.equal(world.state().log[0].ms, 4000, 'the time of the question that was answered');

  world.replyMs = 12000;
  world.reply = () => { throw OFFLINE; };
  await world.runUntil(at('10:20'));
  assert.equal(world.asks.length, 3, 'a failure after 12 s is not repeated');
});

test('Kindroid gone for 1 and 5 hours, with every call failing or only the Kin: it comes back by itself', async () => {
  for (const hours of [1, 5]) for (const onlyTheKin of [false, true]) {
    const world = playing(15);
    await world.runUntil(at('12:00'));
    const count = world.asks.length;
    if (onlyTheKin) world.reply = () => { throw OFFLINE; };
    else world.broken = () => OFFLINE;
    const state = world.files.get('state.json');
    const back = at(`${12 + hours}:00`);
    await world.runUntil(back);
    if (!onlyTheKin) assert.equal(world.files.get('state.json'), state, 'nothing was written');
    if (onlyTheKin) assert.ok(world.asks.length - count <= 2 * (hours + 3), 'few questions while it is away');
    world.reply = () => 'Back.';
    world.broken = () => null;
    const seen = world.asks.length;
    await world.runUntil(at(`${14 + hours}:00`));
    const waited = (Date.parse(slotsOf(world)[seen]) - Date.parse(back)) / MINUTE;
    assert.ok(waited <= (onlyTheKin ? 60 : 0), `${waited} minutes after it came back`);
    assert.equal(new Set(slotsOf(world).slice(seen)).size, world.asks.length - seen, 'one question at a time, none to catch up');
    assert.equal(world.state().failures, 0);
    const missed = world.state().log.find((entry) => entry.result === RESULT.MISSED);
    assert.deepEqual(missed && { slot: missed.slot, count: missed.count }, onlyTheKin ? undefined : { slot: at('12:00'), count: hours * 4 });
  }
});

test('a lost start: the overdue send goes out once at the next one', async () => {
  const world = playing(30);
  await world.runUntil(at('12:00'), { skip: (slot) => slot === at('10:30') });
  assert.deepEqual(slotsOf(world), [at('10:00'), at('10:45'), at('11:15'), at('11:45')]);
  assert.ok(!results(world).includes(RESULT.MISSED), 'late, not lost');
});

test('a run cut off at any point is noted once, and the next start goes on', async () => {
  for (let step = 1; step <= 7; step += 1) {
    const world = playing(15);
    let calls = 0;
    const hang = new Error('cut off');
    const cut = () => { calls += 1; return calls >= step ? hang : null; }; // from this call on nothing works
    world.broken = cut;
    world.during = () => { if (cut()) throw hang; };
    await world.runUntil(at('10:10'));
    world.broken = () => null;
    world.during = () => {};
    const wasSending = world.state().sending !== null;
    await world.runUntil(at('11:00'));
    const interrupted = results(world).filter((result) => result === RESULT.INTERRUPTED).length;
    assert.equal(interrupted, wasSending ? 1 : 0, `cut at call ${step}`);
    assert.equal(slotsOf(world).filter((slot) => slot !== at('10:00')).length, 3, 'and it goes on at 10:15');
    assert.equal(world.state().failures, 0);
    assert.equal(world.state().sending, null);
  }
});

test('a cut-off run is noted even after Stop, without asking', async () => {
  const world = playing(15);
  world.files.set('state.json', JSON.stringify({ v: 1, sending: { slot: at('10:00'), at: at('10:00:30'), kinId: 'k1' } }));
  world.set({ run: 'stopped' });
  await world.runUntil(at('10:10'));
  assert.equal(world.asks.length, 0);
  assert.equal(world.state().sending, null);
  assert.deepEqual(results(world), [RESULT.INTERRUPTED]);
});

test('daylight saving: an hour that is skipped or comes twice keeps the rhythm', async () => {
  for (const [start, end] of [['2027-03-13T12:00:00.000Z', '2027-03-15T12:00:00.000Z'], ['2026-10-31T12:00:00.000Z', '2026-11-02T12:00:00.000Z']]) {
    for (const intervalMin of INTERVALS) {
      const world = createKindroid(start, { tz: 'America/New_York' });
      world.play({ intervalMin });
      await world.runUntil(end);
      assert.ok(minutesBetween(slotsOf(world)).every((gap) => gap === intervalMin));
    }
  }
  const world = createKindroid('2026-10-31T12:00:00.000Z', { tz: 'America/New_York' });
  world.play({ intervalMin: 15 });
  await world.runUntil('2026-11-02T12:00:00.000Z', { skip: (slot) => slot.startsWith('2026-11-01T06') }); // the second 1 o'clock
  assert.equal(world.state().failures, 0);
  assert.deepEqual([...new Set(minutesBetween(slotsOf(world)))].sort(), [15, 75], 'if Kindroid skips it, only that hour is lost');
});

test('a clock that jumps ahead and back never stops the sending', async () => {
  for (const jump of [at('21:03'), at('12:03', 30)]) {
    const world = playing(60);
    await world.runUntil(at('12:00'));
    const real = world.now();
    world.jumpTo(jump);
    await world.start();
    world.jumpTo(new Date(real).toISOString());
    const count = world.asks.length;
    await world.runUntil(at('15:00'));
    assert.deepEqual(slotsOf(world).slice(count), [at('12:00'), at('13:00'), at('14:00')]);
  }
  const phoneAhead = createKindroid(at('09:50'));
  phoneAhead.play({ since: at('09:50', 29) });
  await phoneAhead.runUntil(at('12:00'));
  assert.deepEqual(minutesBetween(slotsOf(phoneAhead)), [30, 30, 30], 'Play on a phone that is a week ahead');
});
