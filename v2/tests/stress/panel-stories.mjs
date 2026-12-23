// The stories of docs/guides/cenarios-conexao.md on the real panel beside the real app, by their number. For each: which
// sends went out, and what the panel says of it. Written from the guide and the approved texts, not from the code.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FILES } from '../../src/core/saved.js';
import { ENGINES } from './browser.mjs';
import { openDay } from './day.mjs';
import { MINUTE, Model } from './model.mjs';
import { APP, openPart } from './part.mjs';
import { KINS, failure, loadApp } from './world.mjs';

const part = openPart({ app: APP, engine: ENGINES, story: ['all', ...Array.from({ length: 24 }, (_, i) => String(i + 1))] });
const app = await loadApp(part.app);
const { testKin } = await import(pathToFileURL(join(part.app, 'run/test-kin.js')).href);

const SECOND = 1000;
/** The moment of "10:15" or "10:15:30" on the day of the stories. */
const at = (clock) => Date.parse(`2026-08-04T${clock.padEnd('10:15:00'.length, ':00')}Z`);
const [ISA, BO] = KINS;

const OFFLINE = () => ({ fails: failure({ offline: true }) });
const UPDATING = () => ({ fails: failure({ status: 502 }) });
const DENIED = () => ({ fails: failure({ status: 403 }) });
const GOOD = () => ({});
const LOST = { 'files.read': { silent: true }, 'files.write': { silent: true }, kins: { silent: true }, action: { silent: true } };
const slowly = (ms) => ({ 'files.read': { ms } });

// What the person reads. The texts of the lock are the ones that the owner approved.
const LOCK = 'Safety pause';
const SOONER = 'To try sooner, press Stop and then Play.';
const NO_ACCESS = 'Kindroid did not let the app ask. Check what the app is allowed to do in its settings.';
const NOT_ATTACHED = 'The Kin was detached from this app or deleted. Attach one in the app\'s settings.';
const locked = (next, failures, every = '30 minutes') => ({
  light: 'red', title: [LOCK], next,
  says: [`${failures} sends in a row failed. The app tries once an hour, next at ${next}. When a try works, it goes on every ${every}.`, SOONER],
});
const lockedFor = (next, cause) => ({ light: 'red', title: [LOCK], next, says: [cause, `The app tries once an hour, next at ${next}.`, SOONER] });
const failing = (next) => ({ light: 'yellow', next, says: [next] });
const green = (next) => ({ light: 'green', title: ['Connection good'], next });
const DARK = { light: 'none' };
const PANEL_ONLY = { light: 'red', title: ['This panel is offline'], says: ['The app does not need this panel.'] };

let checks = 0;
const failed = new Set();

/** Opens a story: a day from 10:02, when Play is pressed, unless it runs already. */
async function open(number, { play = '10:02', isRunning = false, ...how } = {}) {
  const choices = new Model();
  if (isRunning) choices.play(at(play));
  let day = { t: at(play) };
  const wrong = (what) => {
    if (failed.has(number) && part.story === 'all') return; // what follows comes from the first
    failed.add(number);
    part.note(null, `--story ${number}, ${new Date(day.t).toISOString().slice('2026-08-04T'.length, -'.000Z'.length)}: ${what}`);
  };
  day = await openDay(app, part.app, { t: day.t, settings: choices.file(), engine: part.engine, onError: (message) => wrong(`an error in the page: ${message}`), ...how });
  const { panel, world } = day;
  const same = (name, said, right) => {
    checks += 1;
    if (said !== right) wrong(`${name}: ${said}, right is ${right}`);
  };
  const story = {
    day, panel, world, same,
    until: (clock) => day.until(at(clock)),
    kinIs: (onAsk) => { world.onAsk = onAsk; },
    record: async () => JSON.parse(await panel.file(FILES.STATE)),
    choices: async () => JSON.parse(await panel.file(FILES.SETTINGS)),
    async tap(id) { await panel.tap(id); await day.wait(2 * SECOND); },
    sent: (...right) => same('sends', String(day.sends()), String(right)),
    /** Compares the light, its words and the next send with what they should be. Without the lock, nothing may name it. */
    async sees({ light, title, next, says = [] }, frame) {
      const texts = await day.texts(frame);
      if (!title?.includes(LOCK)) same(`"${LOCK}" on the page`, Object.values(texts).some((text) => text.includes(LOCK)), false);
      const [shown, sentence] = [texts['light-title'], texts['light-sentence']];
      const isRight = texts.light === light && (!title || title.includes(shown)) && says.every((text) => sentence.includes(text));
      checks += 1;
      if (!isRight) wrong(`${texts.light}, ${shown}: ${sentence} Right is ${light}, ${title?.join(' or ') ?? 'any title'}: ${says.join(' ')}`);
      if (next) same('next send', texts.next, next);
    },
  };
  await day.wait(3 * SECOND); // the panel reads its files
  if (!isRunning) await story.tap('play');
  return story;
}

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
    // The light tells the Kin that is not attached before the lock, so either title is right.
    await s.sees({ ...lockedFor('11:15', NOT_ATTACHED), title: [LOCK, 'Kin not attached'] });
    s.sent();
  },
  async 5(s) {
    await s.day.attach([BO]);
    await s.until('10:40');
    await s.day.attach(KINS);
    await s.until('10:43');
    await s.sees({ light: 'red', title: [LOCK], next: '11:15', says: ['attached again', '11:15'] });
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
  async 12(s) {
    await lockAtEleven(s);
    await s.until('11:20');
    await s.panel.slide('ArrowLeft');
    await s.day.wait(3 * SECOND);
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
    await s.until('11:59');
    s.kinIs(GOOD);
    // The run goes ahead of the panel's clock, so it is given the Stop that the panel saves a moment later.
    const stopped = JSON.stringify({ ...await s.choices(), run: 'stopped' });
    s.world.during = () => s.world.save(stopped);
    await s.until('12:00:23');
    s.same('a send is out', Boolean((await s.record()).sending), true);
    await s.panel.tap('stop');
    await s.until('12:03');
    s.world.during = () => {};
    s.same('the saved choice', JSON.stringify(await s.choices()), stopped);
    await s.sees(DARK);
    const { reply, log } = await s.record();
    s.same('the reply', reply, null);
    s.same('its result', log[0].result, 'discarded');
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
    await s.sees({ light: 'yellow', title: ['This panel is slow'], next: '10:45' });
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
    const notSaved = { light: 'yellow', title: ['A choice was not saved'], next: '10:45' };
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
    await s.sees({ light: 'green', title: ['Connection good'] });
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
    await s.sees({ light: 'yellow', title: ['The record is damaged'] });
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

const RUNS = [
  ...Object.entries({ ...LOCKS, ...PERSON, ...PANEL, ...TESTS }).map(([number, tell]) => [number, tell, number === '18' ? { panels: 2 } : {}]),
  ['7', night, { play: '00:20' }],
  ...[20, -20].map((minutes) => ['20', wrongClock, { play: '10:03', isRunning: true, ahead: minutes * MINUTE }]),
].filter(([number]) => ['all', number].includes(part.story));

await Promise.all(RUNS.map(async ([number, tell, how]) => {
  const story = await open(number, how);
  await tell(story).finally(story.panel.close);
}));
part.finish({ stories: RUNS.length, checks }, { 'of them wrong': [...failed].sort((a, b) => a - b).join(' ') || 'none' });
