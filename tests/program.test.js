import test from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../run/program.js';
import { ACTION, readingText } from '../src/core/state.js';
import { fakeKindroid, READING } from './support/fake-kindroid.js';

const tick = (k) => runProgram({ event: { trigger: 'schedule' }, kin: k.kin, clock: k.clock, retryAfterMs: 0 });
const press = (k, op = 'read', id = 'k1') => runProgram({ event: { trigger: 'action', action: ACTION, input: { kin: id, name: 'ignored', op } }, kin: k.kin, clock: k.clock, retryAfterMs: 0 });
const AWAKE = READING('sitting on the bed', 'reading a book');
const ASLEEP = READING('lying in bed', 'sleeping');
const SAO_PAULO = { tz: 'America/Sao_Paulo' };

test('stopped, paused or no Kin: a start of the program asks nothing and writes nothing', async () => {
  for (const settings of [null, { autoState: 'stopped', kinId: 'k1' }, { autoState: 'paused', kinId: 'k1' }, { autoState: 'running' }]) {
    const k = fakeKindroid({ settings });
    k.answers.reading.push(AWAKE);
    const r = await tick(k);
    assert.equal(r.ok, true, JSON.stringify(settings));
    assert.deepEqual(k.asks(), []);
    assert.equal(k.puts(), 0);
  }
});

test('running: reads at once, then only when the interval has passed; moving the ruler applies at once', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', intervalS: 3600 } });
  k.answers.reading.push(AWAKE);
  const first = await tick(k);
  assert.equal(first.message, 'Status updated.');
  const t0 = k.clock().toISOString();
  assert.deepEqual(k.entry().reading, {
    location: 'In the bedroom.', doing: 'Sitting on the bed, reading a book.', outfit: 'Wearing pyjamas.',
    wardrobe: { topwear: ['pyjamas'] }, motion: { pose: 'sitting on the bed', action: 'reading a book', poseAt: t0, actionAt: t0 },
    hair: null, makeup: null, at: t0, seen: { location: t0, doing: t0, outfit: t0 },
  });
  assert.equal(k.entry().name, 'Isa');
  for (const m of [15, 15, 15]) { k.advance(m); await tick(k); }
  assert.deepEqual(k.asks(), ['reading'], '45 minutes with a 1-hour interval: nothing more');
  k.settings({ intervalS: 1800 });
  await tick(k);
  assert.deepEqual(k.asks(), ['reading', 'reading'], 'the new interval (30 min) is already overdue');
  k.advance(15);
  const puts = k.puts();
  await tick(k);
  assert.equal(k.puts(), puts, 'a start with nothing due writes nothing');
});

test('a start a few seconds early still does what is due (cron jitter)', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', intervalS: 900 } });
  k.answers.reading.push(AWAKE);
  k.at('2026-11-20T22:00:04-03:00'); await tick(k);
  k.at('2026-11-20T22:15:00-03:00'); await tick(k);
  assert.deepEqual(k.asks(), ['reading', 'reading']);
});

test('the night: asleep -> sleep question on the person\'s clock -> an hourly reading overnight -> dream (told to the Kin) -> readings again', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', intervalS: 900, ...SAO_PAULO, tellDream: true } });
  k.at('2026-11-20T23:10:00-03:00');
  k.answers.reading.push(ASLEEP);
  k.answers.sleep.push('{"sleeping":true,"wake_at":"07:30"}');
  k.answers.dream.push('{"dream":"I was flying over the sea with my sister","remembered":"most"}');
  const r = await tick(k);
  assert.equal(r.message, 'Status updated.');
  const sleepPrompt = k.calls.find((c) => c[0] === 'ask' && c[1] === 'sleep')[3];
  assert.match(sleepPrompt, /It is now 23:10 on Friday for the person/);
  assert.deepEqual(k.entry().sleep, { wakeAt: '2026-11-21T10:30:00.000Z', until: '2026-11-21T10:20:00.000Z' });
  assert.match(k.entry().sleptOn, /^[0-9a-f]{8}$/);
  assert.deepEqual(Object.keys(k.entry().sleep), ['wakeAt', 'until'], 'the night itself stores only times and a fingerprint');

  for (let i = 0; i < 32; i += 1) { k.advance(15); await tick(k); } // 23:10 -> 07:10
  const night = ['reading', 'sleep', ...Array(8).fill('reading')];
  assert.deepEqual(k.asks(), night, 'one reading an hour overnight, and no second sleep question');
  k.at('2026-11-21T07:15:00-03:00'); await tick(k); // the 07:15 start: within 5 minutes of 07:20
  assert.deepEqual(k.asks(), [...night, 'dream']);
  assert.match(k.calls.find((c) => c[0] === 'ask' && c[1] === 'dream')[3], /It is now 07:15 on Saturday/);
  assert.deepEqual(k.entry().dream, { dream: 'I was flying over the sea with my sister', remembered: 'most', at: k.clock().toISOString() });
  assert.equal(k.entry().sleep, null);
  const [, fact, opts] = k.tells()[0];
  assert.equal(fact, 'While you slept, you dreamt: "I was flying over the sea with my sister". Now that you are awake you remember most of it.');
  assert.deepEqual(opts, { kin: 'k1', key: 'dream', ttl: 24, reachOut: false });

  k.answers.reading.length = 0; k.answers.reading.push(ASLEEP); // the chat has not moved overnight
  k.advance(15); await tick(k);
  assert.deepEqual(k.asks(), [...night, 'dream', 'reading'], 'the same "asleep" sentence does not start a new night');
  k.answers.reading.length = 0; k.answers.reading.push(READING('standing in the kitchen', 'making coffee'));
  k.advance(15); await tick(k);
  assert.equal(k.entry().sleptOn, null, 'the chat moved on');
});

test('dream options: not told by default or when the person turned it off; reach-out when they turned it on; a failed tell is not an error', async () => {
  for (const [opts, expectTell] of [[{}, 0], [{ tellDream: false }, 0], [{ tellDream: true, reachOut: true }, 1]]) {
    const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', ...SAO_PAULO, ...opts } });
    k.files.set('status.json', JSON.stringify({ kins: { k1: { sleep: { wakeAt: '2026-11-21T10:30:00Z', until: '2026-11-21T10:20:00Z' } } } }));
    k.at('2026-11-21T10:20:00Z');
    k.answers.dream.push('{"dream":"A train","remembered":"some"}');
    await tick(k);
    assert.equal(k.tells().length, expectTell);
    if (expectTell) assert.equal(k.tells()[0][2].reachOut, true);
  }
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1' } });
  k.files.set('status.json', JSON.stringify({ kins: { k1: { sleep: { wakeAt: '2026-11-21T10:30:00Z', until: '2026-11-21T10:20:00Z' } } } }));
  k.at('2026-11-21T10:25:00Z'); k.tellFails = true;
  k.answers.dream.push('{"dream":"A train","remembered":"some"}');
  const r = await tick(k);
  assert.equal(r.ok, true);
  assert.equal(k.entry().dream.dream, 'A train');
});

test('not asleep after all, a wake-up time too far away, or an unclear sleep answer: readings go on', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', intervalS: 900, ...SAO_PAULO } });
  k.answers.reading.push(ASLEEP);
  k.answers.sleep.push('{"sleeping":false}');
  await tick(k);
  assert.equal(k.entry().sleep, null);
  k.advance(15); await tick(k);
  assert.deepEqual(k.asks(), ['reading', 'sleep', 'reading'], 'the same sentence does not bring the question back');

  const u = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', intervalS: 900, ...SAO_PAULO } });
  u.answers.reading.push(ASLEEP);
  u.answers.sleep.push('*snores softly*');
  const r = await tick(u);
  assert.equal(r.ok, false);
  assert.match(u.entry().note, /sleep question did not get a clear answer/);
  assert.equal(u.entry().failures, 1);
  assert.equal(u.entry().serverFailures, 0, 'the Kin answered: Kindroid is up');
  u.advance(15); await tick(u); // asked again; still unclear: 2 in a row slows down
  assert.equal(u.entry().failures, 2);
  assert.equal((Date.parse(u.entry().retryAt) - u.clock()) / 60000, 30);
});

test('errors: Kindroid down slows down and warns from the third in a row; maintenance waits 30 min; one success clears it', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', intervalS: 900 } });
  const down = new Error('kin ask failed: connection refused');
  k.answers.reading.push(down);
  const gaps = [];
  for (let i = 0; i < 4; i += 1) {
    await tick(k);
    gaps.push((Date.parse(k.entry().retryAt) - k.clock()) / 60000);
    k.at(k.entry().retryAt);
  }
  assert.deepEqual(gaps, [15, 30, 60, 60]);
  assert.equal(k.entry().serverFailures, 4);
  assert.equal(k.entry().errorKind, 'server');
  assert.equal(k.asks().length, 8, 'a fast Kindroid failure is tried once more within the run');
  k.answers.reading.length = 0; k.answers.reading.push(new Error('kin ask failed: Kindroid is under maintenance'));
  await tick(k);
  assert.equal(k.entry().errorKind, 'maintenance');
  assert.equal((Date.parse(k.entry().retryAt) - k.clock()) / 60000, 60, 'at least 30 min, here the 1-hour slow-down');
  k.answers.reading.length = 0; k.answers.reading.push(AWAKE);
  k.at(k.entry().retryAt); await tick(k);
  const e = k.entry();
  assert.deepEqual([e.failures, e.serverFailures, e.errorKind, e.error, e.retryAt], [0, 0, null, null, null]);
});

test('an answer in character is an error of the Kin, not of Kindroid: no server warning, the last reading stays', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1' } });
  k.answers.reading.push(AWAKE);
  await tick(k);
  const before = k.entry().reading;
  k.answers.reading.length = 0; k.answers.reading.push('*giggles* A form? Not today, maintenance day!');
  k.at(new Date(k.clock().getTime() + 3600e3).toISOString());
  const r = await tick(k);
  assert.equal(r.ok, false);
  assert.equal(r.message, 'Clotheskin could not read the answer.');
  assert.match(k.entry().error, /not valid JSON/);
  assert.equal(k.entry().errorKind, 'answer', 'a Kin saying "maintenance" is not Kindroid maintenance');
  assert.deepEqual(k.entry().reading, before);
});

test('Update status (the action): reads now, whatever the schedule; read during the night and awake ends the night', async () => {
  const k = fakeKindroid({ settings: { autoState: 'paused', kinId: 'k1', ...SAO_PAULO } });
  k.files.set('status.json', JSON.stringify({ kins: { k1: { sleep: { wakeAt: '2026-11-21T10:30:00Z', until: '2026-11-21T10:20:00Z' }, sleptOn: '0000abcd' } } }));
  k.at('2026-11-21T04:00:00Z');
  k.answers.reading.push(ASLEEP);
  let r = await press(k);
  assert.equal(r.message, 'Status updated.');
  assert.ok(k.entry().sleep, 'still asleep: the night goes on');
  k.answers.reading.length = 0; k.answers.reading.push(AWAKE);
  k.answers.dream.push('{"dream":"I was flying","remembered":"some"}');
  r = await press(k);
  assert.equal(k.entry().sleep, null, 'awake in the chat: the person woke it up');
  assert.equal(k.entry().dream.dream, 'I was flying');
  assert.deepEqual(k.asks(), ['reading', 'reading', 'dream']);
});

test('Wake now (the action with op "wake") asks the dream question at once', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1' } });
  k.files.set('status.json', JSON.stringify({ kins: { k1: { sleep: { wakeAt: '2026-11-21T10:30:00Z', until: '2026-11-21T10:20:00Z' } } } }));
  k.at('2026-11-21T04:00:00Z');
  k.answers.dream.push('{"dream":"","remembered":"nothing"}');
  const r = await press(k, 'wake');
  assert.equal(r.message, 'Status updated.');
  assert.equal(k.entry().sleep, null);
  assert.equal(k.tells().length, 0, 'no dream: nothing to tell');
});

test('Stop forgets the night and the slowing down at once (stoppedAt), keeps the last reading; a stopped start erases the old night and dream from the file once, then writes nothing', async () => {
  const k = fakeKindroid({ settings: { autoState: 'stopped', kinId: 'k1', stoppedAt: '2026-11-21T01:00:00Z' } });
  const reading = { location: 'In the bedroom.', doing: 'Lying in bed, sleeping.', outfit: 'Wearing pyjamas.', at: '2026-11-20T23:00:00.000Z' };
  k.files.set('status.json', JSON.stringify({ kins: { k1: { name: 'Isa', reading, lastRunAt: '2026-11-20T23:00:00Z', sleep: { wakeAt: '2026-11-21T10:30:00Z', until: '2026-11-21T10:20:00Z' }, sleptOn: '0000abcd', failures: 2, retryAt: '2026-11-21T00:00:00Z', dream: { dream: 'x', remembered: 'all', at: '2026-11-20T10:00:00Z' } } } }));
  k.at('2026-11-21T02:00:00Z');
  await tick(k);
  assert.equal(k.puts(), 1, 'stopped: the night and the dream from before Stop are erased from the file');
  assert.equal(k.entry().dream, null);
  assert.equal(k.entry().sleep, null);
  assert.equal(k.entry().reading.outfit, 'Wearing pyjamas.', 'the last reading stays');
  k.advance(15);
  await tick(k);
  assert.equal(k.puts(), 1, 'stopped: nothing more to write');
  k.settings({ autoState: 'running' }); // Start, before any other start of the program
  k.answers.reading.push(ASLEEP);
  k.answers.sleep.push('{"sleeping":true,"wake_at":"07:30"}');
  await tick(k);
  assert.deepEqual(k.asks(), ['reading', 'sleep'], 'the old night is gone: a reading, not a dream question');
  const e = k.entry();
  assert.equal(e.dream, null);
  assert.equal(e.failures, 0);
});

test('a detached Kin is never asked; the action for a Kin that is not attached is refused', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'gone' } });
  k.answers.reading.push(AWAKE);
  const r = await tick(k);
  assert.match(r.message, /not attached/);
  assert.deepEqual(k.asks(), []);
  const a = await press(k, 'read', 'gone');
  assert.match(a.message, /not attached/);
  assert.deepEqual(k.asks(), []);
});

test('a status file that exists but cannot be read is never written over', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1' } });
  k.files.set('status.json', '{"kins":{"k1":{"name":"Isa"}}}');
  k.unreadable = 'status.json';
  k.answers.reading.push(AWAKE);
  const r = await tick(k);
  assert.equal(r.ok, false);
  assert.match(r.message, /Could not read the app's files, so nothing was changed/);
  assert.equal(k.puts(), 0);
});

test('invalid status is preserved byte for byte and a later valid read can update it', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1' } });
  const good = '{"kins":{"k2":{"name":"Bea"}}}';
  k.answers.reading.push(AWAKE);
  for (const bad of [good.slice(0, -1), '', 'null', '[]', '{"kins":[]}']) {
    k.files.set('status.json', bad);
    const result = await tick(k);
    assert.equal(result.ok, false);
    assert.match(result.message, /status file is invalid/);
    assert.equal(k.files.get('status.json'), bad);
  }
  assert.equal(k.puts(), 0);
  assert.deepEqual(k.asks(), []);
  k.files.set('status.json', good);
  assert.equal((await tick(k)).ok, true);
  assert.equal(k.entry('k2').name, 'Bea');
});

test('a malformed status reread prevents both an update and expiry cleanup from replacing valid data', async () => {
  for (const cleanup of [false, true]) {
    const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1' } });
    const dream = cleanup ? { dream: 'An old dream', remembered: 'some', at: '2026-11-18T07:00:00Z' } : null;
    const good = JSON.stringify({ kins: { k2: { name: 'Bea', dream } } });
    k.files.set('status.json', good);
    k.answers.reading.push(AWAKE);
    const get = k.kin.get;
    let reads = 0;
    k.kin.get = (path) => path === 'status.json' && ++reads > 1 ? Promise.resolve(good.slice(0, -1)) : get(path);
    if (cleanup) assert.equal((await tick(k)).ok, false);
    else await assert.rejects(() => tick(k), /status file is invalid/);
    assert.equal(k.puts(), 0);
    assert.equal(k.files.get('status.json'), good);
  }
});

test('a rejected second write retries against the latest document without losing the reading or night', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', ...SAO_PAULO }, now: '2026-11-20T23:10:00-03:00' });
  k.answers.reading.push(ASLEEP);
  k.answers.sleep.push('{"sleeping":true,"wake_at":"07:30"}');
  const put = k.kin.put;
  let attempts = 0;
  k.kin.put = async (path, value) => {
    if (++attempts === 2) {
      const latest = k.status();
      latest.kins.k2 = { name: 'Bea' };
      k.files.set(path, JSON.stringify(latest));
      throw new Error('kin: 429 Too Many Requests');
    }
    return put(path, value);
  };
  assert.equal((await tick(k)).ok, true);
  assert.equal(attempts, 3);
  assert.deepEqual(k.asks(), ['reading', 'sleep']);
  assert.match(k.entry().reading.doing, /sleeping/i);
  assert.equal(k.entry().sleep.wakeAt, '2026-11-21T10:30:00.000Z');
  assert.equal(k.entry('k2').name, 'Bea');
});

test('a manual reading after clock rollback preserves the newer reading and its schedule', async () => {
  const k = fakeKindroid({ settings: { kinId: 'k1', tellLook: true }, now: '2026-11-20T22:00:00Z' });
  k.answers.reading.push(AWAKE);
  await press(k);
  const expected = k.files.get('status.json');
  k.at('2026-11-20T21:00:00Z');
  k.answers.reading.push('{"topwear":["a different shirt"]}');
  assert.equal((await press(k)).message, 'Update deferred until the next start.');
  assert.equal(k.asks().length, 1);
  assert.equal(k.tells().length, 1);
  assert.equal(k.files.get('status.json'), expected);
});

test('another run writing meanwhile: only this Kin\'s entry changes', async () => {
  const k = fakeKindroid({ kins: [{ id: 'k1', name: 'Isa' }, { id: 'k2', name: 'Bea' }], settings: { autoState: 'running', kinId: 'k1' } });
  k.answers.reading.push(async () => {
    k.files.set('status.json', JSON.stringify({ kins: { k2: { name: 'Bea', reading: { outfit: 'Wearing a coat.', at: '2026-11-20T21:00:00Z' } } } })); // the action for Bea finished meanwhile
    return AWAKE;
  });
  await tick(k);
  assert.equal(k.entry('k2').reading.outfit, 'Wearing a coat.');
  assert.equal(k.entry('k1').reading.outfit, 'Wearing pyjamas.');
});

test('unknown triggers and actions end clearly, without asking', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1' } });
  assert.match((await runProgram({ event: { trigger: 'inbound' }, kin: k.kin })).message, /Unsupported Clotheskin trigger/);
  assert.match((await runProgram({ event: { trigger: 'action', action: 'toString' }, kin: k.kin })).message, /Unsupported Clotheskin action/);
  assert.match((await runProgram({ event: { trigger: 'action', action: ACTION, input: {} }, kin: k.kin })).message, /No Kin was given/);
  assert.deepEqual(k.asks(), []);
});

// ---- from the backend review
test('time budget: a slow Kin never pushes the run past its budget; the reading is kept and the sleep question waits', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', intervalS: 900, tz: 'America/Sao_Paulo' } });
  const slow = (text, ms) => () => new Promise((r) => setTimeout(() => r(text), ms));
  k.answers.reading.push(slow(ASLEEP, 1500));
  k.answers.sleep.push('{"sleeping":true,"wake_at":"07:30"}');
  // 16 s for the reading (enough), then 14.5 s left: under the 15 s a question needs, with half a second of margin
  const r = await runProgram({ event: { trigger: 'schedule' }, kin: k.kin, clock: k.clock, retryAfterMs: 0, budgetMs: 26000 });
  assert.equal(r.ok, true);
  assert.equal(r.message, 'Update deferred until the next start.');
  assert.deepEqual(k.asks(), ['reading']);
  assert.equal(k.entry().reading.doing, 'Lying in bed, sleeping.', 'the reading is kept');
  assert.equal(k.entry().sleptOn, null, 'the question is still to be asked');
  assert.equal((Date.parse(k.entry().retryAt) - k.clock()) / 60000, 15, 'at the next start');
  assert.equal(k.entry().failures, 0, 'not an error');
});

test('the questions get only the time left: no retry that would not fit', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1' } });
  const seen = [];
  const ask = k.kin.ask;
  k.kin.ask = (p, o) => { seen.push(o.timeoutMs); return ask(p, o); };
  k.answers.reading.push(new Error('kin ask failed: connection reset'));
  await runProgram({ event: { trigger: 'schedule' }, kin: k.kin, clock: k.clock, retryAfterMs: 0, budgetMs: 40000 });
  assert.equal(seen.length, 2);
  assert.ok(seen.every((t) => t <= 30000), `${seen}`);
  const k2 = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1' } });
  k2.answers.reading.push(() => new Promise((_, no) => setTimeout(() => no(new Error('kin ask failed: connection reset')), 1000)));
  await runProgram({ event: { trigger: 'schedule' }, kin: k2.kin, clock: k2.clock, retryAfterMs: 0, budgetMs: 25500 }); // 15.5 s for the first try, under 15 s after it
  assert.equal(k2.asks().length, 1, 'less than 15 s would be left for the retry: none');
});

test('a bare 502/503 is tried again at once; maintenance is not', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1' } });
  k.answers.reading.push(new Error('kin ask failed: 502 Bad Gateway'), AWAKE);
  const r = await tick(k);
  assert.equal(r.ok, true);
  assert.deepEqual(k.asks(), ['reading', 'reading']);
});

test('two runs at once: a later run\'s finished night is not brought back by an earlier run that saves last', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', tz: 'America/Sao_Paulo', tellDream: true } });
  const night = { sleep: { wakeAt: '2026-11-21T10:30:00Z', until: '2026-11-21T10:20:00Z' }, sleptOn: '0000abcd', lastRunAt: '2026-11-21T00:00:00Z' };
  k.files.set('status.json', JSON.stringify({ kins: { k1: { name: 'Isa', ...night } } }));
  k.at('2026-11-21T04:00:00Z');
  // Update status starts first and reads "still asleep"; meanwhile the scheduled start (later) asks the dream and saves.
  k.answers.reading.push(async () => {
    k.at('2026-11-21T10:20:00Z');
    k.answers.dream.push('{"dream":"A lighthouse","remembered":"all"}');
    await tick(k); // the later run: night over, dream saved
    k.at('2026-11-21T04:00:30Z');
    return ASLEEP;
  });
  await press(k);
  const e = k.entry();
  assert.equal(e.sleep, null, 'the night stays over');
  assert.equal(e.dream.dream, 'A lighthouse', 'the dream stays');
  assert.equal(k.tells().length, 1);
});

test('a save that fails is a failure, not a result', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1' } });
  k.answers.reading.push(AWAKE);
  k.kin.put = async () => { throw new Error('kin files put status.json failed: quota'); };
  await assert.rejects(() => tick(k), /status\.json could not be saved/);
});

test('Kindroid failing to list the Kins counts like any Kindroid error (slowed down, shown); a detached Kin\'s action fails', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1' } });
  k.kin.kins = async () => { throw new Error('kin kins failed: 500'); };
  const r = await tick(k);
  assert.equal(r.ok, false);
  assert.equal(k.entry().serverFailures, 1);
  assert.match(k.entry().error, /Could not list the Kins/);
  const d = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1' } });
  assert.equal((await press(d, 'read', 'gone')).ok, false);
});

test('privacy: an answer that is not JSON never puts its text in the error (logs, status.json, kin end)', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1' } });
  const logs = [];
  k.answers.reading.push('*She lies on the motel bed in red lace* {"location": in the motel');
  const r = await runProgram({ event: { trigger: 'schedule' }, kin: k.kin, clock: k.clock, log: (m) => logs.push(m) });
  const all = [r.message, k.files.get('status.json'), ...logs].join(' ');
  assert.ok(!/motel|lace|lies/.test(all), all);
  assert.equal(r.message, 'Clotheskin could not read the answer.');
  assert.match(k.entry().error, /not valid JSON/);
});

test('an out-of-range wake time keeps the local observation and does not schedule a night', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', tz: 'America/Sao_Paulo' } });
  k.at('2026-11-20T23:10:00-03:00');
  k.answers.reading.push(ASLEEP);
  k.answers.sleep.push('{"sleeping":true,"wake_at":"23:20"}');
  const r = await tick(k);
  assert.equal(k.entry().sleep, null);
  assert.match(k.entry().reading.doing, /sleeping/);
  assert.equal(r.message, 'Status updated.');
});

test('two runs at the same instant: the run that ended the night wins over one that only read "still asleep"', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', tz: 'America/Sao_Paulo', tellDream: true } });
  k.files.set('status.json', JSON.stringify({ kins: { k1: { name: 'Isa', lastRunAt: '2026-11-21T03:00:00Z', sleep: { wakeAt: '2026-11-22T10:30:00Z', until: '2026-11-22T10:20:00Z' }, sleptOn: '0000abcd' } } }));
  k.at('2026-11-22T10:15:00Z');
  let release;
  const gate = new Promise((r) => { release = r; });
  k.answers.reading.push(async () => { await gate; return ASLEEP; });
  k.answers.dream.push('{"dream":"A library with endless floors","remembered":"some"}');
  const action = press(k); // reads, slowly
  await new Promise((r) => setTimeout(r, 10));
  await tick(k); // same instant: the dream question, the night ends
  release();
  await action;
  assert.equal(k.entry().sleep, null);
  assert.equal(k.entry().dream.dream, 'A library with endless floors');
  k.advance(15);
  k.answers.reading.length = 0; k.answers.reading.push(ASLEEP);
  await tick(k);
  assert.equal(k.tells().length, 1, 'the dream is told once');
  assert.deepEqual(k.asks().filter((a) => a === 'dream'), ['dream'], 'and asked once');
});

test('a dream is erased from status.json after a day, by any start, even while stopped (the file keeps no more than the screen shows)', async () => {
  const k = fakeKindroid({ settings: { autoState: 'stopped', kinId: 'k1' } });
  const dream = { dream: 'A train by the sea', remembered: 'some', at: '2026-11-20T10:00:00.000Z' };
  k.files.set('status.json', JSON.stringify({ kins: { k1: { name: 'Isa', lastRunAt: '2026-11-20T10:00:00Z', dream } } }));
  k.at('2026-11-21T09:00:00Z'); // 23 hours later: still shown, still kept
  await tick(k);
  assert.equal(k.puts(), 0);
  assert.equal(k.entry().dream.dream, 'A train by the sea');
  k.at('2026-11-21T10:00:00Z'); // a day later: erased
  await tick(k);
  assert.equal(k.puts(), 1);
  assert.equal(k.entry().dream, null);
  assert.ok(!k.files.get('status.json').includes('train'), 'nothing of the dream is left in the file');
});

test('the Kin is never told its dream unless the person turned it on (the default is off)', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1' } });
  assert.equal(JSON.parse(k.files.get('settings.json')).tellDream, undefined);
  k.files.set('status.json', JSON.stringify({ kins: { k1: { sleep: { wakeAt: '2026-11-21T10:30:00Z', until: '2026-11-21T10:20:00Z' } } } }));
  k.at('2026-11-21T10:20:00Z');
  k.answers.dream.push('{"dream":"A train","remembered":"some"}');
  await tick(k);
  assert.equal(k.entry().dream.dream, 'A train');
  assert.equal(k.tells().length, 0);
});

// ---------------------------------------------------------------- the correction (real test, Nov 2026)

const ROLEPLAY_PT = '*sorri e ajeita o cabelo* Ah, eu tô na cozinha, sentada à mesa conversando com o Ari. Por quê?';
const askPrompts = (k) => k.calls.filter((c) => c[0] === 'ask').map((c) => c[3]);

test('an answer in roleplay (in Portuguese) is asked once more in the same run, with an out-of-character correction', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1' } });
  k.answers.reading.push(ROLEPLAY_PT, AWAKE);
  const r = await tick(k);
  assert.equal(r.ok, true);
  assert.deepEqual(k.asks(), ['reading', 'reading']);
  const [first, second] = askPrompts(k);
  assert.match(first, /^\[DIRECTIVE — OUT OF CHARACTER\./);
  assert.match(second, /^\[DIRECTIVE — OUT OF CHARACTER\] Your previous reply to this directive could not be used/);
  assert.ok(second.endsWith(first), 'the correction carries the whole question: it does not rely on the Kin remembering');
  assert.equal(k.entry().reading.doing, 'Sitting on the bed, reading a book.');
  assert.equal(k.entry().error, null);
});

test('two answers in roleplay: the reading fails as the Kin\'s error (no server warning), the last reading stays, one more ask only', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1' } });
  k.answers.reading.push(AWAKE);
  await tick(k);
  k.answers.reading.splice(0, Infinity, ROLEPLAY_PT);
  k.advance(60);
  const r = await tick(k);
  assert.equal(r.ok, false);
  assert.deepEqual(k.asks(), ['reading', 'reading', 'reading'], 'the first reading, then the bad answer and its one correction');
  const e = k.entry();
  assert.equal(e.errorKind, 'answer');
  assert.equal(e.serverFailures, 0);
  assert.equal(e.reading.doing, 'Sitting on the bed, reading a book.', 'nothing lost');
});

test('the sleep and dream questions get the same correction', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', ...SAO_PAULO } });
  k.answers.reading.push(ASLEEP);
  k.answers.sleep.push('*boceja* Vou dormir até as sete e meia, amor.', '{"sleeping":true,"wake_at":"07:30"}');
  await tick(k);
  assert.deepEqual(k.asks(), ['reading', 'sleep', 'sleep']);
  assert.ok(k.entry().sleep, 'the night was planned from the corrected answer');
  k.at(k.entry().sleep.until);
  k.answers.dream.push('*se espreguiça* Sonhei com o mar...', '{"dream":"I was swimming in a warm sea","remembered":"most"}');
  await tick(k);
  assert.equal(k.entry().dream.dream, 'I was swimming in a warm sea');
});

test('an idle result reports the regular update time on the local clock', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', intervalS: 3600, ...SAO_PAULO } });
  k.answers.reading.push(AWAKE);
  k.at('2026-11-22T05:27:35Z'); // 02:27 in São Paulo
  await tick(k);
  k.advance(15);
  const r = await tick(k);
  assert.equal(r.message, 'Nothing to do yet: next update around 3:27 AM.');
  assert.ok(!/\d{4}-\d\d-\d\dT/.test(r.message), 'no ISO timestamp');
});

// ---------------------------------------------------------------- the last known sentence (real test, Nov 2026)

test('what the Kin says nothing about keeps the last known sentence, with when it was last seen', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', intervalS: 900 } });
  k.answers.reading.push(JSON.stringify({ location: 'in the kitchen', pose: 'sitting at the table', action: 'talking with Ari', hair: 'long dark hair, loose', topwear: ['a purple shirt'] }));
  await tick(k);
  const t0 = k.clock().toISOString();
  k.advance(20);
  k.answers.reading.splice(0, Infinity, JSON.stringify({ location: 'in the living room', action: 'ordering pizza' })); // no outfit, no hair
  await tick(k);
  const t1 = k.clock().toISOString();
  const r = k.entry().reading;
  assert.equal(r.location, 'In the living room.');
  assert.equal(r.doing, 'Ordering pizza.');
  assert.equal(r.outfit, 'Wearing a purple shirt.', 'kept, not "No outfit described"');
  assert.equal(r.hair, 'Long dark hair, loose.', 'kept');
  assert.equal(r.at, t1);
  assert.deepEqual(r.seen, { location: t1, doing: t1, outfit: t0, hair: t0 });
  k.advance(20);
  k.answers.reading.splice(0, Infinity, JSON.stringify({ topwear: ['a black dress'] })); // only the outfit changed
  await tick(k);
  const t2 = k.clock().toISOString();
  assert.equal(k.entry().reading.outfit, 'Wearing a black dress.');
  assert.equal(k.entry().reading.location, 'In the living room.');
  assert.deepEqual(k.entry().reading.seen, { location: t1, doing: t1, outfit: t2, hair: t0 });
});

test('a pose kept from an earlier reading never starts a night: sleep is read from what the Kin says now', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', intervalS: 900, ...SAO_PAULO } });
  k.answers.reading.push(ASLEEP);
  k.answers.sleep.push('{"sleeping":false}'); // "lying in bed, sleeping" but not asleep after all: no night
  await tick(k);
  assert.deepEqual(k.asks(), ['reading', 'sleep']);
  k.advance(20);
  k.answers.reading.splice(0, Infinity, JSON.stringify({ topwear: ['a hoodie'] })); // nothing about the pose
  await tick(k);
  assert.deepEqual(k.asks(), ['reading', 'sleep', 'reading'], 'no sleep question from the kept pose');
  assert.equal(k.entry().reading.doing, 'Lying in bed, awake.', 'the independently described pose and newer confirmation are kept');
  assert.equal(k.entry().sleep, null);
});

test('an answer that says nothing about the pose is not "awake": Update status at night keeps the night', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', ...SAO_PAULO } });
  const night = { sleep: { wakeAt: '2026-11-21T10:30:00.000Z', until: '2026-11-21T10:20:00.000Z' }, sleptOn: '0000abcd', lastRunAt: '2026-11-21T02:00:00Z' };
  k.files.set('status.json', JSON.stringify({ kins: { k1: { name: 'Isa', ...night } } }));
  k.at('2026-11-21T04:00:00Z');
  k.answers.reading.push(JSON.stringify({ topwear: ['an oversized T-shirt'] })); // nothing about the pose
  const r = await press(k);
  assert.equal(r.ok, true);
  assert.deepEqual(k.entry().sleep, night.sleep, 'the night goes on: the dream is still asked in the morning');
  assert.equal(k.entry().sleptOn, '0000abcd');
  assert.deepEqual(k.asks(), ['reading'], 'no sleep question');
});

test('after a night, an answer without a pose keeps the mark: the same still "asleep" chat does not start a second night', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', intervalS: 900, ...SAO_PAULO } });
  k.answers.reading.push(ASLEEP);
  k.answers.sleep.push('{"sleeping":true,"wake_at":"07:30"}');
  k.at('2026-11-21T02:10:00Z'); // 23:10 in São Paulo
  await tick(k);
  k.at(k.entry().sleep.until);
  k.answers.dream.push('{"dream":"A train","remembered":"some"}');
  await tick(k); // woke up, dream asked
  const mark = k.entry().sleptOn;
  assert.ok(mark);
  k.advance(20);
  k.answers.reading.splice(0, Infinity, JSON.stringify({ topwear: ['pyjamas'] })); // nothing about the pose
  await tick(k);
  assert.equal(k.entry().sleptOn, mark, 'the mark stays');
  k.advance(20);
  k.answers.reading.splice(0, Infinity, ASLEEP); // the chat has not moved: the same "asleep" sentence
  await tick(k);
  assert.deepEqual(k.asks(), ['reading', 'sleep', 'dream', 'reading', 'reading'], 'no second sleep question');
});

test('the run writes its version to status.json each time it saves; the screen notices a run from another update', async () => {
  const { APP_VERSION } = await import('../src/core/constants.js');
  const { versionMismatch, normalizeStatus } = await import('../src/core/state.js');
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1' } });
  k.answers.reading.push(AWAKE);
  await tick(k);
  assert.equal(k.status().runVersion, APP_VERSION);
  assert.equal(versionMismatch(normalizeStatus(k.files.get('status.json'))), null);
  assert.equal(versionMismatch(normalizeStatus({ runVersion: '0.3.9', kins: {} })), '0.3.9');
  assert.equal(versionMismatch(normalizeStatus({ kins: {} })), null, 'a file from before 0.4.0 says nothing');
});

test('a Kin that undresses: "Not wearing anything" replaces the last known clothes', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', intervalS: 900 } });
  k.answers.reading.push(JSON.stringify({ location: 'in the bathroom', topwear: ['a white shirt'], bottomwear: ['jeans'] }));
  await tick(k);
  k.advance(20);
  k.answers.reading.splice(0, Infinity, JSON.stringify({ location: 'in the shower', clothing: ['naked'] }));
  await tick(k);
  assert.equal(k.entry().reading.outfit, 'Not wearing anything.');
});

test('a whole messy roleplay answer, every slip at once, reads as five short sentences about the Kin only', async () => {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1' } });
  k.answers.reading.push('*smiles softly* Sure! ```json\n' + JSON.stringify({
    location: 'Isa is in the kitchen with Ari and Marina',
    pose: 'Isa is sitting at the table (on a stool)',
    action: 'asking Ari to check whether Marina is home',
    hair: 'Isa has long dark hair, which she keeps tucking behind her ear',
    makeup: 'not mentioned in the chat',
    topwear: ['wearing a purple shirt', 'a cardigan (taken off)'],
    bottomunderwear: ['purple panties'],
    footwear: ['barefoot'],
  }) + '\n```');
  const r = await tick(k);
  assert.equal(r.message, 'Status updated.');
  assert.equal(readingText(k.entry().reading), 'In the kitchen. Sitting at the table on a stool, talking with Ari. Wearing a purple shirt and purple panties, barefoot. Long dark hair.');
  assert.equal(k.entry().reading.makeup, null, '"not mentioned" is no makeup row');
});

test('no makeup: the row is hidden, but the bare face is kept, so an earlier lipstick never comes back', async () => {
  const { BARE_FACE_SENTENCE } = await import('../src/core/constants.js');
  const { describeReading, parseReading } = await import('../src/core/outfit.js');
  assert.equal(describeReading(parseReading('{"makeup":"no makeup"}')).makeup, BARE_FACE_SENTENCE, 'the sentence the screen hides');
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', intervalS: 900 } });
  k.answers.reading.push(JSON.stringify({ location: 'in the bathroom', makeup: 'red lipstick', topwear: ['a dress'] }));
  let r = await tick(k);
  assert.equal(r.message, 'Status updated.');
  assert.equal(k.entry().reading.makeup, 'Red lipstick.');
  k.advance(20);
  k.answers.reading.splice(0, Infinity, JSON.stringify({ action: 'washing her face', makeup: 'no makeup' }));
  r = await tick(k);
  assert.ok(!/makeup|lipstick/i.test(r.message), r.message);
  assert.equal(k.entry().reading.makeup, BARE_FACE_SENTENCE, 'kept');
  k.advance(20);
  k.answers.reading.splice(0, Infinity, JSON.stringify({ action: 'brushing her teeth' })); // nothing about makeup
  r = await tick(k);
  assert.equal(k.entry().reading.makeup, BARE_FACE_SENTENCE, 'still a bare face, not the old lipstick');
  assert.ok(!/lipstick/i.test(r.message));
});

test('manual routing prefers the host Kin and falls back to the input Kin for older events', async () => {
  for (const [kin, expected] of [['k2', 'k2'], ['', 'k1'], [null, 'k1']]) {
    const k = fakeKindroid({ kins: [{ id: 'k1', name: 'Isa' }, { id: 'k2', name: 'Bea' }] });
    k.answers.reading.push(AWAKE);
    const event = { trigger: 'action', action: ACTION, kin, input: { kin: 'k1', op: 'unknown' } };
    const reply = await runProgram({ event, kin: k.kin, clock: k.clock });
    assert.deepEqual(reply, { ok: true, message: 'Status updated.' });
    assert.deepEqual(k.asks(), ['reading']);
    assert.deepEqual(Object.keys(k.status().kins), [expected]);
    assert.equal(k.puts(), 1);
  }
});
