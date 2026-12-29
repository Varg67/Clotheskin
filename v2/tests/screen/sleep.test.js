// The panel while the Kin sleeps, by the stories of docs/guides/cenarios-sono.md: Kin asleep since 23:15, waking up at 07:30,
// and a rest that began at 00:15. The card itself is tested in screen.browser.cjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readState } from '../../src/core/clock/records.js';
import { lightOf } from '../../src/core/connection/light.js';
import { sleepAfter } from '../../src/core/sleep/sleep.js';
import { settings as settingsOf } from '../helpers/clock.js';
import { unreadReply, unsavedReply, unsavedSleep } from '../../src/screen/last-reply.js';
import { costsText, describe } from '../../src/screen/texts.js';
import { countdownText, timesIn } from '../../src/screen/times.js';
import { canPlaySooner, factsOf, nextSend, stateNow } from '../../src/screen/view.js';

const eve = (time) => `2026-12-21T${time}:00.000Z`;
const at = (time) => `2026-12-22T${time}:00.000Z`;
const KIN = { id: 'k1', name: 'Isa' };
const reply = (fields, time = '00:16') => ({ kinId: 'k1', at: at(time), ms: 4000, text: JSON.stringify(fields) });
const RESTING = {
  tz: 'UTC', lastStartAt: at('00:15'), lastSlot: at('00:15'), restUntil: at('07:30'),
  reply: reply({ same_place: 'yes', place: 'bedroom', action: 'sleeping', asleep: 'yes' }),
  log: [{ slot: at('00:15'), at: at('00:15'), ms: 4000, result: 'ok', kinId: 'k1' }],
};
function view(moment, { settings, state, ...rest } = {}) {
  const now = Date.parse(moment);
  const shown = {
    settings: settingsOf({ intervalMin: 60, since: eve('22:02'), ...settings }), state: { ...readState(null), ...RESTING, ...state },
    kins: [KIN], kin: KIN, kinId: 'k1', isRunSaved: true, readAt: now, readFailed: false, ping: { ok: true, ms: 80, goodAt: now },
    now, ahead: 0, times: timesIn('UTC'), ...rest,
  };
  return { ...shown, state: stateNow(shown.state, shown) };
}
const said = (...args) => { const { title, sentence } = describe(view(...args)); return `${title}: ${sentence}`; };
const ASLEEP = 'Asleep: Isa is asleep. The app asks again at 07:30. To ask sooner, press Play.';

test('stories 49 and 61: while the app rests, the status says until when, without the day also before midnight', () => {
  assert.equal(said(at('03:00')), ASLEEP);
  assert.equal(said(at('03:00'), { kin: null, kins: null }), ASLEEP.replace('Isa', 'Your Kin'), 'before the list of Kins came');
  const before = { lastSlot: eve('23:30'), lastStartAt: eve('23:30') };
  assert.match(said(eve('23:40'), { settings: { intervalMin: 15 }, state: before }), / asks again at 07:30\. /);
  assert.match(said(eve('23:40'), { state: { ...before, restUntil: null } }), /^Running: Asks Isa at 22 Dec, 00:30/, 'the other words keep it');
});

test('the whole night: the same words and the same light every minute, and never a missing start', () => {
  for (let now = Date.parse(at('00:20')); now < Date.parse(at('07:30')); now += 60000) {
    const shown = view(new Date(now).toISOString());
    assert.equal(nextSend(shown), at('07:30'));
    assert.deepEqual([describe(shown).title, lightOf(factsOf(shown)).light], ['Asleep', 'green'], shown.times.time(now));
  }
  assert.match(said(at('07:31')), /^Starting: The 07:30 send/);
  assert.match(said(at('07:36')), /^No sign of a start: No sign of the 07:30 start/, 'the rest is over');
});

test('a lock, a problem and an unsaved choice go before the rest', () => {
  assert.match(said(at('03:00'), { kins: [], kin: null }), /^Kin not attached/);
  assert.match(said(at('03:00'), { savingSince: Date.parse(at('03:00')) }), /^Saving/);
  assert.match(said(at('03:00'), { state: { failures: 3, problem: 'slow' } }), /^Safety pause/);
});

test('stories 23, 28 and 29: Play, Stop and Play, or another Kin ends the rest, and the next quarter hour is shown', () => {
  assert.equal(canPlaySooner(view(at('03:05'))), true);
  const pressed = view(at('03:05'), { settings: { since: at('03:05') } });
  assert.equal(describe(pressed).sentence, 'Asks Isa at 03:15, then every 1 hour.');
  assert.equal(canPlaySooner(pressed), false, 'a second tap has nothing to do');
  assert.match(said(at('03:06'), { settings: { run: 'stopped' } }), /^Stopped: Nothing is sent\. Play starts a new count/);
});

test('stories 25, 26 and 27: Pause and the slider keep the rest, and the panel says what is true then', () => {
  assert.equal(said(at('03:05'), { settings: { run: 'paused' } }), 'Paused: Nothing is sent. The rhythm is kept: Play sends at 07:30.');
  assert.equal(said(at('09:05'), { settings: { run: 'paused' } }), 'Paused: Nothing is sent. Play sends at the next quarter hour.');
  assert.equal(said(at('03:20'), { settings: { changedAt: at('03:20') } }), ASLEEP);
  for (const intervalMin of [15, 30, 45]) assert.equal(said(at('03:05'), { settings: { intervalMin, changedAt: at('03:05') } }), ASLEEP);
});

test('a phone that is wrong goes by the time of Kindroid', () => {
  assert.equal(said(at('07:40'), { ahead: 20 * 60000 }), ASLEEP, 'at 07:20');
  assert.match(said(at('07:12'), { ahead: -20 * 60000 }), /^Starting/, 'at 07:32');
});

test('a rest further ahead than one can be was written by a wrong clock', () => {
  assert.doesNotMatch(said(at('03:00'), { state: { restUntil: '2026-12-25T07:30:00.000Z' } }), /^Asleep/);
});

test('a reply with only whether the Kin sleeps is no unreadable reply', () => {
  const unread = (fields) => unreadReply(view(at('00:20'), { state: { reply: reply(fields) } }));
  for (const asleep of ['yes', 'no']) assert.equal(unread({ asleep }), null, asleep);
  for (const fields of [{ asleep: 'unknown' }, { asleep: 'maybe' }, {}]) assert.ok(unread(fields), JSON.stringify(fields));
  const kitchen = { place: 'kitchen', since: eve('22:16'), checkedAt: eve('22:16'), status: 'confirmed', action: null, actionAt: null };
  const shown = view(at('00:20'), { state: { reply: reply({ asleep: 'yes' }) } });
  const file = (place) => ({ byKin: { k1: place }, readAt: shown.now });
  assert.ok(unsavedReply(shown, file(kitchen)), 'the place is not confirmed by it, and the run saves that');
  assert.equal(unsavedReply(shown, file({ ...kitchen, status: 'unconfirmed' })), null);
});

test('whether the sleep of the last reply was saved goes by the quarter hour of the send, once the run is over', () => {
  const first = sleepAfter(null, 'yes', eve('23:15'));
  const olds = { nothing: null, asleep: first, awake: sleepAfter(first, 'no', at('00:00')), 'too old': sleepAfter(null, 'yes', '2026-12-19T23:15:00.000Z') };
  for (const [name, old] of Object.entries(olds)) for (const asleep of ['yes', 'no', 'unknown', undefined]) {
    const shown = view(at('00:20'), { state: { reply: reply({ place: 'bedroom', asleep }) } });
    const unsaved = (saved, readAt = shown.now) => unsavedSleep(shown, { byKin: saved ? { k1: saved } : {}, readAt });
    const counted = name === 'too old' ? null : old;
    const now = sleepAfter(counted, asleep ?? 'left out', at('00:15')) ?? old;
    const told = `${name}, then ${asleep}`;
    assert.equal(unsaved(now), null, `${told}: it was saved`);
    assert.equal(unsaved(old) !== null, JSON.stringify(now) !== JSON.stringify(old), `${told}: when it was not`);
    assert.equal(unsaved(old, Date.parse(at('00:16'))), null, `${told}: the run may still save it`);
  }
  const later = view(at('01:20'), { state: { log: [{ slot: at('01:15'), at: at('01:15'), ms: 900, result: 'slow', kinId: 'k1' }, ...RESTING.log] } });
  assert.equal(unsavedSleep(later, { byKin: { k1: sleepAfter(first, 'yes', at('00:15')) }, readAt: later.now }), null, 'a send that failed since says nothing');
  const newer = sleepAfter(first, 'no', at('01:15'));
  assert.equal(unsavedSleep(view(at('01:16')), { byKin: { k1: newer }, readAt: Date.parse(at('01:16')) }), null, 'the file was read after a newer reply');
});

test('an hour of the sleep goes without its day for less than 24 hours, before and after it', () => {
  const { near } = timesIn('America/New_York');
  const hour = '2026-10-31T23:30:00.000Z'; // 19:30 there
  const after = (minutes) => near(hour, Date.parse(hour) + minutes * 60000);
  for (const minutes of [0, 1439, -1439]) assert.equal(after(minutes), '19:30', `${minutes} minutes later`);
  for (const minutes of [1440, -1440]) assert.equal(after(minutes), '31 Oct, 19:30', `${minutes} minutes later`);
  assert.equal(near('2026-11-01T04:10:00.000Z', '2026-11-02T04:30:00.000Z'), '1 Nov, 00:10', 'also within the one day of 25 hours');
});

test('the countdown of a night has hours, and seconds only within the last one', () => {
  assert.equal(countdownText(4.5 * 3600000 - 1000), 'in 4 h 29 min');
  assert.equal(countdownText(3600000), 'in 1 h 00 min');
  assert.equal(countdownText(3599000), 'in 59 min 59 s');
});

test('the foot of the panel says what a send asks, and that a night asks less', () => {
  assert.match(costsText(30), /^Each send asks your Kin two questions at most: where they are, what they are doing and if they are asleep, then what they are wearing, when they will wake up or what they dreamed\. Sending every 30 minutes makes about 96 questions a day, fewer when they sleep\. /);
  assert.doesNotMatch(costsText(null), /a day/);
});
