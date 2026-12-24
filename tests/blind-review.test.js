// What an independent reviewer found by driving the whole app with answers a Kin could plausibly give. Beside each
// group are look-alikes that must keep working, because a rule that is too wide loses what the Kin really said.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../run/program.js';
import { ACTION } from '../src/core/state.js';
import { NOT_DESCRIBED } from '../src/core/constants.js';
import { maySleepOn, parseDreamAnswer, parseSleepAnswer } from '../src/core/sleep.js';
import { fakeKindroid } from './support/fake-kindroid.js';

const ON = { autoState: 'running', kinId: 'k1', intervalS: 900 };
const NIGHT = '2026-11-20T23:10:00-03:00';
const BED = { location: 'in the bedroom', pose: 'lying in bed', action: 'sleeping' };
const CLOTHED = { topwear: ['a white shirt'], bottomwear: ['blue jeans'], footwear: ['white sneakers'] };

const kindroid = (settings = {}, now = '2026-11-20T10:00:00-03:00', name = 'Isa') =>
  fakeKindroid({ settings: { ...ON, ...settings }, now, kins: [{ id: 'k1', name }, { id: 'k2', name: 'Bia' }] });
const answer = (k, kind, value) => k.answers[kind].splice(0, Infinity, typeof value === 'function' ? value : JSON.stringify(value));
const tick = (k) => runProgram({ event: { trigger: 'schedule' }, kin: k.kin, clock: k.clock, retryAfterMs: 0 });
const press = (k, op = 'read') => runProgram({ event: { trigger: 'action', action: ACTION, input: { kin: 'k1', op } },
  kin: k.kin, clock: k.clock, retryAfterMs: 0 });
const count = (k, kind) => k.asks().filter((one) => one === kind).length;
const notes = (k) => k.tells().map(([, fact]) => fact);

/** The card after a series of answers, one hour apart. */
async function card(answers, { settings, name } = {}) {
  const k = kindroid(settings, undefined, name);
  answer(k, 'sleep', { sleeping: false });
  for (const one of answers) { answer(k, 'reading', one); await press(k); k.advance(60); }
  return { ...k.entry().reading, k };
}

async function night(settings, reading = BED) {
  const k = kindroid(settings, NIGHT);
  answer(k, 'reading', reading);
  answer(k, 'sleep', { sleeping: true, wake_at: '07:30' });
  answer(k, 'dream', { dream: 'I was flying', remembered: 'most' });
  await tick(k);
  return k;
}

/** Each row: the answers, then the sentence expected on the card. */
function table(title, field, rows, options) {
  for (const [expected, ...answers] of rows) {
    test(`${title}: ${JSON.stringify(answers.at(-1))}`, async () => assert.equal((await card(answers, options))[field], expected));
  }
}

const DRESS = { clothing: ['a red dress'] };
table('outfit', 'outfit', [
  ['Not wearing anything.', CLOTHED, { clothing: ['completely nude'] }],
  ['Not wearing anything.', CLOTHED, { clothing: ['naked under the sheets'] }],
  ['Wearing her robe.', CLOTHED, { clothing: ['naked under her robe'] }],
  ['Wearing a towel.', CLOTHED, { clothing: ['naked with a towel'] }],
  ['Wearing nude heels.', { footwear: ['nude heels'] }],
  ['Not wearing anything but black heels.', CLOTHED, { clothing: ['naked'], footwear: ['black heels'] }],
  ['Wearing a black dress, with a purse in her hand.', { topwear: ['a black dress'], bags: ['a purse in her hand'] }],
  ['No longer wearing a jacket.', { topwear: ['a jacket in her hand'] }],
  ['Wearing a t-shirt from his closet.', { topwear: ['a t-shirt from his closet'] }],
  ['No longer wearing a jacket.', { topwear: ['a jacket hanging from a hook'] }],
  ['Wearing a red dress, barefoot.', DRESS, { footwear: ['barefoot'] }],
  ['Wearing a white shirt, jeans and slippers.', { outfit: 'a white shirt and jeans' }, { footwear: ['slippers'] }],
  ['Wearing a dress and slippers.', { clothing: ['a dress', 'boots'] }, { footwear: ['slippers'] }],
  ['Wearing a black and white shirt.', { clothing: ['a black and white shirt'] }],
  ['Wearing a blue shirt.', DRESS, { topwear: ['a blue shirt'] }],
  ['Wearing a red swimsuit, barefoot.', CLOTHED, { topwear: ['a red swimsuit'], footwear: ['barefoot'] }],
  ['Wearing a bikini top, blue jeans and white sneakers.', CLOTHED, { topwear: ['a bikini top'] }],
  ['Wearing a cardigan, a sweater dress and black leggings.', { topwear: ['a sweater dress', 'a cardigan'] }, { bottomwear: ['black leggings'] }],
  ['Wearing a cardigan and jeans.', { topwear: ['a dress', 'a cardigan'] }, { bottomwear: ['jeans'] }],
  ['Wearing blue jeans and white sneakers.', CLOTHED, { clothing: ['white shirt (taken off)'] }],
  ['Wearing a white shirt and blue jeans.', CLOTHED, { footwear: ['sneakers kicked off'] }],
  ['Wearing a white shirt and blue jeans.', CLOTHED, { footwear: ['took off her sneakers'] }],
  ['Wearing a jacket slipped off one shoulder.', { topwear: ['a jacket slipped off one shoulder'] }],
  ['Wearing a white shirt, blue jeans and white sneakers.', CLOTHED, { topwear: ['same shirt as before'] }],
  ['Wearing a robe.', { topwear: ['topless'], bottomwear: ['shorts'] }, { clothing: ['a robe'] }],
  ['Wearing a dress and black boots.', { topwear: ['a dress'], footwear: ['barefoot'] }, { clothing: ['a dress', 'black boots'] }],
  ['Wearing a long flowing emerald green silk evening gown with delicate gold embroidery….',
    { topwear: ['a long flowing emerald green silk evening gown with delicate gold embroidery along the hem'] }],
].map(([expected, ...rest]) => [expected.replace('….', '…'), ...rest]));

const PARK = { location: 'in the park', pose: 'standing', action: 'eating ice cream' };
table('pose and action', 'doing', [
  ['Standing, holding hands with Ari.', PARK, { location: 'in the park', action: 'holding hands with Ari' }],
  ['Standing, eating ice cream.', PARK, { location: 'in the park', action: 'Ari hands me a cup' }],
  ['Getting dressed for work.', { action: 'getting dressed for work' }],
  ['Sitting, fully dressed.', { pose: 'sitting, fully dressed' }],
  ['Sitting.', { pose: 'sitting, dressed in black' }],
  ['Telling a story about her childhood.', { action: 'telling a story about her childhood' }],
  ['Ordering coffee to go.', { action: 'ordering coffee to go' }],
  ['Talking with a friend.', { action: 'asking a friend to come' }],
  ['Cooking breakfast.', { pose: 'lying in bed', action: 'reading' }, { action: 'cooking breakfast' }],
  ['Sitting at the table.', { action: 'taking a shower' }, { pose: 'sitting at the table' }],
  ['Sitting in the bathtub, taking a bath.', { pose: 'sitting in the bathtub' }, { action: 'taking a bath' }],
  ['Sitting on the sofa, drinking tea.', { pose: 'sitting on the sofa', action: 'reading' }, { action: 'drinking tea' }],
  ['Close to Ari.', { pose: 'close to Ari' }],
  ['Work call.', { action: 'work call' }],
  ['Closing the door.', { action: 'close the door' }],
  ['Being hugged by Ari.', { action: 'being hugged by Ari' }],
  [NOT_DESCRIBED.doing, { action: 'being tired' }],
  ['Sitting on the sofa, sipping my tea.', { pose: 'I sit on the sofa', action: 'I sip my tea' }],
  ['Sitting.', { pose: 'sitting' }, { action: '"Come here", she whispers' }],
  ['Watching "Dune".', { action: 'watching "Dune"' }],
  ['Cooking.', { action: 'cooking; the TV is on' }],
  ['Standing, cooking.', { location: 'in the kitchen', pose: 'standing', action: 'cooking' }, { location: 'in the same place' }],
]);

table('place', 'location', [
  ['In the kitchen.', { location: 'in the kitchen' }, { location: 'in the same place' }],
  ['In the same café as Ari.', { location: 'in the same café as Ari' }],
  ['At home, living room.', { location: 'at home, living room' }],
  ['In the living and dining area.', { location: 'in the living and dining area' }],
  ['In the kitchen.', { location: 'in the kitchen, cooking dinner' }],
  ['In the kitchen.', { location: 'in the kitchen, the lights are off' }],
  ['In the park.', PARK, { name: 'Ari', location: 'in the bar', topwear: ['a black suit'] }],
  ['In the bar.', PARK, { name: 'Isa', location: 'in the bar' }],
]);

table('hair', 'hair', [
  ['Long black hair, the ends are curled.', { hair: 'long black hair, the ends are curled' }],
  ['Long black hair.', { hair: "long black hair, Ari's hair is short" }],
  ['Down.', { hair: 'Hair is down' }],
  ['A ponytail.', { hair: 'a ponytail' }, { hair: 'no change' }],
  ['A ponytail.', { hair: 'a ponytail' }, { hair: 'same as always' }],
]);

test('a first name or an emoji in the name does not make the Kin somebody else', async () => {
  const third = { location: 'Isabella is in the kitchen', action: 'Isabella is cooking', hair: "Isabella's hair is loose", topwear: ['Isabella is wearing a red dress'] };
  const reading = await card([third], { name: 'Isabella Souza 🌙' });
  assert.deepEqual([reading.location, reading.doing, reading.outfit, reading.hair], ['In the kitchen.', 'Cooking.', 'Wearing a red dress.', 'Loose.']);
  assert.equal((await card([{ name: 'Bella', location: 'in the bar' }], { name: 'Isabella' })).location, 'In the bar.', 'a nickname is the Kin');
});

test('"no change" is never told to the Kin', async () => {
  const look = { topwear: ['a white shirt'], hair: 'a ponytail', makeup: 'red lipstick' };
  const { k } = await card([look, { topwear: ['same shirt as before'], hair: 'no change', makeup: 'no change' }], { settings: { tellLook: true } });
  assert.equal(notes(k).length, 3);
});

for (const first of [{ topwear: ['a red dress'], footwear: ['barefoot'] }, { topwear: ['a red dress'], 'neck-accessory': ['a silver necklace'] }]) {
  test(`the outfit note coming back as the answer does not grow: ${JSON.stringify(first)}`, async () => {
    const k = kindroid({ tellLook: true });
    answer(k, 'reading', first);
    await press(k);
    const { outfit } = k.entry().reading;
    answer(k, 'reading', () => JSON.stringify({ ...first, topwear: [notes(k).at(-1)] }));
    for (let i = 0; i < 6; i += 1) { k.advance(60); await press(k); }
    assert.equal(k.entry().reading.outfit, outfit);
    assert.equal(notes(k).length, 1);
  });
}

test('an emptied slot replaces a note that still names the clothes, once', async () => {
  const k = kindroid({ tellLook: true });
  answer(k, 'reading', { topwear: ['a white shirt'], bottomwear: ['jeans'] });
  await press(k);
  answer(k, 'reading', { topwear: ['none'] });
  for (let i = 0; i < 10; i += 1) { k.advance(60); await press(k); }
  assert.equal(k.entry().reading.outfit, 'Wearing jeans.');
  assert.equal(notes(k).length, 2);
  assert.match(notes(k)[1], /: not wearing a top\.$/);
});

test('a sleeper described in other words sleeps on; clear signs of waking end the night', () => {
  for (const doing of ['Lying in bed next to Ari.', 'Curled up in bed, breathing softly.', 'Lying in bed, mumbling in her sleep.', 'Lying in bed, eyes closed.',
    'Lying in bed this morning.']) assert.ok(maySleepOn(doing), doing);
  for (const doing of ['Lying in bed, awake.', 'Lying in bed, reading.', 'Lying in bed, eyes open.', 'Curled up on the sofa reading.', 'Lying on the beach.',
    'Sitting up in bed.', 'Lying in bed, talking with Ari.']) assert.ok(!maySleepOn(doing), doing);
});

test('a night told in changing words costs one sleep question and one dream question', async () => {
  let turn = 0;
  const k = await night();
  answer(k, 'reading', () => JSON.stringify(turn++ % 2 ? BED : { ...BED, action: 'mumbling in her sleep' }));
  for (let i = 0; i < 33; i += 1) { k.advance(15); await tick(k); }
  assert.deepEqual([count(k, 'sleep'), count(k, 'dream')], [1, 1]);
  assert.ok(count(k, 'reading') <= 9);
});

for (const action of ['fell asleep', 'drifted off to sleep', 'finally asleep', 'she sleeps', 'dreaming about Ari', 'out cold']) {
  test(`"${action}" starts a night`, async () => assert.ok((await night({}, { ...BED, action })).entry().sleep));
}
test('daydreaming at a desk asks nothing about sleep', async () => {
  const k = await night({}, { location: 'in the office', pose: 'sitting at her desk', action: 'dreaming about a holiday' });
  assert.equal(count(k, 'sleep'), 0);
});

const dreamAfter = async (dream) => {
  const k = await night({ tellDream: true });
  answer(k, 'dream', { dream, remembered: 'some' });
  await press(k, 'wake');
  return { dream: k.entry().dream?.dream ?? null, told: notes(k).length };
};
for (const dream of ['I had no dreams', 'I do not remember any dreams from last night', "I can't remember what I dreamt", 'I slept without dreaming', 'I am still awake',
  '<a short summary of the dream, at most 25 words, in the first person, past tense>']) {
  test(`no dream is told for "${dream}"`, async () => assert.deepEqual(await dreamAfter(dream), { dream: null, told: 0 }));
}
for (const dream of ['I had no shoes in a school', "I can't remember the house but I was flying", 'I was awake in a strange house']) {
  test(`"${dream}" is a dream`, async () => assert.deepEqual(await dreamAfter(dream), { dream, told: 1 }));
}
test('a long dream is cut at a word', async () => assert.match((await dreamAfter('walking through water '.repeat(20))).dream, / (?:walking|through|water)…$/));

for (const wakeAt of ["8 o'clock", 'tomorrow at 7:30', '07:30 (alarm set)', '2026-11-21T07:30:00Z']) {
  test(`the wake-up time "${wakeAt}" is understood`, async () => {
    const k = kindroid({}, NIGHT);
    answer(k, 'reading', BED);
    answer(k, 'sleep', { sleeping: true, wake_at: wakeAt });
    await tick(k);
    assert.equal(k.entry().sleep.wakeAt, wakeAt.startsWith('8') ? '2026-11-21T11:00:00.000Z' : '2026-11-21T10:30:00.000Z');
  });
}

test('a Kin selected again days later is read, not asked about an old night', async () => {
  const k = await night({ tellDream: true });
  k.settings({ kinId: 'k2' });
  k.at('2026-11-25T15:00:00-03:00');
  answer(k, 'reading', { location: 'at the beach', action: 'swimming' });
  await tick(k);
  k.settings({ kinId: 'k1' });
  k.advance(15);
  await tick(k);
  assert.equal(k.asks().at(-1), 'reading');
  assert.equal(k.entry().reading.location, 'At the beach.');
  assert.equal(count(k, 'dream'), 0);
});

test('one run with the clock a year ahead does not block the Kin', async () => {
  const k = kindroid({}, '2027-11-20T10:00:00-03:00');
  answer(k, 'reading', { location: 'in the park' });
  await tick(k);
  k.at('2026-11-20T10:00:00-03:00');
  answer(k, 'reading', { hair: 'loose' });
  await tick(k);
  const { reading } = k.entry();
  assert.deepEqual([reading.location, reading.hair], ['In the park.', 'Loose.']);
  assert.equal(reading.seen.location, k.clock().toISOString(), 'the card does not claim a time in the future');
});

// ---- a second independent review ----

const LOOSE = { clothing: ['a white shirt', 'blue jeans', 'boots'], accessories: ['a watch', 'a necklace'] };
const ONE = { clothing: ['a red dress'] };
const SWIM = { topwear: ['a black swimsuit'] };
const PAJAMAS = { topwear: ['a pajama top'], bottomwear: ['pajama pants'] };
const PACKED = { ...CLOTHED, bags: ['a tote'], 'hands-accessory': ['leather gloves', 'a ring'], 'ears-accessory': ['earbuds'], 'eyes-accessory': ['glasses'] };
const KEPT = 'Wearing a white shirt, blue jeans and white sneakers, with glasses and a ring.';
table('second review, outfit', 'outfit', [
  ['Wearing blue jeans and boots, with a watch and a necklace.', LOOSE, { topwear: ['none'] }],
  ['Wearing a white shirt and blue jeans, with a watch and a necklace.', LOOSE, { footwear: ['none'] }],
  ['Wearing a white shirt, blue jeans and boots, with a watch.', LOOSE, { 'neck-accessory': ['none'] }],
  ['No longer wearing a towel.', { clothing: ['a towel'] }, { topwear: ['none'] }],
  ['Wearing a red dress.', ONE, { bottomwear: ['none'] }],
  ...['a pajama set', 'a silk slip', 'a ballgown', 'a sari', 'a tracksuit', 'a long nightshirt', 'a black suit']
    .map((piece) => [`Wearing ${piece} and white sneakers.`, CLOTHED, { topwear: [piece] }]),
  ...['a pajama top', 'a suit jacket', 'a dress shirt', 'a slip-on top', 'a towel around her neck']
    .map((piece) => [`Wearing ${piece}, blue jeans and white sneakers.`, CLOTHED, { topwear: [piece] }]),
  ['Wearing a black swimsuit and denim shorts.', SWIM, { bottomwear: ['denim shorts'] }],
  ['Wearing jeans.', SWIM, { bottomwear: ['jeans'] }],
  ['Wearing shorts.', { topwear: ['a red dress'] }, { bottomwear: ['shorts'] }],
  ['Wearing a robe, a pajama top and pajama pants.', PAJAMAS, { topwear: ['a pajama top', 'a robe'] }],
  [KEPT, PACKED, { location: 'in the shower' }],
  [KEPT, PACKED, { location: 'in bed', pose: 'asleep' }],
  ['Wearing a white shirt, blue jeans and white sneakers, with earbuds, glasses, a ring, leather gloves and a tote.', PACKED,
    { location: 'in bed', pose: 'sitting up', action: 'reading a novel' }],
  ['Not wearing anything, with a silver necklace.', { 'neck-accessory': ['a silver necklace'], 'hands-accessory': ['her heels in one hand'] }, { clothing: ['naked'] }],
  ['Wearing a dress, with gloves.', { topwear: ['a dress'], 'hands-accessory': ['gloves'] }, { location: 'at a baby shower' }],
  ['Wearing a red dress and black heels.', CLOTHED, { dress: 'a red dress', shoes: 'black heels' }],
  ['Wearing red dress and white sneakers.', CLOTHED, { dress: 'red' }],
  ['Wearing a white shirt, blue jeans and white sneakers.', CLOTHED, { dress: 'yes' }],
  ['Accessories: glasses, a tote and a silver watch.', { 'eyes-accessory': ['glasses'], bags: ['a tote'] }, { accessories: ['a silver watch'] }],
  ['Wearing blue jeans and white sneakers, shirtless.', CLOTHED, { topwear: ['bare chest'] }],
  ['Wearing blue jeans and white sneakers.', CLOTHED, { topwear: ['nothing on top'] }],
  ['Wearing a white shirt and white sneakers.', CLOTHED, { bottomwear: ['bare legs'] }],
  ['Wearing a white shirt and blue jeans, barefoot.', CLOTHED, { footwear: ['shoes off'] }],
  ['Wearing a white shirt, blue jeans and white sneakers.', CLOTHED, { topwear: ['(not stated)'] }],
  ['Accessories: a blanket over her on the couch.', { accessories: ['a blanket over her on the couch'] }],
]);

const AT_HOME = { location: 'at home' };
const doing = (pose, action) => [{ ...AT_HOME, pose }, { ...AT_HOME, action }];
table('second review, pose and action', 'doing', [
  ...['in a lunge', 'in your arms', "in Ari's lap", 'in a chair', "in child's pose"]
    .map((pose) => [`${pose[0].toUpperCase()}${pose.slice(1)}.`, { ...AT_HOME, pose: 'sitting on the sofa' }, { pose }]),
  ['Packing a suitcase.', ...doing('lying in bed', 'packing a suitcase')],
  ['Opening the fridge.', ...doing('sitting on the sofa', 'opening the fridge')],
  ['Eating dinner at the table.', ...doing('standing at the stove', 'eating dinner at the table')],
  ['Taking a bath.', ...doing('standing at the sink', 'taking a bath')],
  ['Reading a book.', ...doing('walking to the kitchen', 'reading a book')],
  ['Lying in bed.', { ...AT_HOME, action: 'playing the piano' }, { ...AT_HOME, pose: 'lying in bed' }],
  ['Sitting on the floor, unpacking a box.', ...doing('sitting on the floor', 'unpacking a box')],
  ['Sitting on the sofa, comforting Ari.', ...doing('sitting on the sofa', 'comforting Ari')],
  ['Lying in bed, eating breakfast.', ...doing('lying in bed', 'eating breakfast')],
  ['Standing.', { pose: 'standing', action: 'Ari kissing her neck' }],
  ['Standing.', { pose: 'standing', action: 'Ari making coffee' }],
  ['Standing.', { pose: 'standing', action: 'he massages her shoulders' }],
  ['Cooking dinner.', { action: 'Isa cooking dinner' }],
  ['Drinking coffee.', { action: "I'm drinking coffee" }],
  ['Window shopping with Ari.', { action: 'Window shopping with Ari' }],
  ['Dancing with you tonight.', { action: 'dancing with you tonight' }],
  ['Discussing the trip next week.', { action: 'discussing the trip next week' }],
  [NOT_DESCRIBED.doing, { action: 'meeting Ari tonight' }],
  [NOT_DESCRIBED.doing, { location: 'at my place', pose: 'sitting on the sofa' }, { location: 'at your place' }],
]);

table('second review, place', 'location', [
  ['In the bedroom.', { location: 'in the bedroom getting dressed' }],
  ['In the living room.', { location: 'in the living room watching TV' }],
  ['At the painting class.', { location: 'at the painting class' }],
  ['At home, living room.', { location: 'at home (living room)' }],
  ['At the hospital, waiting room.', { location: 'at the hospital (waiting room)' }],
  ['On the couch.', { location: 'the couch' }],
  ['On the balcony.', { location: 'balcony' }],
  ['At home.', AT_HOME, { location: "in Ari's lap" }],
]);
table('second review, makeup', 'makeup', [
  ['No makeup.', { makeup: 'none, washed off' }],
  ['No makeup.', { makeup: 'washed off in the shower' }],
]);

test('clothes just described are dated now, beside an older necklace', async () => {
  const { seen, k } = await card([{ topwear: ['a shirt'], 'neck-accessory': ['a necklace'] }, { topwear: ['a red dress'] }]);
  assert.equal(new Date(k.clock()) - new Date(seen.outfit), 3600_000);
});

test('a night starts with adverbs at once, and with "drifting off" once it stays', async () => {
  const quietly = kindroid({}, NIGHT);
  answer(quietly, 'reading', { location: 'in bed', action: 'quietly sleeping' });
  answer(quietly, 'sleep', { sleeping: true, wake_at: '07:30' });
  await tick(quietly);
  assert.equal(count(quietly, 'sleep'), 1);
  const k = kindroid({}, NIGHT);
  answer(k, 'reading', { location: 'in bed', action: 'drifting off to sleep' });
  answer(k, 'sleep', { sleeping: true, wake_at: '07:30' });
  await tick(k);
  assert.equal(count(k, 'sleep'), 0);
  k.advance(20);
  await tick(k);
  assert.equal(count(k, 'sleep'), 1);
});

test('resting poses keep a night, upright ones and activities do not', () => {
  for (const pose of ['Wrapped in your arms.', 'On her side.', 'Under the covers.', 'Tangled in the sheets.']) assert.equal(maySleepOn(pose), true, pose);
  for (const pose of ['Seated.', 'Standing.', 'Wide awake.', 'Sitting up.', 'Hugging Ari.', 'At the window.']) assert.equal(maySleepOn(pose), false, pose);
});

for (const dream of ['I slept soundly, no dreams', "I don't think I dreamed", 'It was a dreamless night', 'I slept too deeply to dream',
  'I did not dream tonight; I slept deeply.', 'I had no dreams last night, slept like a rock.', 'No dream tonight, love', 'none that I recall']) {
  test(`"${dream}" is no dream either`, async () => assert.deepEqual(await dreamAfter(dream), { dream: null, told: 0 }));
}
for (const dream of ['I dreamed of a dreamless city', 'I had no dreams about you, I dreamed of the sea']) {
  test(`"${dream}" is still a dream`, async () => assert.deepEqual(await dreamAfter(dream), { dream, told: 1 }));
}
for (const [value, wakeAt] of [['tomorrow at 7', '07:00'], ['around 8', '08:00'], ['07:30, with the alarm', '07:30'], ['7', undefined], ['between 7:00 and 8:00', undefined]]) {
  test(`the wake-up time "${value}"`, () => assert.equal(parseSleepAnswer(JSON.stringify({ sleeping: true, wake_up_time: value })).wakeAt, wakeAt));
}
test('dream keys may be capitalized', () => {
  assert.equal(parseDreamAnswer('{"Dream":"I was flying","Remembered":"all"}').dream, 'I was flying');
});
