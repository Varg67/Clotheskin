// The rule is in v2/docs/modules/communication.md, "`same` with more words"; whole replies are in run/same-stories.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { namesAgain, namesAgainInShort, pointsBack } from '../../src/core/same.js';

const SHIRT = 'white shirt';
const NAMES = ['top', 'outfit'];

test('a text that does not begin with same is never read as same', () => {
  const texts = ['white shirt', 'none', 'shirt, same as before', 'not the same', 'samey shirt', 'sameshirt', 'my same shirt', 'the shirt', 'the',
    '...', ' White Shirt. ', 'as before', 'exactly as before', 'almost the same', 'still not the same', 'still wearing the same shirt', 'exactly', 'still', 'top', null];
  for (const text of texts) {
    const read = [pointsBack(text, NAMES), namesAgain(text, SHIRT), namesAgainInShort(text, SHIRT)];
    assert.deepEqual(read, [false, false, false], String(text));
  }
});

test('words that only point back leave nothing (story 87)', () => {
  const texts = ['same', ' SAME. ', 'the same', 'same as before', 'the same as last time', 'same as previously', 'same as earlier', 'same as saved', 'same, still', 'same ones', '"same"',
    'same!', 'same – as before…', 'same-as-before', 'same\nas  before', 'still the same', 'Still same.', 'exactly the same', 'still exactly the same as before', 'same exactly'];
  for (const text of texts) assert.ok(pointsBack(text, []), text);
  for (const text of ['same one', 'same as above', 'same as yesterday', 'same outfit', 'same, but wet', 'same? no', 'same same']) assert.ok(!pointsBack(text, []), text);
});

test('one word that names the field leaves nothing either', () => {
  for (const text of ['same top', 'the same outfit', 'same outfit as before', 'Same TOP!']) assert.ok(pointsBack(text, NAMES), text);
  for (const text of ['same shoes', 'same tops', 'same top outfit', 'same red top']) assert.ok(!pointsBack(text, NAMES), text);
});

test('the whole saved text again, whatever the capitals and the signs between its words (story 88)', () => {
  const again = [
    [SHIRT, ['same white shirt', 'the same White-Shirt.', 'same (white shirt)', 'same white shirt as last time', 'exactly the same white shirt']],
    ['ring, watch', ['same ring, watch', 'same Ring / Watch as before']],
    ['The black jacket over the white shirt', ['same black jacket over white shirt', 'same black jacket over the white shirt']],
    ['saia lápis', ['same saia lápis']],
    ["Ana's house", ['same Ana’s house']],
    ['none', ['same none']],
  ];
  for (const [saved, texts] of again) for (const text of texts) {
    assert.deepEqual([namesAgain(text, saved), namesAgainInShort(text, saved)], [true, true], text);
  }
  for (const text of ['same shirt', 'same blue shirt', 'same white', 'same very white shirt', 'same white shirt, now wet', 'same', 'same as before']) assert.ok(!namesAgain(text, SHIRT), text);
  for (const text of ['same shirt', 'same none']) assert.deepEqual([namesAgain(text, null), namesAgainInShort(text, null)], [false, false], 'nothing is saved');
});

test('in short, the last words of one thing of at most four words (story 88)', () => {
  const again = [[SHIRT, 'same shirt'], [SHIRT, 'the same shirt as before'], ['old white linen shirt', 'same linen shirt'], ['Old T-shirt', 'same t-shirt'], ["Ana's ring", 'same ring'], ['ring-watch', 'same watch']];
  for (const [saved, text] of again) assert.ok(namesAgainInShort(text, saved), `${text}, saved: ${saved}`);
  const others = [
    [SHIRT, 'same blue shirt'], [SHIRT, 'same shirt, now wet'], [SHIRT, 'same style as Ana'], [SHIRT, 'same white'], [SHIRT, 'same hirt'], [SHIRT, 'Same-day shirt'], [SHIRT, 'same one piece'],
    ['jeans', 'same pants'], ['very old white linen shirt', 'same shirt'], ['very old white linen shirt', 'same linen shirt'],
  ];
  for (const [saved, text] of others) assert.ok(!namesAgainInShort(text, saved), `${text}, saved: ${saved}`);
});

test('the last words of a saved text that names more than one thing may be all that is left (stories 90, 91 and 102)', () => {
  const two = [
    ['ring, watch', 'same watch'], ['cardigan; white shirt', 'same white shirt'], ['cardigan + white shirt', 'same shirt'], ['ring & watch', 'same watch'], ['cardigan/white shirt', 'same shirt'],
    ['cardigan - white shirt', 'same white shirt'], ['ring – watch', 'same watch'], ['cardigan— white shirt', 'same white shirt'], ['cardigan —white shirt', 'same white shirt'],
    ['cardigan and white shirt', 'same white shirt'], ['Cardigan AND white shirt', 'same white shirt'], ['shorts or jeans', 'same jeans'], ['shirt plus tie', 'same tie'], ['jacket with white shirt', 'same white shirt'],
    ['boots without socks', 'same socks'], ['jacket over white shirt', 'same white shirt'], ['shirt under black jacket', 'same black jacket'], ['shirt underneath black jacket', 'same black jacket'],
    ['skirt above leggings', 'same leggings'], ['jeans below long shirt', 'same shirt'], ['tights beneath jeans', 'same jeans'], ['cardigan atop white shirt', 'same white shirt'],
    ['bag across blue shirt', 'same shirt'], ['scarf against white shirt', 'same shirt'], ['chain along black belt', 'same belt'], ['sweater around waist', 'same waist'], ['badge at collar', 'same collar'],
    ['flower behind left ear', 'same ear'], ['ring beside gold ring', 'same gold ring'], ['pendant between gold chains', 'same gold chains'], ['robe by Ana', 'same Ana'], ['shirt covered by jacket', 'same jacket'],
    ['shirt covered apron', 'same apron'], ['jacket covering white shirt', 'same white shirt'], ['watch facing palm', 'same palm'], ['shorts for pajamas', 'same pajamas'], ['shirt from old pajamas', 'same pajamas'],
    ['feet in wool socks', 'same socks'], ['socks inside black boots', 'same black boots'], ['jeans into black boots', 'same black boots'], ['cardigan layered white shirt', 'same white shirt'],
    ['pendant near silver necklace', 'same necklace'], ['ring next gold ring', 'same gold ring'], ['pair of black boots', 'same black boots'], ['cardigan on white shirt', 'same white shirt'],
    ['brooch onto wool coat', 'same coat'], ['ring opposite gold watch', 'same watch'], ['collar outside black sweater', 'same sweater'], ['neckline overlooking lace bra', 'same bra'], ['belt through black jeans', 'same jeans'],
    ['sweater tied waist', 'same waist'], ['strap to white bag', 'same bag'], ['shirt tucked black jeans', 'same black jeans'], ['shawl upon grey dress', 'same grey dress'], ['jacket worn white shirt', 'same shirt'],
  ];
  for (const [saved, text] of two) assert.ok(!namesAgainInShort(text, saved), `${text}, saved: ${saved}`);
});
