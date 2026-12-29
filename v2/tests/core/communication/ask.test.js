// Closed questions and the replies to them, in every form a Kin may give them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { closedPrompt, isReadable, readAnswer, readCheck } from '../../../src/core/communication/ask.js';
import { LEFT_OUT, STILL_SAME, TEXT, YES_EXPLAINED, YES_OR_NO } from '../../../src/core/field.js';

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
    '{same: yes}', '"same": "yes"', '{"same":"sim"}', '{"same":"[yes|no]"}', '{"same":"[yes] [no]"}', '{"same":"[]"}', '{"same":"."}', '{"same":"yes|no"}',
    '{"same":1}', '{"same":null}', '{"same":["yes"]}', '{"same":{"value":"yes"}}', '{"same":"unknown","clothes":"unknown"}',
    '{"clothes":""}', '{"clothes":"  "}', '{"clothes":"[...]"}', '{"clothes":"…"}', '{"clothes":["shirt"]}', '{"clothes":true}', '<b>same</b>: yes', '{&quot;same&quot;:&quot;yes&quot;}',
  ]) assert.deepEqual(readAnswer(reply, FIELDS), NOTHING, reply);
});

test('a real line break or tab in a text, and a comma too many, do not cost the answer', () => {
  assert.deepEqual(readAnswer('{"same":"no","clothes":"a white shirt,\n\tblue jeans"}', FIELDS), { same: 'no', clothes: 'a white shirt,\n\tblue jeans' });
  assert.equal(readAnswer('{"clothes":"a shirt,\r\njeans"}', FIELDS).clothes, 'a shirt,\r\njeans');
  assert.deepEqual(readAnswer('{"same":"yes","clothes":"a white shirt, jeans",\n}', FIELDS), ANSWER);
  assert.equal(readAnswer('{"clothes":"a shirt,}"}', FIELDS).clothes, 'a shirt,}', 'a text that looks like one stays');
  for (const reply of ['{"same":"no" "clothes":"a "Queen" shirt"}', '{"same":"yes",,}', '{"same":"yes" "clothes":"jeans"}', '{"clothes":"a\u0001b"}']) {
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
  assert.equal(said(`[${'x'.repeat(400)}]`), `${'x'.repeat(299)}…`);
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

test('an explanation after an option does no harm: after a comma, a parenthesis or a dash (stories 63 and 64)', () => {
  const said = (value) => readAnswer(JSON.stringify({ same: value }), FIELDS).same;
  for (const value of ['yes, sleeping', 'yes, sleeping.', '[yes, sleeping]', '[yes, sleeping].', 'yes (deeply)', 'yes(deeply)', 'Yes - in bed', 'yes – in bed', 'yes—in bed', 'yes- in bed', 'yes -in bed',
    'yes , mostly', 'yes, mostly', 'YES,mostly', 'yes,', 'true, sleeping', 'yes, nobody else', 'yes, I know', 'yes, no-one is here', 'yes, dormindo não', 'yes, yes I am', 'yes, that is true']) assert.equal(said(value), 'yes', value);
  for (const value of ['no, just resting', 'no, I moved', 'No (awake).', 'no, no longer there', 'no, no', 'No - no.', 'no - yesterday I was', 'false, awake']) assert.equal(said(value), 'no', value);
  assert.equal(readCheck('{"same":"no, just resting"}', FIELDS).same, 'no');
  assert.equal(readAnswer('{"mood":"sad, a little"}', { mood: ['Happy', 'Sad', 'Unknown'] }).mood, 'Sad');
  assert.equal(readAnswer('{"clothes":"no, just jeans"}', FIELDS).clothes, 'no, just jeans', 'a text stays as it is');
  assert.equal(readAnswer('{"same":"yes, sleeping"} {"same":"yes"}', FIELDS).same, 'yes', 'the same answer twice');
});

test('an option that stands in the explanation as a word, or anything else after the first one, is no clear answer (story 65)', () => {
  for (const value of ['yes, no longer awake', 'yes, no, unknown', 'yes (No)', 'yes, false', 'true, no', 'no, not true', 'false (TRUE)', 'yes, false false', 'true-ish', 'truest, yes', 'no, _yes_', 'yes — no', 'yes—no', 'no, unknown', 'unknown, yes', 'unknown, I think', 'yes sleeping', 'yes. Sleeping', 'yes: sleeping', 'yes/no', 'yes|no', 'yes; no', 'no-one',
    'no-one, really', 'no‑one', 'yes-ish', 'yesterday, all day', 'not sure', 'not, yes', 'sim', 'sim, yes', ', yes', '(yes)', 'none, yes', 'yesé, sim']) {
    assert.equal(readAnswer(JSON.stringify({ same: value }), FIELDS).same, null, value);
  }
  const fields = { fit: ['one piece', 'Two', 'unknown'] };
  assert.equal(readAnswer('{"fit":"two, not One  Piece"}', fields).fit, null, 'an option of more than one word');
  for (const value of ['two, not one', 'two, two']) assert.equal(readAnswer(JSON.stringify({ fit: value }), fields).fit, 'Two', value);
  assert.equal(readAnswer('{"fit":"one piece, one  piece"}', fields).fit, 'one piece');
});

test('whether something is still as saved: a yes with an explanation is told apart, however often it is said', () => {
  const said = (...values) => readCheck(values.map((value) => JSON.stringify({ same_thing: value })).join(' '), { same_thing: STILL_SAME, thing: TEXT }).same_thing;
  for (const value of ['yes, still here', 'Yes (as before).', '[yes - in bed].', 'true, sleeping', 'yes, yes I am', 'yes, that is true']) {
    assert.equal(said(value), YES_EXPLAINED, value);
    assert.equal(readCheck(JSON.stringify({ same_thing: value }), { same_thing: YES_OR_NO }).same_thing, 'yes', `${value}: a yes for any other question`);
  }
  for (const value of ['yes', 'Yes.', '[yes]', true, 'true', 'yes,', 'yes -']) assert.equal(said(value), 'yes', String(value));
  for (const value of ['no', 'no, I moved', 'false, elsewhere']) assert.equal(said(value), 'no', value);
  for (const value of ['yes, no longer', 'yes, false', 'yes still', 'unknown, I think']) assert.equal(said(value), null, value);
  for (const both of [['yes', 'yes, still here'], ['yes, still here', 'yes'], ['yes, still here', 'yes (as before)', true]]) assert.equal(said(...both), YES_EXPLAINED, 'once with an explanation is with one');
  assert.equal(said('yes', 'yes'), 'yes');
  for (const both of [['no', 'yes, still here'], ['yes, still here', 'unknown'], ['yes', 'yes, still here', 'no']]) assert.equal(said(...both), null, both.join(' '));
  assert.equal(isReadable('{"same_thing":"yes"} {"same_thing":"yes, still here"}', { same_thing: STILL_SAME }), true);
});

test('a field counts in any capitals, and with a backslash before the underscore (story 69)', () => {
  const fields = { same_thing: YES_OR_NO, thing: TEXT };
  for (const name of ['same_thing', 'Same_Thing', 'SAME_THING', 'same\\_thing', 'same\\\\_thing', 'Same\\_Thing']) {
    for (const reply of [`{"${name}":"no","THING":"office"}`, `{“${name}”:“no”,“Thing”:“office”}`, `{"${name}":"no",\n"thing":"office",}`]) {
      assert.deepEqual(readCheck(reply, fields), { same_thing: 'no', thing: 'office' }, reply);
      assert.equal(isReadable(reply, fields), true, reply);
    }
    for (const broken of [`{"${name}":"yes",,}`, `{"${name}":"ye`, `{'${name}': 'yes'}`, `{${name}: yes}`]) {
      assert.equal(readCheck(`${broken} {"thing":"office"}`, fields).same_thing, null, `${broken}: named, but no answer`);
    }
    assert.equal(readCheck(`{"same_thing":"yes"} {"${name}":"yes`, fields).same_thing, null, `${name}: once more in a part that is cut off`);
    assert.equal(readCheck(`{${name}: 1, "before": {"same_thing":"yes"}, oops} {"thing":"office"}`, fields).same_thing, null, `${name}: what is nested in a broken one`);
    assert.equal(readCheck(`{"same_thing":"yes","${name}":"no"}`, fields).same_thing, null, `${name}: a field said twice`);
  }
  assert.deepEqual(readAnswer('{"Place":"park","place":"office"}', { place: TEXT }), { place: null }, 'two values');
  assert.deepEqual(readAnswer('{"Place":"park","place":"park"}', { place: TEXT }), { place: 'park' }, 'the same one twice');
  assert.deepEqual(readAnswer('{"Place":"[...]","place":"park"}', { place: TEXT }), { place: 'park' }, 'the template says nothing');
  assert.deepEqual(readAnswer('{"Place":"park"}', { Place: TEXT }), { Place: 'park' }, 'by its name in the question');
  assert.equal(readAnswer('{"thing":"living\\_room","same\\_thing":"no"}', fields).thing, 'living_room', 'a text cannot cost the answer');
  assert.equal(readAnswer('{"thing":"C:\\\\_x"}', fields).thing, 'C:\\_x', 'a backslash that is in the text stays');
  for (const name of ['same\\\\\\\\_thing', 'same\\\\ thing', 'thi_ng']) assert.equal(readAnswer(`{"${name}":"no"}`, fields).same_thing, null, name);
});

test('brackets go away with a full stop after them too (story 70)', () => {
  const said = (value) => readAnswer(JSON.stringify({ clothes: value }), FIELDS).clothes;
  for (const [value, text] of [['[my bedroom].', 'my bedroom'], [' [ my bedroom ] . ', 'my bedroom'], ['[my bedroom.].', 'my bedroom.'], ['[a [new] shirt].', 'a [new] shirt'], ['[07:30].', '07:30']]) assert.equal(said(value), text, value);
  for (const value of ['[a] and [b].', '[a]..', '[a] b.', 'a [b].']) assert.equal(said(value), value);
  for (const value of ['[unknown].', '[...].', '[…].', '[a short text].', '[].']) assert.equal(said(value), null, value);
  assert.deepEqual(readAnswer(`{"same":"[yes|no|unknown].","clothes":"[...]."} ${GOOD}`, FIELDS), ANSWER, 'the template says nothing');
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
  for (const text of ['👗'.repeat(300), `${'word '.repeat(59)}words`]) assert.equal(readAnswer(JSON.stringify({ clothes: text }), FIELDS).clothes, text);
});

test('a longer text ends after a whole word, with a sign that it goes on, in 300 characters in all', () => {
  const read = (clothes) => readAnswer(JSON.stringify({ clothes }), FIELDS).clothes;
  const [a, b] = ['a', 'b'].map((letter) => (times) => letter.repeat(times));
  for (const [text, kept] of [
    [`${a(290)} ${b(8)} more`, `${a(290)} ${b(8)}…`], // the last word ends where the room does
    [`${a(290)} ${b(9)} more`, `${a(290)}…`],
    [`${a(290)} ${b(9)}\n`.repeat(2), `${a(290)}…`],
    [`${a(290)}  \n\t ${b(20)}`, `${a(290)}…`],
    [`${a(290)}\n${b(20)}`, `${a(290)}…`],
    [`${a(100)}\n${b(100)} ${a(150)}`, `${a(100)}\n${b(100)}…`],
    [`${a(298)}, ${b(9)}`, `${a(298)},…`],
    [`${a(299)} ${b(9)}`, `${a(299)}…`],
    [`${a(300)} ${b(9)}`, `${a(299)}…`], // the first word alone is too long
    [a(301), `${a(299)}…`],
    ['👗'.repeat(400), `${'👗'.repeat(299)}…`],
    [`${'👗'.repeat(200)} ${'👗'.repeat(200)}`, `${'👗'.repeat(200)}…`],
  ]) {
    assert.equal(read(text), kept);
    assert.ok([...kept].length <= 300);
    assert.equal(read(kept), kept, 'a Kin that copies it says the same');
  }
});

test('a very long or strange reply is read quickly', () => {
  const startedAt = performance.now();
  for (const reply of ['{'.repeat(200000), '{"'.repeat(100000), `${'{}'.repeat(100000)}`, '{"a":'.repeat(50000)]) assert.deepEqual(readAnswer(reply, FIELDS), NOTHING);
  const values = ['yes,', 'yes, ', 'yes, a-', 'yes -', 'yes ', '[', '[]', '\\\\_', '_'].map((part) => part.repeat(4000));
  for (const value of values) for (const reply of [`{"same":"yes, ${value}`, `{"same":"${value.slice(0, 3900)}"}`, `{"clothes":"${value.slice(0, 3900)}"}`, `{"same${value}`, `{same${value}`, `same${value}`]) readCheck(reply, FIELDS);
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
    '{"same_thing":"","thing":"office"}', '{"same_thing":null,"thing":"office"}', '{“same_thing”:“sim”,“thing”:“office”}',
    `${thing} {"same_thing":"no`, `{"same_thing":"yes",,} ${thing}`, `{same_thing: yes} ${thing}`, `{'same_thing': 'yes'} ${thing}`, `same_thing: yes ${thing}`,
    '{"before":{"same_thing":"no"},"thing":"office"}', `{"same_thing":"yes"} {"same_thing":"no"} ${thing}`, `${thing}${' '.repeat(5000)}{"same_thing":"no"}`,
  ]) assert.equal(left(reply), null, reply);
  for (const name of ['same thing', 'same-thing', 'samething', 'sameThing', 'Same  Thing', 'same - thing', 'SAME__THING', 'same\u2011thing']) for (const said of ['yes', 'no', 'maybe']) {
    assert.deepEqual(readCheck(`{"${name}":"${said}","thing":"office"}`, fields), { same_thing: null, thing: 'office' }, `${name} is the name, but no answer`);
  }
  assert.equal(left(`Still the same thing. ${thing}`), null, 'also in a sentence');
  const oneWord = (reply) => readCheck(reply, { dreamed: YES_OR_NO, dream: TEXT }).dreamed;
  for (const reply of ['{"dream":"I dreamed of \\"home\\"."}', 'What I dreamed is {"dream":"a beach"}', '{"dream":"Dreamed of \\"a\\" beach"}',
    '{"dream":"a land undreamed: huge"}', "{\"dream\":\"I 'dreamed' of a beach\"}", '{"dream":"Ed"}', '{"dream":"Ed: he ran"}', '{"dreamed2":"no","dream":"a beach"}']) assert.equal(oneWord(reply), LEFT_OUT, `${reply}: a word of the Kin`);
  for (const reply of ['{"dreamed":"mostly","dream":"a beach"}', '{Dreamed: yes} {"dream":"a beach"}', "{'dreamed' : 'yes'} {\"dream\":\"a beach\"}", 'dreamed: yes {"dream":"a beach"}', '{"dreamed" "yes"} {"dream":"a beach"}',
    '{“ Dreamed ” “yes”} {"dream":"a beach"}', '{"DREAMED\\\\" : 1} {"dream":"a beach"}', '- dreamed - : yes {"dream":"a beach"}',
    ...['"dream-ed":', '"dr eamed":', '"d.r.e.a.m.e.d":', '"Dream_Ed" :', '"*dreamed*":', "'dreamed':", '“dreamed”', '"dreamed!"', 'dreamed":', ',dreamed":', '*dreamed*:', '(dreamed)”:', 'dream-ed:'].map((name) => `{${name} "no"} {"dream":"a beach"}`)]) {
    assert.equal(oneWord(reply), null, `${reply}: the field`);
  }
  assert.deepEqual(readCheck('{"same_thing":"no","thing":"office"}', fields), { same_thing: 'no', thing: 'office' });
  assert.deepEqual(readCheck('{"same_thing":"yes"}', fields), { same_thing: 'yes', thing: null }, 'a text that is missing is unknown');
  assert.deepEqual(readCheck(thing, { thing: TEXT }), { thing: 'office' }, 'only what was asked');
  assert.deepEqual(readAnswer(thing, fields), { same_thing: null, thing: 'office' });
});
