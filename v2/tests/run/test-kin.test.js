// The test of the way to the Kin, and what starts a run. The same through the real entry is in main.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { EVENT_MAX_MS, TEST, WATCHDOG_TEST_MS } from '../../run/limits.js';
import { isKinTest, readEvent } from '../../run/event.js';
import { HANGING_TEST, testKin } from '../../run/test-kin.js';
import { OFFLINE, failure, status } from '../helpers/fake-kindroid.js';

/** Tests the Kin in a world where only the list of Kins and a question exist: anything else would throw. */
async function tested({ kinId = 'k1', reply = () => '{"ready":"yes"}', replyMs = 4000, kins = () => ['k1'], callMs = 300 } = {}) {
  let time = 500;
  const asks = [];
  const io = {
    elapsed: () => time,
    wait: async (ms) => { time += ms; },
    kin: {
      kins: async () => { time += callMs; return kins().map((id) => ({ id })); },
      ask: async (...args) => {
        asks.push(args);
        if (replyMs > args[2]) { time += args[2]; throw failure({ timedOut: true }); }
        time += replyMs;
        return reply();
      },
    },
  };
  const { ok, message } = await testKin(kinId, io);
  return { ok, message, asks, endedAt: time, summary: JSON.parse(message) };
}
const throws = (problem) => () => { throw problem; };

test('a reply is ready, any other text is only a reply, and neither is ever in the summary', async () => {
  const good = await tested();
  assert.deepEqual([good.ok, good.message], [true, '{"result":"ok","ms":4000,"ready":true}']);
  assert.equal(good.asks.length, 1);
  const [kinId, question, , options] = good.asks[0];
  assert.deepEqual([kinId, options], ['k1', { noChat: true }]);
  assert.ok(question.endsWith('{"ready":"[yes|no]"}'));
  for (const reply of ['{"ready":"no"}', '{"ready":"[yes]"}', '{"ready":"Yes."}']) {
    assert.equal((await tested({ reply: () => reply })).message, good.message, `${reply} is an answer too`);
  }
  for (const reply of ['PRIVATE We are at the beach.', '{"ready":"PRIVATE"}', '{"ready":"[yes|no]"}', '{"ready":"yes","PRIVATE":1', '{"result":"PRIVATE"}']) {
    const other = await tested({ reply: () => reply });
    assert.equal(other.message, '{"result":"ok","ms":4000,"ready":false}');
  }
});

test('every failure gives its problem', async () => {
  const cases = [
    [{ reply: throws(OFFLINE) }, 'connection'], [{ reply: throws(status(503)) }, 'updating'], [{ reply: throws(status(429)) }, 'busy'],
    [{ reply: throws(status(403)) }, 'denied'], [{ kins: throws(status(500)) }, 'failed'], [{ reply: () => '' }, 'empty'],
    [{ kins: () => ['k2'] }, 'no_kin'], [{ kinId: null }, 'no_kin'], [{ replyMs: 90000 }, 'slow'],
  ];
  for (const [world, result] of cases) {
    const { ok, summary } = await tested(world);
    assert.deepEqual([ok, summary.result, summary.ready], [true, result, false]);
  }
});

test('at its slowest it still ends before its watchdog', async () => {
  for (const replyMs of [4000, 30000, 45000, 90000]) for (const callMs of [300, 7900]) for (const reply of [undefined, throws(OFFLINE)]) {
    const { endedAt } = await tested({ replyMs, callMs, reply });
    assert.ok(endedAt <= TEST.UNTIL_MS && TEST.UNTIL_MS < WATCHDOG_TEST_MS, `${endedAt}`);
  }
});

test('what the watchdog tells of a hanging test is a slow Kin, in the form of every result', () => {
  assert.equal(HANGING_TEST.ok, true);
  assert.deepEqual(JSON.parse(HANGING_TEST.message), { result: 'slow', ms: WATCHDOG_TEST_MS, ready: false });
});

test('only the action of the test is a test', () => {
  const ACTION = { trigger: 'action', action: 'test_kin', input: { kinId: 'k1' } };
  assert.equal(isKinTest(ACTION), true);
  for (const event of [null, 1, 'action', [], {}, { trigger: 'schedule' }, { ...ACTION, trigger: 'wake' }, { ...ACTION, action: 'other' }]) assert.equal(isKinTest(event), false);
});

test('what started a run is known at once, or after a moment is taken as unknown', async () => {
  const from = async (write, limitMs = 40) => {
    const stream = new PassThrough();
    write(stream);
    const startedAt = performance.now();
    return [await readEvent(stream, limitMs), performance.now() - startedAt];
  };
  const text = '{"trigger":"action","input":{"kinId":"é"}}';
  const parts = Buffer.from(text);
  assert.deepEqual((await from((s) => s.end(text)))[0], JSON.parse(text));
  assert.deepEqual((await from((s) => { s.write(parts.subarray(0, 38)); setTimeout(() => s.write(parts.subarray(38)), 5); }))[0], JSON.parse(text), 'cut inside a letter');
  const [open, ms] = await from((s) => s.write(text), 5000);
  assert.deepEqual(open, JSON.parse(text));
  assert.ok(ms < 1000, 'it does not wait for the end');
  for (const write of [(s) => s.end(), (s) => s.end('not json'), (s) => s.write('{"trigger":'), () => {}, (s) => s.destroy(new Error('x'))]) assert.equal((await from(write))[0], null);
  assert.ok(EVENT_MAX_MS <= 1000);
});
