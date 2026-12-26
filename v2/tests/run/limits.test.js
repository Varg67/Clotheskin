// The times of a run fit into each other, and into what kin.json asks Kindroid for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ASK, CALL_MAX_MS, EVENT_MAX_MS, LAST_END_MS, LAST_END_TEST_MS, LAST_READ_MS, LAST_SAVE_MS, LAST_TAKE_BACK_MS, NOTE, NOTE_MARGIN_MS,
  RETRY_AFTER_MAX_MS, RUN_MAX_MS, SLEEP_WAIT_MS, TAKE_BACK_MAX_MS, TEST, WATCHDOG_MS, WATCHDOG_TEST_MS,
} from '../../run/limits.js';
import { INTERVALS, LOCKED_WAIT, SLOT_MIN, WAITS, WAITS_UPDATING } from '../../src/core/clock/config.js';
import { NOTE_WAIT_MAX_MS } from '../../src/core/communication/config.js';
import { SAVE_EVERY_MS } from '../../src/core/kindroid.js';
import { SLOW_REPLY_MS, TEST_GAP_MS } from '../../src/core/connection/config.js';
import { MINUTE_MS } from '../../src/core/time.js';
import { CUT_OFF_MS } from '../../src/screen/config.js';

const manifest = JSON.parse(readFileSync(new URL('../../kin.json', import.meta.url), 'utf8'));

test('kin.json starts the app at every slot, and asks for the time that a run counts with', () => {
  assert.deepEqual(manifest.triggers.map(({ on, cron }) => [on, cron]), [['schedule', `*/${SLOT_MIN} * * * *`]]);
  assert.equal(manifest.run.timeout, `${RUN_MAX_MS / MINUTE_MS}m`);
});

test('every interval and every wait is a whole number of slots', () => {
  for (const minutes of [...INTERVALS, ...WAITS, ...WAITS_UPDATING, LOCKED_WAIT]) assert.equal(minutes % SLOT_MIN, 0, String(minutes));
  assert.equal(NOTE_WAIT_MAX_MS, LOCKED_WAIT * MINUTE_MS, 'a note waits as long as the clock at most');
});

test('whatever starts at the latest moment still ends before the next one', () => {
  const fits = (from, roomMs, to, why) => assert.ok(from + roomMs <= to, `${why}: ${from} + ${roomMs} > ${to}`);
  fits(ASK.UNTIL_MS, 1, LAST_READ_MS, 'after a reply the settings are read again');
  fits(LAST_READ_MS, CALL_MAX_MS, LAST_SAVE_MS, 'a save after a read');
  fits(LAST_SAVE_MS, CALL_MAX_MS + 1, WATCHDOG_MS, 'the last save before the watchdog');
  fits(WATCHDOG_MS, SAVE_EVERY_MS, LAST_END_MS, 'a second kin end');
  fits(LAST_END_MS, CALL_MAX_MS + 5000, RUN_MAX_MS, 'the last kin end before Kindroid ends the run');
  fits(NOTE.START_MS, SAVE_EVERY_MS, NOTE.READ_MS, 'a second read before a note');
  fits(NOTE.READ_MS, CALL_MAX_MS, NOTE.SAVE_MS, 'the save before a note');
  fits(NOTE.SAVE_MS, CALL_MAX_MS, NOTE.TELL_MS, 'the note');
  fits(NOTE.TELL_MS, CALL_MAX_MS, LAST_SAVE_MS, 'the save after a note');
  fits(NOTE.TELL_MS + CALL_MAX_MS - NOTE.START_MS, 0, NOTE_MARGIN_MS, 'the margin of a note covers its calls');
  fits(ASK.MIN_MS, 0, ASK.MAX_MS, 'a question');
  fits(ASK.MAX_MS, 0, ASK.UNTIL_MS, 'the longest question');
  fits(LAST_TAKE_BACK_MS, 500, ASK.UNTIL_MS - ASK.MIN_MS, 'the question after a take-back');
  fits(TAKE_BACK_MAX_MS, 0, CALL_MAX_MS, 'no call of a take-back gets more time than any other');
  fits(2 * CALL_MAX_MS + TAKE_BACK_MAX_MS, 55000, ASK.UNTIL_MS, 'a reply after a slow beginning and a take-back');
  fits(SLEEP_WAIT_MS, 1, CALL_MAX_MS, 'sleep.json, read beside files that take the longest, is over with them');
  fits(RETRY_AFTER_MAX_MS, 0, CALL_MAX_MS, 'a wait that Kindroid asks for');
});

test('the panel calls a send cut off only when no run can still be alive', () => {
  assert.ok(CUT_OFF_MS > RUN_MAX_MS);
});

test('the test with the Kin is over within its minute, so long before the next start', () => {
  assert.ok(EVENT_MAX_MS + 2 * (CALL_MAX_MS + SAVE_EVERY_MS) + TEST.MIN_MS < TEST.UNTIL_MS, 'also after a slow list of Kins, twice');
  assert.ok(TEST.MAX_MS <= TEST.UNTIL_MS && TEST.UNTIL_MS < WATCHDOG_TEST_MS);
  assert.ok(WATCHDOG_TEST_MS + SAVE_EVERY_MS <= LAST_END_TEST_MS, 'a second kin end');
  assert.ok(LAST_END_TEST_MS + CALL_MAX_MS <= MINUTE_MS && MINUTE_MS < TEST_GAP_MS);
  assert.ok(SLOW_REPLY_MS < TEST.UNTIL_MS, 'a slow reply is still a reply');
});
