import test from 'node:test';
import assert from 'node:assert/strict';
import { OUTFIT_STATUS } from '../../../src/core/outfit/config.js';
import { afterDescription, afterSame, isDescribed, readOutfits, withOutfit } from '../../../src/core/outfit/outfit.js';
import { DamagedFile } from '../../../src/core/saved.js';

const { CONFIRMED, UNCONFIRMED, CHANGED } = OUTFIT_STATUS;
const NOW = '2026-12-22T11:00:00.000Z';
const WORN = {
  clothes: 'camisa “branca”', shoes: null, accessories: 'none',
  since: '2026-12-22T09:00:00.000Z', checkedAt: '2026-12-22T10:00:00.000Z', status: CONFIRMED,
};

test('yes keeps every word and is confirmed now, whatever it was', () => {
  for (const status of [CONFIRMED, UNCONFIRMED]) assert.deepEqual(afterSame({ ...WORN, status }, 'yes', NOW), { ...WORN, checkedAt: NOW });
});

test('no is changed, no clear answer is not confirmed; the outfit and its last confirmation stay', () => {
  assert.deepEqual(afterSame(WORN, 'no', NOW), { ...WORN, status: CHANGED });
  assert.deepEqual(afterSame(WORN, null, NOW), { ...WORN, status: UNCONFIRMED });
  const unconfirmed = { ...WORN, status: UNCONFIRMED };
  assert.equal(afterSame(unconfirmed, null, NOW), unconfirmed, 'nothing new to save');
});

test('a description replaces the whole outfit, and unknown parts are never filled in', () => {
  const said = { clothes: 'dress', shoes: 'boots', accessories: null };
  for (const last of [null, WORN, { ...WORN, status: CHANGED }]) {
    assert.deepEqual(afterDescription(last, said, NOW), { ...said, since: NOW, checkedAt: NOW, status: CONFIRMED });
    assert.equal(afterDescription(last, { ...said, clothes: null }, NOW), last, 'without clothes it cannot be used');
  }
  assert.equal(afterDescription(null, { clothes: 'none', shoes: 'none', accessories: 'none' }, NOW).clothes, 'none');
});

test('only an outfit that is there and has not changed can be asked about', () => {
  const outfits = [null, ...[CONFIRMED, UNCONFIRMED, CHANGED].map((status) => ({ ...WORN, status }))];
  assert.deepEqual(outfits.map(isDescribed), [false, true, true, false]);
});

test('every Kin has its own', () => {
  const one = withOutfit(readOutfits(null), 'k1', WORN);
  const two = withOutfit(one, 'k2', { ...WORN, clothes: 'robe' });
  assert.deepEqual([two.outfits.k1.clothes, two.outfits.k2.clothes], ['camisa “branca”', 'robe']);
  assert.deepEqual(Object.keys(one.outfits), ['k1'], 'the one given is left alone');
});

test('outfit.json: missing is none, damaged is said to be damaged', () => {
  assert.deepEqual(readOutfits(null), { v: 1, outfits: {} });
  const saved = { v: 1, outfits: { k1: WORN } };
  assert.deepEqual(readOutfits(JSON.stringify(saved)), saved);
  const bad = (fields) => JSON.stringify({ v: 1, outfits: { k1: { ...WORN, ...fields } } });
  for (const text of ['', '{"v":1,', '{}', '{"v":2,"outfits":{}}', '{"v":1,"outfits":[]}', '{"v":1,"outfits":{"k1":null}}', bad({ clothes: null }),
    bad({ clothes: '' }), bad({ shoes: 3 }), bad({ status: 'odd' }), bad({ since: 'soon' }), bad({ checkedAt: undefined })]) {
    assert.throws(() => readOutfits(text), DamagedFile, text);
  }
});
