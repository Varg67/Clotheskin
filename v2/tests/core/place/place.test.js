import test from 'node:test';
import assert from 'node:assert/strict';
import { ANSWER_STATUS } from '../../../src/core/field.js';
import { afterAnswer, readPlaces, withPlace } from '../../../src/core/place/place.js';
import { DamagedFile } from '../../../src/core/saved.js';

const { CONFIRMED, UNCONFIRMED, CHANGED } = ANSWER_STATUS;
const NOW = '2026-12-22T11:00:00.000Z';
const BEFORE = '2026-12-22T10:00:00.000Z';
const HOME = { place: 'cozinha “azul”', since: '2026-12-22T09:00:00.000Z', checkedAt: BEFORE, status: CONFIRMED, action: 'cooking', actionAt: BEFORE };
const READS = { action: 'reading', actionAt: NOW };
const answer = (same, place, action = 'reading') => ({ ...(same !== undefined && { same_place: same }), place, action });

test('every row of the table, whatever the saved place was', () => {
  for (const status of [CONFIRMED, UNCONFIRMED, CHANGED]) {
    const last = { ...HOME, status };
    for (const place of [null, 'garden', HOME.place]) {
      assert.deepEqual(afterAnswer(last, answer('yes', place), NOW), { ...HOME, checkedAt: NOW, ...READS }, 'yes');
      assert.deepEqual(afterAnswer(last, answer(null, place), NOW), { ...HOME, status: UNCONFIRMED, ...READS }, 'no clear answer');
    }
    assert.deepEqual(afterAnswer(last, answer('no', 'garden'), NOW), { place: 'garden', since: NOW, checkedAt: NOW, status: CONFIRMED, ...READS });
    assert.deepEqual(afterAnswer(last, answer('no', null), NOW), { ...HOME, status: CHANGED, ...READS });
  }
});

test('nothing saved: a place is saved; without one only the action is; with neither there is nothing', () => {
  const none = { place: null, since: null, checkedAt: null, status: UNCONFIRMED };
  const garden = { place: 'garden', since: NOW, checkedAt: NOW, status: CONFIRMED };
  assert.deepEqual(afterAnswer(null, answer(undefined, 'garden'), NOW), { ...garden, ...READS });
  assert.deepEqual(afterAnswer(null, answer(undefined, 'garden', null), NOW), { ...garden, action: null, actionAt: null });
  assert.deepEqual(afterAnswer(null, answer(undefined, null), NOW), { ...none, ...READS });
  assert.deepEqual(afterAnswer({ ...none, ...READS }, answer(undefined, 'garden'), NOW), { ...garden, ...READS });
  assert.equal(afterAnswer(null, answer(undefined, null, null), NOW), null);
});

test('an unknown action replaces the last one', () => {
  assert.deepEqual(afterAnswer(HOME, answer('yes', null, null), NOW), { ...HOME, checkedAt: NOW, action: null, actionAt: null });
});

test('every Kin has its own', () => {
  const one = withPlace(readPlaces(null), 'k1', HOME);
  const two = withPlace(one, 'k2', { ...HOME, place: 'bar' });
  assert.deepEqual([two.places.k1.place, two.places.k2.place, Object.keys(one.places)], [HOME.place, 'bar', ['k1']]);
});

test('place.json: missing is none, damaged is said to be damaged', () => {
  assert.deepEqual(readPlaces(null), { v: 1, places: {} });
  const file = (fields) => JSON.stringify({ v: 1, places: { k1: { ...HOME, ...fields } } });
  for (const good of [{}, { action: null, actionAt: null }, { place: null, since: null, checkedAt: null, status: UNCONFIRMED }]) {
    assert.deepEqual(readPlaces(file(good)).places.k1, { ...HOME, ...good });
  }
  for (const text of ['', '{"v":1,', '{}', '{"v":2,"places":{}}', '{"v":1,"places":[]}', '{"v":1,"places":{"k1":null}}',
    ...[{ place: '' }, { place: 3 }, { status: 'odd' }, { since: 'soon' }, { checkedAt: undefined }, { action: '' }, { actionAt: 1 }].map(file)]) {
    assert.throws(() => readPlaces(text), DamagedFile, text);
  }
});
