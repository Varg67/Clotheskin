// The stories of docs/guides/cenarios-conexao.md on the real panel beside the real app, by their number. For each: which
// sends went out, and what the panel says of it. Written from the guide and the approved texts, not from the code.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FILES } from '../../src/core/saved.js';
import { GOES_ON, GONE, GROUP, LOCK, NO_LIST, SOONER, TITLES } from './light-model.mjs';
import { MINUTE } from './model.mjs';
import { AHEAD, DARK, GOOD, OFFLINE, SECOND, green, openStories, tellStories } from './panel-story.mjs';
import { iso } from './part.mjs';
import { KINS, failure } from './world.mjs';

const part = openStories(Array.from({ length: 28 }, (_, i) => String(i + 1)));
const { testKin } = await import(pathToFileURL(join(part.app, 'run/test-kin.js')).href);
const [ISA, BO] = KINS;

const UPDATING = () => ({ fails: failure({ status: 502 }) });
const DENIED = () => ({ fails: failure({ status: 403 }) });
const LOST = { 'files.read': { silent: true }, 'files.write': { silent: true }, kins: { silent: true }, action: { silent: true } };
const slowly = (ms) => ({ 'files.read': { ms } });

// What the person reads. The texts of the lock are the ones that the owner approved.
const NO_ACCESS = 'Kindroid did not let the app ask. Check what the app is allowed to do in its settings.';
const locked = (next, failures, every = '30 minutes') => ({
  light: 'red', title: [LOCK], next,
  says: [`${failures} sends in a row failed. The app tries once an hour, next at ${next}. When a try works, it goes on every ${every}.`, SOONER],
});
const lockedFor = (next, cause) => ({ light: 'red', title: [LOCK], next, says: [cause, `The app tries once an hour, next at ${next}.`, SOONER] });
const failing = (next) => ({ light: 'yellow', next, says: [next] });
const PANEL_ONLY = { light: 'red', title: TITLES.panel_lost, says: ['The app does not need this panel.'] };

/** Failures at 10:15, 10:30 and 11:00, seen by the panel. */
async function lockAtEleven(s) {
  s.kinIs(OFFLINE);
  await s.until('11:03');
  await s.sees(locked('12:00', 3));
}

const LOCKS = {
  async 1(s) {
    s.kinIs(OFFLINE);
    await s.until('10:18');
    await s.sees(failing('10:30'));
    await s.until('10:33');
    await s.sees(failing('11:00'));
    await s.until('11:03');
    await s.sees(locked('12:00', 3));
    await s.until('12:03');
    await s.sees(locked('13:00', 4));
    s.sent('10:15', '10:30', '11:00', '12:00');
  },
  async 2(s) {
    s.kinIs(OFFLINE);
    await s.until('10:33');
    await s.sees(failing('11:00'));
    s.kinIs(GOOD);
    await s.until('11:03');
    await s.sees(green('11:30'));
    s.sent('10:15', '10:30', '11:00');
  },
  async 3(s) {
    s.kinIs(DENIED);
    await s.until('10:18');
    await s.sees(lockedFor('11:15', NO_ACCESS));
    await s.until('11:10');
    s.sent('10:15');
  },
  async 4(s) {
    await s.day.attach([BO]);
    await s.until('10:18');
    await s.sees({ ...lockedFor('11:15'), says: [GONE, 'The app tries once an hour, next at 11:15.'] }); // Play cannot begin
    s.sent();
  },
  async 5(s) {
    await s.day.attach([BO]);
    await s.until('10:40');
    await s.day.attach(KINS);
    await s.until('10:43');
    await s.sees(lockedFor('11:15', 'The Kin is attached again.'));
    await s.until('11:18');
    await s.sees(green('11:45'));
    s.sent('11:15');
  },
  async 6(s) {
    s.kinIs(UPDATING);
    await s.until('10:48');
    await s.sees(failing('11:45'));
    await s.until('11:48');
    await s.sees(locked('12:45', 3));
    s.sent('10:15', '10:45', '11:45');
  },
  async 8(s) {
    await lockAtEleven(s);
    s.kinIs(GOOD);
    await s.until('12:03');
    await s.sees(green('12:30'));
    s.same('failures', (await s.record()).failures, 0);
    await s.until('12:33');
    s.sent('10:15', '10:30', '11:00', '12:00', '12:30');
  },
  async 9(s) {
    await lockAtEleven(s);
    s.kinIs(() => ({ kill: 'before' }));
    await s.until('12:14');
    s.kinIs(OFFLINE);
    await s.until('12:18');
    await s.sees(locked('13:00', 4));
    s.same('the try of 12:00', (await s.record()).log[0].result, 'interrupted');
    await s.until('13:03');
    s.sent('10:15', '10:30', '11:00', '12:00', '13:00');
  },
};

const PERSON = {
  async 10(s) {
    await lockAtEleven(s);
    await s.until('11:20');
    await s.tap('pause');
    await s.sees(DARK);
    await s.until('11:40');
    await s.tap('play');
    await s.sees(locked('12:00', 3));
    await s.tap('pause');
    await s.until('12:40');
    await s.sees(DARK);
    await s.tap('play');
    await s.sees(locked('12:45', 3));
    await s.until('12:48');
    s.sent('10:15', '10:30', '11:00', '12:45');
  },
  async 11(s) {
    await lockAtEleven(s);
    await s.until('11:20');
    await s.tap('stop');
    await s.sees(DARK);
    await s.until('11:22');
    await s.tap('play');
    await s.sees({ ...DARK, next: '11:30' });
    await s.until('11:33');
    await s.sees(failing('11:45'));
    s.sent('10:15', '10:30', '11:00', '11:30');
  },
  async 25(s) {
    await lockAtEleven(s);
    await s.until('11:20');
    await s.panel.heard();
    await s.tap('play');
    s.same('saves', (await s.panel.heard()).filter(({ kin }) => kin === 'files.write').length, 1);
    await s.sees({ ...DARK, next: '11:30' });
    await s.until('11:33');
    await s.sees(failing('11:45'));
    s.sent('10:15', '10:30', '11:00', '11:30');
  },
  async 12(s) {
    await lockAtEleven(s);
    await s.until('11:20');
    await s.slide('ArrowLeft');
    s.same('the saved interval', (await s.choices()).intervalMin, 15);
    await s.sees(locked('12:00', 3, '15 minutes'));
    s.kinIs(GOOD);
    await s.until('12:18');
    await s.sees(green('12:30'));
    s.sent('10:15', '10:30', '11:00', '12:00', '12:15');
  },
  async 13(s) {
    await lockAtEleven(s);
    await s.until('11:20');
    await s.panel.frame.selectOption('#kin', BO.id);
    await s.day.wait(3 * SECOND);
    await s.sees({ ...DARK, next: '11:30' });
    s.kinIs(GOOD);
    await s.until('11:33');
    await s.sees(green('12:00'));
    s.sent('10:15', '10:30', '11:00', '11:30');
    s.same('the last one asked', s.world.asks.at(-1).kinId, BO.id);
  },
  async 14(s) {
    await lockAtEleven(s);
    await s.during('12:00', [FILES.RUN, { run: 'stopped' }], (panel) => panel.tap('stop'));
    s.same('the saved choice', (await s.choices()).run, 'stopped');
    await s.sees(DARK);
    s.kinIs(OFFLINE);
    await s.until('12:10');
    await s.tap('play');
    await s.sees({ ...DARK, next: '12:15' });
    await s.until('12:18');
    await s.sees(failing('12:30'));
  },
};

const PANEL = {
  async 15(s) {
    await s.until('10:20');
    await s.sees(green('10:45'));
    await s.panel.setTrouble(LOST);
    for (const clock of ['10:23', '10:50', '11:20', '12:19']) {
      await s.until(clock);
      await s.sees(PANEL_ONLY);
    }
    await s.until('12:20');
    await s.panel.setTrouble({});
    await s.day.wait(MINUTE + 10 * SECOND);
    await s.sees(green('12:45'));
    s.sent('10:15', '10:45', '11:15', '11:45', '12:15');
    const { log } = await s.day.texts();
    s.same('sends in the list', s.day.sends().filter((send) => log.includes(send)).length, s.day.sends().length);
  },
  async 16(s) {
    await s.until('10:20');
    await s.panel.setTrouble(slowly(5 * SECOND));
    await s.until('10:23');
    await s.sees({ light: 'yellow', title: TITLES.slow_read, next: '10:45' });
    await s.panel.setTrouble(slowly(9 * SECOND));
    await s.until('10:26');
    await s.sees(PANEL_ONLY);
    await s.panel.setTrouble({});
    await s.until('10:28');
    await s.sees(green('10:45'));
    await s.until('11:20');
    s.sent('10:15', '10:45', '11:15');
  },
  async 17(s) {
    await s.until('10:20');
    const notSaved = { light: 'yellow', title: TITLES.not_saved, next: '10:45' };
    const refuse = async (trouble) => {
      await s.panel.setTrouble({ 'files.write': trouble });
      await s.panel.slide('ArrowRight');
      await s.day.wait(20 * SECOND);
      await s.sees(notSaved);
      await s.panel.setTrouble({});
      await s.day.wait(3 * MINUTE);
      await s.sees(notSaved); // reading works again, but nothing was saved
    };
    await refuse({ fails: true });
    await s.tap('retry');
    await s.day.wait(5 * SECOND);
    s.same('the saved interval', (await s.choices()).intervalMin, 45);
    await s.sees(green('11:00'));
    await s.panel.slide('ArrowLeft');
    await s.day.wait(10 * SECOND);
    await refuse({ silent: true });
    await s.panel.slide('ArrowLeft'); // another choice takes its place
    await s.day.wait(10 * SECOND);
    s.same('the saved interval', (await s.choices()).intervalMin, 15);
    await s.sees({ light: 'green', title: TITLES.good });
  },
  async 18(s) {
    await lockAtEleven(s);
    const [, second] = s.panel.frames;
    await s.sees(locked('12:00', 3), second);
    await s.until('11:20');
    await s.panel.tap('stop');
    await s.day.wait(MINUTE + SECOND);
    s.same('the second panel', (await s.day.texts(second)).title, 'Stopped');
    await s.sees(DARK, second);
  },
  async 19(s) {
    await s.until('10:20');
    await s.day.sleep();
    await s.until('13:20');
    await s.day.wake();
    await s.day.wait(SECOND);
    await s.sees(green('13:45'));
    s.same('the last send', (await s.day.texts()).last, '13:15');
  },
};

const noticeIs = async (s, right) => {
  const texts = await s.day.texts();
  s.same('the notice', texts['notice-text'] + texts['notice-rest'], right);
};

const LISTS = {
  async 26(s) {
    await s.day.attach(KINS, { shown: [BO], current: { group: { id: 'g1', name: 'Friends' } } });
    await s.until('10:20');
    await noticeIs(s, GROUP + GOES_ON);
    await s.sees(green('10:45'));
    await s.tap('pause');
    await noticeIs(s, GROUP);
    await s.until('10:22');
    await s.tap('play');
    await s.sees(green('10:45'));
    await s.until('10:48');
    await s.sees(green('11:15'));
    await s.tap('stop');
    s.same('the saved choices', JSON.stringify(await s.choices()), JSON.stringify({ run: 'stopped', intervalMin: 30, kinId: ISA.id }));
    s.sent('10:15', '10:45');
  },
  async 27(s) {
    await s.day.wait(10 * SECOND);
    await noticeIs(s, NO_LIST);
    s.same('Try again', await s.panel.frame.isVisible('#retry'), true);
    await s.until('10:20');
    await s.sees(green('10:45'));
    await noticeIs(s, NO_LIST);
    await s.panel.setTrouble({});
    await s.tap('retry');
    await noticeIs(s, '');
    await s.until('10:48');
    s.sent('10:15', '10:45');
  },
  async 28(s) {
    await s.until('10:20');
    await s.panel.tap('pause');
    await s.day.wait(400);
    await s.panel.tap('stop');
    s.same('the title', (await s.day.texts()).title, 'Saving');
    await s.day.sleep();
    const played = JSON.stringify({ v: 1, run: 'running', since: iso(s.at('10:02')), changedAt: iso(s.at('10:25')) });
    await s.day.put(FILES.RUN, played); // the other device
    await s.until('12:20');
    await s.day.wake();
    await s.day.wait(3 * SECOND);
    s.same('the file', await s.panel.file(FILES.RUN), played);
    await noticeIs(s, 'Stop was not saved: Kindroid refused it. The panel shows what was saved before.');
    await s.until('12:48');
    s.sent('10:15', '10:45', '11:15', '11:45', '12:15', '12:45');
  },
};

const TESTS = {
  async 21(s) {
    await lockAtEleven(s);
    await s.until('11:20');
    const before = await s.panel.file(FILES.STATE);
    const io = { kin: { kins: async () => KINS, ask: async () => '{"ready":"yes"}' }, elapsed: () => 0, wait: async () => {} };
    const { message: summary } = await testKin(ISA.id, io);
    await s.panel.setTrouble({ action: { ms: 6 * SECOND, summary } });
    await s.panel.tap('test-kin');
    await s.day.wait(10 * SECOND);
    s.same('the light of the test', (await s.day.texts())['test-kin-result'], 'green');
    s.same('state.json is the same', await s.panel.file(FILES.STATE) === before, true);
    await s.sees(locked('12:00', 3));
    await s.until('12:03');
    s.sent('10:15', '10:30', '11:00', '12:00');
  },
  async 22(s) {
    s.day.delay = () => 2 * MINUTE;
    const isClosed = () => s.panel.frame.locator('#test-kin[aria-disabled="true"]').count();
    await s.until('10:12:58');
    s.same('closed', await isClosed(), 0);
    await s.panel.setTrouble({ action: { silent: true } });
    await s.panel.heard();
    for (const clock of ['10:13:01', '10:14:30', '10:15:10', '10:16:59']) {
      await s.until(clock);
      s.same('closed', await isClosed(), 1);
      await s.panel.tap('test-kin');
    }
    await s.until('10:18:01');
    s.same('closed', await isClosed(), 0);
    s.same('tests that went out', (await s.panel.heard()).filter(({ kin }) => kin === 'action').length, 0);
    s.sent('10:15');
  },
  async 23(s) {
    await s.until('10:20');
    const before = await s.panel.file(FILES.STATE);
    await s.panel.setTrouble({ action: { silent: true } });
    await s.panel.tap('test-kin');
    await s.day.wait(3 * MINUTE + 29 * SECOND);
    s.same('the light of the test at 3:29', (await s.day.texts())['test-kin-result'], '');
    await s.day.wait(2 * SECOND);
    s.same('the light of the test at 3:31', (await s.day.texts())['test-kin-result'], 'red');
    s.same('state.json is the same', await s.panel.file(FILES.STATE) === before, true);
    await s.sees(green('10:45'));
    await s.until('10:48');
    s.sent('10:15', '10:45');
  },
  async 24(s) {
    await lockAtEleven(s);
    await s.until('11:20');
    const damaged = '{"v":1,"failures":';
    await s.day.put(FILES.STATE, damaged);
    await s.until('11:22');
    await s.sees({ light: 'yellow', title: TITLES.damaged });
    await s.until('11:33');
    await s.sees(failing('11:45'));
    s.same('the copy', s.world.files.get(FILES.STATE_DAMAGED), damaged);
    await s.until('11:48');
    await s.sees(failing('12:15'));
    await s.until('12:18');
    await s.sees(locked('13:15', 3));
    s.sent('10:15', '10:30', '11:00', '11:30', '11:45', '12:15');
  },
};

/** Story 7: Kindroid is away from 01:00 to 06:00, with the panel closed. */
async function night(s) {
  await s.until('00:50');
  await s.day.sleep();
  s.kinIs(OFFLINE);
  await s.until('05:50');
  await s.day.wake();
  await s.day.wait(SECOND);
  await s.sees(locked('06:45', 7));
  await s.day.sleep();
  await s.until('06:00');
  s.kinIs(GOOD);
  await s.until('06:50');
  await s.day.wake();
  await s.day.wait(SECOND);
  await s.sees(green('07:15'));
  s.sent('00:30', '01:00', '01:15', '01:45', '02:45', '03:45', '04:45', '05:45', '06:45');
}

/** Story 20: a phone whose clock is wrong, while the app sends already. It neither makes a lock nor ends one. */
async function wrongClock(s) {
  s.kinIs(OFFLINE);
  await s.until('10:33');
  await s.sees(failing('11:00'));
  await s.until('11:10');
  await s.sees(locked('12:00', 3));
  s.kinIs(GOOD);
  await s.until('12:10');
  await s.sees(green('12:30'));
  s.sent('10:15', '10:30', '11:00', '12:00');
}

/** How the day of a story begins, where it is not as usual. */
const HOW = { 18: { panels: 2 }, 27: { isRunning: true, trouble: { kins: { silent: true } } } };

const RUNS = [
  ...Object.entries({ ...LOCKS, ...PERSON, ...PANEL, ...LISTS, ...TESTS }).map(([number, tell]) => [number, tell, HOW[number] ?? {}]),
  ['7', night, { play: '00:20' }],
  ...[AHEAD.fast, AHEAD.slow].map((ahead) => ['20', wrongClock, { play: '10:03', isRunning: true, ahead }]),
];
await tellStories(part, RUNS);
