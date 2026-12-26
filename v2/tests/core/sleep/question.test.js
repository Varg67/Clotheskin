// The words are the owner's: a change here needs a new approval.
import test from 'node:test';
import assert from 'node:assert/strict';
import { closedPrompt, readAnswer } from '../../../src/core/communication/ask.js';
import { directed } from '../../../src/core/communication/directive.js';
import { isGoodNote } from '../../../src/core/communication/notes.js';
import { placeQuestion } from '../../../src/core/place/question.js';
import { savedSleep, sleepNote, wakeQuestion } from '../../../src/core/sleep/question.js';
import { sleepAfter } from '../../../src/core/sleep/sleep.js';

const TZ = 'America/Sao_Paulo';
const SLEPT = '2026-12-23T02:15:00.000Z'; // Tuesday, 23:15 in Sao Paulo
const WOKE = '2026-12-23T10:30:00.000Z'; // Wednesday, 07:30
const ASLEEP = sleepAfter(null, 'yes', SLEPT);
const WITH_HOUR = { ...ASLEEP, wakeAt: WOKE };
const AWAKE = sleepAfter(WITH_HOUR, 'no', WOKE);
const HOUR_MS = 3600000;

test('the question about the hour of waking up, whole', () => {
  const asked = directed(wakeQuestion(), { name: 'Isa', tz: TZ, now: new Date(SLEPT) });
  assert.equal(closedPrompt(asked), `DIRECTIVE: private app check, not a chat message. It must not affect the scene: do not act, speak or narrate.
You are Isa. Be factual, concise and consistent with the scene and your routine. English only.
It is Tuesday, 23:15. You are asleep.
At what time will you wake up?
- The scene set a time or an alarm: that time.
- If not: you decide, as your routine makes likely.
- Cannot tell: unknown.
Write the time as HH:MM, 24-hour.
Replace each [...] with a short text. Answer only with the JSON on one line.
{"wake_at":"[...]"}`);
  assert.deepEqual(readAnswer(closedPrompt(asked), asked.fields), { wake_at: null }, 'a Kin that only repeats it says nothing');
});

test('the question of the clock with a saved place and a saved sleep, whole', () => {
  const asked = directed({ ...placeQuestion('bedroom'), known: [savedSleep(WITH_HOUR, TZ)] }, { name: 'Isa', tz: TZ, now: new Date(WOKE) });
  assert.equal(closedPrompt(asked), `DIRECTIVE: private app check, not a chat message. It must not affect the scene: do not act, speak or narrate.
You are Isa. Be factual, concise and consistent with the scene and your routine. English only.
It is Wednesday, 07:30. Your saved place: bedroom. Your saved sleep: asleep since 23:15, waking up at 07:30.
Where are you now, what are you doing, and are you asleep?
- In a scene: where it is now.
- No scene: you decide, as your routine and the hour make likely.
- Asleep: yes if you are sleeping, or went to sleep and would still be asleep at this hour. No if you are only resting.
- Cannot tell: unknown.
Still in the saved place: answer yes in same_place and copy it.
Replace each [...] with one of its options or a short text. Answer only with the JSON on one line.
{"same_place":"[yes|no|unknown]","place":"[...]","action":"[...]","asleep":"[yes|no|unknown]"}`);
});

test('a saved sleep without a saved place: its sentence, and no field for it', () => {
  const { lines, fields } = directed({ ...placeQuestion(null), known: [savedSleep(ASLEEP, TZ)] }, { name: 'Isa', tz: TZ, now: new Date(WOKE) });
  assert.equal(lines[1], 'It is Wednesday, 07:30. Your saved sleep: asleep since 23:15.');
  assert.deepEqual(Object.keys(fields), ['place', 'action', 'asleep']);
});

test('no sentence when nothing is saved, the Kin is awake, or its hours cannot be written', () => {
  assert.equal(savedSleep(null, TZ), null);
  assert.equal(savedSleep(AWAKE, TZ), null);
  for (const tz of [null, '', 'Mars/Base']) assert.equal(savedSleep(WITH_HOUR, tz), null, String(tz));
  assert.equal(savedSleep({ ...ASLEEP, status: 'unconfirmed' }, TZ), 'Your saved sleep: asleep since 23:15.', 'not confirmed is still the saved one');
});

test('the hours are those of the person, also in odd zones and across a clock change', () => {
  assert.equal(savedSleep(WITH_HOUR, 'Asia/Kathmandu'), 'Your saved sleep: asleep since 08:00, waking up at 16:15.');
  assert.equal(savedSleep(WITH_HOUR, 'America/St_Johns'), 'Your saved sleep: asleep since 22:45, waking up at 07:00.');
  const spring = { ...ASLEEP, since: '2026-03-28T23:15:00.000Z', wakeAt: '2026-03-29T06:30:00.000Z' };
  assert.equal(savedSleep(spring, 'Europe/Lisbon'), 'Your saved sleep: asleep since 23:15, waking up at 07:30.');
});

test('the note is told after the sleep, until 12 hours after its end', () => {
  const at = (hours, ms = 0) => ({ now: new Date(Date.parse(WOKE) + hours * HOUR_MS + ms), tz: TZ });
  const note = { text: 'Your last sleep was from about 23:15 to about 07:30.', hours: 12 };
  assert.deepEqual(sleepNote(AWAKE, at(0.25)), note);
  assert.deepEqual(sleepNote({ ...AWAKE, status: 'unconfirmed' }, at(0.25)), note, 'as it was');
  assert.deepEqual(sleepNote(AWAKE, at(12, -1)), note);
  assert.equal(sleepNote(AWAKE, at(12)), null);
  assert.equal(isGoodNote(['clotheskin.sleep', note]), true);
});

test('nothing is ever told of a sleep that goes on, that is not known, or without the time zone', () => {
  const when = { now: new Date(WOKE), tz: TZ };
  assert.equal(sleepNote(null, when), null);
  assert.equal(sleepNote(WITH_HOUR, when), null);
  assert.equal(sleepNote(sleepAfter(AWAKE, 'yes', WOKE), when), null, 'it sleeps again');
  assert.equal(sleepNote(sleepAfter(null, 'no', WOKE), when), null);
  assert.equal(sleepNote(AWAKE, { ...when, tz: null }), null);
});
