// When the dream is asked, and what a reply saves. The numbers are those of v2/docs/guides/cenarios-sonho.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { closedPrompt, readCheck } from '../../../src/core/communication/ask.js';
import { dreamNow, dreamOf, dreamSentence, isDreamDue } from '../../../src/core/dream/dream.js';
import { dreamQuestion } from '../../../src/core/dream/question.js';
import { readSleeps, sleepAfter, withDream } from '../../../src/core/sleep/sleep.js';

/** An hour of the stories: the evening is the 22nd, what comes after midnight the 23rd. */
const at = (time, day = time >= '12:00' ? 22 : 23) => `2026-12-${day}T${time}:00.000Z`;
const plusMs = (iso, ms) => new Date(Date.parse(iso) + ms).toISOString();
/** A sleep from one moment to another, after the no that ended it. */
const slept = (since, until) => ({ ...sleepAfter(sleepAfter(null, 'yes', since), 'no', until), since, until });
const NIGHT = slept(at('23:15'), at('07:30'));
const HOURS_3 = 3 * 3600000;

test('after a night the dream is due (story 1), also for a Date and for the quarter hour after a missed one', () => {
  for (const slot of [at('07:30'), at('07:45'), at('10:00'), new Date(at('07:30'))]) assert.equal(isDreamDue(NIGHT, slot), true);
});

test('only a sleep of 3 hours or more (stories 7 to 9)', () => {
  const due = (time) => isDreamDue(slept(at('14:00'), at(time)), at(time));
  assert.deepEqual(['14:00', '15:15', '16:45', '17:00', '17:15'].map(due), [false, false, false, true, true]);
  const end = at('17:00');
  assert.equal(isDreamDue(slept(plusMs(end, -HOURS_3), end), end), true);
  assert.equal(isDreamDue(slept(plusMs(end, 1 - HOURS_3), end), end), false, 'one millisecond less');
});

test('only until 3 hours after its end (stories 12, 13 and 27)', () => {
  assert.deepEqual(['08:30', '09:30', '10:00', '10:30', '10:45', '11:00', '11:30'].map((time) => isDreamDue(NIGHT, at(time))),
    [true, true, true, true, false, false, false]);
  assert.equal(isDreamDue(NIGHT, plusMs(at('07:30'), HOURS_3)), true);
  assert.equal(isDreamDue(NIGHT, plusMs(at('07:30'), HOURS_3 + 1)), false, 'one millisecond more');
});

test('only while fewer than 3 questions went out in that sleep (story 27)', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((dreamQuestions) => isDreamDue({ ...NIGHT, dreamQuestions }, at('07:45'))), [true, true, true, false, false]);
});

test('not with an end after the send, and not with one before its beginning: a clock stepped back', () => {
  assert.equal(isDreamDue(NIGHT, plusMs(at('07:30'), -1)), false);
  assert.equal(isDreamDue(NIGHT, at('07:15')), false);
  assert.equal(isDreamDue(slept(at('07:30'), at('23:15')), at('07:30')), false);
  const back = sleepAfter(sleepAfter(null, 'yes', at('23:15')), 'no', at('23:00'));
  assert.equal(isDreamDue(back, at('23:15')), false, 'a sleep of no length');
});

test('the length is that of the time that went by, not of the clock on the wall (daylight saving)', () => {
  // In Lisbon 00:15 to 04:00 on the clock is 2 h 45 in spring, and 00:15 to 02:15 is 3 h in autumn.
  assert.equal(isDreamDue(slept('2026-03-29T00:15:00.000Z', '2026-03-29T03:00:00.000Z'), '2026-03-29T03:00:00.000Z'), false);
  assert.equal(isDreamDue(slept('2026-10-24T23:15:00.000Z', '2026-10-25T02:15:00.000Z'), '2026-10-25T02:15:00.000Z'), true);
});

test('not without a known sleep, while the Kin sleeps, or once it replied about this one (stories 2, 10, 11 and 14)', () => {
  assert.equal(isDreamDue(null, at('07:30')), false);
  assert.equal(isDreamDue(sleepAfter(null, 'no', at('07:30')), at('07:30')), false);
  assert.equal(isDreamDue(sleepAfter(null, 'yes', at('23:15')), at('07:30')), false);
  for (const dream of [{ said: 'yes', text: 'I ran' }, { said: 'no', text: null }, { said: 'unknown', text: null }]) {
    const told = withDream(NIGHT, dream);
    assert.equal(isDreamDue(told, at('08:30')), false);
    const same = sleepAfter(sleepAfter(told, 'yes', at('09:00')), 'no', at('10:00'));
    assert.equal(isDreamDue(same, at('10:00')), false, 'the same sleep went on');
  }
  const pieces = sleepAfter(sleepAfter(slept(at('23:15'), at('00:15')), 'yes', at('01:15')), 'no', at('07:30'));
  assert.equal(isDreamDue(pieces, at('07:30')), true, 'it is one sleep since 23:15');
});

const FIELDS = /** @type {Record<string, string[]|'text'>} */ (dreamQuestion(NIGHT, null).fields);
/** What a reply saves, from its text on. */
const saves = (reply) => dreamOf(readCheck(typeof reply === 'string' ? reply : JSON.stringify(reply), FIELDS));
const UNKNOWN = { said: 'unknown', text: null };
const NO_DREAM = { said: 'no', text: null };
const DREAM = { said: 'yes', text: 'I was walking on a beach' };
const NONE = ['none', 'None.', 'NONE', ' none ', '[none]'];
const NOT_WRITTEN = [undefined, null, 'unknown', 'Unknown.', '', '[...]', 7];

test('yes, also explained: the dream, when there is a text (story 21)', () => {
  for (const dreamed of ['yes', 'Yes.', '[yes]', true, 'yes, a strange one', 'yes (I think)']) {
    assert.deepEqual(saves({ dreamed, dream: DREAM.text }), DREAM, String(dreamed));
    for (const dream of [...NONE, ...NOT_WRITTEN]) assert.deepEqual(saves({ dreamed, dream }), UNKNOWN, `${dreamed}, ${dream}`);
  }
});

test('no, also explained: no dream, whatever is written', () => {
  for (const dreamed of ['no', 'No.', '[no]', false, 'no, I slept like a stone']) {
    for (const dream of [DREAM.text, ...NONE, ...NOT_WRITTEN]) assert.deepEqual(saves({ dreamed, dream }), NO_DREAM, `${dreamed}, ${dream}`);
  }
});

test('left out: what the Kin wrote counts, also when it writes that it dreamed', () => {
  for (const text of [DREAM.text, 'I dreamed of a beach.', 'I had dreamed "of" a beach', 'Dreamed. I ran']) {
    assert.deepEqual(saves({ dream: text }), { said: 'yes', text });
  }
  for (const dream of [...NONE, ...NOT_WRITTEN]) assert.deepEqual(saves({ dream }), UNKNOWN, String(dream));
  assert.deepEqual(saves('{"dreamed" "maybe"} {"dream":"I ran"}'), UNKNOWN, 'named, but no answer');
});

test('a no beside a damaged name keeps the dream from being told (story 51)', () => {
  assert.deepEqual(saves('{"dream-ed":"no","dream":"I ran"}'), UNKNOWN);
  assert.deepEqual(saves('{"mood":"good",dreamed":"no"} {"dream":"I ran"}'), UNKNOWN);
});

test('unknown or no clear answer: not known, whatever is written (story 20)', () => {
  for (const dreamed of ['unknown', 'Unknown.', 'maybe', 'yes or no', '', null, 1, '[yes|no|unknown]']) {
    for (const dream of [DREAM.text, 'I dreamed of a beach', ...NONE, ...NOT_WRITTEN]) assert.deepEqual(saves({ dreamed, dream }), UNKNOWN, `${dreamed}, ${dream}`);
  }
});

test('a reply that is empty, cannot be read, or only repeats the question: not known (story 22)', () => {
  const question = closedPrompt({ title: 'T', lines: [], fields: FIELDS });
  for (const reply of ['', 'I dreamed of a beach.', '{"dreamed":"yes","dream":"I was', question]) assert.deepEqual(saves(reply), UNKNOWN, reply);
});

test('other words for none are a text, and a long one is kept up to 300 characters (story 25)', () => {
  for (const text of ['nothing', 'no dream', 'none that I can tell', 'I met none']) assert.deepEqual(saves({ dreamed: 'yes', dream: text }), { said: 'yes', text });
  assert.equal(saves({ dreamed: 'yes', dream: 'a'.repeat(400) }).text, `${'a'.repeat(299)}…`);
  const long = saves({ dreamed: 'yes', dream: 'walking '.repeat(50) }).text;
  assert.deepEqual([long, dreamSentence(long)], Array(2).fill(`${'walking '.repeat(37).trim()}…`), 'and no full stop behind it');
});

test('all that a reply saves can be read from sleep.json again', () => {
  for (const reply of [{ dreamed: 'yes', dream: 'I ran' }, { dreamed: 'no' }, {}]) {
    const entry = withDream(NIGHT, saves(reply));
    assert.deepEqual(readSleeps(JSON.stringify({ v: 1, sleeps: { k1: entry } })).sleeps.k1, entry);
  }
});

test('a dream gets a full stop when it has no end of its own (story 24)', () => {
  for (const text of ['I ran', 'I flew! And fell', 'She said "go"', 'I fell (again)', 'I ran, and', "They were my parents'"]) {
    assert.equal(dreamSentence(text), `${text}.`);
  }
  assert.equal(dreamSentence('I ran '), 'I ran.');
  for (const text of ['I ran.', 'Was it me?', 'I flew!', 'I fell...', 'I fell…', 'She said: "Go."', 'She said: “Go!”', 'She said: \'Go?\'', '(I fell…)',
    'I fell (and she said "Go.")', 'She said: «Go.»', '[I ran.]']) assert.equal(dreamSentence(text), text);
});

test('a dream is on one line', () => {
  assert.equal(dreamSentence('I ran.\nThen I\twoke\u0000 up'), 'I ran. Then I woke up.', 'a note may hold no other');
});

const HOUR_MS = 3600000;
const BEACH = 'I was walking on a beach';
const TOLD = withDream(NIGHT, { said: 'yes', text: BEACH });
/** What the run does with the answers after a night, one after another: [quarter hour, yes or no]. */
const answers = (entry, ...said) => said.reduce((last, [slot, answer]) => sleepAfter(last, answer, slot, dreamNow(last, slot)), entry);
const afternoon = (time) => at(time, 23);
const OF_THE_NIGHT = { text: BEACH, until: at('07:30'), isEarlier: true };

test('the dream of the last sleep counts, however long ago, and none while the Kin sleeps or told none', () => {
  for (const time of [at('07:30'), new Date(at('07:45')), plusMs(at('07:30'), 40 * HOUR_MS)]) {
    assert.deepEqual(dreamNow(TOLD, time), { ...OF_THE_NIGHT, isEarlier: false });
  }
  for (const sleep of [null, NIGHT, sleepAfter(null, 'no', at('07:30')), sleepAfter(TOLD, 'yes', at('08:30')), withDream(NIGHT, { said: 'no', text: null })]) {
    assert.equal(dreamNow(sleep, at('08:30')), null);
  }
});

test('a nap does not wipe out the dream of the night, until 12 hours after that night (stories 46 and 47)', () => {
  const napping = answers(TOLD, [afternoon('14:30'), 'yes']);
  assert.equal(dreamNow(napping, afternoon('14:45')), null, 'while it sleeps');
  const nap = answers(napping, [afternoon('15:30'), 'no']);
  assert.deepEqual(dreamNow(nap, afternoon('15:45')), OF_THE_NIGHT);
  const second = answers(nap, [afternoon('17:30'), 'yes'], [afternoon('18:30'), 'no']);
  for (const sleep of [nap, second]) {
    assert.deepEqual(dreamNow(sleep, plusMs(at('07:30'), 12 * HOUR_MS - 1)), OF_THE_NIGHT);
    assert.equal(dreamNow(sleep, afternoon('19:30')), null);
  }
});

test('a sleep of 3 hours or more ends the earlier dream, whatever the Kin says of it (story 48)', () => {
  const long = answers(TOLD, [afternoon('14:30'), 'yes'], [afternoon('17:30'), 'no']);
  for (const sleep of [long, withDream(long, { said: 'no', text: null }), withDream(long, { said: 'unknown', text: null })]) {
    assert.equal(dreamNow(sleep, afternoon('17:30')), null);
  }
  assert.deepEqual(dreamNow(withDream(long, { said: 'yes', text: 'I ran' }), afternoon('17:45')), { text: 'I ran', until: afternoon('17:30'), isEarlier: false });
  const almost = { ...long, until: plusMs(long.until, -1) };
  assert.deepEqual(dreamNow(almost, afternoon('17:30')), OF_THE_NIGHT);
});

test('a dream that was denied, or an earlier one that is over, does not come back after a nap (story 49)', () => {
  const nap = (entry) => answers(entry, [afternoon('14:30'), 'yes'], [afternoon('15:30'), 'no']);
  const denied = nap(withDream(NIGHT, { said: 'no', text: null }));
  assert.equal(denied.earlierDream, null);
  assert.equal(dreamNow(denied, afternoon('15:45')), null);
  const evening = answers(nap(TOLD), [afternoon('19:30'), 'yes']);
  assert.equal(evening.earlierDream, null, 'over by then');
  const late = answers(TOLD, [afternoon('19:15'), 'no'], [afternoon('19:30'), 'yes']);
  assert.deepEqual(late.earlierDream, { text: BEACH, until: at('07:30') }, 'of the last sleep itself, whether it counts is decided later');
  assert.equal(dreamNow(answers(late, [afternoon('20:30'), 'no']), afternoon('20:30')), null);
});
