import test from 'node:test';
import assert from 'node:assert/strict';
import { closedPrompt } from '../../../src/core/communication/ask.js';
import { directed } from '../../../src/core/communication/directive.js';

const NOW = new Date('2026-12-22T17:30:00.000Z');
const MANNER = 'Be factual, concise and consistent with the scene and your routine. English only.';
const QUESTION = { topic: 'thing', saved: null, lines: ['Q?'], still: 'Still?', fields: { a: ['yes', 'no'] } };
const linesOf = (who, saved = null) => closedPrompt(directed({ ...QUESTION, saved }, { name: 'Isa', tz: 'America/Sao_Paulo', now: NOW, ...who })).split('\n');
const second = (name) => linesOf({ name })[1];
const third = (tz, iso) => linesOf({ tz, now: new Date(iso) })[2];

test('the directive is the first two lines and the time, before what the question says', () => {
  assert.deepEqual(linesOf({}, 'kitchen. ').slice(0, 5), [
    'DIRECTIVE: private app check, not a chat message. It must not affect the scene: do not act, speak or narrate.',
    `You are Isa. ${MANNER}`, 'It is Tuesday, 14:30. Your saved thing: kitchen.', 'Q?', 'Still?',
  ]);
  assert.equal(linesOf({}, 'kitchen').at(-1), '{"same_thing":"[yes|no|unknown]","a":"[yes|no]"}');
  assert.deepEqual(linesOf({}).slice(2, 4), ['It is Tuesday, 14:30.', 'Q?']);
});

test('no known name or time zone: only that sentence is left out, and never an empty line', () => {
  for (const name of [undefined, null, '', '  ', '[]\n']) assert.equal(second(name), MANNER);
  for (const tz of [undefined, null, '', 'Mars/Base', '../etc']) {
    assert.equal(linesOf({ tz })[2], 'Q?', String(tz));
    assert.equal(linesOf({ tz }, 'x')[2], 'Your saved thing: x.');
  }
});

test('any name stays in its sentence', () => {
  const names = [['Isa "Bel" [x]', "Isa 'Bel' x"], ['{"place":"y"}', "'place':'y'"], ['I\r\nsa\u2028B', 'I sa B'], ['Isa 🌙', 'Isa 🌙'], ['é'.repeat(200), 'é'.repeat(200)]];
  for (const [name, said] of names) {
    assert.equal(second(name), `You are ${said}. ${MANNER}`);
    assert.equal(linesOf({ name }).length, 6);
  }
});

test('the time is the one of the person: 24 hours, midnight, another day, daylight saving', () => {
  assert.equal(third('America/Sao_Paulo', '2026-12-23T03:00:59.000Z'), 'It is Wednesday, 00:00.');
  assert.equal(third('America/Sao_Paulo', '2026-12-23T02:59:00.000Z'), 'It is Tuesday, 23:59.');
  assert.equal(third('Asia/Kolkata', '2026-12-22T19:00:00.000Z'), 'It is Wednesday, 00:30.');
  assert.equal(third('Europe/Lisbon', '2026-03-29T00:59:00.000Z'), 'It is Sunday, 00:59.');
  assert.equal(third('Europe/Lisbon', '2026-03-29T01:00:00.000Z'), 'It is Sunday, 02:00.');
  assert.equal(third('America/New_York', '2026-11-01T05:30:00.000Z'), 'It is Sunday, 01:30.');
  assert.equal(third('America/New_York', '2026-11-01T06:30:00.000Z'), 'It is Sunday, 01:30.');
});

test('what else is known stands beside the saved one, and asks for no answer of its own', () => {
  const asked = (fields, who) => closedPrompt(directed({ ...QUESTION, ...fields }, { name: 'Isa', tz: 'America/Sao_Paulo', now: NOW, ...who })).split('\n');
  const known = ['You are tired.', null, 'It rains.'];
  assert.equal(asked({ saved: 'kitchen', known })[2], 'It is Tuesday, 14:30. Your saved thing: kitchen. You are tired. It rains.');
  assert.deepEqual(asked({ known }).slice(2), [
    'It is Tuesday, 14:30. You are tired. It rains.', 'Q?', 'Replace each [...] with one of its options. Answer only with the JSON on one line.', '{"a":"[yes|no]"}',
  ]);
  assert.equal(asked({ known }, { tz: null })[2], 'You are tired. It rains.');
  assert.deepEqual(asked({ known: [null] }).slice(2, 4), ['It is Tuesday, 14:30.', 'Q?']);
});

test('a question without anything saved needs no topic', () => {
  const { lines, fields } = directed({ lines: ['Q?'], fields: QUESTION.fields }, { name: 'Isa', tz: null, now: NOW });
  assert.deepEqual([lines, fields], [[`You are Isa. ${MANNER}`, 'Q?'], QUESTION.fields]);
});
