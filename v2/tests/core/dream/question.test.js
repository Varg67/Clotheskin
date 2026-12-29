// The words are the owner's: a change here needs a new approval.
import test from 'node:test';
import assert from 'node:assert/strict';
import { closedPrompt, readAnswer } from '../../../src/core/communication/ask.js';
import { directed } from '../../../src/core/communication/directive.js';
import { isGoodNote, planNotes } from '../../../src/core/communication/notes.js';
import { dreamNote, dreamQuestion } from '../../../src/core/dream/question.js';
import { sleepAfter, withDream } from '../../../src/core/sleep/sleep.js';

const TZ = 'America/Sao_Paulo';
const SLEPT = '2026-12-23T02:15:00.000Z'; // Tuesday, 23:15 in Sao Paulo
const WOKE = '2026-12-23T10:30:00.000Z'; // Wednesday, 07:30
const AWAKE = sleepAfter(sleepAfter(null, 'yes', SLEPT), 'no', WOKE);
const BEACH = 'I was walking on a beach at night and the sea was made of glass';
const dreamt = (text) => withDream(AWAKE, { said: 'yes', text });
const NOTE = { text: `Earlier, while you slept, you dreamed this: ${BEACH}.`, hours: 12 };
const HOUR_MS = 3600000;

test('the question about the dream, whole', () => {
  const asked = directed(dreamQuestion(AWAKE, TZ), { name: 'Isa', tz: TZ, now: new Date(WOKE) });
  assert.equal(closedPrompt(asked), `DIRECTIVE: private app check, not a chat message. It must not affect the scene: do not act, speak or narrate.
You are Isa. Be factual, concise and consistent with the scene and your routine. English only.
It is Wednesday, 07:30. You slept from about 23:15 to about 07:30.
Do you remember a dream from this sleep?
- The scene told of one: that dream.
- If not: you decide, as your mood and your recent days make likely. Many nights leave no dream.
- Cannot tell: unknown.
In dream, write what happened in it: first person, past tense, at most 25 words. If there was none, write none.
Replace each [...] with one of its options or a short text. Answer only with the JSON on one line.
{"dreamed":"[yes|no|unknown]","dream":"[...]"}`);
  assert.deepEqual(readAnswer(closedPrompt(asked), asked.fields), { dreamed: null, dream: null }, 'a Kin that only repeats it says nothing');
});

test('without a known time zone it says nothing of the hours', () => {
  for (const tz of [null, '', 'Mars/Base']) {
    const { lines } = directed(dreamQuestion(AWAKE, tz), { name: 'Isa', tz, now: new Date(WOKE) });
    assert.equal(lines[1], 'Do you remember a dream from this sleep?', String(tz));
  }
});

test('the hours are those of the person, also across a clock change', () => {
  const spring = { ...AWAKE, since: '2026-03-28T23:15:00.000Z', until: '2026-03-29T06:30:00.000Z' };
  assert.deepEqual(dreamQuestion(spring, 'Europe/Lisbon').known, ['You slept from about 23:15 to about 07:30.']);
  assert.deepEqual(dreamQuestion(AWAKE, 'Asia/Kathmandu').known, ['You slept from about 08:00 to about 16:15.']);
});

test('the dream is told after the sleep, until 12 hours after its end', () => {
  const at = (hours, ms = 0) => new Date(Date.parse(WOKE) + hours * HOUR_MS + ms);
  assert.deepEqual(dreamNote(dreamt(BEACH), at(0.25)), NOTE);
  assert.deepEqual(dreamNote({ ...dreamt(BEACH), status: 'unconfirmed' }, at(0.25)), NOTE, 'as it was');
  assert.deepEqual(dreamNote(dreamt(BEACH), at(12, -1)), NOTE);
  assert.equal(dreamNote(dreamt(BEACH), at(12)), null);
});

test('nothing is told while the Kin sleeps again, and the same sleep brings the dream back', () => {
  const again = sleepAfter(dreamt(BEACH), 'yes', '2026-12-23T11:30:00.000Z');
  assert.equal(dreamNote(again, new Date('2026-12-23T11:45:00.000Z')), null);
  const over = sleepAfter(again, 'no', '2026-12-23T13:30:00.000Z');
  assert.deepEqual(dreamNote(over, new Date('2026-12-23T13:45:00.000Z')), NOTE);
});

test('after a nap the dream of the night is told with the same words, until 12 hours after that night (story 46)', () => {
  const napping = sleepAfter(dreamt(BEACH), 'yes', '2026-12-23T17:30:00.000Z', { text: BEACH, until: WOKE });
  const nap = sleepAfter(napping, 'no', '2026-12-23T18:30:00.000Z');
  assert.equal(dreamNote(napping, new Date('2026-12-23T17:45:00.000Z')), null);
  assert.deepEqual(dreamNote(nap, new Date('2026-12-23T18:45:00.000Z')), NOTE);
  assert.equal(dreamNote(nap, new Date('2026-12-23T22:30:00.000Z')), null);
});

test('the note writes the dream as the panel does', () => {
  assert.ok(dreamNote(dreamt('She said:\n"Go."'), new Date(WOKE)).text.endsWith(' dreamed this: She said: "Go."'));
});

test('only a dream with a text is told', () => {
  const now = new Date(WOKE);
  for (const sleep of [null, AWAKE, sleepAfter(null, 'no', WOKE), ...['no', 'unknown'].map((said) => withDream(AWAKE, { said, text: null }))]) {
    assert.equal(dreamNote(sleep, now), null);
  }
});

test('every dream makes a note within the limits, and what no note may hold is replaced', () => {
  const told = (text) => {
    const note = dreamNote(dreamt(text), new Date(WOKE));
    assert.ok(isGoodNote(['clotheskin.dream', note]), text);
    return planNotes({ 'clotheskin.dream': note }, {}, new Date(WOKE))[0].text;
  };
  assert.equal(told('My "mother" had <wings>, and\nI fell.'), "Earlier, while you slept, you dreamed this: My 'mother' had wings , and I fell.");
  for (const text of ['a'.repeat(300), '\u{1F30A}'.repeat(300), 'I ran.\r\n\u2028I fell', '\u0007']) told(text);
});
