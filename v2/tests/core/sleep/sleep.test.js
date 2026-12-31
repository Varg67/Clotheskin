// What an answer does to the sleep, and what follows it. The numbers are those of v2/docs/guides/cenarios-sono.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AHEAD_MAX, REST_MAX } from '../../../src/core/clock/config.js';
import { readState, withRest } from '../../../src/core/clock/records.js';
import { LEFT_OUT } from '../../../src/core/field.js';
import { DamagedFile } from '../../../src/core/saved.js';
import { ANSWER_AHEAD_MAX_MS, FOLLOWS } from '../../../src/core/sleep/config.js';
import { sleepNote } from '../../../src/core/sleep/question.js';
import { readSleeps, restAfter, sleepAfter, sleepNow, whatFollows, withDream, withDreamAsked, withOutfitAsked, withWakeTime } from '../../../src/core/sleep/sleep.js';
import { wakeTime } from '../../../src/core/sleep/wake-time.js';

const TZ = 'UTC'; // so that the hours of the stories are those of the ISO times
const UNCLEAR = [null, LEFT_OUT, undefined];
/** An hour of the stories: the evening is the 22nd, what comes after midnight the 23rd. */
const at = (time, day = time >= '12:00' ? 22 : 23) => `2026-12-${day}T${time}:00.000Z`;
const plus = (iso, minutes) => new Date(Date.parse(iso) + minutes * 60000).toISOString();

/** What a run does with the answers of one Kin, one send after another: the entry, the rest and what followed. */
function kin(entry = null, tz = TZ) {
  const night = {
    entry,
    send(slot, said, { wakes = null } = {}) {
      const last = sleepNow(night.entry, slot);
      const after = sleepAfter(last, said, slot);
      const { restUntil } = withRest(readState(null), restAfter(last, said, slot, tz));
      const follows = whatFollows(after, said, tz);
      night.entry = after ?? night.entry;
      if (follows === FOLLOWS.WAKE_TIME) night.entry = withWakeTime(after, wakeTime(wakes, { slot, tz, maxMin: REST_MAX }));
      if (follows === FOLLOWS.OUTFIT) night.entry = withOutfitAsked(night.entry);
      return [follows, restUntil];
    },
    told: (time) => sleepNote(sleepNow(night.entry, time), { now: new Date(time), tz })?.text ?? null,
  };
  return night;
}
/** Asleep at 23:15 with 07:30 as the hour, and confirmed at 00:15. */
function resting() {
  const night = kin();
  night.send(at('22:15'), 'no');
  assert.deepEqual(night.send(at('23:15'), 'yes', { wakes: '07:30' }), [FOLLOWS.WAKE_TIME, null], 'one yes gives no rest');
  assert.deepEqual(night.send(at('00:15'), 'yes'), [FOLLOWS.OUTFIT, at('07:30')]);
  return night;
}
const slept = ({ entry: { since, until } }) => [since, until];

test('a normal night (stories 1 to 6)', () => {
  const night = resting();
  assert.equal(night.told(at('07:15')), null, 'nothing is told of a sleep that goes on');
  assert.deepEqual(night.send(at('07:30'), 'no'), [FOLLOWS.OUTFIT, null]);
  assert.deepEqual(night.entry, {
    isAsleep: false, status: 'confirmed', checkedAt: at('07:30'), since: at('23:15'), until: at('07:30'),
    wakeAt: at('07:30'), wakeQuestions: 1, isOutfitAsked: true, dream: null, dreamQuestions: 0, earlierDream: null,
  });
  assert.equal(night.told(at('07:45')), 'Your last sleep was from about 23:15 to about 07:30.');
  assert.deepEqual(night.send(at('08:30'), 'no'), [FOLLOWS.OUTFIT, null], 'awake it is asked every time');
  assert.deepEqual(slept(night), [at('23:15'), at('07:30')]);
  assert.notEqual(night.told(at('19:15', 23)), null);
  assert.equal(night.told(at('19:30', 23)), null);
});

test('a first yes: asleep since that send', () => {
  const asleep = {
    isAsleep: true, status: 'confirmed', checkedAt: at('23:15'), since: at('23:15'), until: null,
    wakeAt: null, wakeQuestions: 0, isOutfitAsked: false, dream: null, dreamQuestions: 0, earlierDream: null,
  };
  assert.deepEqual(sleepAfter(null, 'yes', at('23:15')), asleep);
  assert.deepEqual(sleepAfter(sleepAfter(null, 'no', at('22:15')), 'yes', at('23:15')), asleep);
});

test('every quarter hour the rest begins at the second yes, and an hour between two quarters is rounded up (stories 8 and 9)', () => {
  const night = kin();
  night.send(at('23:15'), 'yes', { wakes: '07:20' });
  assert.deepEqual(night.send(at('23:30'), 'yes'), [FOLLOWS.OUTFIT, at('07:30')]);
  night.send(at('07:30'), 'no');
  assert.deepEqual(slept(night), [at('23:15'), at('07:20')]);
});

test('awake in the night, and asleep again soon: the same sleep (stories 10 and 11)', () => {
  const night = kin();
  night.send(at('23:15'), 'yes', { wakes: '07:30' });
  assert.deepEqual(night.send(at('00:15'), 'no'), [FOLLOWS.OUTFIT, null]);
  assert.deepEqual(slept(night), [at('23:15'), at('00:15')]);
  assert.equal(night.told(at('00:30')), 'Your last sleep was from about 23:15 to about 00:15.');
  assert.deepEqual(night.send(at('01:15'), 'yes'), [FOLLOWS.OUTFIT, null], 'the hour is known, and there was a no before this yes');
  assert.deepEqual([slept(night), night.entry.wakeAt, night.entry.wakeQuestions], [[at('23:15'), null], at('07:30'), 1]);
  assert.equal(night.told(at('01:30')), null);
  assert.deepEqual(night.send(at('02:15'), 'yes'), [FOLLOWS.NOTHING, at('07:30')]);
});

// Stories 84 and 86 are in cenarios-roupa-lugar.md.
test('asleep again after a no, in the same sleep: the outfit is asked once more, after the hour of waking up (story 84)', () => {
  const night = kin();
  night.send(at('23:30'), 'yes', { wakes: '06:00' });
  assert.deepEqual(night.send(at('00:00'), 'yes'), [FOLLOWS.OUTFIT, at('06:00')]);
  for (const slot of ['06:00', '06:30']) assert.deepEqual(night.send(at(slot), 'no'), [FOLLOWS.OUTFIT, null], 'awake it is asked every time');
  assert.deepEqual(night.send(at('07:00'), 'yes', { wakes: '10:00' }), [FOLLOWS.WAKE_TIME, null]);
  assert.deepEqual([night.entry.since, night.entry.wakeQuestions], [at('23:30'), 2], 'the same sleep');
  assert.deepEqual(night.send(at('07:30'), 'yes'), [FOLLOWS.OUTFIT, at('10:00')]);
  assert.deepEqual(night.send(at('08:00'), 'yes'), [FOLLOWS.NOTHING, at('10:00')], 'only once');
});

test('the outfit is asked once for each time that the Kin falls asleep, and no unclear answer is one (story 86)', () => {
  const night = kin();
  night.send(at('23:15'), 'yes', { wakes: '07:30' });
  const followed = [['00:15', 'yes'], ['01:15', 'no'], ['02:15', 'yes'], ['02:30', 'yes'], ['03:15', 'no'], ['03:30', null], ['04:15', 'yes'], ['04:30', null], ['05:15', 'yes']]
    .map(([slot, said]) => night.send(at(slot), said)[0]);
  const { OUTFIT, NOTHING } = FOLLOWS;
  assert.deepEqual(followed, [OUTFIT, OUTFIT, OUTFIT, NOTHING, OUTFIT, OUTFIT, OUTFIT, NOTHING, NOTHING]);
  assert.deepEqual([night.entry.since, night.entry.wakeQuestions], [at('23:15'), 1]);
});

test('90 minutes after its end it is the same sleep, and later another one (story 12)', () => {
  const awake = sleepAfter(sleepAfter(null, 'yes', at('23:15')), 'no', at('00:15'));
  const again = sleepAfter(awake, 'no', at('01:15'));
  for (const last of [awake, again]) {
    assert.equal(sleepAfter(last, 'yes', at('01:45')).since, at('23:15'));
    assert.deepEqual(sleepAfter(last, 'yes', at('02:00')), sleepAfter(null, 'yes', at('02:00')), 'nothing of the old one stays');
  }
});

test('the 90 minutes count from the hour of waking up, not from the no that came later (story 57)', () => {
  const night = resting();
  night.send(at('13:45', 23), 'no');
  assert.deepEqual(slept(night), [at('23:15'), at('07:30')]);
  assert.deepEqual(sleepAfter(night.entry, 'yes', at('14:45', 23)), sleepAfter(null, 'yes', at('14:45', 23)));
  const early = sleepAfter({ ...sleepAfter(null, 'yes', at('06:15')), wakeAt: at('07:20') }, 'no', at('07:30'));
  assert.equal(early.until, at('07:20'));
  assert.deepEqual([at('08:45'), at('09:00')].map((slot) => sleepAfter(early, 'yes', slot).since), [at('06:15'), at('09:00')]);
});

test('after a no without a known sleep, a yes always begins one', () => {
  const awake = sleepAfter(null, 'no', at('23:00'));
  assert.deepEqual(sleepAfter(awake, 'yes', at('23:15')), sleepAfter(null, 'yes', at('23:15')));
});

test('still asleep at the hour: it is asked again, and the next yes makes a new rest (story 13)', () => {
  const night = resting();
  assert.deepEqual(night.send(at('07:30'), 'yes', { wakes: '09:00' }), [FOLLOWS.WAKE_TIME, null]);
  assert.deepEqual([night.entry.wakeAt, night.entry.wakeQuestions], [at('09:00'), 2]);
  assert.deepEqual(night.send(at('08:30'), 'yes'), [FOLLOWS.NOTHING, at('09:00')], 'the outfit was asked at 00:15');
  night.send(at('09:00'), 'no');
  assert.deepEqual(slept(night), [at('23:15'), at('09:00')]);
});

test('an hour that is over at a yes was wrong: it is gone', () => {
  const night = resting();
  night.send(at('07:30'), 'yes', { wakes: 'unknown' });
  assert.equal(night.entry.wakeAt, null);
  night.send(at('08:30'), 'no');
  assert.deepEqual(slept(night), [at('23:15'), at('08:30')]);
});

test('no usable hour: three questions in one sleep, then the outfit once, then nothing (stories 14 and 16)', () => {
  const night = kin();
  const followed = ['23:15', '00:15', '01:15', '02:15', '03:15', '04:15'].map((time) => night.send(at(time), 'yes', { wakes: '25:00' }));
  const { WAKE_TIME, OUTFIT, NOTHING } = FOLLOWS;
  assert.deepEqual(followed, [WAKE_TIME, WAKE_TIME, WAKE_TIME, OUTFIT, NOTHING, NOTHING].map((follows) => [follows, null]));
  assert.equal(night.entry.wakeQuestions, 3);
});

test('a question about the hour that did not get through does not count (story 35)', () => {
  const entry = sleepAfter(null, 'yes', at('23:15'));
  const next = sleepAfter(entry, 'yes', at('00:15'));
  assert.deepEqual([whatFollows(next, 'yes', TZ), next.wakeQuestions], [FOLLOWS.WAKE_TIME, 0]);
});

test('a nap (story 15), and one yes by mistake (story 20)', () => {
  const nap = kin();
  nap.send(at('14:15'), 'yes', { wakes: '15:00' });
  assert.deepEqual(nap.send(at('15:15'), 'no'), [FOLLOWS.OUTFIT, null]);
  assert.deepEqual(slept(nap), [at('14:15'), at('15:00')]);
  const mistake = kin();
  mistake.send(at('15:15'), 'yes', { wakes: '23:00' });
  assert.deepEqual(mistake.send(at('16:15'), 'no'), [FOLLOWS.OUTFIT, null]);
  assert.deepEqual(slept(mistake), [at('15:15'), at('16:15')]);
});

test('the end is the hour of waking up only when it is after the last yes and not after now', () => {
  const end = (wakeAt) => sleepAfter({ ...sleepAfter(null, 'yes', at('06:30')), wakeAt }, 'no', at('08:30')).until;
  assert.deepEqual([at('06:15'), at('06:30'), at('06:31'), at('08:30'), at('08:31'), null].map(end),
    [at('08:30'), at('08:30'), at('06:31'), at('08:30'), at('08:30'), at('08:30')]);
});

test('a clock that steps back between a yes and a no: the sleep never ends before it began', () => {
  const asleep = sleepAfter(null, 'yes', at('23:15'));
  assert.deepEqual(slept({ entry: sleepAfter(asleep, 'no', at('23:00')) }), [at('23:15'), at('23:15')]);
  const confirmed = { ...asleep, checkedAt: at('22:45'), wakeAt: at('23:00') }; // it stepped back before the last yes too
  assert.deepEqual(slept({ entry: sleepAfter(confirmed, 'no', at('23:00')) }), [at('23:15'), at('23:15')]);
});

test('no clear answer: as it was, not confirmed; the next yes begins the rest (story 19)', () => {
  for (const said of UNCLEAR) {
    const night = kin();
    night.send(at('23:15'), 'yes', { wakes: '07:30' });
    const before = night.entry;
    assert.deepEqual(night.send(at('00:15'), said), [FOLLOWS.NOTHING, null]);
    assert.deepEqual(night.entry, { ...before, status: 'unconfirmed' });
    assert.deepEqual(night.send(at('01:15'), 'yes'), [FOLLOWS.OUTFIT, at('07:30')]);
    assert.equal(night.entry.status, 'confirmed');
    assert.equal(sleepAfter(null, said, at('23:15')), null, 'nothing saved, nothing known');
    assert.equal(whatFollows(null, said, TZ), FOLLOWS.OUTFIT);
  }
});

test('a Kin that never says that it sleeps: the outfit every time, and nothing is told (story 21)', () => {
  const day = kin();
  for (const [time, said] of [['12:15', null], ['13:15', 'no'], ['14:15', LEFT_OUT], ['15:15', 'no']]) {
    assert.deepEqual(day.send(at(time), said), [FOLLOWS.OUTFIT, null]);
    assert.equal(day.told(at(time)), null);
  }
  assert.deepEqual(day.entry, { ...sleepAfter(null, 'no', at('15:15')), since: null, until: null, isOutfitAsked: false });
});

test('Play in the night, and the Kin still sleeps: it rests again at once, without the outfit (story 24)', () => {
  assert.deepEqual(resting().send(at('03:15'), 'yes'), [FOLLOWS.NOTHING, at('07:30')]);
});

test('a pause until after the hour, or a run that was cut off before the sleep was saved (stories 26, 42 and 43)', () => {
  const night = resting();
  night.send(at('09:15'), 'no');
  assert.deepEqual(slept(night), [at('23:15'), at('07:30')]);
  const cut = kin();
  cut.send(at('23:15'), 'yes', { wakes: '07:30' }); // the yes of 00:15 was never saved
  cut.send(at('07:30'), 'no');
  assert.deepEqual(slept(cut), [at('23:15'), at('07:30')]);
  assert.deepEqual(kin().send(at('00:15'), 'yes', { wakes: '07:30' }), [FOLLOWS.WAKE_TIME, null], 'nothing of 23:15 was saved');
});

test('the saved sleep counts until 12 hours after the last clear answer, or after the hour of waking up', () => {
  const asleep = sleepAfter(null, 'yes', at('23:15'));
  assert.equal(sleepNow(asleep, plus(at('23:15'), 12 * 60 - 1)), asleep);
  assert.equal(sleepNow(asleep, plus(at('23:15'), 12 * 60)), null);
  assert.equal(sleepNow(sleepAfter(asleep, null, at('10:15')), at('11:15')), null, 'an answer that is not clear is not one of them');
  const { entry } = resting();
  assert.equal(sleepNow(entry, new Date(plus(at('07:30'), 12 * 60 - 1))), entry, 'a Date too');
  assert.equal(sleepNow(entry, plus(at('07:30'), 12 * 60)), null);
  const awake = sleepAfter(sleepAfter(entry, 'no', at('07:30')), 'no', at('10:15'));
  assert.equal(sleepNow(awake, at('22:14', 23)), awake, 'the later of the two');
  assert.equal(sleepNow(awake, at('22:15', 23)), null);
  assert.equal(sleepNow(null, at('23:15')), null);
  assert.equal(sleepNow(undefined, at('23:15')), null);
});

test('Play two days later: the old sleep is as if it were not there (story 31)', () => {
  const night = resting();
  const later = '2026-12-25T10:15:00.000Z';
  assert.equal(night.told(later), null);
  assert.deepEqual(night.send(later, 'no'), [FOLLOWS.OUTFIT, null]);
  assert.deepEqual(night.entry, sleepAfter(null, 'no', later));
});

test('an answer from a clock that was ahead does not count (story 48)', () => {
  const asleep = sleepAfter(null, 'yes', at('23:15'));
  assert.equal(sleepNow(asleep, at('23:00')), asleep);
  assert.equal(sleepNow(asleep, at('22:59')), null);
  assert.equal(ANSWER_AHEAD_MAX_MS, AHEAD_MAX * 60000, 'as the clock judges its own times');
});

test('without a known time zone the hour is not asked, and there is no rest (story 46)', () => {
  const night = kin(null, null);
  assert.deepEqual(night.send(at('23:15'), 'yes'), [FOLLOWS.OUTFIT, null]);
  assert.deepEqual(night.send(at('00:15'), 'yes'), [FOLLOWS.NOTHING, null]);
  night.send(at('07:30'), 'no');
  assert.equal(night.told(at('07:45')), null);
});

test('a sleep that could not be saved: a yes is followed by nothing, and the rest as always (story 39)', () => {
  assert.equal(whatFollows(null, 'yes', TZ), FOLLOWS.NOTHING);
  assert.equal(whatFollows(null, 'no', TZ), FOLLOWS.OUTFIT);
  assert.equal(restAfter(null, 'yes', at('00:15'), TZ), null);
});

test('only an hour that is still to come gives a rest', () => {
  const asleep = (wakeAt) => ({ ...sleepAfter(null, 'yes', at('23:15')), wakeAt });
  assert.equal(restAfter(asleep(at('00:15')), 'yes', at('00:15'), TZ), null);
  assert.equal(restAfter(asleep(at('00:16')), 'yes', at('00:15'), TZ), at('00:16'));
  assert.equal(restAfter(asleep(null), 'yes', at('00:15'), TZ), null);
  for (const said of ['no', ...UNCLEAR]) assert.equal(restAfter(asleep(at('07:30')), said, at('00:15'), TZ), null);
});

test('without a known time zone there is no rest, also with an hour that was saved before (story 58)', () => {
  const night = kin();
  night.send(at('23:15'), 'yes', { wakes: '07:30' });
  for (const tz of [null, '']) assert.equal(restAfter(night.entry, 'yes', at('00:15'), tz), null);
  const lost = kin(night.entry, null);
  assert.deepEqual(lost.send(at('00:15'), 'yes'), [FOLLOWS.OUTFIT, null]);
  assert.deepEqual(kin(lost.entry).send(at('01:15'), 'yes'), [FOLLOWS.NOTHING, at('07:30')], 'the zone is back');
});

test('the outfit is noted as asked in a sleep, never while the Kin is awake', () => {
  const asleep = sleepAfter(null, 'yes', at('23:15'));
  assert.deepEqual(withOutfitAsked(asleep), { ...asleep, isOutfitAsked: true });
  const awake = sleepAfter(asleep, 'no', at('00:15'));
  assert.equal(withOutfitAsked(awake), awake);
  assert.equal(withOutfitAsked(null), null);
});

const DREAM = { said: 'yes', text: 'I was walking on a beach' };

test('the dream belongs to a sleep: it stays while the same one goes on, and a new one begins without', () => {
  const awake = withDream(sleepAfter(sleepAfter(null, 'yes', at('23:15')), 'no', at('03:15')), DREAM);
  assert.deepEqual(awake.dream, DREAM);
  for (const said of ['yes', 'no', ...UNCLEAR]) assert.deepEqual(sleepAfter(awake, said, at('04:15')).dream, DREAM, String(said));
  const over = sleepAfter(sleepAfter(awake, 'yes', at('04:15')), 'no', at('07:30'));
  assert.deepEqual([slept({ entry: over }), over.dream], [[at('23:15'), at('07:30')], DREAM]);
  assert.equal(sleepAfter(over, 'yes', at('09:15')).dream, null);
  assert.equal(sleepAfter(null, 'no', at('09:15')).dream, null);
});

test('the dream from before is saved with the yes that begins a sleep, and stays until the next one', () => {
  const [night, other] = [{ text: 'a beach', until: at('07:30') }, { text: 'a wood', until: at('08:30') }];
  const awake = sleepAfter(sleepAfter(null, 'yes', at('23:15')), 'no', at('07:30'));
  for (const said of ['no', ...UNCLEAR]) assert.equal(sleepAfter(awake, said, at('08:30'), night).earlierDream, null, String(said));
  assert.equal(sleepAfter(awake, 'yes', at('08:30'), night).earlierDream, null, 'the same sleep goes on');
  const nap = sleepAfter(awake, 'yes', at('09:15'), { ...night, isEarlier: false });
  assert.deepEqual(nap, { ...sleepAfter(null, 'yes', at('09:15')), earlierDream: night }, 'only what is saved of it');
  for (const said of ['yes', 'no', ...UNCLEAR]) assert.deepEqual(sleepAfter(nap, said, at('10:15'), other).earlierDream, night, String(said));
  const over = sleepAfter(nap, 'no', at('10:15'));
  assert.deepEqual(sleepAfter(over, 'yes', at('12:15', 23), other).earlierDream, other);
  assert.equal(sleepAfter(over, 'yes', at('12:15', 23), null).earlierDream, null);
});

test('the questions about the dream are counted by sleep, and a reply keeps the count', () => {
  const awake = sleepAfter(sleepAfter(null, 'yes', at('23:15')), 'no', at('03:15'));
  assert.equal(awake.dreamQuestions, 0);
  const asked = withDreamAsked(withDreamAsked(awake));
  assert.deepEqual(asked, { ...awake, dreamQuestions: 2 });
  assert.equal(withDream(asked, DREAM).dreamQuestions, 2);
  for (const said of ['yes', 'no', ...UNCLEAR]) assert.equal(sleepAfter(asked, said, at('04:45')).dreamQuestions, 2, String(said));
  assert.equal(sleepAfter(asked, 'yes', at('05:00')).dreamQuestions, 0, 'another sleep');
});

test('a no is followed by the dream when it is due, and by the outfit otherwise; no other answer is', () => {
  const asleep = sleepAfter(null, 'yes', at('23:15'));
  const awake = sleepAfter(asleep, 'no', at('07:30'));
  assert.equal(whatFollows(awake, 'no', TZ, true), FOLLOWS.DREAM);
  assert.equal(whatFollows(awake, 'no', null, true), FOLLOWS.DREAM, 'also without a known time zone (story 36)');
  assert.equal(whatFollows(awake, 'no', TZ, false), FOLLOWS.OUTFIT);
  for (const said of UNCLEAR) {
    assert.equal(whatFollows(sleepAfter(awake, said, at('08:30')), said, TZ, true), FOLLOWS.OUTFIT, 'awake, but it did not say so now (story 15)');
    assert.equal(whatFollows(sleepAfter(asleep, said, at('00:15')), said, TZ, true), FOLLOWS.NOTHING);
  }
  assert.equal(whatFollows(asleep, 'yes', TZ, true), FOLLOWS.WAKE_TIME);
  assert.equal(whatFollows({ ...asleep, wakeAt: at('07:30') }, 'yes', TZ, true), FOLLOWS.OUTFIT);
});

test('no answer changes the entry it was given', () => {
  const { entry } = resting();
  const before = JSON.stringify(entry);
  for (const said of ['yes', 'no', ...UNCLEAR]) sleepAfter(entry, said, at('07:30'));
  withWakeTime(entry, at('09:00'));
  withDream(entry, DREAM);
  withDreamAsked(entry);
  assert.equal(JSON.stringify(entry), before);
});

test('sleep.json: missing is none, damaged is said to be damaged', () => {
  assert.deepEqual(readSleeps(null), { v: 1, sleeps: {} });
  const file = (entry) => JSON.stringify({ v: 1, sleeps: { k1: entry } });
  const night = resting();
  const asleep = night.entry;
  const again = sleepAfter(asleep, null, at('07:30'));
  night.send(at('07:30'), 'no');
  const told = [DREAM, { said: 'no', text: null }, { said: 'unknown', text: null }].map((dream) => withDream(night.entry, dream));
  for (const good of [asleep, again, night.entry, sleepAfter(null, 'no', at('12:15')), ...told, withDream(asleep, DREAM), { ...asleep, earlierDream: { text: 'a beach', until: at('07:30') } }]) assert.deepEqual(readSleeps(file(good)).sleeps.k1, good);
  const wrong = [{ isAsleep: 'yes' }, { status: 'changed' }, { checkedAt: null }, { since: null }, { since: 'soon' }, { until: at('07:30') },
    { wakeAt: '07:30' }, { wakeQuestions: -1 }, { wakeQuestions: null }, { isOutfitAsked: undefined }, { dream: undefined }, { dream: 'a beach' },
    { dreamQuestions: undefined }, { dreamQuestions: null }, { dreamQuestions: -1 },
    ...[undefined, 'a beach', {}, { text: 'a beach' }, { text: '', until: at('07:30') }, { text: null, until: at('07:30') }, { text: 'a beach', until: null },
      { text: 'a beach', until: '07:30' }].map((earlierDream) => ({ earlierDream })),
    ...[{}, { said: 'yes' }, { said: 'yes', text: null }, { said: 'yes', text: '' }, { said: 'no', text: 'a beach' }, { said: 'unknown', text: 'a beach' },
      { said: 'no' }, { said: 'maybe', text: null }, { said: null, text: null }].map((dream) => ({ dream }))].map((fields) => ({ ...asleep, ...fields }));
  const wrongAwake = [{ since: null }, { until: null }].map((fields) => ({ ...night.entry, ...fields }));
  for (const text of ['', '{"v":1,', '{}', '{"v":2,"sleeps":{}}', '{"v":1,"sleeps":[]}', file(null), ...[...wrong, ...wrongAwake].map(file)]) {
    assert.throws(() => readSleeps(text), DamagedFile, text);
  }
});
