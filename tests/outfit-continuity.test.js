// Outfit continuity across scenes: changing, layering, undressing and dressing again. Each case starts from the same
// clothes, so one failure cannot cause the next. Known failures are marked `todo` until they are fixed.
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

test('the question tells the Kin how to report a slot it has emptied', { todo: 'it is told to leave the piece out, which reads as "not mentioned"' }, () => {
  assert.match(OUTFIT_PROMPT, /\["none"\]/);
});

for (const [slot, answer, piece] of [
  ['eyes-accessory', 'no glasses', /glasses/], ['bags', 'no backpack', /backpack/],
  ['bottomwear', 'no jeans', /jeans/], ['topwear', 'no jacket', /jacket/],
]) {
  test(`"${answer}" takes the piece off the card`, { todo: 'the denial is ignored' }, async () => {
    assert.doesNotMatch((await scenes(DRESSED, { [slot]: [answer] })).outfit, piece);
  });
}

for (const top of ['a white dress shirt', 'a grey dress coat']) {
  test(`${top} is not a dress: the jeans stay`, { todo: 'the word "dress" removes the trousers' }, async () => {
    assert.match((await scenes(DRESSED, { topwear: [top] })).outfit, /blue jeans/);
  });
}

for (const jacket of ['a leather jacket hung on a hook', 'a leather jacket draped over a chair', 'a leather jacket left by the door']) {
  test(`"${jacket}" is not worn`, { todo: 'only a few places count as put away' }, async () => {
    const { outfit, notes } = await scenes(DRESSED, { topwear: ['a white shirt', jacket] });
    assert.doesNotMatch(outfit, /jacket/);
    assert.doesNotMatch(notes, /wearing a leather jacket/);
  });
}

for (const piece of ['a black dress for tomorrow', 'about to put on a black dress', 'going to change into a black dress', 'a black dress yesterday']) {
  test(`"${piece}" is not worn now`, { todo: 'the plan or memory replaces the clothes and is told to the Kin' }, async () => {
    const { outfit, notes } = await scenes(DRESSED, { topwear: [piece] });
    assert.equal(outfit, FULL);
    assert.equal(notes, '');
  });
}

test('"still wearing the white shirt" reads as the shirt', { todo: 'the sentence repeats "wearing still wearing"' }, async () => {
  assert.doesNotMatch((await scenes(DRESSED, { topwear: ['still wearing the white shirt'] })).outfit, /still/);
});

for (const makeup of ['washed off', 'removed']) {
  test(`makeup "${makeup}" means none`, { todo: 'the word is shown as if it were the makeup' }, async () => {
    assert.equal((await scenes({ makeup: 'red lipstick' }, { makeup })).makeup, 'No makeup.');
  });
}
