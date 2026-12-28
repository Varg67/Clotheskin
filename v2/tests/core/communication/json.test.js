// Replies that are not quite JSON: what the second reading reads, and above all what it does not.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isReadable, readAnswer, readCheck } from '../../../src/core/communication/ask.js';
import { LEFT_OUT, STILL_SAME, TEXT, YES_OR_NO } from '../../../src/core/field.js';

const FIELDS = { same_place: STILL_SAME, place: TEXT, action: TEXT, asleep: YES_OR_NO };
const OUTFIT = { upper: TEXT, lower: TEXT, shoes: TEXT, accessories: TEXT };
const TEMPLATE = '{"same_place":"[yes|no|unknown]","place":"[...]","action":"[...]","asleep":"[yes|no|unknown]"}';
const NOTHING = { same_place: null, place: null, action: null, asleep: null };
const inSingle = (reply) => reply.replaceAll('"', "'");
function isRead(reply, expected) {
  assert.deepEqual(readAnswer(reply, FIELDS), { ...NOTHING, ...expected }, reply);
  assert.equal(isReadable(reply, FIELDS), true, reply);
}
function isNothing(reply) {
  assert.deepEqual(readAnswer(reply, FIELDS), NOTHING, reply);
  assert.equal(isReadable(reply, FIELDS), false, reply);
}
const ROW = '"place":"sofa","action":"reading","asleep":"no"';
const SOFA = { place: 'sofa', action: 'reading', asleep: 'no' };

test('quotes inside a text belong to it (story 76)', () => {
  for (const text of ['reading "Dune" on the sofa', '"Dune"', 'reading "Dune"', '"Dune" again', 'a 5" by 7" photo', 'reading "Dune" and "Emma"', '"Dune"; "Emma"', 'reading “Dune”, he said: ‘hi’', "a 'b' and \"c\"",
    'it is late: time to "sleep"', 'at 07:30, "early"', 'it is 07:30, "no" more', "Isa's \"room\"", 'two\n"lines"', '""']) {
    isRead(`{"place":"sofa","action":"${text}","asleep":"no"}`, { ...SOFA, action: text });
    isRead(`{"place":"sofa","asleep":"no","action":"${text}"}`, { ...SOFA, action: text });
  }
  assert.deepEqual(readAnswer('{"upper":"white "NASA" shirt","lower":"jeans","shoes":"none","accessories":"a "Casio""}', OUTFIT),
    { upper: 'white "NASA" shirt', lower: 'jeans', shoes: 'none', accessories: 'a "Casio"' });
});

test('what was no answer before the second reading', () => {
  const fields = { same: YES_OR_NO, clothes: TEXT };
  for (const reply of ['{"answer":{"same":"yes"}}', "{'same':'yes'}"]) assert.deepEqual(readAnswer(reply, fields), { same: 'yes', clothes: null }, reply);
  assert.deepEqual(readAnswer('{"same":"no","clothes":"a "Queen" shirt"}', fields), { same: 'no', clothes: 'a "Queen" shirt' });
});

test('signs of a text that ended in the wrong place: nothing is read', () => {
  for (const text of ['a 5" nail', '"Dune', 'reading "Dune", on the sofa', 'reading "Dune" , "Emma"', 'reading "Dune": a novel', 'a sign that says: "open"', 'a sign that says :"open"', '"now" action2: "x"', '"at" 7: "x"', 'saying "no" 07 : 30', '"x" été : y', 'x" same\\\\_mood:"y', 'the {"big"} one', 'sofa", "mine', 'sofa", mood: 7, "x', 'sofa" mood:"ok', 'sofa"; mood:"ok', 'x" "mood":"good', 'x"; "my mood":"good']) {
    isNothing(`{"place":"sofa","action":"${text}","asleep":"no"}`);
  }
  for (const text of ["reading 'Dune' : a novel", 'reading “Dune”: a novel', "it is: 'my', well"]) isRead(`"place":"sofa","action":"${text}","asleep":"no"}`, { ...SOFA, action: text });
  for (const text of ["the boys', and girls", "Isa's: here", "Isa' room: big", "it says: 'open'"]) isNothing(`{'place':'sofa','action':'${text}','asleep':'no'}`);
  for (const reply of ['{place:"sofa"x, mood:"ok", asleep:"yes"}', "{'place':\"sofa\" 'mood':\"ok\",'asleep':\"yes\"}", '{"place":"sofa","mood" "ok","asleep":"yes"}', '{"place":"sofa,"mood":"ok","asleep":"yes"}', '{"place":"sofa","mood":ok","asleep":"yes"}', "{'place':'sofa', 'mood' 'ok','asleep':'yes'}"]) isNothing(reply);
  isNothing('{“place”:“sofa”, “mine”,"asleep":"no"}');
  isNothing('{"place":"sofa","action":"watching "Lost", episode: "Pilot"","asleep":"no"}');
  isNothing("{'place':'sofa','action':'a 5\" nail','asleep':'no'}");
  isRead("{'place':'sofa','action':'reading \"Dune\": a novel','asleep':'no'}", { ...SOFA, action: 'reading "Dune": a novel' });
  isRead('{"place":"sofa",\'action\':"a 5\\" nail, \\"Dune\\": a novel","asleep":"no"}', { ...SOFA, action: 'a 5" nail, "Dune": a novel' });
});

test('what JSON escapes is read as in JSON', () => {
  const action = (text) => readAnswer(`{'action':'${text}'}`, { action: TEXT }).action;
  for (const [text, read] of [['a \\"b\\" c', 'a "b" c'], ['a \\u0041', 'a A'], ['a\\nb', 'a\nb'], ['a\nb\tc', 'a\nb\tc'], ['a \\\\ b', 'a \\ b'], ['living\\_room', 'living_room'], ["Isa\\'s room", "Isa's room"],
    ["Isa\\', mood: \\'x", "Isa', mood: 'x"]]) assert.equal(action(text), read, text);
  for (const text of ['a \\x b', 'a \\u00 b', 'a\u0001b', 'a \\* b', 'a \\']) assert.equal(action(text), null, text);
});

test('single quotes, curly ones and none around a name (stories 77 and 78)', () => {
  for (const reply of [
    `{${inSingle(ROW)}}`, '{place: "sofa", action: "reading", asleep: "no"}', '{ place : "sofa" , action : "reading" , asleep : false }', '{place:"sofa",action:"reading",asleep:FALSE}',
    '{‘place’:‘sofa’,‘action’:‘reading’,‘asleep’:‘no’}', '{“place”:“sofa”,"action":\'reading\',asleep:"no"}', "{'Place':'sofa','ACTION':'reading','asleep':'No.',}", "{'place':'[sofa]','action':'reading','asleep':'[no]'}",
    "{\n  'place': 'sofa',\n  'action': 'reading',\n  'asleep': 'no'\n}", `Sure! \`\`\`json\n{${inSingle(ROW)}}\n\`\`\` Love you, "Bo".`, `{smiles} {${inSingle(ROW)}} {waves}`, `:{ sorry, here: {${inSingle(ROW)}}`,
    `{"mood":"good"} {${inSingle(ROW)}}`, "{'place':'sofa','mood':'good, \"fine\"','my mood':'ok','action':'reading','asleep':'no',ação:null}", `{${inSingle(ROW)}} I'm fine: 'really'.`,
  ]) isRead(reply, SOFA);
  isRead("{'place':'Isa's room','action':'the boys' game','asleep':'yes'}", { place: "Isa's room", action: "the boys' game", asleep: 'yes' });
  isRead('{‘place’:‘Isa’s room’,"asleep":True}', { place: 'Isa’s room', asleep: 'yes' });
  isRead("{'same\\_place':'yes','place':null,'asleep':'unknown'}", { same_place: 'yes' });
  isRead("{same\\_place: 'no, I moved', 'place':'garden'}", { same_place: 'no', place: 'garden' });
  isRead("{'same\\\\_place':'no', 'place':'garden'}", { same_place: 'no', place: 'garden' });
  assert.equal(readAnswer("{'wake_at':'07:30'}", { wake_at: TEXT }).wake_at, '07:30');
});

test('a row without its first brace, its last one or both (story 79)', () => {
  for (const reply of [`{${ROW}`, `${ROW}}`, ROW, `  ${ROW}  `, `Here it is:\n${ROW}\nLove you.`, `{${ROW}\nLove you.`, `\`\`\`\n${ROW}\n\`\`\``, `\`\`\`json\n{${ROW}\`\`\``, `\`\`\`${ROW}\`\`\``, `Sure! {${ROW}`, `${ROW}} Bye!`,
    `${inSingle(ROW)}}`, 'place: “sofa”, action: "reading", asleep: "no"', `{\n${ROW.replaceAll(',', ',\n')}\n`, '{"place":"sofa","action":"reading","asleep":false', `{smiles}\n${ROW}}`, `${ROW}}\n{waves}`]) isRead(reply, SOFA);
  isRead('"place":"the {big} sofa","asleep":"no"}', { place: 'the {big} sofa', asleep: 'no' });
  isRead('{"place":"the "big" sofa","asleep":"no"', { place: 'the "big" sofa', asleep: 'no' });
  assert.equal(readAnswer('wake_at: "07:30"', { wake_at: TEXT }).wake_at, '07:30');
  for (const reply of [`Sure: ${ROW}`, `{${ROW} and so on`, `{${ROW},`, `{${ROW},\nLove you.`, `{${inSingle(ROW)}`, `{ sorry\n${ROW}`, `{ sorry\n${ROW}}`, `{ sorry, {smiles}\n${ROW}`, '{"place":"sofa","asleep":‘no’', '{"place":"sofa","asleep":fal']) isNothing(reply);
});

test('an answer that may have been cut off is never read (story 81)', () => {
  const whole = '{"same_place":"no","place":"the "big" garden","action":"I sit, reading","asleep":"yes, still"}';
  for (const reply of [whole, whole.slice(1), inSingle(whole), whole.replaceAll('"big"', 'big'), `Sure! ${whole}`]) {
    for (let end = 0; end < reply.length - 1; end += 1) isNothing(reply.slice(0, end));
    assert.equal(readAnswer(reply, FIELDS).asleep, 'yes');
    assert.equal(readAnswer(reply.slice(0, -1), FIELDS).asleep, reply.includes("'") ? null : 'yes', 'only the brace is missing');
  }
  const last = { asleep: YES_OR_NO, accessories: TEXT };
  assert.equal(readAnswer('{"asleep":"no","accessories":"a "Casio"', last).asleep, null, 'the last text holds another quote');
  assert.equal(readAnswer('{"asleep":"no","accessories":"a "Casio" watch"', last).asleep, null);
  assert.equal(readAnswer('{"accessories":"a ring","asleep":"no"', last).asleep, null, 'not the last field of the question');
});

test('an answer inside another object: right, alone, and one level deep (story 80)', () => {
  const inner = `{${ROW}}`;
  for (const reply of [`{"answer":${inner}}`, `Sure! {"JSON": ${inner},} Bye.`, `{“answer”:${inner}}`, `{"mood":"good"} {"answer":${inner}}`]) isRead(reply, SOFA);
  for (const reply of [`{"answer":${inner},"mood":"good"}`, `{"a":{"b":${inner}}}`, `{"answer":[${inner}]}`, `{"answer":${inner}`, `{'answer':${inner}}`, `{"answer":${inSingle(inner)}}`,
    `{"answer":${inner}} {"answer":${inner}}`, '{"answer":{"before":{"place":"park"},"asleep":"no"}}', `{"answer":${inner}} {'place':'park'}`, '{"answer":{"mood":"good"}}', '{"answer":null}', `{"answer":${TEMPLATE}}`]) isNothing(reply);
});

test('beside right JSON that names an asked field everything is read as without the second reading (story 82)', () => {
  const park = '{"place":"park","asleep":"no"}';
  assert.deepEqual(readAnswer(`${park} {"place":"sofa","action":"reading"`, FIELDS), { ...NOTHING, asleep: 'no' });
  assert.deepEqual(readAnswer(`${park} {'place':'sofa','action':'reading'}`, FIELDS), { ...NOTHING, place: 'park', asleep: 'no' }, 'another form is passed over');
  for (const right of ['{"place":7}', '{"asleep":"unknown"}', '{"asleep":""}', '{"place":""}']) for (const reply of [`${right} {'place':'sofa'}`, `{'place':'sofa'} ${right}`]) {
    assert.deepEqual(readAnswer(reply, FIELDS), NOTHING, reply);
  }
});

test('the template that was only repeated is no answer, and names nothing (story 84)', () => {
  const row = `{${inSingle(ROW)}}`;
  for (const reply of [`${TEMPLATE}\n${row}`, `${row} ${TEMPLATE}`, `${TEMPLATE} ${TEMPLATE}\n${row.slice(1)}`, `${TEMPLATE}\n{${ROW}`]) isRead(reply, SOFA);
  for (const reply of [inSingle(TEMPLATE), `${TEMPLATE} ${row.slice(1)}`, `{${ROW} ${TEMPLATE}`]) isNothing(reply);
});

test('an asked field that is named anywhere else with a colon: nothing is read (story 83)', () => {
  const row = inSingle(ROW);
  for (const reply of [`{${row},'place':'sofa'}`, `{${row},"Place":"park"}`, `{${row}} {${row}}`, `{${row}} place: park`, `Place: sofa. {${row}}`, `{${row}} {"asleep":`, `{${row}} ‘asleep’ : ‘yes’`, "{'place':'sofa, action: reading','asleep':'no'}",
    "{'place':'sofa','mood':'my action : reading'}", `{'mood':"a \\"place\\": b",${row}}`, `{${row}} {"answer":{"place":"park"}}`, `{${row}} same_place: yes`, `{${row}} "same\\_place": "yes"`, "{'pl\\u0061ce':'park','asleep':'no'} place: x"]) isNothing(reply);
  for (const reply of [`{${row}} It is my place, asleep or not.`, `{${row}} My workplace: far. My_place: here.`, `{'same place':'yes',${row}}`, `{'mood':'a','mood':'b',${row}}`]) isRead(reply, SOFA);
  isRead("{'place':'sofa','action':'asleep','asleep':'yes'}", { place: 'sofa', action: 'asleep', asleep: 'yes' });
});

test('anything in the row that does not fit: nothing is read (story 83)', () => {
  const beside = (between, name) => `{"place":"sofa"${between}${name}:"good","asleep":"no"}`;
  isRead(beside(',', '"mood"'), { place: 'sofa', asleep: 'no' });
  for (const between of ['', ' ', ';', ',,', '\n', ' - ', '. ']) for (const name of ['"mood"', '“my mood”', '"action"', 'action']) for (const reply of [beside(between, name), inSingle(beside(between, name))]) isNothing(reply);
  for (const between of [', oops,', ' (comfy), ', ', "mine",']) isNothing(beside(between, '"action"'));
  for (const value of ['7', 'sofa', '["a"]', '{"a":"b"}', '{}', 'yes', 'None', 'nullx', '', '"sofa\'', '“sofa"', '-']) isNothing(`{'mood':${value},'place':'sofa','asleep':'no'}`);
  for (const reply of ['{"place":"sofa" // here\n,"asleep":"no",}', "{note: I am here, 'place':'sofa'}", "{'before' {'place':'sofa'}}", "{'before': {'place':'sofa'}}", "{before {'place':'sofa','asleep':'no'}}", "{before\n'place':'sofa','asleep':'no'}",
    "{{'place':'sofa'}}", '- place: sofa\n- asleep: no', 'place: "sofa"\nasleep: "no"', "['place':'sofa','asleep':'no']", '&#39;place&#39;:&#39;sofa&#39;', '{"place":"sofa",,"asleep":"no"}', "{'place' 'sofa'}", "{'':'x','place':'sofa'}", "{'place':'sofa' oops}"]) isNothing(reply);
});

test('what tells left out from unknown stays right', () => {
  const readOf = (reply) => { const { same_place, place } = readCheck(reply, FIELDS); return [same_place, place]; };
  for (const reply of ["{'place':'sofa'}", '{place:"sofa","asleep":"no"', '{"answer":{"place":"sofa"}}']) assert.deepEqual(readOf(reply), [LEFT_OUT, 'sofa'], reply);
  for (const reply of ["{'same_place':'perhaps','place':'sofa'}", "{'same place':'yes','place':'sofa'}"]) assert.deepEqual(readOf(reply), [null, 'sofa'], reply);
  assert.deepEqual([readOf("{'same_place':'yes'"), readOf("{'place':'sofa' oops}")], [[null, null], [LEFT_OUT, null]]);
});

test('a question that asked less comes to the same: names that were not asked are passed over', () => {
  const asked = { ...FIELDS };
  delete asked.same_place;
  for (const reply of ["{'same_place':'yes','place':'sofa','asleep':'no'}", '{"place":"sofa" "same_place":"yes","asleep":"no"}', '"place":"sofa","same_place":"yes","asleep":"no"', '{"answer":{"same_place":"no","place":"sofa"}}']) {
    const { same_place, ...all } = readAnswer(reply, FIELDS);
    assert.deepEqual(readAnswer(reply, asked), all, `${reply} ${same_place}`);
    assert.equal(all.place, reply.includes('" "') ? null : 'sofa', reply);
  }
});

test('a very long or strange reply is read a second time quickly', () => {
  const parts = ["'", '"', '“', '‘', "',", "', '", "'a':", "'a':'", "'a':'b',", '{', "{'", "{'a':", "{'a':'b' ", ' ', '\n', '\n ', '```', '`', ':', ': ', "':'", "' :", '\\', "\\'", 'a:', 'place:', 'place', ', ', "' }", "'}", 'x', '{"a":1}', '{}', '{"answer":'];
  let slowest = 0;
  for (const part of parts) for (const [before, after] of [['', ''], ["{'place':'", ''], ["{'place':'", "'}"], ['{', '}'], ['"place":"', '","asleep":"no"'], ["{'place':'sofa'", '}'], ["{'place'", '']]) {
    const reply = before + part.repeat(4000).slice(0, 4000 - before.length - after.length) + after;
    let quickest = Infinity;
    for (let i = 0; i < 5 && quickest >= 500; i++) { // other tests run beside this one: slow is what is slow each time
      const startedAt = performance.now();
      readCheck(reply, FIELDS);
      quickest = Math.min(quickest, performance.now() - startedAt);
    }
    slowest = Math.max(slowest, quickest);
  }
  assert.ok(slowest < 500, String(slowest));
});
