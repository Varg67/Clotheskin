// A closed question to the Kin. The clock's own question is tested through whole starts, in program.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ask } from '../../run/ask-kin.js';
import { ASK } from '../../run/limits.js';
import { OFFLINE, status } from '../helpers/fake-kindroid.js';

test('a closed question: its fields, or all unknown when the reply is not the JSON, which is no failure', async () => {
  const io = (reply) => ({ elapsed: () => 1000, wait: async () => {}, kin: { kins: async () => [{ id: 'k1', name: 'Isa' }], ask: reply } });
  const question = { kinId: 'k1', question: 'Q', fields: { same: ['yes', 'no'] } };
  assert.deepEqual(await ask(question, io(async () => 'Ok: {"same":"Yes"}')), { result: 'ok', ms: 0, text: 'Ok: {"same":"Yes"}', fields: { same: 'yes' } });
  assert.deepEqual(await ask(question, io(async () => 'Yes!')), { result: 'ok', ms: 0, text: 'Yes!', fields: { same: null } });
  assert.deepEqual(await ask(question, io(async () => { throw status(403); })), { result: 'denied', ms: 0, text: null, fields: null });
});

/** Asks in a world where the list of Kins takes `kinsMs`, and counts the calls. */
async function asked({ kins = async () => [{ id: 'k1' }], reply = async () => 'At home.', kinsMs = 300, once } = {}) {
  let time = 0;
  const calls = { kins: 0, ask: 0 };
  const io = {
    elapsed: () => time,
    wait: async (ms) => { time += ms; },
    kin: {
      kins: () => { calls.kins += 1; time += kinsMs; return kins(); },
      ask: () => { calls.ask += 1; return reply(); },
    },
  };
  const { result } = await ask({ kinId: 'k1', question: 'Q', once }, io);
  return [result, calls.kins, calls.ask];
}
const fails = (failure) => async () => { throw failure; };

test('a 404 is a Kin that is not there only for the question; for the list of Kins it says nothing about this Kin', async () => {
  assert.deepEqual(await asked({ reply: fails(status(404)) }), ['no_kin', 1, 1]);
  assert.deepEqual(await asked({ kins: async () => [{ id: 'k2' }] }), ['no_kin', 1, 0]);
  assert.deepEqual(await asked({ kins: fails(status(404)) }), ['failed', 1, 0]);
  assert.deepEqual(await asked({ kins: fails(status(403)) }), ['denied', 1, 0], 'every other problem stays what it is');
});

test('asked once, neither the list of Kins nor the question gets a second try', async () => {
  for (const failure of [OFFLINE, status(503)]) {
    assert.deepEqual((await asked({ kins: fails(failure) })).slice(1), [2, 0]);
    assert.deepEqual((await asked({ reply: fails(failure) })).slice(1), [1, 2]);
    assert.deepEqual((await asked({ kins: fails(failure), once: true })).slice(1), [1, 0]);
    assert.deepEqual((await asked({ reply: fails(failure), once: true })).slice(1), [1, 1]);
  }
});

test('when the list of Kins took so long that no question fits, none is asked, and it counts as slow', async () => {
  const latest = ASK.UNTIL_MS - ASK.MIN_MS;
  assert.deepEqual(await asked({ kinsMs: latest }), ['ok', 1, 1]);
  assert.deepEqual(await asked({ kinsMs: latest + 1 }), ['slow', 1, 0]);
});
