// Closed questions and the replies to them, in every form a Kin may give them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { closedPrompt, isReadable, readAnswer, readCheck } from '../../../src/core/communication/ask.js';
import { LEFT_OUT, TEXT, YES_OR_NO } from '../../../src/core/field.js';

const FIELDS = { same: ['yes', 'no', 'unknown'], clothes: TEXT };
const TEMPLATE = '{"same":"[yes|no|unknown]","clothes":"[...]"}';
const GOOD = '{"same":"yes","clothes":"a white shirt, jeans"}';
const ANSWER = { same: 'yes', clothes: 'a white shirt, jeans' };
const NOTHING = { same: null, clothes: null };

test('a closed question ends with the rule and one line of JSON', () => {
  const prompt = closedPrompt({ title: 'Outfit check.', lines: ['Saved outfit: jeans', 'Are you still wearing this?'], fields: { same: FIELDS.same } });
  assert.equal(prompt, [
    'Outfit check.', 'Saved outfit: jeans', 'Are you still wearing this?',
    'Replace each [...] with one of its options. Answer only with the JSON on one line.', '{"same":"[yes|no|unknown]"}',
  ].join('\n'));
  assert.match(closedPrompt({ title: 'T', lines: [], fields: { clothes: TEXT } }), /Replace each \[\.\.\.\] with a short text\. /);
  assert.match(closedPrompt({ title: 'T', lines: [], fields: FIELDS }), /with one of its options or a short text\. /);
});

test('a saved text in a question cannot break it', () => {
  const saved = 'a "red"\n<b>dress</b> {"same":"no"} [x]\t\u0000 \u2028 end';
  const prompt = closedPrompt({ title: 'T', lines: [`Saved: ${saved}`], fields: FIELDS });
  assert.deepEqual(prompt.split(/[\n\u2028]/).slice(0, 2), ['T', "Saved: a 'red' b dress /b 'same':'no' x end"]);
  assert.doesNotMatch(prompt, /[<>]/);
  assert.equal(prompt.split('\n').length, 4);
  assert.throws(() => closedPrompt({ title: 'T', lines: ['x'.repeat(8000)], fields: FIELDS }), /too long/);
});

test('a good answer is found with anything around it', () => {
  for (const reply of [
    GOOD, `  ${GOOD}\n`, `Sure! ${GOOD} Anything else?`, `\`\`\`json\n${GOOD}\n\`\`\``, `<p>${GOOD}</p>`, `:{ sorry, here: ${GOOD}`, `{smiles} ${GOOD} {waves}`,
    `${TEMPLATE}\n${GOOD}`, `${GOOD}\n${TEMPLATE}`, `${GOOD}\n${GOOD}`, `{\n  "same": "yes",\n  "clothes": "a white shirt, jeans"\n}`,
    '{“same”: “yes”, “clothes”: “a white shirt, jeans”}', '{"same":" YES ","clothes":" a white shirt, jeans "}', '{"same":true,"clothes":"a white shirt, jeans"}',
    '{"mood":"happy","same":"yes","clothes":"a white shirt, jeans","more":{"a":[1]}}', `${'word '.repeat(300)}${GOOD}`,
  ]) assert.deepEqual(readAnswer(reply, FIELDS), ANSWER, reply);
  assert.equal(readAnswer('{"same":false}', FIELDS).same, 'no');
});

test('what is not an answer is unknown, never guessed', () => {
  for (const reply of [
    '', 'Yes, the same clothes.', TEMPLATE, '{"same":"yes","clothes":"a white sh', '{"same":"yes"', '[]', 'null', '"yes"', '["yes"]', '{}', '{{{{', '}{',
    '{"answer":{"same":"yes"}}', '{same: yes}', "{'same':'yes'}", '"same": "yes"', '{"same":"sim"}', '{"same":"yes, mostly"}', '{"same":"[yes|no]"}', '{"same":"[yes] [no]"}', '{"same":"[yes, sleeping]"}', '{"same":"yes, sleeping."}', '{"same":"[]"}', '{"same":"."}', '{"same":"yes|no"}',
    '{"same":1}', '{"same":null}', '{"same":["yes"]}', '{"same":{"value":"yes"}}', '{"same":"unknown","clothes":"unknown"}', '{"Same":"yes"}',
    '{"clothes":""}', '{"clothes":"  "}', '{"clothes":"[...]"}', '{"clothes":"…"}', '{"clothes":["shirt"]}', '{"clothes":true}', '<b>same</b>: yes', '{&quot;same&quot;:&quot;yes&quot;}',
  ]) assert.deepEqual(readAnswer(reply, FIELDS), NOTHING, reply);
});

test('a real line break or tab in a text, and a comma too many, do not cost the answer', () => {
  assert.deepEqual(readAnswer('{"same":"no","clothes":"a white shirt,\n\tblue jeans"}', FIELDS), { same: 'no', clothes: 'a white shirt,\n\tblue jeans' });
  assert.equal(readAnswer('{"clothes":"a shirt,\r\njeans"}', FIELDS).clothes, 'a shirt,\r\njeans');
  assert.deepEqual(readAnswer('{"same":"yes","clothes":"a white shirt, jeans",\n}', FIELDS), ANSWER);
  assert.equal(readAnswer('{"clothes":"a shirt,}"}', FIELDS).clothes, 'a shirt,}', 'a text that looks like one stays');
  for (const reply of ['{"same":"no","clothes":"a "Queen" shirt"}', '{"same":"yes",,}', '{"same":"yes" "clothes":"jeans"}', '{"clothes":"a\u0001b"}']) {
    assert.deepEqual(readAnswer(reply, FIELDS), NOTHING, reply);
  }
});

test('only the fields of the object itself count, also when it is broken or cut off', () => {
  const inner = '{"same":"yes","clothes":"dress"}';
  for (const reply of [`{"before":${inner},"sa`, `{"before":${inner}, "now": I changed}`, `{“before”: ${inner}, oops`, `{before: ${inner}}`, `{'before': ${inner}}`]) {
    assert.deepEqual(readAnswer(reply, FIELDS), NOTHING, reply);
  }
});

test('what is nested in a good object, or quoted in a text, takes nothing from its own fields', () => {
  assert.deepEqual(readAnswer('{"before":{"same":"no","clothes":"dress"},"same":"yes","clothes":"a white shirt, jeans"}', FIELDS), ANSWER);
  assert.deepEqual(readAnswer('{"same":"no","clothes":"my “same”: old shirt"}', FIELDS), { same: 'no', clothes: 'my “same”: old shirt' });
  assert.equal(readAnswer('{"before":{"same":"no"},"same":"yes","same":"no"}', FIELDS).same, null);
});

test('a word that only says that it is unknown is not a text, and the template counts with any spacing', () => {
  for (const text of ['Unknown.', 'unknown!', 'null', '[a short text]', '[A short text]', '[ ... ]']) {
    assert.equal(readAnswer(JSON.stringify({ clothes: text }), FIELDS).clothes, null, text);
  }
  assert.equal(readAnswer('{"clothes":"an unknown brand"}', FIELDS).clothes, 'an unknown brand');
  assert.deepEqual(readAnswer(`{"same": "[yes | no | Unknown]", "clothes": "[ ... ]"} ${GOOD}`, FIELDS), ANSWER);
});

test('one pair of brackets around a whole value is left from the template and goes away', () => {
  const said = (value) => readAnswer(JSON.stringify({ clothes: value }), FIELDS).clothes;
  for (const [value, text] of [['[a white shirt]', 'a white shirt'], [' [ a white shirt ] ', 'a white shirt'], ['[a white shirt.]', 'a white shirt.'],
    ['[a [new] shirt]', 'a [new] shirt'], ['[a [new] shirt and [old] jeans]', 'a [new] shirt and [old] jeans'], ['[07:30]', '07:30'], ['[none]', 'none'], ['[one piece]', 'one piece']]) {
    assert.equal(said(value), text, value);
  }
  for (const value of ['[unknown]', '[Unknown.]', '[null]', '[ unknown ]']) assert.equal(said(value), null, value);
  assert.equal(said(`[${'x'.repeat(400)}]`), 'x'.repeat(300));
  for (const value of ['[a white shirt', 'a white shirt]', '[a] and [b]']) assert.equal(said(value), value);
  assert.deepEqual(readAnswer('{"same":"[yes]","clothes":"[a white shirt, jeans]"}', FIELDS), ANSWER);
  assert.deepEqual(readAnswer(`${TEMPLATE} {"same":"[yes]"}`, FIELDS), { same: 'yes', clothes: null }, 'the template says nothing');
  assert.equal(isReadable('{"same":"[unknown]"}', FIELDS), true);
});

test('a full stop at the end of an option does no harm, inside or outside the brackets', () => {
  const said = (value) => readAnswer(JSON.stringify({ same: value }), FIELDS).same;
  for (const value of ['No.', 'no .', '[no.]', '[No].', ' [ no ] ', '[no.].', '[false]', 'False.']) assert.equal(said(value), 'no', value);
  for (const value of ['unknown.', '[unknown]', '[Unknown.]', '[unknown].', '[yes|no|unknown].', '.no', 'no!', 'no. yes.']) assert.equal(said(value), null, value);
  assert.equal(readAnswer('{"same":"no"} {"same":"No."}', FIELDS).same, 'no', 'the same answer twice');
  assert.equal(readCheck('{"same":"[No.]"}', FIELDS).same, 'no');
});

test('options match whatever their case in the question', () => {
  const fields = { mood: ['Happy', 'Sad', 'Unknown'] };
  assert.equal(readAnswer('{"mood":"happy"}', fields).mood, 'Happy');
  assert.equal(readAnswer('{"mood":"SAD"}', fields).mood, 'Sad');
  assert.equal(readAnswer('{"mood":"unknown"}', fields).mood, null);
  assert.equal(readAnswer('{"mood":"[Happy|Sad|Unknown]"} {"mood":"Sad"}', fields).mood, 'Sad');
});

test('two answers that differ are no answer, field by field', () => {
  assert.deepEqual(readAnswer(`${GOOD} or {"same":"no","clothes":"a white shirt, jeans"}`, FIELDS), { ...ANSWER, same: null });
  assert.equal(readAnswer('{"same":"yes","same":"no"}', FIELDS).same, null, 'twice in one object');
  assert.equal(readAnswer('{"same":"maybe"} {"same":"yes"}', FIELDS).same, null);
  assert.equal(readAnswer('{"same":"unknown"} {"same":"yes"}', FIELDS).same, null);
  assert.equal(readAnswer('{"same":"no", oops} {"same":"yes"}', FIELDS).same, null, 'also when one of them is broken');
  assert.equal(readAnswer('{"same":"yes"} {"same":"no', FIELDS).same, null, 'or cut off');
});

test('one bad field never makes another wrong', () => {
  assert.deepEqual(readAnswer('{"same":"perhaps","clothes":"jeans"}', FIELDS), { same: null, clothes: 'jeans' });
  assert.deepEqual(readAnswer('{"same":"no","clothes":"[...]"}', FIELDS), { same: 'no', clothes: null });
  assert.deepEqual(readAnswer('{"same":"no"}', FIELDS), { same: 'no', clothes: null });
  assert.deepEqual(readAnswer('{"clothes":{"top":"shirt"},"same":"no"}', FIELDS), { same: 'no', clothes: null });
});

test('a text stays as the Kin wrote it, at most 300 characters', () => {
  for (const text of ['vestido vermelho, sem sapatos', '赤いドレス', 'a <b>red</b> dress', 'a “red” dress', '[a] white shirt [b]', 'a white shirt [new]', '[new] shirt', 'a white shirt.', 'a shirt that says \\"hi\\"']) {
    assert.equal(readAnswer(`{"clothes":"${text}"}`, FIELDS).clothes, JSON.parse(`"${text}"`));
  }
  assert.equal(readAnswer(`{"clothes":"${'👗'.repeat(400)}"}`, FIELDS).clothes, '👗'.repeat(300));
});

test('a very long or strange reply is read quickly', () => {
  const startedAt = performance.now();
  for (const reply of ['{'.repeat(200000), '{"'.repeat(100000), `${'{}'.repeat(100000)}`, '{"a":'.repeat(50000)]) assert.deepEqual(readAnswer(reply, FIELDS), NOTHING);
  assert.ok(performance.now() - startedAt < 2000);
});

test('a reply can be read when it fills in one field clearly, also with unknown; what it says is another matter', () => {
  const unknown = '{"same":"unknown","clothes":"unknown"}';
  for (const reply of [GOOD, `Sure! ${GOOD}`, unknown, '{"clothes":"unknown"}', '{"same":"yes"}', '{"same":"yes","clothes":"[...]"}']) {
    assert.equal(isReadable(reply, FIELDS), true, reply);
  }
  assert.deepEqual(readAnswer(unknown, FIELDS), NOTHING);
  for (const reply of ['', 'A white shirt and jeans.', TEMPLATE, '{}', '{"mood":"good"}', '{"same":"yes","clo', '{"same":"yes","same":"no"}', '{"clothes":""}']) {
    assert.equal(isReadable(reply, FIELDS), false, reply);
  }
});

test('of a question about something saved: a field with options that the reply names nowhere was left out, which is not unknown', () => {
  const fields = { same_thing: YES_OR_NO, thing: TEXT };
  const left = (reply) => readCheck(reply, fields).same_thing;
  const [thing, more] = ['{"thing":"office"}', '{"thing":"office","mood":"good"}'];
  for (const reply of [thing, more, `Sure! ${thing} The same.`, '{"thing":"off', '{"thing":"[...]"}', '', 'It is the same sort of thing.']) assert.equal(left(reply), LEFT_OUT, reply);
  for (const reply of [
    '{"same_thing":"unknown","thing":"office"}', '{"same_thing":"[yes|no|unknown]","thing":"office"}', '{"same_thing":"mostly","thing":"office"}',
    '{"same_thing":"","thing":"office"}', '{"same_thing":null,"thing":"office"}', '{"Same_Thing":"yes","thing":"office"}', '{“same_thing”:“sim”,“thing”:“office”}',
    `${thing} {"same_thing":"no`, `{"same_thing":"yes",,} ${thing}`, `{same_thing: yes} ${thing}`, `{'same_thing': 'yes'} ${thing}`, `same_thing: yes ${thing}`,
    '{"before":{"same_thing":"no"},"thing":"office"}', `{"same_thing":"yes"} {"same_thing":"no"} ${thing}`, `${thing}${' '.repeat(5000)}{"same_thing":"no"}`,
  ]) assert.equal(left(reply), null, reply);
  for (const name of ['same thing', 'same-thing', 'samething', 'sameThing', 'Same  Thing', 'same - thing', 'SAME__THING', 'same\u2011thing']) for (const said of ['yes', 'no', 'maybe']) {
    assert.deepEqual(readCheck(`{"${name}":"${said}","thing":"office"}`, fields), { same_thing: null, thing: 'office' }, `${name} is the name, but no answer`);
  }
  assert.equal(left(`Still the same thing. ${thing}`), null, 'also in a sentence');
  assert.deepEqual(readCheck('{"same_thing":"no","thing":"office"}', fields), { same_thing: 'no', thing: 'office' });
  assert.deepEqual(readCheck('{"same_thing":"yes"}', fields), { same_thing: 'yes', thing: null }, 'a text that is missing is unknown');
  assert.deepEqual(readCheck(thing, { thing: TEXT }), { thing: 'office' }, 'only what was asked');
  assert.deepEqual(readAnswer(thing, fields), { same_thing: null, thing: 'office' });
});
