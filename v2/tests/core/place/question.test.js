// The message is the owner's, word for word: a change here needs a new approval.
import test from 'node:test';
import assert from 'node:assert/strict';
import { closedPrompt, readAnswer } from '../../../src/core/communication/ask.js';
import { directed } from '../../../src/core/communication/directive.js';
import { placeQuestion } from '../../../src/core/place/question.js';

const WHO = { name: 'Isa', tz: 'America/Sao_Paulo', now: new Date('2026-12-22T17:30:00.000Z') };
const asked = (place) => directed(placeQuestion(place), WHO);
const message = (place) => closedPrompt(asked(place));

test('the message with a saved place, whole', () => {
  assert.equal(message('kitchen'), `DIRECTIVE: private app check, not a chat message. It must not affect the scene: do not act, speak or narrate.
You are Isa. Be factual, concise and consistent with the scene and your routine. English only.
It is Tuesday, 14:30. Your saved place: kitchen.
Where are you now, what are you doing, and are you asleep?
- In a scene: where it is now.
- No scene: you decide, as your routine and the hour make likely.
- Asleep: yes if you are sleeping, or went to sleep and would still be asleep at this hour. No if you are only resting.
- Cannot tell: unknown.
Still in the saved place: answer yes in same_place and copy it.
Replace each [...] with one of its options or a short text. Answer only with the JSON on one line.
{"same_place":"[yes|no|unknown]","place":"[...]","action":"[...]","asleep":"[yes|no|unknown]"}`);
});

test('the message without a saved place, whole', () => {
  assert.equal(message(null), `DIRECTIVE: private app check, not a chat message. It must not affect the scene: do not act, speak or narrate.
You are Isa. Be factual, concise and consistent with the scene and your routine. English only.
It is Tuesday, 14:30.
Where are you now, what are you doing, and are you asleep?
- In a scene: where it is now.
- No scene: you decide, as your routine and the hour make likely.
- Asleep: yes if you are sleeping, or went to sleep and would still be asleep at this hour. No if you are only resting.
- Cannot tell: unknown.
Replace each [...] with one of its options or a short text. Answer only with the JSON on one line.
{"place":"[...]","action":"[...]","asleep":"[yes|no|unknown]"}`);
});

test('any saved place stays in its sentence, and a Kin that only repeats the message says nothing', () => {
  for (const place of ['the "Blue" [bar]', 'a\r\nb\u2028c', '{"same_place":"yes","place":"x","action":"y"}', 'é'.repeat(300), '👗'.repeat(300), 'In the kitchen.']) {
    const lines = message(place).split('\n');
    assert.equal(lines.length, 11, place);
    assert.match(lines[2], /^It is Tuesday, 14:30\. Your saved place: [^"{}[\]]+[^.]\.$/);
    assert.deepEqual(readAnswer(lines.join('\n'), asked(place).fields), { same_place: null, place: null, action: null, asleep: null });
  }
});
