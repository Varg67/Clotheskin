// Places and movement across readings: journeys, arrivals, the same place under another name, and a new posture or
// action after an old one. Each case starts from its own scene.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../run/program.js';
import { fakeKindroid } from './support/fake-kindroid.js';

const SOFA = { pose: 'sitting on the sofa', action: 'reading a book' };
const DOING = 'Sitting on the sofa, reading a book.';
const NO_DOING = 'No pose or action described in the recent chat.';

/** Reads each answer in turn, a quarter of an hour apart, and returns every card. */
async function cards(...answers) {
  const k = fakeKindroid({ settings: { kinId: 'k1' } });
  const seen = [];
  for (const answer of answers) {
    k.answers.reading = [JSON.stringify(answer)];
    const result = await runProgram({ event: { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'read' } }, kin: k.kin, clock: k.clock, retryAfterMs: 0 });
    assert.ok(result.ok, result.message);
    const { location, doing } = k.entry().reading;
    seen.push([location, doing]);
    k.advance(15);
  }
  return seen;
}
const last = async (...answers) => (await cards(...answers)).at(-1);

test('a commute: leaving, travelling, arriving and coming back', async () => {
  assert.deepEqual(await cards(
    { location: 'at home', pose: 'standing', action: 'putting on a jacket' },
    { location: 'on the way to the hospital', action: 'driving' },
    { location: 'on the way to the hospital' },
    { location: 'at the hospital' },
    { location: 'on the way home', action: 'walking home' },
    { location: 'at home', pose: 'lying on the sofa' },
  ), [
    ['At home.', 'Standing, putting on a jacket.'],
    ['On the way to the hospital.', 'Driving.'],
    ['On the way to the hospital.', 'Driving.'],
    ['At the hospital.', NO_DOING],
    ['On the way home.', 'Walking home.'],
    ['At home.', 'Lying on the sofa.'],
  ]);
});

test('walking somewhere drops the seat, and the place waits for the arrival', async () => {
  assert.deepEqual(await cards({ location: 'in the living room', ...SOFA }, { action: 'walking to the bedroom' }, { location: 'in the bedroom', pose: 'sitting on the bed' }), [
    ['In the living room.', DOING], ['In the living room.', 'Walking to the bedroom.'], ['In the bedroom.', 'Sitting on the bed.'],
  ]);
});

test('really different places drop the old posture and action', async () => {
  for (const [from, to] of [['in the kitchen', 'in the bedroom'], ['at home', 'at the market'], ['on the bus', 'at the bus stop'],
    ['at Ari\'s apartment', 'in Bia\'s apartment'], ['in the hospital', 'outside the hospital']]) {
    assert.equal((await last({ location: from, ...SOFA }, { location: to }))[1], NO_DOING, `${from} -> ${to}`);
  }
});

test('a compatible new action keeps the seat', async () => {
  for (const action of ['drinking coffee', 'talking on the phone', 'stretching']) {
    assert.match((await last({ location: 'at home', ...SOFA }, { action }))[1], /^Sitting on the sofa, /, action);
  }
});

for (const [from, to] of [
  ['at the office', 'in the office'], ['at the hospital', 'inside the hospital'], ['in the living room', 'in her living room'],
  ['at a café', 'at the cafe'], ['in the living room', 'in the living room at home'], ['at Ari\'s apartment', 'in Ari\'s apartment'],
]) {
  test(`"${from}" and "${to}" are the same place: posture and action stay`, async () => {
    assert.equal((await last({ location: from, ...SOFA }, { location: to }))[1], DOING);
  });
}

for (const action of ['getting up from the sofa', 'standing up', 'dancing', 'climbing the stairs', 'swimming', 'riding a bike']) {
  test(`"${action}" ends sitting on the sofa`, async () => {
    assert.doesNotMatch((await last({ location: 'at home', ...SOFA }, { action }))[1], /Sitting on the sofa/);
  });
}

for (const action of ['swimming', 'dancing', 'riding a bike']) {
  test(`lying in bed ends "${action}"`, async () => {
    assert.equal((await last({ location: 'at home', action }, { pose: 'lying in bed' }))[1], 'Lying in bed.');
  });
}

for (const action of ['driving home', 'leaving the office']) {
  test(`"${action}" gets the Kin up from the desk`, async () => {
    assert.doesNotMatch((await last({ location: 'at the office', pose: 'sitting at a desk', action: 'typing' }, { action }))[1], /desk/);
  });
}

for (const location of ['at the gym later', 'about to leave for the gym', 'at the beach (planned)', 'in her dream, on a beach']) {
  test(`"${location}" is not where the Kin is`, async () => {
    assert.deepEqual(await last({ location: 'at home', ...SOFA }, { location }), ['At home.', DOING]);
  });
}

for (const [location, sentence] of [['just arrived at the airport', 'At the airport.'], ['moved to the balcony', 'On the balcony.']]) {
  test(`"${location}" reads as the place itself`, async () => {
    assert.equal((await last({ location }))[0], sentence);
  });
}

test('"no longer sitting" ends the posture', async () => {
  assert.equal((await last({ location: 'at home', ...SOFA }, { pose: 'no longer sitting' }))[1], 'Reading a book.');
});

test('places that only sound alike are still different', async () => {
  for (const [from, to] of [['in her room', 'in his room'], ['in the bedroom', 'in the bathroom'], ['at home', 'in the garden at home'], ['in the car', 'in the car park']]) {
    assert.equal((await last({ location: from, ...SOFA }, { location: to }))[1], NO_DOING, `${from} -> ${to}`);
  }
});

test('movement words that fit the posture keep both', async () => {
  for (const [pose, action] of [['sitting on the sofa', 'leaving a message for Ari'], ['sitting by the window', 'riding the bus'], ['sitting on a bike', 'riding a bike'],
    ['standing by the stove', 'dancing'], ['sitting on the sofa', 'following a recipe'], ['sitting on the sofa', 'leaning on Ari\'s shoulder'], ['sitting on the sofa', 'running late']]) {
    const doing = (await last({ location: 'at home', pose }, { action }))[1].toLowerCase();
    assert.ok(doing.includes(pose) && doing.includes(action.toLowerCase()), doing);
  }
});

test('standing up is over once the Kin stands', async () => {
  assert.equal((await last({ location: 'at home', ...SOFA }, { action: 'standing up' }, { pose: 'standing by the window' }))[1], 'Standing by the window.');
});

test('real places that resemble a plan, a dream or an arrival are kept', async () => {
  for (const [location, sentence] of [['in her dream house', 'In her dream house.'], ['at the hotel until tomorrow', 'At the hotel until tomorrow.'],
    ['arrived home', 'At home.'], ['moved to Paris', 'In Paris.'], ['just got on the bus', 'On the bus.'], ['stepped outside', 'Outside.']]) {
    assert.equal((await last({ location }))[0], sentence);
  }
});

test('"no longer lying down" at night wakes the Kin and drops the sleeping card', async () => {
  const k = fakeKindroid({ settings: { kinId: 'k1' } });
  k.answers.sleep = ['{"sleeping":true,"wake_at":"07:30"}'];
  for (const answer of [{ pose: 'lying in bed', action: 'sleeping' }, { pose: 'no longer lying down' }]) {
    k.answers.reading = [JSON.stringify(answer)];
    await runProgram({ event: { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'read' } }, kin: k.kin, clock: k.clock, retryAfterMs: 0 });
    k.advance(15);
  }
  assert.equal(k.entry().sleep, null);
  assert.equal(k.entry().reading.doing, NO_DOING);
});
