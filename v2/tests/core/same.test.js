// The rule is in v2/docs/modules/communication.md, "`same` with more words"; the stories are in cenarios-roupa-lugar.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LEFT_OUT, YES_EXPLAINED } from '../../src/core/field.js';
import { inFull } from '../../src/core/same.js';

const NAMES = ['top', 'outfit'];
const SHIRT = 'white shirt';
/** What a field stands for, when `saved` is what was saved in it and the Kin answered a no. */
const read = (text, saved = SHIRT, asked = 'no') => inFull(text, saved, asked, { names: NAMES });
const staysAsWritten = (texts, saved = SHIRT) => { for (const text of texts) assert.equal(read(text, saved), text, `${text}, saved: ${saved}`); };
const isTheSaved = (texts, saved = SHIRT) => { for (const text of texts) assert.equal(read(text, saved), saved, `${text}, saved: ${saved}`); };

test('a text that does not begin with same is what the Kin wrote', () => {
  staysAsWritten(['white shirt', 'none', 'shirt, same as before', 'not the same', 'samey shirt', 'sameshirt', 'my same shirt', 'the shirt', 'the', '...', ' White Shirt. ',
    'as before', 'exactly as before', 'almost the same', 'still not the same', 'still wearing the same shirt', 'exactly', 'still']);
  assert.equal(read(null), null);
});

test('words that only point back add nothing (story 87)', () => {
  isTheSaved(['same', ' SAME. ', 'the same', 'same as before', 'the same as last time', 'Same as the one above.', 'same as previously', 'same as earlier', 'same as saved',
    'same, still', 'same ones', '"same"', 'same!', 'same – as before…', 'same-as-before', 'same\nas  before',
    'still the same', 'Still same.', 'exactly the same', 'still exactly the same as before', 'the exactly same one', 'same exactly']);
});

test('one word that names the field, and no thing, adds nothing either', () => {
  isTheSaved(['same top', 'the same outfit', 'same outfit as before', 'Same TOP!'], 'red cardigan');
  staysAsWritten(['same shoes', 'same place', 'same tops', 'same top outfit', 'same red top'], 'red cardigan');
});

test('the saved text again is the saved one, whatever the capitals and the signs between its words (story 88)', () => {
  isTheSaved(['same white shirt', 'the same White-Shirt.', 'same (white shirt)', 'same white shirt as last time']);
  isTheSaved(['same ring, watch', 'same Ring / Watch as before'], 'ring, watch');
  isTheSaved(['same black jacket over white shirt'], 'black jacket over white shirt');
  isTheSaved(['same black jacket over the white shirt', 'the same black jacket over white shirt'], 'The black jacket over the white shirt');
  isTheSaved(['still the same shirt', 'exactly the same white shirt']);
  isTheSaved(['same last one', 'same shirt', 'same white shirt'], 'the last white shirt');
  isTheSaved(['same saia lápis', 'same lápis'], 'saia lápis');
  isTheSaved(['same none'], 'none');
});

test('the last words of a saved text that names one thing are the saved one (story 88)', () => {
  isTheSaved(['same shirt', 'the same shirt as before', 'same linen shirt', 'same Shirt, still'], 'white linen shirt');
  isTheSaved(["same Ana's house", 'same house'], 'Ana’s house');
  isTheSaved(['same T-shirt'], 'old t-shirt');
});

test('any other word beside it stays as written (stories 89 and 95)', () => {
  staysAsWritten(['same blue shirt', 'same shirt, now wet', 'same style as Ana', 'same white', 'same hirt', 'same very white shirt', 'same one piece', 'same white shirt and a hat',
    'Same-day shirt', 'same, but wet', 'same? no', 'same shirt or not', 'same same']);
  staysAsWritten(['same pants'], 'jeans');
});

test('the last words of a saved text that names more than one thing stay as written (stories 90, 91 and 95)', () => {
  staysAsWritten(['same white shirt', 'same shirt'], 'black jacket over white shirt');
  staysAsWritten(['same ring', 'same watch'], 'ring, watch');
  staysAsWritten(['same house'], "kitchen in Ana's house");
  for (const sign of [',', ';', '+', '&', '/']) staysAsWritten(['same watch'], `ring ${sign}watch`);
  for (const dash of [' - ', ' – ', '— ', ' -']) staysAsWritten(['same watch'], `ring${dash}watch`);
  const between = ['and', 'or', 'plus', 'with', 'without', 'over', 'under', 'above', 'below', 'beneath', 'in', 'inside', 'outside', 'on', 'at', 'of', 'by', 'near',
    'beside', 'behind', 'between', 'next', 'to', 'from', 'for', 'AND'];
  for (const word of between) staysAsWritten(['same watch'], `ring ${word} watch`);
  staysAsWritten(['same house'], "bench outside Ana's house");
  for (const saved of ['inland watch', 'ring-watch', 'gold–black watch']) isTheSaved(['same watch'], saved);
});

test('with nothing saved, or a question that went without it, only same is unknown (story 93)', () => {
  for (const [saved, asked] of [[null, 'no'], [null, LEFT_OUT], [null, undefined], ['white shirt', undefined]]) {
    const after = (text) => inFull(text, saved, asked, { names: NAMES });
    for (const text of ['same', 'the same as before', 'same outfit', 'same top as before']) assert.equal(after(text), null, text);
    for (const text of ['same shirt', 'same white shirt', 'same shoes', 'shirt']) assert.equal(after(text), text);
  }
  for (const asked of ['yes', 'no', null, LEFT_OUT, YES_EXPLAINED]) assert.equal(read('same shirt', 'white shirt', asked), 'white shirt', String(asked));
});

test('the words can be compared with other texts than the one that they stand for', () => {
  const after = (text) => inFull(text, 'one piece', 'no', { names: NAMES, comparedWith: ['red dress', 'one piece'] });
  for (const text of ['same', 'same dress', 'the same red dress', 'same outfit', 'same one piece', 'same One-Piece as before']) assert.equal(after(text), 'one piece', text);
  for (const text of ['same blue dress', 'same red', 'same red one piece', 'one piece', 'One-piece']) assert.equal(after(text), text);
  assert.equal(inFull('same dress', 'one piece', 'no', { names: NAMES, comparedWith: [null] }), 'same dress');
});
