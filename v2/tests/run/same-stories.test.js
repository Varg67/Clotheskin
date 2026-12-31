// What a Kin may write with `same`, in whole replies through whole starts of the app: stories 87 to 105 of
// v2/docs/guides/cenarios-roupa-lugar.md, and the replies with which an old text once came back as confirmed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkOutfit } from '../../run/check-outfit.js';
import { createKindroid } from '../helpers/fake-kindroid.js';

const at = (time) => `2026-12-22T${time}:00.000Z`;

/** The answers of 10:00 and of 10:15, and what is saved after both: { outfit, place }, each null when nothing is. */
async function afterBoth(before, answers) {
  const world = createKindroid(at('09:50'));
  world.play({ intervalMin: 15 });
  world.afterSend = checkOutfit;
  for (const [time, { place = 'Hm.', outfit = 'Hm.' }] of [['10:00', before], ['10:15', answers]]) {
    world.reply = (question) => JSON.stringify(question.includes('What are you wearing now?') ? outfit : place);
    world.jumpTo(at(time));
    await world.start();
  }
  const saved = (file, key) => JSON.parse(world.files.get(file) ?? '{}')[key]?.k1 ?? null;
  return { outfit: saved('outfit.json', 'outfits'), place: saved('place.json', 'places'), asks: world.asks };
}
const wears = ([upper, lower, shoes = 'none', accessories = 'none'], same = undefined) => ({ ...(same && { same_outfit: same }), upper, lower, shoes, accessories });
const partsOf = (outfit) => outfit && [outfit.upper, outfit.lower, outfit.shoes, outfit.accessories];
const isIn = (place, same = undefined) => ({ ...(same && { same_place: same }), place, action: 'walking', asleep: 'no' });

const DAY = ['white shirt', 'jeans', 'sneakers', 'ring, watch'];
const DRESS = ['red dress', 'one piece', 'heels', 'ring'];

/** Each: the clothes that are saved, the four parts of a reply with a no, and what is saved then ('as written': the reply). */
async function check(rows, same = 'no') {
  for (const [saved, says, then] of rows) {
    const { outfit } = await afterBoth({ outfit: wears(saved) }, { outfit: wears(says, same) });
    const right = then === 'as written' ? wears(says) : wears(then);
    assert.deepEqual([...partsOf(outfit), outfit.status, outfit.checkedAt > at('10:15')], [...partsOf(right), 'confirmed', true], says.join(' | '));
  }
}

test('same with words that add nothing is what was saved (stories 87, 88, 92, 99 and 103)', () => check([
  ...['same as before', 'still the same', 'the same as last time', 'same outfit', 'same as above', 'same one', 'same clothes', 'same top', 'same shirt'].map((upper) => (
    [DAY, [upper, 'jeans', 'none', 'none'], ['white shirt', 'jeans', 'none', 'none']])),
  [DAY, ['same shirt', 'same jeans as before', 'none', 'ring'], ['white shirt', 'jeans', 'none', 'ring']],
  [DAY, ['same outfit', 'same outfit', 'none', 'same outfit'], ['white shirt', 'jeans', 'none', 'ring, watch']],
  [['white shirt', 'jeans', 'sneakers'], ['same outfit', 'same outfit', 'none', 'same outfit'], ['white shirt', 'jeans', 'none', 'none']],
  [['white shirt', 'jeans'], ['white shirt', 'same clothes', 'boots', 'same clothes'], ['white shirt', 'jeans', 'boots', 'none']],
  [DAY, ['White shirt.', 'same outfit', 'same clothes', 'none'], ['White shirt.', 'jeans', 'sneakers', 'none']],
  [DAY, ['same shirt', 'same outfit', 'same clothes', 'none'], ['white shirt', 'jeans', 'sneakers', 'none']],
  [DAY, ['blue shirt', 'same as before', 'same ones', 'none'], ['blue shirt', 'jeans', 'sneakers', 'none']],
  [DAY, ['blue shirt', 'same bottoms', 'same shoes', 'same accessories'], ['blue shirt', 'jeans', 'sneakers', 'ring, watch']],
  [DAY, ['blue shirt', 'same bottom', 'none', 'same accessory'], ['blue shirt', 'jeans', 'none', 'ring, watch']],
  [['none', 'none'], ['same as before', 'same', 'the same', 'same none'], ['none', 'none', 'none', 'none']],
  [DAY, ['none', 'same jeans', 'none', 'none'], ['none', 'jeans', 'none', 'none']],
  [DRESS, ['same dress', 'same dress', 'none', 'none'], ['red dress', 'one piece', 'none', 'none']],
  ...['same as before', 'same outfit', 'same bottoms', 'same one piece'].map((lower) => [DRESS, ['same dress', lower, 'none', 'none'], ['red dress', 'one piece', 'none', 'none']]),
  [DRESS, ['Red dress', 'same dress', 'none', 'none'], ['Red dress', 'one piece', 'none', 'none']],
  [DRESS, ['none', 'same dress', 'none', 'none'], ['red dress', 'one piece', 'none', 'none']],
  [DRESS, ['unknown', 'same one piece', 'none', 'none'], ['red dress', 'one piece', 'none', 'none']],
  [DRESS, ['one piece', 'the same red dress', 'none', 'none'], ['red dress', 'one piece', 'none', 'none']],
  [DRESS, ['blue dress', 'same', 'none', 'none'], ['blue dress', 'one piece', 'none', 'none']],
]));

test('in doubt it is what the Kin wrote: what was taken off never comes back (stories 89 to 91, 98, 100, 102, 104 and 105)', () => check([
  [DAY, ['same blue shirt', 'jeans'], 'as written'],
  [DAY, ['same shirt, now wet', 'same as above', 'same one'], 'as written'],
  [DAY, ['blue pajamas', 'same as above'], 'as written'],
  [DAY, ['blue pajama set', 'same one'], 'as written'],
  [DAY, ['blue pajama set', 'same outfit', 'none', 'same clothes'], 'as written'],
  [DAY, ['black jumpsuit', 'same as above', 'boots', 'same as above'], 'as written'],
  [DAY, ['swimsuit', 'same as above', 'same as above'], 'as written'],
  [DAY, ['none', 'same as above', 'same as above', 'same as above'], 'as written'],
  [DAY, ['none', 'same one', 'same outfit', 'same clothes'], 'as written'],
  [DAY, ['unknown', 'same outfit', 'same clothes', 'same outfit'], [null, 'same outfit', 'same clothes', 'same outfit']],
  [DAY, ['same shirt', 'none', 'same as above', 'same as above'], ['white shirt', 'none', 'same as above', 'same as above']],
  [DAY, ['same shirt', 'pajama pants', 'same as above', 'none'], ['white shirt', 'pajama pants', 'same as above', 'none']],
  [DAY, ['white shirt', 'same as above', 'same one', 'same one'], 'as written'],
  [['none', 'jeans', 'sneakers', 'ring'], ['none', 'same as above', 'same as above', 'same as above'], 'as written'],
  [DRESS, ['none', 'same as above', 'none', 'none'], 'as written'],
  [DRESS, ['green dress', 'same as above', 'heels', 'ring'], 'as written'],
  ...['same dress', 'same as before', 'same outfit', 'the same', 'same one piece'].map((lower) => [DRESS, ['black jacket', lower, 'heels', 'ring'], 'as written']),
  [DRESS, ['blue shirt', 'same bottoms', 'heels', 'ring'], 'as written'],
  [['nightgown', 'none'], ['white shirt', 'jeans', 'same shoes', 'same accessories'], 'as written'],
  [['none', 'none'], ['same top', 'same bottoms', 'same shoes', 'none'], 'as written'],
  ...['same clothes', 'same outfit', 'same one', 'same as above'].map((upper) => [['none', 'none'], [upper, 'none'], 'as written']),
  [['white shirt', 'jeans'], ['blue shirt', 'jeans', 'same clothes', 'same outfit'], 'as written'],
  [['white shirt', 'jeans'], ['same shirt', 'jeans', 'same shoes', 'same one'], ['white shirt', 'jeans', 'same shoes', 'same one']],
  [['none', 'none'], ['same outfit', 'same clothes', 'same outfit', 'none'], 'as written'],
  [['black jacket over white shirt', 'jeans'], ['same white shirt', 'jeans'], 'as written'],
  [['cardigan atop white shirt', 'jeans'], ['same white shirt', 'jeans'], 'as written'],
  [['black jacket covering white shirt', 'jeans'], ['same white shirt', 'jeans'], 'as written'],
  [['white shirt underneath black jacket', 'jeans'], ['same black jacket', 'jeans'], 'as written'],
  [['long grey coat, scarf', 'jeans'], ['same scarf', 'jeans'], 'as written'],
  [DAY, ['none', 'jeans', 'none', 'same watch'], 'as written'],
  [DAY, ['cardigan', 'same shirt'], 'as written'],
  [DAY, ['none', 'same one piece'], 'as written'],
  [DAY, ['same as yesterday', 'same pants'], 'as written'],
]));

test('a dress that was taken off stays off when same names nothing below it (story 101)', () => check([
  ...['same', 'same as before', 'same bottoms', 'still the same'].map((lower) => [DRESS, ['none', lower, 'none', 'none'], ['none', null, 'none', 'none']]),
]));

test('beside a yes with an explanation only the plain same counts: the explanation may take it back (story 97)', async () => {
  const outfits = [
    ['yes, still', ['same shirt', 'jeans', 'sneakers', 'ring, watch'], 'unconfirmed'], ['yes, but barefoot now', ['same shirt', 'same jeans', 'same', 'same'], 'unconfirmed'],
    ['yes, but barefoot now', ['same outfit', 'same outfit', 'same outfit', 'same outfit'], 'unconfirmed'], ['yes, still', ['same', 'jeans', 'Same.', 'ring, watch'], 'confirmed'],
  ];
  for (const [same, says, status] of outfits) {
    const { outfit } = await afterBoth({ outfit: wears(DAY) }, { outfit: wears(says, same) });
    assert.deepEqual([...partsOf(outfit), outfit.status, outfit.since < at('10:15')], [...DAY, status, true], `${same}: ${says.join(' | ')}`);
  }
  for (const [says, status] of [['same place', 'unconfirmed'], ['same as before', 'unconfirmed'], ['same kitchen', 'unconfirmed'], ['same', 'confirmed']]) {
    const { place } = await afterBoth({ place: isIn('kitchen') }, { place: isIn(says, 'yes, but in the garden now') });
    assert.deepEqual([place.place, place.status], ['kitchen', status], says);
  }
  const undressed = await afterBoth({ outfit: wears(DRESS) }, { outfit: { upper: 'none', lower: 'same as above', shoes: 'none', accessories: 'none' } });
  assert.equal(undressed.outfit.upper, 'none', 'and one that leaves out same_outfit is a no');
});

test('with nothing saved, same is unknown and never saved as clothes or as a place (story 93)', async () => {
  const first = async (outfit, place) => {
    const after = await afterBoth({}, { outfit, place });
    return [partsOf(after.outfit), after.place && after.place.place];
  };
  assert.deepEqual(await first(wears(['same as before', 'same as before', 'same clothes', 'same outfit']), isIn('same as before')), [null, null]);
  assert.deepEqual(await first(wears(['same as above', 'same bottoms', 'same shoes', 'same accessories']), isIn('same one')), [null, null]);
  assert.deepEqual(await first(wears(['blue pajamas', 'same as above', 'same as before', 'same one']), isIn('same house')), [['blue pajamas', 'same as above', null, 'same one'], 'same house']);
});

test('the place: only its whole text or what names no place is the saved one (stories 94 and 95)', async () => {
  const all = [['kitchen', ['same place', 'same kitchen', 'same room as before', 'same spot', 'same location', 'same as above', 'same one']], ["Ana's house", ["same Ana's house"]], ['hotel room', ['same room']]];
  const others = [
    ["Ana's house", 'same house'], ["kitchen in Ana's house", 'same house'], ['balcony overlooking the beach', 'same beach'], ['café across the street', 'same street'], ['path along the river', 'same river'],
    ['bar opposite the hotel', 'same hotel'], ['hotel room', 'same hotel'], ['white living room', 'same living room'], ['bedroom', 'same room, one above'], ['bedroom', 'the same room above'],
    ['kitchen', 'same place, different room'], ['kitchen', 'same house, garden'],
  ];
  const kept = all.flatMap(([saved, texts]) => texts.map((text) => [saved, text, true]));
  for (const [saved, says, isKept] of [...kept, ...others]) {
    const { place } = await afterBoth({ place: isIn(saved) }, { place: isIn(says, 'no') });
    assert.deepEqual([place.place, place.status, place.since > at('10:15')], [isKept ? saved : says, 'confirmed', true], `${says}, saved: ${saved}`);
  }
});

test('an action has no same (story 96)', async () => {
  const { place } = await afterBoth({ place: isIn('kitchen') }, { place: { ...isIn('kitchen', 'yes'), action: 'same as before' } });
  assert.deepEqual([place.place, place.action], ['kitchen', 'same as before']);
});
