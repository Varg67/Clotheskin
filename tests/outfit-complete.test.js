// The reading's optional key "outfit_complete": the Kin says itself that its list is everything it has on, so what it
// leaves out is gone. Without the key everything is carried, and only the Kin's own bath, swim, sleep or nudity puts
// things down. Beside each rule are the look-alikes and the careless answers that must not take anything away.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../run/program.js';
import { ACTION } from '../src/core/state.js';
import { parseReading } from '../src/core/outfit.js';
import { OUTFIT_PROMPT } from '../src/core/prompt.js';
import { fakeKindroid } from './support/fake-kindroid.js';

const DRESSED = {
  location: 'at home', topwear: ['a white shirt'], bottomwear: ['blue jeans'], footwear: ['boots'], footunderwear: ['wool socks'], headwear: ['a straw hat'],
  'neck-accessory': ['a silver necklace', 'a red scarf'], 'waist-accessory': ['a leather belt'], 'eyes-accessory': ['glasses'], bags: ['a tote'],
};
const ALL = 'Wearing a straw hat, a white shirt, blue jeans, boots and wool socks, with glasses, a red scarf, a silver necklace, a leather belt and a tote.';
const BOTH = { topwear: ['a white shirt'], bottomwear: ['blue jeans'] };
const all = (answer) => ({ ...answer, outfit_complete: true });

async function story(answers, settings = {}) {
  const k = fakeKindroid({ now: '2026-11-20T10:00:00-03:00', settings: { autoState: 'running', kinId: 'k1', intervalS: 900, ...settings } });
  k.answers.sleep = ['{"sleeping":false}'];
  const seen = [];
  for (const one of answers) {
    k.answers.reading = [JSON.stringify(one)];
    await runProgram({ event: { trigger: 'action', action: ACTION, input: { kin: 'k1', op: 'read' } }, kin: k.kin, clock: k.clock, retryAfterMs: 0 });
    seen.push(k.entry().reading.seen.outfit);
    k.advance(60);
  }
  return { k, seen, outfit: k.entry().reading.outfit };
}

const outfits = (title, rows) => {
  for (const [expected, ...answers] of rows)
    test(`${title}: ${JSON.stringify(answers.at(-1))}`, async () => assert.equal((await story([DRESSED, ...answers])).outfit, expected));
};

// ---- with the key
outfits('a complete list takes away what it leaves out', [
  ['Wearing a white shirt and blue jeans.', all(BOTH)],
  ['Wearing a white shirt and blue jeans, with glasses.', all({ ...BOTH, 'eyes-accessory': ['glasses'] })],
  ['Wearing a red dress.', all({ topwear: ['a red dress'] })],
  ['Wearing a red dress.', all({ clothing: ['a red dress'] })],
  ['Wearing a grey hoodie and black leggings.', all({ clothing: ['a grey hoodie', 'black leggings'] })],
  ['Wearing a grey hoodie and black leggings.', { outfit: all({ topwear: ['a grey hoodie'], bottomwear: ['black leggings'] }) }],
  ['Not wearing anything.', all({ clothing: ['naked'] })],
  ['Not wearing anything, with a silver necklace.', all({ clothing: ['naked'], 'neck-accessory': ['a silver necklace'] })],
  ['Wearing a black bra and black panties.', all({ topunderwear: ['a black bra'], bottomunderwear: ['black panties'] })],
  ['Wearing blue jeans, shirtless.', all({ topwear: ['shirtless'], bottomwear: ['blue jeans'] })],
  ['Wearing a white shirt, blue jeans, boots and wool socks.', all({ clothing: ['a white shirt, blue jeans, boots and wool socks'] })],
  ['Wearing a white shirt and blue jeans, with glasses.', all({ clothing: ['a white shirt', 'blue jeans', 'glasses'] })],
  ['Wearing a white shirt and blue jeans, with a red scarf.', all({ topwear: ['a white shirt', 'a red scarf'], bottomwear: ['blue jeans'] })],
  ['Wearing a white shirt and blue jeans.', { ...BOTH, 'Outfit Complete': 'yes' }],
]);

outfits('a careless "true" takes nothing away', [
  [ALL.replace('a white shirt', 'a green shirt'), all({ topwear: ['a green shirt'] })],
  [ALL.replace('a white shirt', 'a wool coat'), all({ topwear: ['a wool coat'] })],
  [ALL.replace('glasses', 'sunglasses'), all({ 'eyes-accessory': ['sunglasses'] })],
  [ALL, all({ pose: 'sitting' })],
  [ALL, all({})],
  [ALL, all({ bottomunderwear: ['black panties'] })],
  [ALL, all({ topwear: 'same as before', bottomwear: 'unchanged', footwear: 'same', footunderwear: 'same', headwear: 'same', accessories: 'same as before' })],
  [ALL, all({ clothing: 'same as before', accessories: 'unchanged' })],
  [ALL, all({ location: 'none', pose: 'none', action: 'none', topwear: ['none'], bottomwear: ['none'] })],
]);

for (const value of [false, 'false', 'no', null, 'maybe', 1, ['a red scarf'], { topwear: true }])
  outfits('only true counts', [[ALL, { ...BOTH, outfit_complete: value }]]);

test('without the key the same answer carries everything', async () => {
  assert.equal((await story([DRESSED, BOTH])).outfit, ALL);
});

test('the key is no slot: no warning, and nothing stored', async () => {
  const parsed = /** @type {any} */ (parseReading(JSON.stringify(all(BOTH))));
  assert.deepEqual(parsed.warnings, []);
  const { k } = await story([DRESSED, all(BOTH)]);
  assert.deepEqual(Object.keys(k.entry().reading.wardrobe).sort(), ['bottomwear', 'topwear']);
});

test('a complete list is confirmed now; a careless one keeps the older time', async () => {
  const whole = await story([DRESSED, all(BOTH)]);
  assert.equal(new Date(whole.seen[1]) - new Date(whole.seen[0]), 3600_000);
  const careless = await story([DRESSED, all({ topwear: ['a white shirt'] })]);
  assert.equal(careless.seen[1], careless.seen[0]);
});

test('the look note names what is left, not what was dropped', async () => {
  const { k } = await story([DRESSED, all(BOTH)], { tellLook: true });
  const note = k.tells().map(([, fact]) => fact).filter((fact) => /outfit/.test(fact)).at(-1);
  assert.match(note, /white shirt and blue jeans\.$/);
});

test('the question offers the key', () => {
  assert.match(OUTFIT_PROMPT, /"outfit_complete": true only if these slots are all you wear and carry\./);
});

// ---- without the key: things put down
const PACKED = { location: 'at home', ...BOTH, bags: ['a tote'], 'ears-accessory': ['headphones'], 'eyes-accessory': ['glasses'] };
const KEPT = 'Wearing a white shirt and blue jeans, with headphones, glasses and a tote.';
const DOWN = 'Wearing a white shirt and blue jeans, with glasses.';
const scenes = (expected, rows) => {
  for (const scene of rows)
    test(`${expected === KEPT ? 'keeps' : 'puts down'} the bag: ${JSON.stringify(scene)}`, async () => assert.equal((await story([PACKED, scene])).outfit, expected));
};
scenes(KEPT, [
  { location: 'in bed', pose: 'lying in bed', action: 'listening to music' }, { location: 'in bed' }, { pose: 'curled up in bed', action: 'texting on her phone' },
  { location: 'at the beach', action: 'watching the kids in the water' }, { action: 'watching Ari in the shower' }, { action: 'bathing the dog' }, { action: 'bathing her niece' },
  { action: 'looking at shower curtains' }, { action: 'waiting out a rain shower' }, { action: 'cleaning the shower' }, { action: 'showering Ari with kisses' },
  { action: 'bathing in the moonlight' }, { action: 'getting ready for a shower' }, { location: 'on a boat in the sea' }, { location: 'at the pool' }, { location: 'by the pool' },
  { location: 'in the pool house' }, { location: 'in the lake house' }, { location: 'at a baby shower' }, { pose: 'sitting on the edge of the pool' }, { action: 'swimming lessons' },
]);
scenes(DOWN, [
  { location: 'in the shower' }, { location: 'in the bathtub' }, { location: 'in the pool with Ari' }, { pose: 'standing under the hot shower' }, { pose: 'leaning back in the bathtub' },
  { action: 'showering' }, { action: 'taking a quick shower' }, { action: 'having a bath' }, { action: 'swimming laps' }, { action: 'swimming in the sea' }, { action: 'bathing with Ari' },
  { action: 'soaking in the tub' }, { location: 'in bed', pose: 'asleep' }, { location: 'in bed', action: 'sleeping' },
]);

test('headphones named in the same answer stay, in the shower too', async () => {
  assert.equal((await story([PACKED, { location: 'in the shower', 'ears-accessory': ['headphones'] }])).outfit, 'Wearing a white shirt and blue jeans, with headphones and glasses.');
});

outfits('naked: no scarf, belt or hat either, and the jewellery and glasses stay', [
  ['Not wearing anything, with glasses and a silver necklace.', { location: 'in the shower', clothing: ['naked'] }],
  ['Not wearing anything, with glasses and a red scarf.', { clothing: ['naked'], 'neck-accessory': ['a red scarf'] }],
]);

test('naked: a hair tie stays', async () => {
  const { outfit } = await story([{ ...BOTH, 'head-accessory': ['a black hair tie'], 'neck-accessory': ['a silk tie'] }, { clothing: ['naked'] }]);
  assert.equal(outfit, 'Not wearing anything, with a black hair tie.');
});
