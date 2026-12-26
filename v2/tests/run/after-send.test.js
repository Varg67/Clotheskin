// The one question that follows a send, and none when nothing does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { afterSend } from '../../run/after-send.js';
import { FOLLOWS } from '../../src/core/sleep/config.js';

/** What a Kin is asked after a send that is followed by this. */
async function askedAfter(follows) {
  const asks = [];
  const kin = {
    read: async () => null,
    write: async () => {},
    kins: async () => [{ id: 'k1', name: 'Isa' }],
    ask: async (_kinId, question) => { asks.push(question); return '{}'; },
  };
  const io = { kin, elapsed: () => 1000, now: () => new Date('2026-12-23T02:16:00.000Z'), wait: async () => {}, log: () => {} };
  await afterSend({ kinId: 'k1', tz: 'America/Sao_Paulo', follows, sleep: { keepWakeTime: async () => true } }, io);
  return asks;
}

test('each of them asks its one question, and nothing asks nothing', async () => {
  const [hour, ...noMore] = await askedAfter(FOLLOWS.WAKE_TIME);
  assert.match(hour, /At what time will you wake up\?/);
  const [outfit, ...norHere] = await askedAfter(FOLLOWS.OUTFIT);
  assert.match(outfit, /What are you wearing now\?/);
  assert.deepEqual([noMore, norHere, await askedAfter(FOLLOWS.NOTHING)], [[], [], []]);
});
