// Rules that 0.6.6 made too wide: they erased what the Kin said. Each group has phrases the rule must catch beside
// look-alikes it must leave alone. The first rows of a group are the reported ones, the others were made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../run/program.js';
import { ACTION } from '../src/core/state.js';
import { fakeKindroid } from './support/fake-kindroid.js';

/** The card after a series of answers, one hour apart. */
async function card(answers) {
  const k = fakeKindroid({ settings: { autoState: 'running', kinId: 'k1', intervalS: 900 }, now: '2026-11-20T10:00:00-03:00', kins: [{ id: 'k1', name: 'Isa' }] });
  k.answers.sleep.splice(0, Infinity, '{"sleeping":false}');
  for (const one of answers) {
    k.answers.reading.splice(0, Infinity, JSON.stringify(one));
    await runProgram({ event: { trigger: 'action', action: ACTION, input: { kin: 'k1', op: 'read' } }, kin: k.kin, clock: k.clock, retryAfterMs: 0 });
    k.advance(60);
  }
  return k.entry().reading;
}

/** Each row: the sentence expected on the card, then the answers. */
function table(title, field, rows) {
  for (const [expected, ...answers] of rows) {
    test(`${title}: ${JSON.stringify(answers)}`, async () => assert.equal((await card(answers))[field], expected));
  }
}

const DRESSED = { topwear: ['a white shirt'], bottomwear: ['blue jeans'], footwear: ['boots'] };
const top = (piece) => ({ topwear: [piece] });
const bottom = (piece) => ({ bottomwear: [piece] });

table('a top that leaves room for trousers', 'outfit', [
  ['Wearing a bodysuit, blue jeans and boots.', DRESSED, top('a bodysuit')],
  ['Wearing a costume shirt, blue jeans and boots.', DRESSED, top('a costume shirt')],
  ['Wearing a body suit, blue jeans and boots.', DRESSED, top('a body suit')],
  ['Wearing a long-sleeved black bodysuit, blue jeans and boots.', DRESSED, top('a long-sleeved black bodysuit')],
  ['Wearing a suit coat, blue jeans and boots.', DRESSED, top('a suit coat')],
  ['Wearing a babydoll tee, blue jeans and boots.', DRESSED, top('a babydoll tee')],
  ['Wearing a tracksuit hoodie, blue jeans and boots.', DRESSED, top('a tracksuit hoodie')],
  ['Wearing a kimono cardigan, blue jeans and boots.', DRESSED, top('a kimono cardigan')],
  ['Wearing a pajama sweater, blue jeans and boots.', DRESSED, top('a pajama sweater')],
  ['Wearing a leotard, blue jeans and boots.', DRESSED, top('a leotard')],
]);
table('a whole outfit replaces the trousers', 'outfit', [
  ...['a wetsuit', 'a costume', 'a matching set', 'a navy suit', 'a jumpsuit', 'a catsuit', 'a witch costume with a cape', 'a dress and a jacket',
    'a swimsuit under an open shirt', 'a bathing suit', 'a robe over her pajamas']
    .map((piece) => [`Wearing ${piece} and boots.`, DRESSED, top(piece)]),
]);
table('trousers beside the top', 'outfit', [
  ['Wearing a black bodysuit and jeans.', { ...top('a black bodysuit'), ...bottom('jeans') }, bottom('jeans')],
  ['Wearing a black bodysuit and jeans.', top('a black bodysuit'), bottom('jeans')],
  ['Wearing a navy suit and navy trousers.', top('a navy suit'), bottom('navy trousers')],
  ['Wearing a matching set and a skirt.', top('a matching set'), bottom('a skirt')],
  ['Wearing a tracksuit and tracksuit pants.', { ...top('a tracksuit'), ...bottom('tracksuit pants') }, bottom('tracksuit pants')],
  ['Wearing a pirate costume and striped trousers.', top('a pirate costume'), bottom('striped trousers')],
  ['Wearing a charcoal pantsuit and wide-leg pants.', top('a charcoal pantsuit'), bottom('wide-leg pants')],
  ['Wearing a pajama set and pajama shorts.', top('a pajama set'), bottom('pajama shorts')],
  ['Wearing a leather skirt and a lace bodysuit.', { clothing: ['a lace bodysuit', 'jeans'] }, bottom('a leather skirt')],
  ['Wearing grey slacks and a grey suit.', { clothing: ['a grey suit'] }, bottom('grey slacks')],
  ['Wearing a swimsuit and jeans.', { ...top('a swimsuit'), ...bottom('blue jeans') }, bottom('jeans')],
  ['Wearing a swimsuit and denim shorts.', { ...top('a swimsuit'), ...bottom('denim shorts') }, top('a swimsuit')],
  ['Wearing jeans and a red dress.', { clothing: ['a red dress', 'jeans'] }, bottom('jeans')],
]);
table('trousers instead of the top', 'outfit', [
  ['Wearing jeans.', top('a navy suit'), bottom('jeans')],
  ['Wearing pajama pants.', top('a black suit'), bottom('pajama pants')],
  ['Wearing trousers.', top('a jumpsuit'), bottom('trousers')],
  ['Wearing sweatpants.', top('a wet suit'), bottom('sweatpants')],
  ['Wearing linen pants.', top('a swimming costume'), bottom('linen pants')],
  ['Wearing cargo pants.', top('a bathing suit'), bottom('cargo pants')],
  ['Wearing black jeans.', { ...top('a dress'), ...bottom('leggings') }, bottom('black jeans')],
]);

const PARK = { pose: 'standing' };
const own = (action) => [`${action}.`, { action }];
table('an activity with a capital is the Kin\'s own', 'doing', ['Christmas shopping with Ari', 'Online shopping for shoes', 'Upstairs getting ready',
  'Outside smoking a cigarette', 'Alone reading a book', 'Barefoot dancing in the kitchen', 'Cookie baking with Ari', 'Gift wrapping for Christmas',
  'Marathon watching a series', 'Tea drinking with Ari', 'Dress shopping with Ari', 'Pancakes cooking slowly',
  // made up
  'After taking a shower', 'While making coffee', 'Tonight cooking dinner', 'Sunday baking a cake', 'Poolside sipping a cocktail', 'Naked reading a book',
  'Karaoke singing together', 'Salsa dancing at the club', 'House sitting for Ari', 'Spoon feeding the baby', 'Spring cleaning the kitchen',
  'Wine tasting tour with friends', 'Candle making class', 'Ice skating lessons', 'Vacuum cleaning the rug', 'Balcony smoking a cigarette', 'Midnight cooking pasta', 'Exhausted lying in bed', 'Video calling Ari', 'Home watching a movie', 'Hand washing her dress',
  'Pottery painting', 'Meteor watching tonight', 'Downstairs waiting for Ari', 'Halfway reading her novel', 'Bubble bathing', 'Without making a sound'].map(own));
table('an activity of somebody named', 'doing', ['Ari making coffee', 'Bia cooking dinner', 'Ari reading to me',
  // made up
  'Marina washing the dishes', 'João making breakfast', 'Ari kissing her neck', 'Someone knocking at the door', 'Bia sitting next to her', 'Baby crying next to me',
  'Ari sleeping beside her', 'Marcus playing guitar', 'Lena waiting at the door', 'Mom calling from the kitchen', 'Ari watching TV', 'Ari hugging me', 'Theo telling a joke']
  .map((action) => ['Standing.', { ...PARK, action }]));
table('a part of the body is nobody', 'doing', ['Head lying on his lap', 'Arms holding a pillow', 'Legs dangling over the edge'].map((pose) => [`${pose}.`, { pose }]));
table('the Kin\'s own name in front', 'doing', [['Reading a book.', { action: 'Isa reading a book' }], ['Shopping with Ari.', { action: 'Isa shopping with Ari' }]]);

// A capital means a name only when the Kin begins its other fields without one.
const LOWER = { location: 'in the bedroom', pose: 'standing' };
const UPPER = { location: 'In the bedroom', pose: 'Standing' };
table('a capital beside lower-case fields', 'doing', [
  ...['Sofia drinking wine', 'Marco fixing the lamp', 'Ari massaging her feet', 'Yuki leaning on her', 'Ari carrying me to bed', 'Somebody calling her name']
    .map((action) => ['Standing.', { ...LOWER, action }]),
  ...['Easter shopping with Ari', 'Clothes folding with Ari', 'Outside feeding the cat', 'Blow drying her hair', 'Double checking her bag', 'Baby sitting her nephew',
    'Test driving a car', 'Karaoke singing with friends', 'Lips brushing his cheek'].map((action) => [`Standing, ${action}.`, { ...LOWER, action }]),
]);
table('a capital beside capitals, mixed fields or nothing', 'doing', [
  ...['Blow drying her hair', 'Pan frying dumplings', 'Breakfast making pancakes', 'Attic sorting the boxes', 'Whiteboard drawing a plan', 'Lunchtime eating a salad']
    .flatMap((action) => [[`Standing, ${action}.`, { ...UPPER, action }], [`Standing, ${action}.`, { ...UPPER, location: 'in the bedroom', action }], [`${action}.`, { action }]]),
  ...['Ari making coffee', 'Bia cooking dinner', 'Ari reading to me', 'Marina washing the dishes', 'João making breakfast', 'Ari kissing her neck', 'Bia sitting next to her',
    'Baby crying next to me', 'Ari sleeping beside her', 'Marcus playing guitar', 'Lena waiting at the door', 'Ari watching TV', 'Ari hugging me', 'Theo telling a joke']
    .flatMap((action) => [[`${action}.`, { action }], [`Standing, ${action}.`, { ...UPPER, action }]]),
  ['Comfortable sitting in the armchair.', { pose: 'Comfortable sitting in the armchair' }],
  ['Forehead touching his.', { pose: 'Forehead touching his' }],
]);

const TOWEL = 'Wearing a towel.';
table('naked with something on', 'outfit', [
  [TOWEL, DRESSED, { clothing: ['naked, wrapped in a towel'] }],
  [TOWEL, DRESSED, { clothing: ['naked in a towel'] }],
  ['Wearing a robe.', DRESSED, { clothing: ['naked and wearing a robe'] }],
  ['Wearing a robe.', DRESSED, { clothing: ['naked, only a robe on'] }],
  ['Wearing his shirt.', DRESSED, { clothing: ['naked in his shirt'] }],
  ['Wearing a sheet around her.', DRESSED, { clothing: ['naked, with just a sheet around her'] }],
  ['Wearing heels.', DRESSED, { clothing: ['naked in heels'] }],
  // made up
  [TOWEL, DRESSED, top('naked, wrapped in a towel')],
  ['Wearing only an apron.', DRESSED, { clothing: ['only an apron'] }],
  ['Wearing an apron.', DRESSED, { clothing: ['naked, wearing only an apron'] }],
  ['Wearing a blanket.', DRESSED, { clothing: ['nude, wrapped up in a blanket'] }],
  ['Wearing her silk robe.', DRESSED, { clothing: ['completely naked but wearing her silk robe'] }],
  ['Wearing a fluffy towel.', DRESSED, { clothing: ['naked, wrapped in a fluffy towel, drying her hair'] }],
  ['Wearing socks and a hat.', DRESSED, { clothing: ['naked, wearing only socks and a hat'] }],
  ['Wearing the robe he gave her.', DRESSED, { clothing: ['naked in the robe he gave her'] }],
  ["Wearing Ari's hoodie.", DRESSED, { clothing: ["naked in Ari's hoodie"] }],
  [TOWEL, DRESSED, { clothing: ['undressed, in a towel'] }],
  ['Wearing black socks.', DRESSED, { clothing: ['naked, except for black socks'] }],
  ['Wearing his t-shirt.', DRESSED, top('naked under his t-shirt')],
  ['Wearing heels.', DRESSED, { clothing: ['naked in heels on the bed'] }],
  ['Wearing his shirt.', DRESSED, { clothing: ['naked in bed in his shirt'] }],
  ['Wearing a thong.', DRESSED, { clothing: ['naked save for a thong'] }],
  ['Wearing blue jeans and boots, topless.', DRESSED, top('naked on top')],
  // each clause on its own
  ['Wearing an apron.', DRESSED, { clothing: ['naked in the kitchen, just an apron on'] }],
  ['Wearing his shirt.', DRESSED, { clothing: ['naked in his lap, wearing his shirt'] }],
  ['Wearing a robe.', DRESSED, { clothing: ['naked, her hair up, in a robe'] }],
  [TOWEL, DRESSED, top('naked in the hallway, wrapped in a towel, dripping wet')],
  ['Wearing a towel around her waist.', DRESSED, { clothing: ['naked in the bathroom, a towel around her waist'] }],
  ['Wearing fuzzy socks.', DRESSED, { clothing: ['naked on the couch, with only fuzzy socks on, reading'] }],
  ['Wearing her nurse uniform.', DRESSED, { clothing: ['naked under her nurse uniform'] }],
]);
table('naked, and the thing named is not worn', 'outfit', ['naked on the bed', 'naked, her dress on the floor', 'naked with her hair wet', 'naked in his arms',
  'naked, with a towel in her hand', 'naked on a towel at the beach', 'naked, looking for her shirt', 'naked, no longer wearing a robe', 'naked in the coat closet',
  'naked, wrapped in his arms', 'naked, only her face visible', 'naked and about to put on a dress', 'naked, tangled in the sheets', 'naked in the dressing room',
  'naked, with her robe on the chair', 'naked, without a towel', 'naked and wet', 'naked under the blanket', 'naked, under a thin sheet', 'naked, wearing nothing at all',
  'naked in the shower, her robe on the hook', 'naked in the bath, a towel nearby', 'naked in the tub, a towel within reach', 'naked in bed, his shirt on the floor',
  'naked in his arms, a blanket over them', 'naked, wearing off the wine', 'naked in the pool, her bikini on the deck', 'naked in the sauna, jeans in the locker',
  'naked under the shower', 'naked in the lake, holding her dress', 'naked, with her bra off', 'naked on the rug, his jacket beside her']
  .map((piece) => ['Not wearing anything.', DRESSED, { clothing: [piece] }]));

table('an event is the place', 'location', ['at a poetry reading', 'at a book reading', 'at a gallery opening',
  // made up
  'at the poetry reading', 'at a store opening', 'at the restaurant opening', "at Ari's gallery opening", 'at a tarot reading', 'at a script reading', 'at the exhibition opening']
  .map((location) => [`A${location.slice(1)}.`, { location }]));
table('an activity after the place goes', 'location', [
  ['In the living room.', { location: 'in the living room reading' }],
  ['At the bus stop.', { location: 'at the bus stop waiting for the bus' }],
  ['In the library.', { location: 'in the library reading' }],
  ['At the café.', { location: 'at the café reading' }],
  ['At the kitchen table.', { location: 'at the kitchen table reading' }],
  ['At the door.', { location: 'at the door opening a package' }],
  ['On the porch.', { location: 'on the porch reading a book' }],
  ['At home.', { location: 'at home reading' }],
  ['At the park.', { location: 'at the park reading with a coffee' }],
  ['At the gallery.', { location: 'at the gallery opening the boxes' }],
]);
