// A file by Kin in one send. What place.js, sleep.js and check-outfit.js do with it is in their own tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { savedByKin } from '../../run/saved-by-kin.js';
import { isText, readByKin } from '../../src/core/saved.js';
import { OFFLINE } from '../helpers/fake-kindroid.js';

const ABOUT = { path: 'things.json', damagedPath: 'things.damaged.json', key: 'things', read: (text) => readByKin(text, { things: isText }) };
/** The file of `k1` with this text, and what is written. `broken`: whether a write fails. */
function opened(text, { broken = () => false, readAgain } = {}) {
  const writes = [];
  const lines = [];
  const kin = { write: async (path, written) => { if (broken()) throw OFFLINE; writes.push([path, written]); } };
  const io = { kin, elapsed: () => 1000, wait: async () => {}, log: (line) => lines.push(line) };
  return { file: savedByKin(ABOUT, { kinId: 'k1', fileText: () => text, readAgain }, io), writes, lines };
}
const holding = (things) => JSON.stringify({ v: 1, things });

test('a second change goes on from the first, and leaves the other Kins alone', async () => {
  const { file, writes } = opened(holding({ k1: 'a', k2: 'b' }));
  assert.equal(file.last(), 'a');
  for (const more of ['1', '2']) assert.equal(await file.keep((last) => ({ things: last + more })), true);
  assert.deepEqual(writes.map(([, text]) => text), [holding({ k1: 'a1', k2: 'b' }), holding({ k1: 'a12', k2: 'b' })]);
});

test('nothing new is not written, and is kept all the same', async () => {
  for (const [text, value] of [[holding({ k1: 'a' }), 'a'], [holding({ k1: 'a' }), null], [null, null]]) {
    const { file, writes } = opened(text);
    file.last();
    assert.deepEqual([await file.keep(() => ({ things: value })), writes], [true, []]);
  }
});

test('one that cannot be written or read says so, and the log tells only which file', async () => {
  const refused = opened(holding({ k1: 'PRIVATE' }), { broken: () => true });
  refused.file.last();
  assert.deepEqual([await refused.file.keep(() => ({ things: 'new' })), refused.lines], [false, ['things.json was not saved']]);
  const unread = opened(undefined, { readAgain: async () => { throw OFFLINE; } });
  assert.equal(unread.file.last(), null);
  assert.deepEqual([await unread.file.keep(() => ({ things: 'new' })), unread.writes], [false, []]);
});
