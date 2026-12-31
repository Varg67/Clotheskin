// The sentences of the panel, one state at a time. The page itself is tested in screen.browser.cjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { INTERVALS } from '../../src/core/clock/config.js';
import { PROBLEM, needsPerson } from '../../src/core/clock/failures.js';
import { readState } from '../../src/core/clock/records.js';
import { slotOf } from '../../src/core/clock/schedule.js';
import { readPlaces } from '../../src/core/place/place.js';
import { OFFLINE, createKindroid, failure, status } from '../helpers/fake-kindroid.js';
import { settings as settingsOf } from '../helpers/clock.js';
import { unreadReply, unsavedReply } from '../../src/screen/last-reply.js';
import { describe, logLine, noticeText } from '../../src/screen/texts.js';
import { countdownText, timesIn } from '../../src/screen/times.js';
import { nextSend, stateNow } from '../../src/screen/view.js';
import { CUT_OFF_MS, RUN_ENDS_MS } from '../../src/screen/config.js';
import { RUN_MAX_MS } from '../../run/limits.js';

const at = (time) => `2026-12-22T${time.length === 5 ? `${time}:00` : time}.000Z`;
const ms = (time) => Date.parse(at(time));
const KIN = { id: 'k1', name: 'Isa' };
function view(time, { settings, state, ...rest } = {}) {
  const shown = {
    settings: settingsOf(settings),
    state: { ...readState(null), lastSlot: at('10:00'), ...state },
    kins: [KIN], kin: KIN, kinId: 'k1', readAt: ms(time), readFailed: false, now: ms(time), ahead: 0, times: timesIn('UTC'), ...rest,
  };
  return { ...shown, state: stateNow(shown.state, shown) };
}
const said = (...args) => { const { title, sentence } = describe(view(...args)); return `${title}: ${sentence}`; };

test('screen/app.js is what the sources give', () => {
  execFileSync(process.execPath, [fileURLToPath(new URL('../../scripts/build-screen.mjs', import.meta.url)), '--check']);
});

test('two private names that clash stop the build of screen/app.js, and its check, and the file stays as it was', () => {
  const copy = mkdtempSync(join(tmpdir(), 'clotheskin-screen-'));
  try {
    for (const folder of ['src', 'scripts', 'screen']) cpSync(fileURLToPath(new URL(`../../${folder}`, import.meta.url)), join(copy, folder), { recursive: true });
    const [source, built] = [join(copy, 'src/core/sleep/sleep.js'), join(copy, 'screen/app.js')];
    const before = readFileSync(built, 'utf8');
    writeFileSync(source, `${readFileSync(source, 'utf8')}const isInShape = null;\n`); // the outfit has one too
    for (const how of [[], ['--check']]) {
      const build = () => execFileSync(process.execPath, [join(copy, 'scripts/build-screen.mjs'), ...how], { stdio: 'pipe' });
      assert.throws(build, /'isInShape' has already been declared/, how.join());
    }
    assert.equal(readFileSync(built, 'utf8'), before);
  } finally { rmSync(copy, { recursive: true }); }
});

test('the slider can offer every interval: it has one step', () => {
  const steps = INTERVALS.slice(1).map((minutes, i) => minutes - INTERVALS[i]);
  assert.ok(steps[0] > 0 && steps.every((step) => step === steps[0]), INTERVALS.join());
});

test('the panel waits for a run as long as the run may last', () => {
  assert.equal(RUN_ENDS_MS, RUN_MAX_MS);
  assert.ok(CUT_OFF_MS > RUN_MAX_MS);
});

test('running says when it asks next and how often', () => {
  assert.equal(said('10:05'), 'Running: Asks Isa at 10:30, then every 30 minutes.');
  assert.equal(said('09:51', { state: { lastSlot: null } }), 'Running: Asks Isa at 10:00, then every 30 minutes.');
});

test('a shorter interval counts from now, not from a quarter hour that passed', () => {
  const moved = { settings: { intervalMin: 15, changedAt: at('10:40') } };
  assert.match(said('10:41', moved), /^Running: Asks Isa at 10:45, then every 15 minutes/);
});

test('from the planned time to five minutes later it is starting, then it did not start', () => {
  assert.match(said('10:30'), /^Starting: The 10:30 send/);
  assert.match(said('10:35'), /^Starting/);
  assert.match(said('10:35:01'), /^No sign of a start: No sign of the 10:30 start\. The question goes out at the next start/);
});

test('an old reading never proves that something failed', () => {
  assert.match(said('13:00', { readAt: ms('10:20') }), /^Checking: Looking up whether the 10:30 send went out/);
  const sending = { slot: at('10:00'), at: at('10:01'), kinId: 'k1' };
  assert.match(said('13:00', { state: { sending }, readAt: ms('10:02') }), /^Checking: Looking up how the 10:01 send ended/);
  assert.match(said('10:02', { state: { sending } }), /^Waiting for the reply: The question went out at 10:01/);
});

test('while the readings fail nothing is looked up: it says since when the panel could not read', () => {
  const blind = (since) => `No answer: The panel could not read anything since ${since}. The app does not need this panel.`;
  const failing = (time) => ({ readAt: ms(time), readFailed: true });
  assert.match(said('10:29', failing('10:20')), /^Running: Asks Isa at 10:30/, 'the plan is still known');
  assert.match(said('10:35', failing('10:20')), /^Starting/);
  assert.equal(said('10:35:01', failing('10:20')), blind('10:20'));
  assert.equal(said('13:00', failing('10:36')), blind('10:36'), 'also when no start was seen until then');
  const sending = { slot: at('10:00'), at: at('10:01'), kinId: 'k1' };
  assert.equal(said('10:20', { state: { sending }, ...failing('10:02') }), blind('10:02'), 'nor how a send ended');
  assert.match(said('10:03', { state: { sending }, ...failing('10:02') }), /^Waiting for the reply/);
});

test('a send that never came to its end: what is known, and the time of the next try', () => {
  const state = { sending: { slot: at('10:00'), at: at('10:01'), kinId: 'k1' } };
  assert.equal(said('10:06', { settings: { intervalMin: 60 }, state }), 'Send not finished: The 10:01 send was not finished. Tries again at 10:15.');
  assert.equal(nextSend(view('10:06', { settings: { intervalMin: 60 }, state })), at('10:15'));
  const again = view('10:16', { settings: { intervalMin: 60 }, state: { sending: { slot: at('10:15'), at: at('10:15'), kinId: 'k1' }, lastSlot: at('10:15'), retrySlot: at('10:15') } });
  assert.equal(nextSend(again), at('11:15'), 'the try that is out now is not the next one');
  assert.match(said('10:06', { settings: { run: 'paused' }, state }), /^Paused: Nothing is sent. Play sends at the next quarter hour/);
});

test('every problem has its own sentence with the time of the next try', () => {
  // One that only the person can mend locks at once: connection.test.js.
  const seen = Object.values(PROBLEM).filter((problem) => !needsPerson(problem)).map((problem) => {
    const text = said('10:05', { state: { problem, failures: 1, retrySlot: at('10:15') } });
    assert.match(text, /Tries again at 10:15\.$/, problem);
    return text.split(':')[0];
  });
  assert.equal(new Set(seen).size, seen.length);
});

test('a problem that is over is not shown as current', () => {
  const problem = { problem: PROBLEM.CONNECTION, failures: 1, retrySlot: at('10:15') };
  assert.match(said('11:01', { settings: { since: at('11:00') }, state: problem }), /^Running: Asks Isa at 11:15/);
  assert.match(said('10:06', { settings: { since: at('10:05') }, state: problem }), /^Running: Asks Isa at 10:15/, 'even when the times agree');
  assert.match(said('10:05', { kins: [], kin: null }), /^Kin not attached/, 'detached since the last send');
});

test('paused and stopped promise nothing, and say so when a question is still out', () => {
  const paused = (time, fields) => said(time, { settings: { run: 'paused', intervalMin: 60 }, ...fields });
  assert.equal(paused('10:20'), 'Paused: Nothing is sent. The rhythm is kept: Play sends at 11:00.');
  assert.equal(paused('12:40'), 'Paused: Nothing is sent. Play sends at the next quarter hour.');
  assert.equal(paused('09:55', { state: { lastSlot: null } }), 'Paused: Nothing is sent. Play sends at the next quarter hour.');
  assert.match(paused('10:20', { state: { problem: PROBLEM.UPDATING, failures: 1, retrySlot: at('10:45') } }), /kept: Play sends at 10:45\.$/);
  assert.match(describe({ ...view('10:20', { settings: { run: 'paused' } }), state: null }).sentence, /Press Play to go on\.$/);
  assert.equal(said('10:05', { settings: { run: 'stopped' } }), 'Stopped: Nothing is sent. Play starts a new count: at the next quarter hour, then every 30 minutes.');
  const stopped = { settings: { run: 'stopped' }, kin: null };
  assert.equal(said('10:05', { ...stopped, kins: [] }), 'Stopped: Nothing is sent. Attach a Kin to this app first, then press Play.');
  assert.equal(said('10:05', { ...stopped, kins: [KIN] }), 'Stopped: Nothing is sent. Choose a Kin below, then press Play.');
  assert.equal(said('10:05', { ...stopped, kinId: null, kins: null }), 'Stopped: Nothing is sent. Looking up which Kins are attached.');
  assert.match(said('10:05', { ...stopped, kins: null }), /Play starts a new count/, 'a Kin was chosen, so Play works before the list came');
  const sending = { slot: at('10:00'), at: at('10:01'), kinId: 'k1' };
  assert.match(said('10:02', { settings: { run: 'paused' }, state: { sending } }), /sent at 10:01 is still out, and its reply will not be kept/);
});

test('right after a resume nothing looks overdue', () => {
  const resumed = { settings: { intervalMin: 60, changedAt: at('12:40') } };
  assert.equal(said('12:41', resumed), 'Running: Asks Isa at 12:45, then every 1 hour.');
  assert.match(said('12:41', { ...resumed, state: { problem: PROBLEM.UPDATING, failures: 1, retrySlot: at('10:30') } }), /Tries again at 12:45\.$/);
  assert.match(said('12:41', { ...resumed, state: { lastSlot: null } }), /^Running: Asks Isa at 12:45/);
});

test('times saved by a clock that was wrong are not promised', () => {
  assert.equal(nextSend(view('10:05', { state: { lastSlot: '2027-05-01T10:00:00.000Z' } })), at('10:15'));
  assert.match(said('10:14', { state: { lastSlot: '2027-05-01T10:00:00.000Z' } }), /^Running: Asks Isa at 10:15/, 'and not as overdue');
  assert.equal(nextSend(view('10:05', { settings: { since: '2027-05-01T10:00:00.000Z' }, state: { lastSlot: null } })), at('10:15'));
});

test('a phone that is behind still believes the last send, by the last start that Kindroid saved', () => {
  const behind = (time, more = {}) => nextSend(view(time, { state: { lastSlot: at('10:15'), lastStartAt: at('10:15:20'), ...more } }));
  assert.equal(behind('09:56'), at('10:45'), 'at 10:16');
  assert.equal(behind('09:56', { retrySlot: at('11:15') }), at('11:15'), 'a try in an hour too');
  assert.equal(behind('09:56', { lastSlot: '2027-05-01T10:00:00.000Z' }), at('10:30'), 'without a time to believe: the start after that one');
  assert.equal(behind('10:36'), at('10:45'), 'a phone that is ahead goes by its own time');
});

test('a wrong clock of the phone is corrected by what the panel knows: the next send, a missing start and the end of a send', () => {
  const minutes = (n) => n * 60000;
  const phone = (time, ahead, fields = {}) => describe(view(time, { ahead: minutes(ahead), ...fields, state: { lastSlot: at('10:15'), lastStartAt: at('10:15:20'), ...fields.state } }));
  assert.equal(phone('10:55', 20).sentence, 'Asks Isa at 10:45, then every 30 minutes.', 'at 10:35');
  assert.equal(phone('11:06', 20).title, 'Starting', 'at 10:46');
  assert.equal(phone('11:11', 20).title, 'No sign of a start', 'at 10:51');
  assert.equal(phone('10:31', -20).title, 'No sign of a start', 'at 10:51');
  assert.equal(phone('10:31', -20, { readAt: ms('10:24') }).title, 'Checking', 'read at 10:44');
  const out = { state: { sending: { slot: at('10:15'), at: at('10:15:20'), kinId: 'k1' } } };
  assert.equal(phone('10:36', 20, out).title, 'Waiting for the reply', 'at 10:16');
  assert.equal(phone('09:59', -20, out).title, 'Send not finished', 'at 10:19');
});

test('a question that is out to another Kin is told apart from the next one', () => {
  const BO = { id: 'k2', name: 'Bo' };
  const state = { sending: { slot: at('11:15'), at: at('11:15'), kinId: 'k1' }, lastSlot: at('11:15') };
  const other = { settings: { kinId: 'k2', since: at('11:16') }, state, kins: [KIN, BO], kin: BO, kinId: 'k2' };
  const gone = 'The question sent at 11:15 went to Isa, and that reply will not be kept.';
  assert.equal(said('11:16', other), `Running: Asks Bo at 11:30, then every 30 minutes. ${gone}`);
  assert.equal(said('11:16', { ...other, kins: [BO] }), `Running: Asks Bo at 11:30, then every 30 minutes. ${gone.replace('Isa', 'another Kin')}`);
  assert.ok(said('11:16', { ...other, settings: { ...other.settings, run: 'paused' } }).endsWith(gone));
  assert.ok(said('11:16', { settings: { run: 'stopped' }, state }).endsWith('The question sent at 11:15 is still out, and its reply will not be kept.'), 'only a Stop');
});

test('notices say what was not saved and what is shown instead', () => {
  const notice = (fields) => noticeText({ failed: null, settingsDamaged: false, readFailed: false, readAt: ms('10:00'), now: ms('10:05'), times: timesIn('UTC'), ...fields });
  assert.equal(notice({}), null);
  assert.match(notice({ failed: { patch: { run: 'running', kinId: 'k1' }, refused: true } }).text, /^Play was not saved: Kindroid refused it/);
  assert.match(notice({ failed: { patch: { run: 'stopped', intervalMin: 60 }, refused: false } }).text, /^Stop and Every 1 hour was not saved: Kindroid did not confirm it/);
  assert.match(notice({ readFailed: true }).text, /known at 10:00/);
  assert.match(notice({ settingsDamaged: true }).text, /nothing is sent/);
});

test('times, countdown and the list', () => {
  const now = ms('10:05');
  const times = timesIn('America/Sao_Paulo');
  assert.equal(times.when(at('10:05'), now), '07:05');
  assert.equal(times.when('2026-12-22T02:00:00.000Z', now), '21 Dec, 23:00');
  assert.ok(timesIn('Not/AZone').zone, 'an unknown zone falls back to this device');
  assert.equal(countdownText(59001), 'in 1 min 00 s');
  assert.equal(countdownText(59000), 'in 59 s');
  assert.equal(countdownText(0), 'due now');
  const line = (entry) => logLine({ slot: at('10:00'), at: at('10:01'), ms: null, kinId: 'k1', ...entry }, view('10:05', { now }));
  assert.deepEqual(line({ result: 'ok', ms: 9400 }), ['10:01', 'Reply in 9 s']);
  assert.deepEqual(line({ result: 'missed', count: 3, kinId: null }), ['10:00', '3 sends missed']);
  assert.deepEqual(line({ result: 'slow', ms: 75000 }), ['10:01', 'Slow reply']);
  assert.deepEqual(line({ result: 'something new' }), ['10:01', 'The send failed']);
});

test('story 55: a send to another Kin than the one shown begins with its name', () => {
  const what = (entry, shown) => logLine({ slot: at('10:00'), at: at('10:01'), ms: 4000, result: 'ok', kinId: 'k1', ...entry }, view('10:05', shown))[1];
  const bea = { id: 'k2', name: 'bea' };
  assert.equal(what({}), 'Reply in 4 s');
  assert.equal(what({ kinId: 'k2' }, { kins: [KIN, bea] }), 'bea · Reply in 4 s', 'a name stays as it is');
  assert.equal(what({ kinId: 'k2', result: 'connection' }), 'Another Kin · Lost connection', 'not in the list');
  assert.equal(what({ kinId: 'k2' }, { kins: null, kin: null }), 'Another Kin · Reply in 4 s', 'no list yet');
  assert.equal(what({}, { kin: null, kinId: null }), 'Isa · Reply in 4 s', 'without a chosen Kin every send has its name');
  assert.equal(what({ kinId: null, result: 'missed', count: 2 }, { kin: null, kinId: null }), '2 sends missed');
});

test('three days of the real run: a question goes out exactly when the panel said a minute before', async () => {
  const world = createKindroid(at('09:50'));
  const troubles = [
    null, OFFLINE, OFFLINE, null, status(503), status(503), status(429), null, failure({ timedOut: true }), status(403), null,
  ];
  world.reply = () => {
    const trouble = troubles[world.asks.length % troubles.length];
    if (trouble) throw trouble;
    return world.asks.length % 7 ? 'At home.' : '';
  };
  world.play({ intervalMin: 15 });
  const promised = [];
  const titles = new Set();
  let starts = 0;
  await world.runUntil('2026-12-25T09:50:00.000Z', {
    skip: (slot) => slot.slice(11, 13) === '03',
    before: (slot) => {
      starts += 1;
      const now = Date.parse(slot) - 60000;
      if (starts % 23 === 0) world.set({ intervalMin: [15, 30, 45, 60][starts % 4], changedAt: new Date(now).toISOString() });
      const shown = { ...view('10:00'), settings: world.settings(), state: world.state(), now, readAt: now };
      const { title, sentence } = describe(shown);
      titles.add(title);
      assert.doesNotMatch(sentence, /undefined|NaN|Invalid|1970/);
      const next = nextSend(shown); // in the past: overdue, "at the next start"
      if (next <= slot && slot.slice(11, 13) !== '03') promised.push(slot);
      assert.equal(sentence.startsWith('No sign of the'), next < slot, slot);
    },
  });
  assert.deepEqual(world.asks.map((ask) => slotOf(ask.at)).filter((slot, i, all) => slot !== all[i - 1]), promised);
  for (const title of ['Running', 'Lost connection', 'Maintenance or update', 'Kindroid is busy', 'Slow reply',
    'Safety pause', 'Empty reply', 'No sign of a start']) assert.ok(titles.has(title), title);
});

test('whether the last reply was saved: the panel comes to the same place as the run, also when the reply leaves out same_place', async () => {
  const befores = {
    confirmed: ['{"place":"kitchen","action":"cooking"}'],
    'not confirmed': ['{"place":"kitchen"}', '{"same_place":"unknown"}'],
    changed: ['{"place":"kitchen"}', '{"same_place":"no"}'],
    nothing: ['Hm.'],
  };
  const replies = [
    '{"place":"office"}', '{"place":"Kitchen."}', '{"place":"office","action":"reading"}', '{"action":"reading"}', '{"same_place":"yes"}', '{"same_place":"no"}',
    '{"same_place":"no","place":"office"}', '{"same_place":"unknown","place":"office"}', '{"same_place":"[yes|no|unknown]","place":"office"}',
    '{"same place":"yes","place":"office"}', '{"samePlace":"no","place":"office","action":"reading"}',
    '{"place":"same"}', '{"place":"Same.","action":"reading"}', '{"same_place":"yes","place":"same"}', '{"same_place":"no","place":"[same]."}', '{"same_place":"unknown","place":"same"}',
    '{"place":"same place as before","action":"reading"}', '{"same_place":"no","place":"same kitchen"}', '{"same_place":"no","place":"same bedroom"}', '{"same_place":"yes, still","place":"The same room"}',
    '{"same_place":"yes, just moved","place":"office"}', '{"same_place":"yes, just moved","place":"office","action":"reading"}', '{"same_place":"yes, still here"}',
    '{"same_place":"yes, still here","place":"kitchen"}', '{"same_place":"yes"} {"same_place":"yes (now)","place":"office"}', '{"same_place":"yes, false","place":"office"}',
    "{'same_place':'no','place':'office','action':'reading'}", "{'same_place':'yes','action':'the boys' game'}", '{"place":"the "big" office","asleep":"no"}', '{"answer":{"same_place":"no","place":"office"}}', '{same_place:"yes",asleep:FALSE',
    '{"SAME_PLACE":"no, I moved","Place":"office"}', '{"same\\_place":"yes (still)","action":"reading"}', '{"Same_Place":"yes, no","PLACE":"office"}',
  ];
  for (const [name, before] of Object.entries(befores)) for (const reply of replies) {
    const world = createKindroid(at('09:20'));
    world.play({ intervalMin: 15 });
    const placesAfter = async (time, text) => {
      world.jumpTo(at(time));
      world.reply = () => text;
      await world.start();
      return readPlaces(world.files.get('place.json') ?? null).places;
    };
    let old;
    for (const [i, text] of before.entries()) old = await placesAfter(['09:30', '09:45'][i], text);
    const now = await placesAfter('10:00', reply);
    const shown = view('10:05', { state: world.state() });
    const unsaved = (byKin) => unsavedReply(shown, { byKin, readAt: ms('10:05') });
    assert.equal(unsaved(now), null, `${name}, ${reply}: it was saved`);
    // A place that was not confirmed, and nothing but `same`: a question without the saved place leaves the same file behind.
    if (name === 'not confirmed' && reply === '{"place":"same"}') assert.equal(unsaved(old), null, 'the panel cannot tell, and says nothing');
    else assert.equal(unsaved(old) !== null, JSON.stringify(now) !== JSON.stringify(old), `${name}, ${reply}: when it was not`);
  }
});

const kitchen = (fields) => ({ place: 'kitchen', since: at('08:00'), checkedAt: at('08:00'), status: 'confirmed', action: null, actionAt: null, ...fields });
const KITCHENS = [kitchen(), kitchen({ status: 'unconfirmed' }), kitchen({ status: 'changed' }), kitchen({ action: 'cooking', actionAt: at('08:00') })];
/** A send for which place.json could not be read, so its question went without the saved place: what is saved, and what the panel says. */
async function askedWithout(old, text) {
  const world = createKindroid(at('09:50'));
  world.play({ intervalMin: 15 });
  world.files.set('place.json', JSON.stringify({ v: 1, places: { k1: old } }));
  let isFirst = true;
  world.broken = (call, path) => {
    if (call !== 'read' || path !== 'place.json' || !isFirst) return null;
    isFirst = false;
    return OFFLINE;
  };
  world.reply = () => text;
  world.jumpTo(at('10:00'));
  await world.start();
  assert.doesNotMatch(world.asks[0].question, /same_place/);
  const { places } = readPlaces(world.files.get('place.json'));
  return { places, unsaved: unsavedReply(view('10:05', { state: world.state() }), { byKin: places, readAt: ms('10:05') }) };
}

test('a question that went without the saved place, because place.json could not be read: its answer is not said to be unsaved', async () => {
  const replies = [
    '{"place":"office"}', '{"place":"Kitchen."}', '{"place":"kitchen","action":"reading"}', '{"place":"unknown","action":"reading"}', '{"action":"reading"}',
    '{"same_place":"yes","place":"kitchen"}', '{"same_place":"unknown","place":"office"}',
  ];
  for (const old of KITCHENS) for (const text of replies) {
    const { places, unsaved } = await askedWithout(old, text);
    assert.notDeepEqual(places.k1, old, 'the answer was saved');
    assert.equal(unsaved, null, `${old.status}, ${text}`);
  }
});

test('and when such an answer names the saved place with same, which that question did not hold', async () => {
  for (const old of KITCHENS) for (const text of ['{"place":"same"}', '{"place":"Same.","action":"reading"}', '{"Place":"[same].","action":"unknown"}', '{"place":"same place as before"}', '{"SAME_PLACE":"yes, still","Place":"kitchen"}']) {
    const { places, unsaved } = await askedWithout(old, text);
    assert.equal(places.k1.place, 'kitchen');
    assert.equal(unsaved, null, `${old.status}, ${text}`);
  }
});

test('a reply without same_place that names nothing else is still one in which nothing could be read', () => {
  const unread = (text) => unreadReply(view('10:05', { state: { reply: { kinId: 'k1', at: at('10:01'), ms: 9000, text } } }))?.text ?? null;
  for (const text of ['Hello.', '{"mood":"good"}', '{"place":"[...]"}', '{"place":"unknown","action":"unknown"}']) assert.equal(unread(text), text);
  for (const text of ['{"place":"park"}', '{"action":"reading"}', '{"same_place":"yes"}']) assert.equal(unread(text), null, text);
});
