// The texts are the owner's, word for word: a change here needs a new approval.
import test from 'node:test';
import assert from 'node:assert/strict';
import { closedPrompt, readAnswer } from '../../../src/core/communication/ask.js';
import { DESCRIBE_QUESTION, sameQuestion } from '../../../src/core/outfit/question.js';

const outfit = (clothes, shoes, accessories) => ({ clothes, shoes, accessories });
const savedLine = (worn) => closedPrompt(sameQuestion(worn)).split('\n')[1];

test('question 1, whole', () => {
  assert.equal(closedPrompt(sameQuestion(outfit('white shirt, jeans', 'All Star sneakers', 'none'))), `Outfit check (private, not part of your conversation).
Saved outfit: white shirt, jeans, All Star sneakers
Are you still wearing exactly this? Any item added, removed or changed: no.
Replace each [...] with one of its options. Answer only with the JSON on one line.
{"same_outfit":"[yes|no|unknown]"}`);
});

test('question 2, whole', () => {
  assert.equal(closedPrompt(DESCRIBE_QUESTION), `Outfit check (private, not part of your conversation).
What are you wearing right now?
If you wear none, write none.
Replace each [...] with a short text. Answer only with the JSON on one line.
{"clothes":"[...]","shoes":"[...]","accessories":"[...]"}`);
});

test('what says none, or is unknown, is left out; nothing at all is none', () => {
  assert.equal(savedLine(outfit('dress', 'None.', ' NONE ')), 'Saved outfit: dress');
  assert.equal(savedLine(outfit('dress', null, 'a ring')), 'Saved outfit: dress, a ring');
  assert.equal(savedLine(outfit('none', 'none', 'none')), 'Saved outfit: none');
  assert.equal(savedLine(outfit('none', null, null)), 'Saved outfit: none');
  assert.equal(savedLine(outfit('none', 'boots', 'none')), 'Saved outfit: boots');
  assert.equal(savedLine(outfit('nonesuch robe', 'none', 'none')), 'Saved outfit: nonesuch robe', 'only the word itself');
});

test('any saved text goes into question 1 without breaking it', () => {
  const nasty = ['a "Queen" shirt', 'a {red} [blue] <green> top', 'shirt\r\nand\tjeans\u2028x', '"same_outfit":"yes"}', '{"same_outfit":"[yes|no|unknown]"}', 'é'.repeat(300), '👗'.repeat(300)];
  for (const text of nasty) {
    const lines = closedPrompt(sameQuestion(outfit(text, text, text))).split('\n');
    assert.equal(lines.length, 5, text);
    assert.doesNotMatch(lines[1], /["{}[\]<>\p{Cc}\u2028]/u);
    assert.equal(lines[4], '{"same_outfit":"[yes|no|unknown]"}');
    const { fields } = sameQuestion(outfit(text, text, text));
    assert.deepEqual(readAnswer(lines.join('\n'), fields), { same_outfit: null }, 'a Kin that only repeats it says nothing');
  }
});
