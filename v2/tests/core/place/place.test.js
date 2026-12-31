import test from 'node:test';
import assert from 'node:assert/strict';
import { ANSWER_STATUS, LEFT_OUT, YES_EXPLAINED } from '../../../src/core/field.js';
import { placeAfter, readPlaces } from '../../../src/core/place/place.js';
import { DamagedFile } from '../../../src/core/saved.js';

const { CONFIRMED, UNCONFIRMED, CHANGED } = ANSWER_STATUS;
const NOW = '2026-12-22T11:00:00.000Z';
const BEFORE = '2026-12-22T10:00:00.000Z';
const HOME = { place: 'cozinha “azul”', since: '2026-12-22T09:00:00.000Z', checkedAt: BEFORE, status: CONFIRMED, action: 'cooking', actionAt: BEFORE };
const READS = { action: 'reading', actionAt: NOW };
const answer = (same, place, action = 'reading') => ({ ...(same !== undefined && { same_place: same }), place, action });

test('every row of the table, whatever the saved place was', () => {
  for (const status of [CONFIRMED, UNCONFIRMED]) {
    const last = { ...HOME, status };
    for (const place of [null, 'garden', HOME.place]) {
      assert.deepEqual(placeAfter(last, answer('yes', place), NOW), { ...HOME, checkedAt: NOW, ...READS }, 'yes');
      assert.deepEqual(placeAfter(last, answer(null, place), NOW), { ...HOME, status: UNCONFIRMED, ...READS }, 'no clear answer');
    }
    assert.deepEqual(placeAfter(last, answer('no', 'garden'), NOW), { place: 'garden', since: NOW, checkedAt: NOW, status: CONFIRMED, ...READS });
    assert.deepEqual(placeAfter(last, answer('no', null), NOW), { ...HOME, status: CHANGED, ...READS });
  }
});

test('after a change that was not described any place is the new one, and until then it stays changed', () => {
  const last = { ...HOME, status: CHANGED };
  assert.deepEqual(placeAfter(last, answer(undefined, 'garden'), NOW), { place: 'garden', since: NOW, checkedAt: NOW, status: CONFIRMED, ...READS });
  assert.deepEqual(placeAfter(last, answer(undefined, null), NOW), { ...last, ...READS }, 'the action is still taken');
  assert.deepEqual(placeAfter(last, answer(undefined, null, null), NOW), { ...last, action: null, actionAt: null });
});

test('nothing saved: a place is saved; without one only the action is; with neither there is nothing', () => {
  const none = { place: null, since: null, checkedAt: null, status: UNCONFIRMED };
  const garden = { place: 'garden', since: NOW, checkedAt: NOW, status: CONFIRMED };
  assert.deepEqual(placeAfter(null, answer(undefined, 'garden'), NOW), { ...garden, ...READS });
  assert.deepEqual(placeAfter(null, answer(undefined, 'garden', null), NOW), { ...garden, action: null, actionAt: null });
  assert.deepEqual(placeAfter(null, answer(undefined, null), NOW), { ...none, ...READS });
  assert.deepEqual(placeAfter({ ...none, ...READS }, answer(undefined, 'garden'), NOW), { ...garden, ...READS });
  assert.equal(placeAfter(null, answer(undefined, null, null), NOW), null);
});

test('an unknown action replaces the last one', () => {
  assert.deepEqual(placeAfter(HOME, answer('yes', null, null), NOW), { ...HOME, checkedAt: NOW, action: null, actionAt: null });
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

test('the question went without the saved place: a place in the answer replaces it, without one it is not confirmed', () => {
  assert.deepEqual(placeAfter(HOME, answer(undefined, 'garden'), NOW), { place: 'garden', since: NOW, checkedAt: NOW, status: CONFIRMED, ...READS });
  assert.deepEqual(placeAfter(HOME, answer(undefined, null), NOW), { ...HOME, status: UNCONFIRMED, ...READS });
});

test('the Kin left out whether it is the same place: the place that it wrote says so', () => {
  for (const status of [CONFIRMED, UNCONFIRMED]) {
    const last = { ...HOME, status };
    for (const same of [HOME.place, 'Cozinha  “AZUL”.', ' cozinha\n“azul” ']) {
      assert.deepEqual(placeAfter(last, answer(LEFT_OUT, same), NOW), { ...HOME, checkedAt: NOW, ...READS }, same);
    }
    for (const other of ['office', 'cozinha', 'cozinha “azul” e sala', 'cozinha, “azul”']) {
      const moved = { place: other, since: NOW, checkedAt: NOW, status: CONFIRMED };
      assert.deepEqual(placeAfter(last, answer(LEFT_OUT, other), NOW), { ...moved, ...READS });
    }
    assert.deepEqual(placeAfter(last, answer(LEFT_OUT, null), NOW), { ...HOME, status: UNCONFIRMED, ...READS }, 'without a place it is no answer');
  }
});

test('left out with nothing to compare with: as when it was not asked', () => {
  const none = { place: null, since: null, checkedAt: null, status: UNCONFIRMED, ...READS };
  for (const last of [null, none, { ...HOME, status: CHANGED }]) {
    for (const said of [['garden', 'reading'], [HOME.place, 'reading'], ['garden', null], [null, 'reading'], [null, null]]) {
      assert.deepEqual(placeAfter(last, answer(LEFT_OUT, ...said), NOW), placeAfter(last, answer(undefined, ...said), NOW));
    }
  }
});

test('same as the whole text is the saved place, before anything is decided (story 68)', () => {
  const none = { place: null, since: null, checkedAt: null, status: UNCONFIRMED, action: 'cooking', actionAt: BEFORE };
  for (const word of ['same', 'Same.', ' SAME ']) {
    for (const same of ['yes', 'no', null, LEFT_OUT]) {
      assert.deepEqual(placeAfter(HOME, answer(same, word), NOW), placeAfter(HOME, answer(same, HOME.place), NOW), `${same}, ${word}`);
      for (const last of [null, none, { ...HOME, status: CHANGED }]) {
        assert.deepEqual(placeAfter(last, answer(same, word), NOW), placeAfter(last, answer(same, null), NOW), `${same}, ${word}: nothing is saved`);
      }
    }
    assert.deepEqual(placeAfter(HOME, answer(undefined, word), NOW), { ...HOME, status: UNCONFIRMED, ...READS }, 'the question went without it');
    assert.equal(placeAfter(null, answer('no', word, null), NOW), null, 'nothing is known');
  }
  assert.deepEqual(placeAfter(HOME, answer('no', 'same'), NOW), { place: HOME.place, since: NOW, checkedAt: NOW, status: CONFIRMED, ...READS });
  assert.equal(placeAfter(HOME, answer('no', 'same sofa'), NOW).place, 'same sofa', 'words that add something are a text');
  assert.equal(placeAfter(HOME, answer('yes', 'same', 'same'), NOW).action, 'same', 'an action is not asked about again');
});

test('same with words that add nothing is the saved place too, and an action has no same (stories 93 to 96)', () => {
  const last = { ...HOME, place: 'kitchen' };
  const since = { since: NOW, checkedAt: NOW, status: CONFIRMED };
  const after = (from, same, ...said) => placeAfter(from, answer(same, ...said), NOW);
  for (const place of ['same place', 'same kitchen', 'same room as before', 'the same spot', 'same location', 'same one', 'same as above']) {
    for (const same of ['yes', 'no', null, LEFT_OUT]) assert.deepEqual(after(last, same, place), after(last, same, 'kitchen'), `${same}, ${place}`);
    assert.deepEqual(after(last, YES_EXPLAINED, place), after(last, null, 'kitchen'), 'the explanation may take the yes back (story 97)');
    assert.deepEqual(after(last, 'no', place), { place: 'kitchen', ...since, ...READS });
  }
  for (const place of ['same outfit', 'same bedroom', 'same kitchen table']) assert.deepEqual(after(last, 'no', place), { place, ...since, ...READS });
  for (const place of ["kitchen in Ana's house", "Ana's house"]) assert.equal(after({ ...last, place }, 'no', 'same house').place, 'same house', 'a place has no last words');
  assert.equal(after(last, 'no', 'same place', 'same as before').action, 'same as before');
  for (const place of ['same as before', 'same place', 'same room']) {
    assert.equal(after(null, 'no', place, null), null, 'nothing is known');
    assert.deepEqual(after(last, undefined, place), after(last, undefined, null), 'the question went without it');
  }
});

test('a yes with an explanation is a yes only without another place beside it (stories 72 and 73)', () => {
  for (const status of [CONFIRMED, UNCONFIRMED]) for (const action of ['reading', null]) {
    const last = { ...HOME, status };
    const after = (same, place) => placeAfter(last, answer(same, place, action), NOW);
    for (const place of [HOME.place, ' Cozinha  “AZUL”. ', 'same', null]) assert.deepEqual(after(YES_EXPLAINED, place), after('yes', null), String(place));
    for (const place of ['garden', 'cozinha', 'same garden']) assert.deepEqual(after(YES_EXPLAINED, place), after(null, null), place);
    assert.deepEqual(after('yes', 'garden'), { ...last, ...after('yes', null) }, 'a yes alone always counts (story 74)');
  }
  const none = { place: null, since: null, checkedAt: null, status: UNCONFIRMED, action: 'cooking', actionAt: BEFORE };
  for (const last of [null, none, { ...HOME, status: CHANGED }]) for (const place of ['garden', 'same', null]) {
    assert.deepEqual(placeAfter(last, answer(YES_EXPLAINED, place), NOW), placeAfter(last, answer('yes', place), NOW), 'nothing to compare with');
  }
});
