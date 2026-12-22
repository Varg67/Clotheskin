// Outfit continuity across scenes: changing, layering, undressing and dressing again. Each case starts from the same
// clothes, so one failure cannot cause the next.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../run/program.js';
import { OUTFIT_PROMPT } from '../src/core/prompt.js';
import { fakeKindroid } from './support/fake-kindroid.js';

const DRESSED = {
  topwear: ['a white shirt', 'a leather jacket'], bottomwear: ['blue jeans'], footwear: ['white sneakers'],
  'eyes-accessory': ['round glasses'], bags: ['a brown backpack'],
};
const FULL = 'Wearing a leather jacket, a white shirt, blue jeans and white sneakers, with round glasses and a brown backpack.';

/** Reads each answer in turn, half an hour apart. Returns the last reading and the notes told after the first one. */
async function scenes(...answers) {
  const k = fakeKindroid({ settings: { kinId: 'k1', tellLook: true } });
  let before = 0;
  for (const [i, answer] of answers.entries()) {
    k.answers.reading = [JSON.stringify(answer)];
    const result = await runProgram({ event: { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'read' } }, kin: k.kin, clock: k.clock, retryAfterMs: 0 });
    assert.ok(result.ok, result.message);
    if (i === 0) before = k.tells().length;
    k.advance(30);
  }
  return { ...k.entry().reading, notes: k.tells().slice(before).map(([, fact]) => fact).join('\n') };
}

test('a layer comes off and goes back on', async () => {
  const shirt = { ...DRESSED, topwear: ['a white shirt'] };
  assert.equal((await scenes(DRESSED)).outfit, FULL);
  assert.doesNotMatch((await scenes(DRESSED, shirt)).outfit, /jacket/);
  assert.equal((await scenes(DRESSED, shirt, DRESSED)).outfit, FULL);
});

test('bath, towel, pyjamas and silence: each change replaces the clothes', async () => {
  const bath = [DRESSED, { clothing: ['naked'] }];
  assert.match((await scenes(...bath)).outfit, /^Not wearing anything/);
  const towel = [...bath, { topwear: ['a white towel'] }];
  assert.match((await scenes(...towel)).outfit, /^Wearing a white towel, with/);
  const pyjamas = [...towel, { topwear: ['a pyjama top'], bottomwear: ['pyjama trousers'], footwear: ['barefoot'] }, {}];
  const { outfit } = await scenes(...pyjamas);
  assert.match(outfit, /^Wearing a pyjama top and pyjama trousers.*barefoot\.$/);
  assert.doesNotMatch(outfit, /towel|jeans|sneakers/);
});

test('a dress replaces shirt and trousers, and a skirt afterwards replaces the dress', async () => {
  const dress = await scenes(DRESSED, { topwear: ['a red dress'] });
  assert.match(dress.outfit, /red dress/);
  assert.doesNotMatch(dress.outfit, /jeans|shirt/);
  const skirt = await scenes(DRESSED, { topwear: ['a red dress'] }, { topwear: ['a white shirt'], bottomwear: ['a black skirt'] });
  assert.match(skirt.outfit, /^Wearing a white shirt, a black skirt and white sneakers/);
});

test('silence, "same clothes" and a plan told as a plan leave the outfit alone', async () => {
  for (const answer of [{}, { clothing: 'same clothes as before' }, { topwear: ['planning to wear a black dress'] }]) {
    const { outfit, notes } = await scenes(DRESSED, answer);
    assert.equal(outfit, FULL);
    assert.equal(notes, '');
  }
});

test('an emptied slot reported as "none" is taken off the card', async () => {
  const { outfit } = await scenes(DRESSED, { ...DRESSED, bags: ['none'], 'eyes-accessory': 'none' });
  assert.equal(outfit, 'Wearing a leather jacket, a white shirt, blue jeans and white sneakers.');
});

test('the question tells the Kin how to report a slot it has emptied', () => {
  assert.match(OUTFIT_PROMPT, /\["none"\]/);
});

for (const [slot, answer, piece] of [
  ['eyes-accessory', 'no glasses', /glasses/], ['bags', 'no backpack', /backpack/],
  ['bottomwear', 'no jeans', /jeans/], ['topwear', 'no jacket', /jacket/],
]) {
  test(`"${answer}" takes the piece off the card`, async () => {
    assert.doesNotMatch((await scenes(DRESSED, { [slot]: [answer] })).outfit, piece);
  });
}

for (const top of ['a white dress shirt', 'a grey dress coat']) {
  test(`${top} is not a dress: the jeans stay`, async () => {
    assert.match((await scenes(DRESSED, { topwear: [top] })).outfit, /blue jeans/);
  });
}

for (const jacket of ['a leather jacket hung on a hook', 'a leather jacket draped over a chair', 'a leather jacket left by the door']) {
  test(`"${jacket}" is not worn`, async () => {
    const { outfit, notes } = await scenes(DRESSED, { topwear: ['a white shirt', jacket] });
    assert.doesNotMatch(outfit, /jacket/);
    assert.doesNotMatch(notes, /wearing a leather jacket/);
  });
}

for (const piece of ['a black dress for tomorrow', 'about to put on a black dress', 'going to change into a black dress', 'a black dress yesterday']) {
  test(`"${piece}" is not worn now`, async () => {
    const { outfit, notes } = await scenes(DRESSED, { topwear: [piece] });
    assert.equal(outfit, FULL);
    assert.equal(notes, '');
  });
}

test('"still wearing the white shirt" reads as the shirt', async () => {
  assert.doesNotMatch((await scenes(DRESSED, { topwear: ['still wearing the white shirt'] })).outfit, /still/);
});

for (const makeup of ['washed off', 'removed']) {
  test(`makeup "${makeup}" means none`, async () => {
    assert.equal((await scenes({ makeup: 'red lipstick' }, { makeup })).makeup, 'No makeup.');
  });
}

test('taking off only the shoes or the top never reads as naked', async () => {
  for (const slot of ['footwear', 'topwear']) {
    const { outfit } = await scenes({ [slot]: ['none'] });
    assert.doesNotMatch(outfit, /Not wearing anything/);
  }
  assert.match((await scenes({ topwear: ['none'], bottomwear: ['none'] })).outfit, /^Not wearing anything/);
});

test('denying a piece the Kin was never seen wearing adds nothing', async () => {
  const { outfit, notes } = await scenes(DRESSED, { topwear: ['no coat'], bags: ['no suitcase'] });
  assert.equal(outfit, FULL);
  assert.equal(notes, '');
  assert.equal((await scenes({ topwear: ['no coat'] })).outfit, 'No outfit described in the recent chat.');
});

test('a denied piece leaves the others of its slot or loose group', async () => {
  assert.match((await scenes(DRESSED, { topwear: ['no jacket'] })).outfit, /^Wearing a white shirt, blue jeans/);
  assert.equal((await scenes({ clothing: ['a white shirt', 'blue jeans'] }, { bottomwear: ['no jeans'] })).outfit, 'Wearing a white shirt.');
});

test('real clothes that resemble a plan, a place or a removal are still worn', async () => {
  for (const piece of ['a sweater draped over her shoulders', 'a camisole with one strap hanging', 'the shirt from yesterday', 'a later-era coat',
    'an off-the-shoulder top', 'a shirt left open', 'a no-iron shirt', 'a shirt with a door on the front', 'the same blouse as last night', 'a going-out top']) {
    assert.ok((await scenes({ topwear: [piece] })).outfit.includes(piece), piece);
  }
  for (const dress of ['a red dress', 'a shirt dress', 'a dress']) {
    assert.doesNotMatch((await scenes(DRESSED, { topwear: [dress] })).outfit, /jeans/, dress);
  }
});

test('makeup that is only partly gone keeps its words', async () => {
  for (const makeup of ['lipstick wiped off', 'half washed off']) {
    assert.notEqual((await scenes({ makeup: 'red lipstick' }, { makeup })).makeup, 'No makeup.', makeup);
  }
});
