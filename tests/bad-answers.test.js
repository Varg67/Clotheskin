// Bad answers from the Kin, through the whole engine: a good card first, then the bad answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../run/program.js';
import { buildOutfitPrompt } from '../src/core/prompt.js';
import { fakeKindroid } from './support/fake-kindroid.js';

const BEFORE = { location: 'in the kitchen', pose: 'sitting at the table', action: 'reading a book', topwear: ['a white shirt'], hair: 'long black hair', makeup: 'red lipstick' };
const NOW = { location: 'in the park', pose: 'standing', action: 'talking with Ari', topwear: ['a red dress'], hair: 'hair in a bun' };
const OLD_CARD = ['In the kitchen.', 'Sitting at the table, reading a book.', 'Wearing a white shirt.', 'Long black hair.', 'Red lipstick.'];
const NEW_CARD = ['In the park.', 'Standing, talking with Ari.', 'Wearing a red dress.', 'Hair in a bun.', 'Red lipstick.'];
const PRIVATE = 'I missed you, my secret';
const text = (value) => (typeof value === 'string' ? value : JSON.stringify(value));

/** The good card, then `answers` (the last one repeats). Returns the card, the entry and how many questions were asked. */
async function after(...answers) {
  const k = fakeKindroid({ settings: { kinId: 'k1', autoState: 'running', intervalS: 900 } });
  const logs = [];
  const run = async () => {
    await runProgram({ event: { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'read' } }, kin: k.kin, clock: k.clock, retryAfterMs: 0, log: (line) => logs.push(line) });
    k.advance(15);
  };
  k.answers.reading = [text(BEFORE)];
  await run();
  k.answers.reading = answers.map(text);
  await run();
  const { reading, ...entry } = k.entry();
  return { k, run, entry, logs, asked: k.asks().length - 1, card: ['location', 'doing', 'outfit', 'hair', 'makeup'].map((field) => reading[field]) };
}

test('an unusable answer is asked once more, and the card stays as it was', async () => {
  for (const bad of ['', 'null', '[]', '3', '"hello"', `*smiles* ${PRIVATE}`, 'I cannot break character.', text(NOW).slice(0, 75), text(NOW).slice(0, -20), buildOutfitPrompt({ name: 'Isa' })]) {
    const { card, entry, asked, logs } = await after(bad);
    assert.deepEqual(card, OLD_CARD, bad.slice(0, 40));
    assert.equal(entry.errorKind, 'answer');
    assert.equal(asked, 2);
    assert.doesNotMatch(JSON.stringify([entry, logs]), /secret|park|red dress/, 'the answer is never quoted');
  }
});

test('a good second answer leaves no error', async () => {
  const { card, entry } = await after(`*smiles* ${PRIVATE}`, NOW);
  assert.deepEqual(card, NEW_CARD);
  assert.equal(entry.error, null);
});

test('the next good reading clears the error of a bad one', async () => {
  const { k, run } = await after('*smiles*');
  k.answers.reading = [text(NOW)];
  await run();
  assert.equal(k.entry().error, null);
  assert.equal(k.entry().reading.location, 'In the park.');
});

test('a Kin that answers badly all day is tried at most once an hour', async () => {
  const { k } = await after('*smiles*');
  let before = 0;
  for (let t = 0; t < 12 * 60; t += 15) {
    if (t === 6 * 60) before = k.asks().length;
    await runProgram({ event: { trigger: 'schedule' }, kin: k.kin, clock: k.clock, retryAfterMs: 0 });
    k.advance(15);
  }
  assert.ok(k.asks().length - before <= 12, 'two questions each time, in the last six hours');
});

test('good answers in a bad wrapping are read at the first question', async () => {
  const json = text(NOW);
  for (const answer of [`\`\`\`json\n${json}\n\`\`\``, `*nods* Sure! ${json} {winks}`, `<think>{"location":"in bed"}</think>${json}`, `${buildOutfitPrompt({ name: 'Isa' })}\n${json}`,
    json.replaceAll('"', "'"), json.replace('}', ',}'), text(json), text([NOW]), text({ status: NOW }), text({ Isa: NOW })]) {
    const { card, asked } = await after(answer);
    assert.deepEqual(card, NEW_CARD, answer.slice(0, 40));
    assert.equal(asked, 1);
  }
});

test('"unknown", null and empty values keep what is known', async () => {
  for (const value of [null, '', 'unknown', 'N/A', 'not specified', 'not mentioned']) {
    assert.deepEqual((await after({
      location: value, pose: value, action: value, topwear: value ? [value] : value, hair: value, makeup: value,
    })).card, OLD_CARD, String(value));
  }
});

for (const [name, answer] of [
  ['placeholders', { location: '<place>', pose: '<pose>', action: '...', topwear: ['string'], hair: 'at most 8 words' }],
  ['the words of the question', { location: 'the place only', pose: 'your body position', action: 'what you are doing now' }],
  ['the names of the fields', { topwear: ['clothes'], hair: 'hair', makeup: 'makeup' }],
  ['"unclear"', { pose: 'unclear', action: 'unclear' }],
]) {
  test(`${name} instead of values do not reach the card`, async () => assert.deepEqual((await after(answer)).card, OLD_CARD));
}

test('"none" in every field means nothing to report, not naked', async () => {
  const none = Object.fromEntries(['location', 'pose', 'action', 'hair', 'makeup'].map((key) => [key, 'none']));
  assert.equal((await after({ ...none, topwear: ['none'], bottomwear: ['none'], footwear: ['none'] })).card[2], OLD_CARD[2]);
});

test('speech is not an action', async () => {
  const { card } = await after({ location: 'in the kitchen', action: `"${PRIVATE}"` });
  assert.doesNotMatch(card[1], /secret/);
});

const json = text(NOW);
for (const [name, answer] of [
  ['a missing comma', json.replace('","pose', '" "pose')],
  ['semicolons between the fields', json.replace('","pose', '";"pose')],
  ['a line break inside a value', json.replace('in the park', 'in the\npark')],
  ['escaped quotes', json.replaceAll('"', '\\"')],
  ['no braces', json.slice(1, -1)],
  ['a list with one field in each object', Object.entries(NOW).map(([key, value]) => ({ [key]: value }))],
  ['one line per field', Object.entries(NOW).map(([key, value]) => `${key}: ${value}`).join('\n')],
  ['a Markdown list', Object.entries(NOW).map(([key, value]) => `- **${key}:** ${value}`).join('\n')],
]) {
  test(`a complete answer with ${name} is read`, async () => {
    const { card, asked } = await after(answer);
    assert.deepEqual(card, NEW_CARD);
    assert.equal(asked, 1);
  });
}

test('one object per line is one answer', async () => {
  assert.deepEqual((await after(Object.entries(NOW).map(([key, value]) => text({ [key]: value })).join('\n'))).card, NEW_CARD);
});

for (const bad of [{ hair: 5 }, { makeup: true }]) {
  test(`a bad ${Object.keys(bad)[0]} does not cost the rest of the answer`, async () => {
    const { card } = await after({ ...NOW, ...bad });
    assert.deepEqual(card.slice(0, 3), NEW_CARD.slice(0, 3));
  });
}

for (const [name, answer] of [
  ['next to another person', { Isa: NOW, Ari: { location: 'in bed', topwear: ['a hoodie'] } }],
  ['next to a note', { status: NOW, note: 'ok' }],
  ['in groups', { clothing: { topwear: ['a red dress'] }, scene: { location: 'in the park', pose: 'standing', action: 'talking with Ari' }, appearance: { hair: 'hair in a bun' } }],
]) {
  test(`the Kin's own answer ${name} is found`, async () => assert.deepEqual((await after(answer)).card, NEW_CARD));
}

for (const answer of [{ error: 'no context available' }, { mood: 'happy', weather: 'sunny' }, { sleeping: false }]) {
  test(`an answer to something else (${Object.keys(answer)}) is asked again`, async () => {
    const { card, asked } = await after(answer, NOW);
    assert.equal(asked, 2);
    assert.deepEqual(card, NEW_CARD);
  });
}

for (const [name, answer, field, sentence] of /** @type {Array<[string, object, number, string]>} */ ([
  ['a piece written as a sentence', { topwear: ["I'm wearing a red dress"] }, 2, 'Wearing a red dress.'],
  ['HTML', { action: '<b>drinking tea</b>' }, 1, 'Sitting at the table, drinking tea.'],
  ['capitals', { location: 'IN THE KITCHEN', topwear: ['A RED DRESS'] }, 2, 'Wearing a red dress.'],
  ['capitals in the place', { location: 'IN THE PARK' }, 0, 'In the park.'],
  ['"telling you all about my day"', { action: 'telling you all about my day' }, 1, 'Sitting at the table, talking with you.'],
])) {
  test(`${name} reads as a normal sentence`, async () => assert.equal((await after(answer)).card[field], sentence));
}

test('an explicit bare body, or empty slots in a real answer, still means naked', async () => {
  for (const answer of [{ topwear: ['none'], bottomwear: ['none'] }, { location: 'none', pose: 'none', clothing: ['naked'] },
    { location: 'in the shower', pose: 'none', action: 'none', topwear: ['none'], bottomwear: ['none'] }]) {
    assert.equal((await after(answer)).card[2], 'Not wearing anything.', JSON.stringify(answer));
  }
});

test('actions that resemble speech are kept', async () => {
  for (const [action, doing] of [['"drinking coffee"', 'drinking coffee'], ["I'm drinking coffee", 'drinking coffee'], ['I am talking with you', 'talking with you'],
    ['"asleep"', null], ['"kissing you"', 'kissing you'], ['okaying the plans', 'okaying the plans'], ['I brew coffee', 'I brew coffee'], ['You and I are eating', 'eating']]) {
    const { card } = await after({ action });
    if (doing) assert.equal(card[1], `Sitting at the table, ${doing}.`);
    else assert.match(card[1], /asleep|awake/i);
  }
});

test('speech in other shapes stays off the card', async () => {
  for (const action of ['I missed you, my secret', 'I really want you, my secret', 'I can\'t keep my secret', '"Come here, my secret"', '"Kiss me, my secret"', 'Did you keep my secret?', 'please keep my secret']) {
    assert.equal((await after({ action })).card[1], OLD_CARD[1], action);
  }
});

test('repairs do not complete a cut-off answer or invent pieces', async () => {
  for (const bad of ['{"location":"in the park" "pose":"stan', '"location":"in the park","pose":"stan', '{\\"location\\":\\"in the park\\",\\"pose\\":\\"sta',
    '{"topwear":["a ""vintage"" shirt"]}', 'location: in the park\n*smiles* I am here', 'Listen: I missed you\nPlace: here']) {
    const { card, entry } = await after(bad);
    assert.deepEqual(card, OLD_CARD, bad);
    assert.equal(entry.errorKind, 'answer', bad);
  }
});

test('another person alone is not the Kin, and an example before the answer is not part of it', async () => {
  assert.deepEqual((await after({ Ari: NOW })).card, OLD_CARD);
  assert.equal((await after(`{"location":"at a bookstore","hair":"a loose braid"}\n${JSON.stringify({ location: 'in the park' })}`)).card[3], OLD_CARD[3]);
});

test('two places in a grouped answer are still a conflict', async () => {
  assert.equal((await after('{"Isa":{"location":"in the park","location":"in the car","pose":"standing"},"note":"ok"}')).card[0], OLD_CARD[0]);
});

test('names and abbreviations in capitals are kept', async () => {
  assert.equal((await after({ location: 'PARIS' })).card[0], 'In PARIS.');
  assert.equal((await after({ action: 'watching TV' })).card[1], 'Sitting at the table, watching TV.');
});
