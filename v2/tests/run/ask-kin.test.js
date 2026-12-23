// A closed question to the Kin. The clock's own question is tested through whole starts, in program.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ask } from '../../run/ask-kin.js';
import { status } from '../helpers/fake-kindroid.js';

test('a closed question: its fields, or all unknown when the reply is not the JSON, which is no failure', async () => {
  const io = (reply) => ({ elapsed: () => 1000, wait: async () => {}, kin: { kins: async () => [{ id: 'k1', name: 'Isa' }], ask: reply } });
  const question = { kinId: 'k1', question: 'Q', fields: { same: ['yes', 'no'] } };
  assert.deepEqual(await ask(question, io(async () => 'Ok: {"same":"Yes"}')), { result: 'ok', ms: 0, text: 'Ok: {"same":"Yes"}', fields: { same: 'yes' } });
  assert.deepEqual(await ask(question, io(async () => 'Yes!')), { result: 'ok', ms: 0, text: 'Yes!', fields: { same: null } });
  assert.deepEqual(await ask(question, io(async () => { throw status(403); })), { result: 'denied', ms: 0, text: null, fields: null });
});
