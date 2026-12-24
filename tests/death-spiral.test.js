// Loops that feed themselves, over simulated days: a Kin that repeats the notes the app left it, a story that flickers
// between two states, and failures that never end.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../run/program.js';
import { fakeKindroid } from './support/fake-kindroid.js';

const DAY = 24;
const LOOK = { topwear: ['a white shirt'], bottomwear: ['blue jeans'], 'neck-accessory': ['a silver necklace'], hair: 'long black hair', makeup: 'red lipstick' };
const SLEEPING = { pose: 'lying in bed', action: 'sleeping' };
const READING = { pose: 'sitting on the sofa', action: 'reading a book' };
const UNTIL_MORNING = '{"sleeping":true,"wake_at":"07:30"}';
const FLYING = '{"dream":"I was flying over the sea","remembered":"some"}';

/**
 * The scheduled starts of whole days, with a Kin that sees its unexpired notes. `reading`, `sleep` and `dream` answer
 * from { notes, turn, hour }: a value, a text, or an Error to throw.
 */
function world({ reading, sleep = () => UNTIL_MORNING, dream = () => FLYING, start = '20T10:00', settings = {} }) {
  const k = fakeKindroid({ now: `2026-11-${start}:00-03:00`, settings: { kinId: 'k1', autoState: 'running', intervalS: 900, tellLook: true, tellDream: true, ...settings } });
  const began = k.clock().getTime();
  const hour = () => (k.clock().getTime() - began) / 3600e3;
  const notes = new Map();
  const { tell } = k.kin;
  k.kin.tell = async (fact, options) => {
    await tell(fact, options);
    notes.set(options.key, { fact, until: hour() + options.ttl });
  };
  const alive = () => Object.fromEntries([...notes].filter(([, note]) => hour() < note.until).map(([key, note]) => [key, note.fact]));
  let turn = 0;
  const from = (answer) => [() => {
    const value = answer({ notes: alive(), turn: turn++, hour: hour() });
    if (value instanceof Error) throw value;
    return typeof value === 'string' ? value : JSON.stringify(value);
  }];
  Object.assign(k.answers, { reading: from(reading), sleep: from(sleep), dream: from(dream) });
  return {
    k,
    async hours(count, /** @type {(entry: any) => void} */ each = () => {}) {
      for (let t = 0; t < count * 60; t += 15) {
        await runProgram({ event: { trigger: 'schedule' }, kin: k.kin, clock: k.clock, retryAfterMs: 0 });
        each(k.entry());
        k.advance(15);
      }
      return k.entry();
    },
    asked: (kind) => k.asks().filter((one) => !kind || one === kind).length,
    told: (key) => k.tells().filter(([, , options]) => options.key === key).length,
  };
}

const words = (note) => note?.replace(/^Your \w+ right now \([^)]*\): /, '');
const atMost = (count, limit, what) => assert.ok(count <= limit, `${count} ${what}, at most ${limit}`);

// ---- what a normal day costs, and what stays bounded
test('a quiet day: one question per reading, three notes for each part of the look', async () => {
  const w = world({ reading: () => ({ location: 'at home', ...READING, ...LOOK }) });
  await w.hours(DAY);
  assert.equal(w.asked(), 96);
  for (const key of ['look-outfit', 'look-hair', 'look-makeup']) atMost(w.told(key), 3, key);
});

test('a chat that stays on the same "asleep" sentence for three days: one night a day', async () => {
  const w = world({ reading: () => SLEEPING, start: '20T22:00' });
  await w.hours(3 * DAY);
  atMost(w.asked('sleep'), 4, 'sleep questions');
  atMost(w.asked('dream'), 3, 'dream questions');
});

test('a denied sleep on a still chat is asked again once an hour, not more', async () => {
  const w = world({ reading: () => SLEEPING, sleep: () => '{"sleeping":false}', start: '20T22:00' });
  await w.hours(2 * DAY);
  atMost(w.asked('sleep'), 48, 'sleep questions');
});

for (const [name, answer] of /** @type {Array<[string, () => any]>} */ ([['Kindroid errors', () => new Error('503 Service Unavailable')], ['bad answers', () => '*smiles*']])) {
  test(`a whole day of ${name} costs less than a normal day, and one good answer ends it`, async () => {
    const w = world({ reading: ({ hour }) => (hour < DAY ? answer() : { location: 'at home', ...READING }) });
    await w.hours(DAY);
    atMost(w.asked(), 60, 'questions');
    const entry = await w.hours(2);
    assert.deepEqual([entry.error, entry.failures, entry.reading.location], [null, 0, 'At home.']);
  });
}

for (const [name, answer] of /** @type {Array<[string, () => any]>} */ ([['unreadable', () => '*snores*'], ['failing', () => new Error('503 Service Unavailable')]])) {
  test(`a sleep question that is ${name} all day slows down`, async () => {
    const w = world({ start: '20T22:00', reading: () => SLEEPING, sleep: answer, settings: { intervalS: 14400 } });
    await w.hours(DAY);
    atMost(w.asked(), 18, 'questions with a reading every four hours');
  });
}

test('notes that Kindroid refuses are tried once an hour', async () => {
  const w = world({ reading: ({ turn }) => ({ topwear: [`a shirt number ${turn}`] }) });
  w.k.tellFails = true;
  await w.hours(DAY);
  atMost(w.k.tells().length, DAY, 'attempts');
});

test('a week of changing scenes does not make the saved status grow', async () => {
  const w = world({ reading: ({ turn }) => ({ location: `in room ${turn}`, topwear: [`shirt ${turn}`], bags: [`bag ${turn}`], bottomwear: [`jeans ${turn} (removed)`] }) });
  const sizes = [];
  await w.hours(7 * DAY, () => { sizes.push(w.k.files.get('status.json').length); });
  atMost(Math.max(...sizes), sizes[DAY * 4] + 100, 'characters');
});

// ---- the app's own notes come back as answers
test('one mistake does not live on through its own note', async () => {
  const w = world({ reading: ({ notes, hour }) => {
    if (notes['look-outfit']) return { topwear: [words(notes['look-outfit']).replace(/^wearing |\.$/g, '')] };
    return { topwear: [hour < 1 ? 'a red hat' : 'a blue dress'] };
  } });
  const entry = await w.hours(3 * DAY);
  assert.equal(entry.reading.outfit, 'Wearing a blue dress.');
});

test('an outfit note repeated in one slot does not add the clothes again', async () => {
  const w = world({ reading: ({ notes }) => (notes['look-outfit'] ? { topwear: [words(notes['look-outfit'])] } : LOOK) });
  const seen = new Set();
  await w.hours(DAY, (entry) => { seen.add(entry.reading.outfit); });
  assert.deepEqual([...seen], ['Wearing a white shirt and blue jeans, with a silver necklace.']);
});

test('a note repeated word for word is read as its content', async () => {
  const w = world({ reading: ({ notes }) => (notes['look-hair'] ? { hair: notes['look-hair'], makeup: notes['look-makeup'] } : LOOK) });
  const entry = await w.hours(DAY);
  assert.deepEqual([entry.reading.hair, entry.reading.makeup], ['Long black hair.', 'Red lipstick.']);
  atMost(w.told('look-hair'), 3, 'hair notes');
});

test('a dream note repeated as the next dream does not nest', async () => {
  const w = world({ start: '20T14:00', reading: ({ hour }) => (hour < 1 || hour > 8 ? SLEEPING : READING),
    sleep: ({ hour }) => (hour < 8 ? '{"sleeping":true,"wake_at":"15:00"}' : UNTIL_MORNING),
    dream: ({ notes }) => (notes.dream ? { dream: notes.dream, remembered: 'some' } : FLYING) });
  const entry = await w.hours(DAY);
  assert.equal(w.asked('dream'), 2);
  assert.equal(entry.dream.dream, 'I was flying over the sea');
});

// ---- a story that flickers
const flicker = () => {
  let asleep = false;
  return () => { asleep = !asleep; return asleep ? SLEEPING : READING; };
};

test('awake and asleep in turns, sleep denied: still one sleep question an hour', async () => {
  const w = world({ reading: flicker(), sleep: () => '{"sleeping":false}' });
  await w.hours(DAY);
  atMost(w.asked('sleep'), DAY, 'sleep questions');
});

test('awake and asleep in turns: few dreams, and few notes that make the Kin write first', async () => {
  const w = world({ reading: flicker(), start: '20T22:00', settings: { reachOut: true } });
  await w.hours(DAY);
  atMost(w.asked('dream'), 4, 'dream questions');
  atMost(w.told('dream'), 4, 'dream notes');
});

test('the same look in changing words is not told at every reading', async () => {
  const w = world({ reading: ({ turn }) => (turn % 2 ? LOOK : { ...LOOK, topwear: ['a plain white shirt'], hair: 'long, loose black hair', makeup: 'bold red lipstick' }) });
  await w.hours(DAY);
  for (const key of ['look-outfit', 'look-hair', 'look-makeup']) atMost(w.told(key), DAY, key);
});

// ---- one question that never works
test('a dream question that never works does not stop the readings', async () => {
  const w = world({ start: '20T22:00', reading: ({ hour }) => (hour > 9 ? READING : SLEEPING), dream: () => new Error('503 Service Unavailable') });
  const entry = await w.hours(DAY);
  assert.equal(entry.reading.doing, 'Sitting on the sofa, reading a book.');
});

test('a real change is told at once; going back to an earlier look waits an hour', async () => {
  const at = { 0: 'a white shirt', 1: 'a black dress', 2: 'a white shirt' };
  const w = world({ reading: ({ hour }) => ({ topwear: [at[Math.min(2, Math.floor(hour * 4))]] }) });
  await w.hours(0.5);
  assert.equal(w.told('look-outfit'), 2);
  await w.hours(0.5);
  assert.equal(w.told('look-outfit'), 2);
  await w.hours(0.5);
  assert.equal(w.told('look-outfit'), 3);
  assert.match(w.k.tells().at(-1)[1], /white shirt/);
});

test('ever new words for the same look are told at most twice an hour', async () => {
  const w = world({ reading: ({ turn }) => ({ hair: `long black hair, look ${turn}` }) });
  await w.hours(DAY);
  atMost(w.told('look-hair'), 2 * DAY, 'hair notes');
});

test('a new set of clothes that shares a piece is not taken for a repeated note', async () => {
  const w = world({ reading: ({ hour }) => (hour < 1 ? LOOK : { topwear: ['a white shirt and a black skirt'], bottomwear: ['none'] }) });
  const entry = await w.hours(2);
  assert.match(entry.reading.outfit, /a white shirt and a black skirt/);
});

test('a short Kindroid failure in the morning does not cost the dream', async () => {
  const w = world({ start: '20T22:00', reading: ({ hour }) => (hour > 9.4 ? READING : SLEEPING),
    dream: ({ hour }) => (hour < 11 ? new Error('503 Service Unavailable') : FLYING) });
  const entry = await w.hours(14);
  assert.equal(entry.dream.dream, 'I was flying over the sea');
  assert.equal(entry.error, null);
});
