import test from 'node:test';
import assert from 'node:assert/strict';
import { REST_MAX } from '../../../src/core/clock/config.js';
import { wakeTime } from '../../../src/core/sleep/wake-time.js';

const TZ = 'America/Sao_Paulo'; // 3 hours behind UTC, all year
const SLOT = '2026-12-23T02:15:00.000Z'; // 23:15
const from = (slot, tz) => (text) => wakeTime(text, { slot, tz, maxMin: REST_MAX });
const tonight = from(SLOT, TZ);
const HALF_PAST_SEVEN = '2026-12-23T10:30:00.000Z';

test('an hour with minutes counts, also with AM or PM', () => {
  for (const text of ['7:30', '07:30', '07:30 AM', '7:30am', '7:30 am', '07:30\u202fAM']) assert.equal(tonight(text), HALF_PAST_SEVEN, text);
  assert.equal(tonight('12:15 AM'), '2026-12-23T03:15:00.000Z');
  assert.equal(tonight('00:15'), '2026-12-23T03:15:00.000Z');
  assert.equal(tonight('00:15 am'), '2026-12-23T03:15:00.000Z');
  const nap = from('2026-12-22T17:15:00.000Z', TZ); // 14:15
  for (const text of ['15:00', '3:00 PM', '03:00 pm', '15:00 PM']) assert.equal(nap(text), '2026-12-22T18:00:00.000Z', text);
  assert.equal(from('2026-12-22T14:15:00.000Z', TZ)('12:00 PM'), '2026-12-22T15:00:00.000Z', 'noon');
});

test('an h for the colon, seconds, a.m. with full stops and a full stop at the end do no harm', () => {
  for (const text of ['7h30', '07h30', '07:30:00', '7:30:59', '07:30.', '07h30.', '7:30 a.m.', '7:30 A.M.', '7:30a.m.', '7:30 a.m', '07:30 AM.', '07:30:00 am']) {
    assert.equal(tonight(text), HALF_PAST_SEVEN, text);
  }
  const evening = from('2026-12-22T17:15:00.000Z', TZ); // 14:15
  for (const text of ['3:20 p.m.', '3h20 PM', '15h20', '15:20:00', '15:20 P.M.']) assert.equal(evening(text), '2026-12-22T18:20:00.000Z', text);
});

test('with AM or PM the minutes may be missing', () => {
  for (const text of ['7 AM', '07 am', '7am', '7 a.m.', '7 AM.']) assert.equal(tonight(text), '2026-12-23T10:00:00.000Z', text);
  assert.equal(tonight('12 AM'), '2026-12-23T03:00:00.000Z', 'midnight');
  const nap = from('2026-12-22T17:15:00.000Z', TZ);
  for (const text of ['3 PM', '15 PM', '3 p.m.']) assert.equal(nap(text), '2026-12-22T18:00:00.000Z', text);
  for (const text of ['7', '07', '7.', '7h', '7:', '19 AM', '0 PM', '25 PM', '24 PM']) assert.equal(tonight(text), null, text);
});

test('anything else is not used: no guess', () => {
  for (const text of [null, '', 'unknown', '7', '07', '0730', '7 30', '07-30', '07h', '07H', '7h AM', '730 AM', '07.30', 'in the morning', '07:30 or 08:00', '07:30:60', '07:30:0', '07:30:00:00', '7:3', '7:60',
    '24:00', '25:00', '99:30', '007:30', '19:30 a.m.', '19:30 AM', '0:30 PM', '٠٧:٣٠']) assert.equal(tonight(text), null, String(text));
});

test('words around the hour do no harm (story 66)', () => {
  for (const text of ['about 07:30', 'around 07:30', 'at 07:30', '~07:30', 'tomorrow 07:30', '07:30 tomorrow', '07:30 (alarm)', 'Wednesday, 07:30', '07:30, alarm', 'alarm: 07:30!', '[07:30]', '07:30..', '-7:30', '07:30\n',
    '07:30 XM', '07:30 a', '07:30 m', '7:30 in the morning', 'I am up at 7:30 am.', '7:30 a.m. tomorrow', '7:30am, I think', 'às 07:30', 'about 7h30.', '07H30', '7H30 am', '07:30h', '07:30H.', '07:30h (alarm)', '7:30h AM', '07:30:00h', '07:30 amazing', '07:30 a m', '7:30 a. m.']) {
    assert.equal(tonight(text), HALF_PAST_SEVEN, text);
  }
  assert.equal(tonight('about 7 AM, alarm'), '2026-12-23T10:00:00.000Z');
  assert.equal(from('2026-12-22T17:15:00.000Z', TZ)('until 3:20 p. m.'), '2026-12-22T18:20:00.000Z', 'never the morning');
});

test('the same time in more than one form is one time', () => {
  for (const text of ['07:30 (7:30 AM)', '7:30 AM = 07:30', '07:30, 7h30, 07:30:00']) assert.equal(tonight(text), HALF_PAST_SEVEN, text);
  assert.equal(tonight('07:00 (7 AM)'), '2026-12-23T10:00:00.000Z');
});

test('two times, another number, or a time that no clock shows: no guess', () => {
  for (const text of ['07:00-07:30', '07:00 - 07:30', 'between 07:00 and 07:30', '7 or 07:30', '07:30 or 8', 'in 8 hours', '8 hours, 07:30', '5 to 07:00', '7.30', '07.30 (07:30)', '2026-12-23 07:30', '23/12 07:30', '07:30 on the 23rd',
    '25:00 or 07:30', '07:30 (19:30 AM)', '07:30 (7:30 PM)', '07:30 (0730)', '07:30.15', '7 amazing', 'x07:30', '07:30x', '07:30hs', '07:30hh', 'h07:30', '07:30+01:00', '07:30 ½', '07:30 AM 7', 'at 7']) assert.equal(tonight(text), null, text);
  const startedAt = performance.now();
  for (const part of ['7', '7 ', '07:30 ', '07:30:', '7 a.', '7' + ' '.repeat(50), ':']) tonight(part.repeat(4000).slice(0, 4000));
  assert.ok(performance.now() - startedAt < 1000);
});

test('it is the next time that hour comes, less than 12 hours away', () => {
  assert.equal(tonight('23:16'), '2026-12-23T02:16:00.000Z');
  assert.equal(tonight('07:20'), '2026-12-23T10:20:00.000Z', 'not only quarter hours');
  assert.equal(tonight('11:14'), '2026-12-23T14:14:00.000Z');
  for (const text of ['11:15', '11:16', '13:14', '23:14', '23:15']) assert.equal(tonight(text), null, `${text}: 12 hours or more, or now`);
  assert.equal(wakeTime('07:30', { slot: SLOT, tz: TZ, maxMin: 60 }), null, 'the limit is given');
});

test('the afternoon written as on a dial is not used for a nap: read as the night it is always too far (story 54)', () => {
  for (let quarter = 0; quarter < 48; quarter += 1) { // naps that begin from 12:00 to 23:45, until 5 minutes to 4 hours later
    const slot = new Date(Date.parse('2026-12-22T12:00:00.000Z') + quarter * 15 * 60000).toISOString();
    for (let minutes = 5; minutes <= 240; minutes += 5) {
      const [hour, minute] = new Date(Date.parse(slot) + minutes * 60000).toISOString().slice(11, 16).split(':').map(Number);
      if (hour > 12) assert.equal(from(slot, 'UTC')(`${hour - 12}:${String(minute).padStart(2, '0')}`), null, `${slot}, ${minutes} minutes`);
    }
  }
});

test('without a known time zone there is no hour', () => {
  for (const tz of [null, '', 'Mars/Base']) assert.equal(from(SLOT, tz)('07:30'), null, String(tz));
});

test('zones that are not whole hours away', () => {
  assert.equal(from('2026-12-22T17:30:00.000Z', 'Asia/Kathmandu')('07:30'), '2026-12-23T01:45:00.000Z');
  assert.equal(from('2026-12-23T02:45:00.000Z', 'America/St_Johns')('07:30'), '2026-12-23T11:00:00.000Z');
});

test('a night in which the clock goes forward: the hour on the wall, one hour of sleep less', () => {
  const lisbon = from('2026-03-28T23:15:00.000Z', 'Europe/Lisbon'); // 01:00 becomes 02:00
  assert.equal(lisbon('07:30'), '2026-03-29T06:30:00.000Z');
  assert.equal(lisbon('00:59'), '2026-03-29T00:59:00.000Z');
  for (const skipped of ['01:00', '01:01', '01:30', '01:59', '02:00']) assert.equal(lisbon(skipped), '2026-03-29T01:00:00.000Z', skipped);
  assert.equal(lisbon('02:01'), '2026-03-29T01:01:00.000Z');
  assert.equal(lisbon('12:14'), '2026-03-29T11:14:00.000Z', 'the 12 hours are those that pass');
  assert.equal(lisbon('12:15'), null);
  assert.equal(from('2026-10-03T13:15:00.000Z', 'Australia/Lord_Howe')('02:15'), '2026-10-03T15:30:00.000Z', 'a change of half an hour');
  assert.equal(from('2026-09-06T02:15:00.000Z', 'America/Santiago')('00:30'), '2026-09-06T04:00:00.000Z', 'a change at midnight');
});

test('a night in which the clock goes back: one hour of sleep more, and of an hour that comes twice the first', () => {
  const newYork = from('2026-11-01T03:15:00.000Z', 'America/New_York'); // 02:00 becomes 01:00
  assert.equal(newYork('07:30'), '2026-11-01T12:30:00.000Z');
  assert.equal(newYork('01:00'), '2026-11-01T05:00:00.000Z');
  assert.equal(newYork('01:59'), '2026-11-01T05:59:00.000Z');
  assert.equal(newYork('02:00'), '2026-11-01T07:00:00.000Z');
  assert.equal(newYork('10:14'), '2026-11-01T15:14:00.000Z');
  assert.equal(newYork('10:15'), null);
  const between = from('2026-11-01T05:45:00.000Z', 'America/New_York'); // 01:45, the first time
  assert.equal(between('01:30'), '2026-11-01T06:30:00.000Z', 'it is still to come once more');
});
