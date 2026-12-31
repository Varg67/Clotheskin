import test from 'node:test';
import assert from 'node:assert/strict';
import { ANSWER_STATUS, LEFT_OUT, YES_EXPLAINED } from '../../../src/core/field.js';
import { LAST_QUESTION, ONE_PIECE } from '../../../src/core/outfit/config.js';
import { outfitAfter, readOutfits } from '../../../src/core/outfit/outfit.js';
import { DamagedFile } from '../../../src/core/saved.js';

const { CONFIRMED, UNCONFIRMED, CHANGED } = ANSWER_STATUS;
const NOW = '2026-12-22T11:00:00.000Z';
const NEW = { since: NOW, checkedAt: NOW, status: CONFIRMED };
const WORN = {
  upper: 'camisa “branca”', lower: 'jeans', shoes: 'boots', accessories: 'none',
  since: '2026-12-22T09:00:00.000Z', checkedAt: '2026-12-22T10:00:00.000Z', status: CONFIRMED,
};
const parts = (upper, lower, shoes = null, accessories = null) => ({ upper, lower, shoes, accessories });
const answer = (same, ...said) => ({ same_outfit: same, ...parts(...said) });
const clothes = (upper, lower) => { const o = outfitAfter(null, parts(upper, lower), NOW); return o && [o.upper, o.lower]; };

test('nothing saved: an outfit is saved, with what is unknown as unknown', () => {
  assert.deepEqual(outfitAfter(null, parts('shirt', 'jeans', 'boots', null), NOW), { ...parts('shirt', 'jeans', 'boots'), ...NEW });
  assert.deepEqual([clothes('shirt', null), clothes(null, 'jeans')], [['shirt', null], [null, 'jeans']], 'one part is enough');
  assert.equal(outfitAfter(null, parts(null, null, 'boots', 'ring'), NOW), null, 'shoes alone are no outfit');
});

test('yes keeps every word, whatever stands beside it', () => {
  const others = [parts(null, null), parts('dress', ONE_PIECE, 'heels', 'ring'), parts('CAMISA', 'shorts', 'none', 'none')];
  for (const status of [CONFIRMED, UNCONFIRMED]) for (const other of others) {
    assert.deepEqual(outfitAfter({ ...WORN, status }, { same_outfit: 'yes', ...other }, NOW), { ...WORN, checkedAt: NOW });
  }
});

test('yes fills in only a part that was unknown', () => {
  const filled = (last, ...said) => {
    const { upper, lower, shoes, accessories } = outfitAfter({ ...WORN, ...last }, answer('yes', ...said), NOW);
    return [upper, lower, shoes, accessories];
  };
  assert.deepEqual(filled({ shoes: null }, 'x', 'y', 'heels', 'ring'), [WORN.upper, 'jeans', 'heels', 'none']);
  assert.deepEqual(filled({ lower: null }, 'x', 'skirt'), [WORN.upper, 'skirt', 'boots', 'none']);
  assert.deepEqual(filled({ upper: null }, 'top', null), ['top', 'jeans', 'boots', 'none']);
  assert.deepEqual(filled({ upper: 'Dress', lower: null }, 'dress.', ONE_PIECE), ['Dress', ONE_PIECE, 'boots', 'none']);
  assert.deepEqual(filled({ upper: null, lower: 'dress' }, 'dress', ONE_PIECE), ['dress', ONE_PIECE, 'boots', 'none']);
  assert.deepEqual(filled({ upper: 'shirt', lower: null }, 'dress', ONE_PIECE), ['shirt', null, 'boots', 'none'], 'a shirt is not made one piece');
  assert.deepEqual(filled({ upper: null, lower: 'jeans' }, 'dress', ONE_PIECE), [null, 'jeans', 'boots', 'none']);
});

test('no: a new outfit replaces the whole one, and without one it is marked as changed', () => {
  assert.deepEqual(outfitAfter(WORN, answer('no', 'top', null), NOW), { ...parts('top', null), ...NEW }, 'never a part of the old one');
  assert.deepEqual(outfitAfter(WORN, answer('no', null, null, 'heels'), NOW), { ...WORN, status: CHANGED });
});

test('no clear answer: not confirmed, also beside a full outfit', () => {
  for (const same of [null, undefined]) for (const said of [parts(null, null), parts('dress', ONE_PIECE)]) {
    assert.deepEqual(outfitAfter(WORN, { same_outfit: same, ...said }, NOW), { ...WORN, status: UNCONFIRMED });
  }
});

test('only a yes fills in a part', () => {
  const last = { ...WORN, lower: null, shoes: null };
  assert.deepEqual(outfitAfter(last, answer(null, WORN.upper, 'skirt', 'heels'), NOW), { ...last, status: UNCONFIRMED });
  assert.deepEqual(outfitAfter(last, answer('no', null, null, 'heels'), NOW), { ...last, status: CHANGED });
});

test('after a change that was not described any outfit is the new one, and until then it stays changed', () => {
  const last = { ...WORN, status: CHANGED };
  assert.deepEqual(outfitAfter(last, parts('top', null, 'heels'), NOW), { ...parts('top', null, 'heels'), ...NEW });
  assert.deepEqual(outfitAfter(last, parts(null, null, 'heels'), NOW), last);
});

test('one piece, however it is written', () => {
  for (const said of ['one piece', 'One-Piece', 'ONE PIECE', ' one  piece. ', 'one\u2011piece', 'one – piece']) {
    assert.deepEqual(clothes('red dress', said), ['red dress', ONE_PIECE], said);
    assert.deepEqual(clothes(said, 'red dress'), ['red dress', ONE_PIECE], said);
    assert.deepEqual([clothes(said, 'none'), clothes('none', said)], [[null, 'none'], ['none', null]], said);
    assert.deepEqual([clothes(said, null), clothes(null, said), clothes(said, said)], [null, null, null], said);
  }
  assert.deepEqual(clothes('Red dress', 'red  dress.'), ['Red dress', ONE_PIECE], 'the same piece twice');
});

test('two parts stay two parts, as written', () => {
  for (const two of [['dress', 'black tights'], ['none', 'none'], ['None.', 'jeans'], ['one-piece swimsuit', 'none'],
    ['one-piece swimsuit', 'shorts'], ['two piece', 'a one piece'], ['camisa', 'calça']]) assert.deepEqual(clothes(...two), two);
});

test('outfit.json: missing is none, damaged is said to be damaged', () => {
  assert.deepEqual(readOutfits(null), { v: 1, outfits: {}, lastQuestion: {} });
  const file = (fields) => JSON.stringify({ v: 1, outfits: { k1: { ...WORN, ...fields } } });
  for (const good of [{}, { upper: null }, parts('dress', null)]) assert.deepEqual(readOutfits(file(good)).outfits.k1, { ...WORN, ...good });
  for (const text of ['', '{"v":1,', '{}', '{"v":2,"outfits":{}}', '{"v":1,"outfits":[]}', '{"v":1,"outfits":{"k1":null}}',
    ...[parts(null, null), { upper: '' }, { lower: undefined }, { shoes: 3 }, { status: 'odd' }, { since: 'soon' }, { checkedAt: null }].map(file)]) {
    assert.throws(() => readOutfits(text), DamagedFile, text);
  }
});

test('outfit.json also holds how the last question went, by Kin, without an outfit too', () => {
  const file = (lastQuestion) => JSON.stringify({ v: 1, outfits: {}, lastQuestion });
  for (const how of Object.values(LAST_QUESTION)) assert.deepEqual(readOutfits(file({ k1: how })).lastQuestion, { k1: how });
  for (const damaged of [{ k1: 'odd' }, { k1: null }, [], 'read']) assert.throws(() => readOutfits(file(damaged)), DamagedFile);
});

test('the Kin left out whether it is the same outfit: a yes when every part that it names is the saved one', () => {
  const all = [WORN.upper, 'jeans', 'boots', 'none'];
  for (const status of [CONFIRMED, UNCONFIRMED]) {
    const last = { ...WORN, status };
    for (const said of [all, ['CAMISA  “branca”.', ' Jeans', 'boots.', 'None.'], [WORN.upper, null], [null, 'jeans', null, 'none']]) {
      assert.deepEqual(outfitAfter(last, answer(LEFT_OUT, ...said), NOW), { ...WORN, checkedAt: NOW }, said.join());
    }
    for (const said of [['dress', ONE_PIECE], ['dress', 'jeans', 'boots', 'none'], [...all.slice(0, 2), 'heels', 'none'], [WORN.upper, null, null, 'ring'], [WORN.upper, 'none']]) {
      assert.deepEqual(outfitAfter(last, answer(LEFT_OUT, ...said), NOW), { ...parts(...said), ...NEW }, 'the whole outfit is a new one, never a part');
    }
    for (const said of [[null, null], [null, null, 'heels', 'ring'], [null, null, 'boots']]) {
      assert.deepEqual(outfitAfter(last, answer(LEFT_OUT, ...said), NOW), { ...WORN, status: UNCONFIRMED }, 'without an outfit it is no answer');
    }
  }
});

test('left out: a part that was unknown is not the saved one, and one piece counts however it is written', () => {
  assert.deepEqual(outfitAfter({ ...WORN, shoes: null }, answer(LEFT_OUT, WORN.upper, 'jeans', 'heels'), NOW), { ...parts(WORN.upper, 'jeans', 'heels'), ...NEW });
  assert.deepEqual(outfitAfter({ ...WORN, shoes: null }, answer(LEFT_OUT, WORN.upper, 'jeans'), NOW), { ...WORN, shoes: null, checkedAt: NOW });
  const dress = { ...WORN, upper: 'Red dress', lower: ONE_PIECE };
  for (const said of [['red dress', 'One-Piece'], ['one piece', 'red dress'], ['red dress', 'red  dress.'], ['red dress', null]]) {
    assert.deepEqual(outfitAfter(dress, answer(LEFT_OUT, ...said), NOW), { ...dress, checkedAt: NOW }, said.join());
  }
  assert.deepEqual(outfitAfter(dress, answer(LEFT_OUT, 'red dress', 'tights'), NOW), { ...parts('red dress', 'tights'), ...NEW });
});

test('left out with nothing to compare with: as when it was not asked', () => {
  for (const last of [null, { ...WORN, status: CHANGED }]) for (const said of [[WORN.upper, 'jeans', 'boots', 'none'], ['top', null], [null, null, 'heels']]) {
    assert.deepEqual(outfitAfter(last, answer(LEFT_OUT, ...said), NOW), outfitAfter(last, parts(...said), NOW));
  }
});

test('same as the whole text of a part is the saved part, before one piece is read (story 67)', () => {
  const dress = { ...WORN, upper: 'Red dress', lower: ONE_PIECE, accessories: null };
  const after = (last, ...said) => outfitAfter(last, answer(...said), NOW);
  assert.deepEqual(after(WORN, 'no', 'same', 'black skirt', 'Same.', 'none'), { ...parts(WORN.upper, 'black skirt', 'boots', 'none'), ...NEW });
  assert.deepEqual(after(WORN, 'no', 'top', ' SAME ', 'heels', 'same'), { ...parts('top', 'jeans', 'heels', 'none'), ...NEW });
  assert.deepEqual(after(dress, 'no', 'blue dress', 'same', 'same', 'same'), { ...parts('blue dress', ONE_PIECE, 'boots', null), ...NEW });
  assert.deepEqual(after(dress, 'no', 'same', 'same', 'heels'), { ...parts('Red dress', ONE_PIECE, 'heels', null), ...NEW });
  for (const same of ['yes', LEFT_OUT]) {
    assert.deepEqual(after(WORN, same, 'same', 'same', 'same', 'same'), { ...WORN, checkedAt: NOW }, same);
    assert.deepEqual(after(dress, same, 'same', 'same', 'same'), { ...dress, checkedAt: NOW }, same);
  }
  assert.deepEqual(after(WORN, LEFT_OUT, 'same', 'skirt'), { ...parts(WORN.upper, 'skirt'), ...NEW });
  assert.equal(after(dress, 'yes', 'same', 'same', 'same', 'same').accessories, null, 'a part that was never known stays unknown');
});

test('same with words that add nothing is the saved part too (stories 87 to 91, and 97)', () => {
  const last = { ...WORN, upper: 'white shirt', shoes: 'sneakers', accessories: 'ring, watch' };
  const after = (from, ...said) => outfitAfter(from, answer(...said), NOW);
  for (const upper of ['same as before', 'the same as last time', 'same outfit', 'same clothes', 'same top', 'same shirt', 'same white shirt']) {
    assert.deepEqual(after(last, 'no', upper, 'jeans', 'none', 'none'), { ...parts('white shirt', 'jeans', 'none', 'none'), ...NEW }, upper);
    for (const same of ['yes', LEFT_OUT, YES_EXPLAINED]) assert.deepEqual(after(last, same, upper, 'jeans', 'sneakers', 'ring, watch'), { ...last, checkedAt: NOW });
  }
  const names = [['top', ['same bottoms', 'same bottom', 'same jeans as before'], ['same shoes'], ['same accessories', 'same accessory']]];
  for (const [upper, lowers, [shoes], accessories] of names) for (const lower of lowers) for (const accessory of accessories) {
    assert.deepEqual(after(last, 'no', upper, lower, shoes, accessory), { ...parts('top', 'jeans', 'sneakers', 'ring, watch'), ...NEW });
  }
  const others = ['same blue shirt', 'same top', 'same bottoms', 'same ring']; // a name of another part is a text
  assert.deepEqual(after(last, 'no', ...others), { ...parts(...others), ...NEW });
  assert.equal(after({ ...last, upper: 'black jacket over white shirt' }, 'no', 'same white shirt', 'jeans').upper, 'same white shirt');
  assert.equal(after(last, YES_EXPLAINED, 'same shirt, now wet', 'jeans').status, UNCONFIRMED);
});

test('same dress in both is the saved dress, still one piece (story 92)', () => {
  const dress = { ...WORN, upper: 'red dress', lower: ONE_PIECE };
  const after = (...said) => outfitAfter(dress, answer(...said), NOW);
  for (const lower of ['same dress', 'same red dress', 'same as before', 'same outfit', 'same bottoms', 'same one piece', 'one piece']) {
    assert.deepEqual(after('no', 'same dress', lower, 'heels'), { ...parts('red dress', ONE_PIECE, 'heels'), ...NEW }, lower);
    assert.deepEqual(after(YES_EXPLAINED, 'same dress', lower), { ...dress, checkedAt: NOW }, lower);
  }
  const heels = outfitAfter({ ...dress, shoes: 'black heels' }, answer('no', 'red dress', ONE_PIECE, 'same heels', 'same dress'), NOW);
  assert.deepEqual(heels, { ...parts('red dress', ONE_PIECE, 'black heels', 'same dress'), ...NEW }, 'only lower is compared with upper');
  assert.deepEqual(after('no', 'black jacket', 'same skirt'), { ...parts('black jacket', 'same skirt'), ...NEW });
});

test('same only in lower, under a saved dress, is that dress when upper names no garment (story 92)', () => {
  const dress = { ...WORN, upper: 'red dress', lower: ONE_PIECE };
  const after = (from, ...said) => outfitAfter(from, answer(...said), NOW);
  for (const upper of [null, 'none', 'None.', 'one piece']) {
    for (const lower of ['same', 'Same dress.', 'still the same red dress', 'same one piece']) {
      assert.deepEqual(after(dress, 'no', upper, lower, 'heels'), { ...parts('red dress', ONE_PIECE, 'heels'), ...NEW }, `${upper}, ${lower}`);
      for (const same of [YES_EXPLAINED, LEFT_OUT]) assert.deepEqual(after(dress, same, upper, lower), { ...dress, checkedAt: NOW }, `${same}, ${upper}, ${lower}`);
      assert.deepEqual(after({ ...dress, status: CHANGED }, 'no', upper, 'same'), after({ ...dress, status: CHANGED }, 'no', upper, null), 'nothing is saved');
    }
  }
  for (const lower of ['same', 'same dress', 'same one piece']) { // a garment in upper is the new one piece
    assert.deepEqual(after(dress, 'no', 'blue dress', lower), { ...parts('blue dress', ONE_PIECE), ...NEW }, lower);
  }
  assert.deepEqual(after(dress, 'no', 'none', 'one piece'), { ...parts('none', null), ...NEW }, 'one piece alone does not say which');
  assert.deepEqual(after(dress, 'no', 'none', 'same skirt'), { ...parts('none', 'same skirt'), ...NEW });
  assert.deepEqual(after(WORN, 'no', 'none', 'same'), { ...parts('none', 'jeans'), ...NEW }, 'only under one piece');
  assert.equal(after(dress, undefined, 'none', 'same dress').upper, 'red dress');
});

test('same with nothing saved, or when the question went without it, is unknown', () => {
  assert.equal(outfitAfter(null, answer('no', 'same', 'same', 'same', 'same'), NOW), null);
  assert.equal(outfitAfter(null, answer(undefined, 'same as before', 'same outfit', 'same shoes', 'same as before'), NOW), null, 'story 93');
  assert.deepEqual(outfitAfter(null, answer('no', 'same', 'skirt', 'same'), NOW), { ...parts(null, 'skirt'), ...NEW });
  const changed = { ...WORN, status: CHANGED };
  assert.deepEqual(outfitAfter(changed, answer(undefined, 'same', 'same', 'same'), NOW), changed);
  for (const same of [undefined, 'no', LEFT_OUT]) assert.deepEqual(outfitAfter(changed, answer(same, 'top', 'same', 'same'), NOW), { ...parts('top', null), ...NEW });
  assert.deepEqual(outfitAfter(WORN, answer(undefined, 'same', 'same'), NOW), { ...WORN, status: UNCONFIRMED });
});

test('a yes with an explanation is a yes only when no part beside it is another one (stories 71 and 73)', () => {
  const after = (last, same, ...said) => outfitAfter(last, answer(same, ...said), NOW);
  const all = [WORN.upper, WORN.lower, WORN.shoes, WORN.accessories];
  for (const status of [CONFIRMED, UNCONFIRMED]) {
    const last = { ...WORN, status };
    for (const said of [all, [null, null], ['same', 'JEANS.', 'Same.', ' none '], [WORN.upper, null, 'boots'], [null, null, 'boots']]) {
      assert.deepEqual(after(last, YES_EXPLAINED, ...said), { ...WORN, checkedAt: NOW }, said.join());
    }
    for (const said of [[...all.slice(0, 2), 'none', 'none'], ['top', ...all.slice(1)], [all[0], 'skirt'], [null, null, 'none'], [null, null, null, 'ring'], ['dress', ONE_PIECE]]) {
      assert.deepEqual(after(last, YES_EXPLAINED, ...said), { ...last, status: UNCONFIRMED }, said.join());
      assert.deepEqual(after(last, 'yes', ...said), { ...WORN, checkedAt: NOW }, `${said.join()}: a yes alone always counts`);
    }
  }
  const bare = { ...WORN, shoes: null, accessories: null };
  assert.deepEqual(after(bare, YES_EXPLAINED, 'same', 'jeans', 'heels'), { ...bare, shoes: 'heels', checkedAt: NOW }, 'a part that was unknown is filled in');
  assert.deepEqual(after(bare, YES_EXPLAINED, 'top', 'jeans', 'heels'), { ...bare, status: UNCONFIRMED }, 'but only by a yes');
  const dress = { ...WORN, upper: 'Red dress', lower: ONE_PIECE };
  for (const said of [['red dress', 'one-piece'], ['One Piece', 'red dress'], ['red dress', 'Red dress'], ['same', 'same']]) {
    assert.deepEqual(after(dress, YES_EXPLAINED, ...said), { ...dress, checkedAt: NOW }, `${said.join()}: one piece is read before`);
  }
  assert.equal(after(dress, YES_EXPLAINED, 'red dress', 'tights').status, UNCONFIRMED);
  const half = { ...WORN, upper: 'Red dress', lower: null };
  assert.deepEqual(after(half, YES_EXPLAINED, 'red dress', 'one piece'), { ...half, lower: ONE_PIECE, checkedAt: NOW });
  for (const last of [null, { ...WORN, status: CHANGED }]) assert.deepEqual(after(last, YES_EXPLAINED, 'top', 'skirt'), { ...parts('top', 'skirt'), ...NEW }, 'nothing to compare with');
});
