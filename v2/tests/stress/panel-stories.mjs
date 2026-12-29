// The stories of docs/guides/cenarios-conexao.md on the real panel beside the real app, by their number, from 38 to 45 those of
// cenarios-sonho.md that are about the panel, and from 49 on those of cenarios-sono.md. The later stories of cenarios-sonho.md have
// numbers that are taken here: they are called `dream-52` to `dream-55`. For each: which sends went out, and what the
// panel says of it. Written from the guides and the approved texts, not from the code. `cards`, `lost`, `same`, `doubt` and `slips` are
// no stories: they hold other sentences of the cards.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FILES } from '../../src/core/saved.js';
import { GOES_ON, GONE, GROUP, LOCK, NO_ACCESS, NO_LIST, SOONER, TITLES } from './light-model.mjs';
import { DREAM_FROM, DREAM_LINE, nameIn, promisesIn, readChoice } from './browser.mjs';
import { EVERY, MINUTE } from './model.mjs';
import { AHEAD, DARK, GOOD, OFFLINE, SECOND, green, openStories, tellStories } from './panel-story.mjs';
import { iso } from './part.mjs';
import { DREAMING, NO, OUTFIT, PLACE, SLEEP_FILE, UNCLEAR, WAKING, YES, topicOf } from './sleep-model.mjs';
import { SLIPS, withSlips } from './slips.mjs';
import { KINS, failure } from './world.mjs';

const numbers = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
const DREAM_STORIES = numbers(52, 55).map((number) => `dream-${number}`);
const part = openStories([...numbers(1, 28), ...numbers(38, 45), ...numbers(49, 53), ...numbers(59, 62), ...DREAM_STORIES, 'lost', 'same', 'doubt', 'slips', 'cards']);
const { testKin } = await import(pathToFileURL(join(part.app, 'run/test-kin.js')).href);
const [ISA, BO] = KINS;

const UPDATING = () => ({ fails: failure({ status: 502 }) });
const DENIED = () => ({ fails: failure({ status: 403 }) });
const LOST = { 'files.read': { silent: true }, 'files.write': { silent: true }, kins: { silent: true }, action: { silent: true } };
const slowly = (ms) => ({ 'files.read': { ms } });

// What the person reads. The texts of the lock are the ones that the owner approved.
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

// The sleep. The nights begin as the guide says: Play at 22:02, Isa asleep from 23:15 and awake at 07:30. Later hours count on.

const AWAKE_AT = '31:30';
const OF_THE_SLEEP = { ...Object.fromEntries([...numbers(38, 53), '59', '60', ...DREAM_STORIES, 'lost', 'same', 'doubt', 'slips', 'cards'].map((name) => [name, 60])), 61: 15 }; // the slider
const NO_DREAM = { dreamed: 'no', dream: 'none' };

/**
 * What Isa says from 22:02 on. `sleeps`: of her sleep, by the time from which she does. `dream`: what she remembers. `ways`: how a
 * question goes, by its topic.
 */
function goesToBed(s, { sleeps = { '23:15': YES, [AWAKE_AT]: NO }, dream = NO_DREAM, ways = {} } = {}) {
  s.kinIs((n, question) => {
    const topic = topicOf(question);
    const said = Object.entries(sleeps).findLast(([time]) => s.at(time) <= s.world.t)?.[1] ?? NO;
    const texts = {
      [PLACE]: { place: 'bedroom', action: 'resting', ...(said !== UNCLEAR && { asleep: said }) }, [WAKING]: { wake_at: '07:30' },
      [OUTFIT]: { upper: 'shirt', lower: 'jeans', shoes: 'none', accessories: 'none' }, [DREAMING]: dream,
    };
    return { text: JSON.stringify(texts[topic]), ...ways[topic] };
  });
}

/** The panel is closed until this moment, and opened then. */
async function openAt(s, clock) {
  await s.day.sleep();
  await s.until(clock);
  await s.day.wake();
  await s.day.wait(2 * SECOND);
}

const SINCE = 'Since about 23:15.';
const ASLEEP = `${SINCE} Wakes up at 07:30.`;
const theSleep = (title, sentence) => ({ 'sleep-title': title, 'sleep-sentence': sentence });
const thePlace = (title, sentence) => ({ 'place-title': title, 'place-sentence': sentence });
const RESTS = { title: 'Asleep', sentence: `${ISA.name} is asleep. The app asks again at 07:30. To ask sooner, press Play.` };
const NOBODY_KNOWS = (name) => theSleep('Sleep not known', `The next send asks ${name} if they are asleep.`);

/** What the card of the sleep says at 08:00: its `text` behind the hours of the night, and the `line` of the dream. */
async function saysInTheMorning(s, { text = '', line = '' }, more) {
  goesToBed(s, more);
  await openAt(s, '32:00');
  await s.shows({ ...theSleep('Awake', [NIGHT, text].filter(Boolean).join(' ')), [DREAM_LINE]: line, [DREAM_FROM]: '' });
}
const NIGHT = 'Slept from about 23:15 to about 07:30.';
const BEACH = 'I was walking on a beach';
const NOT_YET = `${ISA.name} has not told a dream yet.`;
const told = (dream) => ({ dream: { dreamed: 'yes', dream } });

/** The stories of the dream: where nothing else is said, Isa was walking on a beach. */
const DREAMS = {
  38: (s) => saysInTheMorning(s, { line: `${BEACH}.` }, told(BEACH)),
  39: (s) => saysInTheMorning(s, { text: 'No dream remembered.' }),
  40: (s) => saysInTheMorning(s, { text: 'The dream is not known.' }, { dream: { dreamed: 'unknown', dream: 'unknown' } }),
  41: (s) => saysInTheMorning(s, { text: NOT_YET }, { ways: { [DREAMING]: OFFLINE() } }),
  async 42(s) {
    goesToBed(s, { ways: { [DREAMING]: OFFLINE() } });
    await s.until('31:50');
    await s.tap('pause');
    await openAt(s, '34:00');
    await s.shows(theSleep('Awake', `${NIGHT} ${NOT_YET}`));
    await openAt(s, '35:00');
    await s.shows({ ...theSleep('Awake', NIGHT), [DREAM_LINE]: '' });
  },
  async 43(s) {
    goesToBed(s, { sleeps: { '14:15': YES, '15:15': NO }, ...told(BEACH), ways: { [WAKING]: { text: '{"wake_at":"15:00"}' } } });
    await openAt(s, '15:40');
    await s.shows({ ...theSleep('Awake', 'Slept from about 14:15 to about 15:00.'), [DREAM_LINE]: '' });
  },
  async 44(s) {
    goesToBed(s, { sleeps: { '23:15': YES, [AWAKE_AT]: NO, '47:30': YES }, ...told(BEACH) });
    await openAt(s, '47:40');
    await s.shows({ ...theSleep('Asleep', 'Since about 23:30. Wakes up at 07:30.'), [DREAM_LINE]: '' });
  },
};
/** Beside story 41: replies that cannot be read are none. The last one is a text in good JSON that repeats what was asked for. */
const unreadable = [BEACH, '', '{"dreamed":"yes","dream":"I was', '{"dreamed":"[yes|no|unknown]","dream":"[...]"}'].map((text) => (
  (s) => saysInTheMorning(s, { text: NOT_YET }, { ways: { [DREAMING]: { text } } })));

/** Story 42 without Pause: the sentence goes with the third question that gets no reply. */
async function afterTheThird(s) {
  goesToBed(s, { ways: { [DREAMING]: OFFLINE() } });
  await openAt(s, '33:20');
  await s.shows(theSleep('Awake', `${NIGHT} ${NOT_YET}`));
  await openAt(s, '33:50');
  await s.shows({ ...theSleep('Awake', NIGHT), [DREAM_LINE]: '' });
}

/** Beside story 44: it tells its dream and sleeps again within 90 minutes. That is the same sleep, and the card is silent until it ends. */
async function asleepAgain(s) {
  goesToBed(s, { sleeps: { '23:15': YES, [AWAKE_AT]: NO, '32:15': YES, '34:15': NO }, ...told(BEACH) });
  await openAt(s, '31:50');
  await s.shows({ [DREAM_LINE]: `${BEACH}.` });
  await openAt(s, '32:40');
  await s.shows({ ...theSleep('Asleep', `${SINCE} The time to wake up is not known.`), [DREAM_LINE]: '' });
  await openAt(s, '34:40');
  await s.shows({ ...theSleep('Awake', 'Slept from about 23:15 to about 10:30.'), [DREAM_LINE]: `${BEACH}.`, [DREAM_FROM]: '' });
}

/** Story 45: a dream with signs of a page in it, or a very long one. It is shown as text, and nothing is wider than the phone. */
const STRANGE = ['<b>I fell</b><img src="x"> & "woke" up', `I ran ${'on and '.repeat(41)}on`, `I ran ${'o'.repeat(294)}`];
const shownAsText = (dream) => async (s) => {
  await saysInTheMorning(s, { line: `${dream}.` }, told(dream));
  const { parts, isTooWide } = await s.panel.frame.evaluate(() => {
    const page = globalThis.document.documentElement;
    const line = [...globalThis.document.querySelectorAll('dt')].find((name) => name.textContent === 'Dream').nextElementSibling;
    const { left, right } = line.getBoundingClientRect();
    const isWider = [page, line].some(({ scrollWidth, clientWidth }) => scrollWidth > clientWidth);
    return { parts: line.childElementCount, isTooWide: isWider || left < 0 || right > page.clientWidth };
  });
  s.same('parts of a page in the dream', parts, 0);
  s.same('wider than the phone', isTooWide, false);
};

/** The night of story 38 and the nap of story 46, from 14:30 to 15:30. It says nothing of a dream after that. */
const napsAfterNoon = (s) => goesToBed(s, { sleeps: { '23:15': YES, [AWAKE_AT]: NO, '38:30': YES, '39:30': NO }, ...told(BEACH) });
const OF_THE_NAP = 'Slept from about 14:30 to about 15:30.';
const OF_THE_NIGHT = 'From the sleep that ended at about 07:30.';

/** Whether the small line stands below the dream, and in smaller letters. Null when it is not there. */
const lookOfTheDream = ({ frame }) => frame.evaluate((sentence) => {
  const { document, getComputedStyle } = globalThis;
  const dream = [...document.querySelectorAll('dt')].find((name) => name.textContent === 'Dream').nextElementSibling;
  const small = [...document.querySelectorAll('body *')].find((element) => !element.childElementCount && element.textContent === sentence);
  if (!small) return null;
  const [sizeOfDream, sizeOfSmall] = [dream, small].map((element) => Number.parseFloat(getComputedStyle(element).fontSize));
  const gap = small.getBoundingClientRect().top - dream.getBoundingClientRect().bottom;
  return { isBelow: gap > -0.5, isSmaller: sizeOfSmall < sizeOfDream }; // Firefox rounds each place, so two that touch may differ a little
}, OF_THE_NIGHT);

/** A promise on each of the three cards: two that are not confirmed, and a question for the outfit that did not get through. */
const PROMISED = {
  place: 'The app asks again at the next send.', sleep: 'The app asks again at the next send.', outfit: 'The app asks again after the next reply.',
};
const sentencesOf = async (s) => {
  const texts = await s.day.texts();
  return Object.keys(PROMISED).map((name) => [name, texts[`${name}-sentence`]]);
};
/** Compares the end of each card, and what stands in front of it: that stays. Nothing on the page may promise a question of itself. */
async function promises(s, isPromised, before) {
  const now = await sentencesOf(s);
  for (const [name, sentence] of now) s.same(`a promise on the card of the ${name}: "${sentence}"`, sentence.endsWith(PROMISED[name]), isPromised);
  const kept = now.map(([name, sentence]) => sentence.replace(PROMISED[name], '').trim());
  if (before) s.same('the rest of the cards', kept.join(' | '), before.join(' | '));
  if (!isPromised) s.same('promises on the page', promisesIn(await s.day.texts()).join(' | '), '');
  return kept;
}

/** Until 22:50 three cards promise a question: what Isa says now is not clear, and the question for the outfit does not get through. */
async function promising(s) {
  goesToBed(s);
  await s.until('22:18');
  s.kinIs((n, question) => (topicOf(question) === OUTFIT ? OFFLINE() : { text: '{"place":"unknown","action":"unknown"}' }));
  await s.until('23:18');
}

/** Story 55: what the last send and the list say, as "Isa" for a send with her name. */
const namesOfSends = async ({ panel, day }) => {
  const list = await panel.frame.locator('#log li').allTextContents();
  const last = (await day.texts())['last-result'];
  return [last, ...list].map((line) => nameIn(line.replace(/^.*\d\d:\d\d/, '')).replace(' \u00b7 ', ''));
};

/** Beside story 52: a nap over midnight. The hour of the sleep before goes without its day. */
async function napsOverMidnight(s) {
  const ways = { [WAKING]: { text: '{"wake_at":"unknown"}' } };
  goesToBed(s, { sleeps: { '14:15': YES, '19:15': NO, '23:15': YES, '24:15': NO }, ...told(BEACH), ways });
  await openAt(s, '24:35');
  await s.shows({ ...theSleep('Awake', 'Slept from about 23:15 to about 00:15.'), [DREAM_LINE]: `${BEACH}.` });
  await s.shows({ [DREAM_FROM]: 'From the sleep that ended at about 19:15.' });
}

const LATER_DREAMS = {
  async 'dream-52'(s) {
    napsAfterNoon(s);
    await openAt(s, '39:50');
    await s.shows({ ...theSleep('Awake', OF_THE_NAP), [DREAM_LINE]: `${BEACH}.`, [DREAM_FROM]: OF_THE_NIGHT });
    s.same('its small line', JSON.stringify(await lookOfTheDream(s.panel)), JSON.stringify({ isBelow: true, isSmaller: true }));
    await openAt(s, '43:25'); // 5 minutes before the end of its 12 hours
    await s.shows({ [DREAM_LINE]: `${BEACH}.`, [DREAM_FROM]: OF_THE_NIGHT });
    await s.until('43:31'); // the panel is open: it goes without a new reply
    await s.shows({ ...theSleep('Awake', OF_THE_NAP), [DREAM_LINE]: '', [DREAM_FROM]: '' });
  },
  async 'dream-53'(s) {
    napsAfterNoon(s);
    await openAt(s, '43:35');
    await s.shows({ ...theSleep('Awake', OF_THE_NAP), [DREAM_LINE]: '', [DREAM_FROM]: '' });
  },
  async 'dream-54'(s) {
    await promising(s);
    const cards = await promises(s, true);
    for (const id of ['pause', 'play', 'stop']) {
      await s.panel.tap(id);
      await promises(s, id === 'play', cards); // from the tap on
      await s.day.wait(2 * SECOND);
      await promises(s, id === 'play', cards);
    }
    await openAt(s, '23:40');
    await promises(s, false, cards);
    await s.tap('play');
    await promises(s, true, cards);
  },
  async 'dream-55'(s) {
    goesToBed(s);
    await openAt(s, '32:00');
    s.same('names', String(await namesOfSends(s)), String(Array.from({ length: 5 }, () => '')));
    await s.panel.frame.selectOption('#kin', BO.id);
    s.same('names from the tap on', String(await namesOfSends(s)), String(Array.from({ length: 5 }, () => ISA.name)));
    await s.until('32:33');
    s.same('names after a send to the other', String(await namesOfSends(s)), String(['', '', ...Array.from({ length: 4 }, () => ISA.name)]));
    s.same('the last send', /^Reply in \d+ s$/.test((await s.day.texts())['last-result']), true);
    await s.panel.frame.selectOption('#kin', ISA.id);
    s.same('names when the first is chosen again', String(await namesOfSends(s)), String([BO.name, BO.name, '', '', '', '']));
  },
};

/** Beside story 54: Stop is not saved, so the app goes on, and the promise comes back. */
async function stopIsLost(s) {
  await promising(s);
  const cards = await promises(s, true);
  await s.panel.setTrouble({ 'files.write': { fails: true } });
  await s.panel.tap('stop');
  await promises(s, false, cards);
  await s.day.wait(20 * SECOND);
  await promises(s, true, cards);
}

/** Beside story 54: the choices cannot be read. The last known one holds, and a panel that never read any promises nothing. */
async function choicesAreLost(s) {
  await promising(s);
  const cards = await promises(s, true);
  await s.panel.setTrouble({ 'files.read': { fails: true } });
  await s.day.wait(2 * MINUTE);
  await promises(s, true, cards);
  await s.panel.setTrouble({});
  await s.day.put(FILES.RUN, '{');
  await s.day.wait(2 * MINUTE);
  await promises(s, false, cards);
}

/** Beside story 54: with damaged files the app starts over, and in Pause it promises no question. */
async function damagedInPause(s) {
  await s.tap('pause');
  for (const path of [FILES.PLACE, SLEEP_FILE, FILES.OUTFIT]) await s.day.put(path, '{');
  await s.day.wait(MINUTE + SECOND);
  const text = 'None can be shown. The app starts over.';
  await s.shows({ 'place-sentence': text, 'sleep-sentence': text, 'outfit-sentence': text });
}

/** Beside story 55: sends to a Kin that is not in the list, or before the list came, and a failed one. */
async function anotherKin(s) {
  s.kinIs(OFFLINE);
  await s.until('10:18');
  const last = async () => (await s.day.texts())['last-result'];
  s.same('a failed send to the chosen Kin', nameIn(await last()), '');
  await s.panel.frame.selectOption('#kin', BO.id);
  s.same('a failed send to another', nameIn(await last()), `${ISA.name} \u00b7 `);
  await s.day.attach([BO]);
  await s.day.wait(2 * MINUTE);
  s.same('a send to a Kin that is not in the list', nameIn(await last()), 'Another Kin \u00b7 ');
}

/** Beside story 55: without a chosen Kin each send has its name, and before the list came nobody knows it. */
const nobodyChosen = (whose) => async (s) => {
  await s.until('10:18');
  s.same('a send to the chosen Kin', nameIn((await s.day.texts())['last-result']), '');
  await s.day.put(FILES.CHOSEN_KIN, JSON.stringify({ ...JSON.parse(await s.panel.file(FILES.CHOSEN_KIN)), kinId: null }));
  await s.day.wait(MINUTE + SECOND);
  s.same('a send, and no Kin is chosen', nameIn((await s.day.texts())['last-result']), `${whose} \u00b7 `);
};

const NIGHTS = {
  async 49(s) {
    goesToBed(s);
    await openAt(s, '27:00');
    await s.shows({ ...RESTS, next: '07:30', countdown: 'in 4 h 29 min', ...theSleep('Asleep', ASLEEP) });
    await s.sees(green('07:30'));
    s.sent('22:15', '23:15', '00:15');
  },
  async 50(s) {
    goesToBed(s);
    await openAt(s, '27:05');
    await s.panel.tap('play');
    await s.day.wait(SECOND);
    s.same('saved at the tap', (await s.panel.file(FILES.RUN)).includes(iso(s.at('27:05')).slice(0, 16)), true);
    await s.shows({ title: 'Running', next: '03:15' });
    await s.until('27:18');
    s.sent('22:15', '23:15', '00:15', '03:15');
  },
  async 51(s) {
    goesToBed(s);
    await openAt(s, '32:00');
    await s.shows(theSleep('Awake', `${NIGHT} No dream remembered.`));
  },
  async 52(s) {
    goesToBed(s, { sleeps: { '23:15': YES, '24:15': UNCLEAR } });
    await openAt(s, '24:20');
    await s.shows(theSleep('Asleep', `${ASLEEP} The last reply did not say whether ${ISA.name} is asleep. The app asks again at the next send.`));
  },
  async 53(s) {
    goesToBed(s);
    await s.until('27:00');
    await s.panel.frame.selectOption('#kin', BO.id);
    await s.day.wait(2 * SECOND);
    await s.shows(NOBODY_KNOWS(BO.name));
    await s.panel.frame.selectOption('#kin', ISA.id);
    await s.day.wait(2 * SECOND);
    await s.shows(theSleep('Asleep', ASLEEP));
  },
  async 59(s) {
    goesToBed(s);
    await s.until('23:50');
    await s.tap('pause');
    await openAt(s, '34:00');
    await s.shows(theSleep('Asleep', `${SINCE} Was to wake up at 07:30.`));
  },
  async 60(s) {
    const says = async (last) => {
      const { 'outfit-sentence': sentence } = await s.day.texts();
      s.same('the failure on the card of the outfit', sentence.startsWith('The last outfit question did not get through.'), true);
      s.same('its last sentence', sentence.slice(sentence.indexOf('The app asks again')), last);
    };
    goesToBed(s, { ways: { [OUTFIT]: OFFLINE() } });
    await s.until('23:18');
    await says('The app asks again after the next reply.'); // it sleeps, and was not asked yet in this sleep
    await openAt(s, '27:00');
    await says(`The app asks again when ${ISA.name} is awake.`);
    const outfits = s.world.files.get(FILES.OUTFIT);
    await s.day.put(FILES.OUTFIT, '{');
    await openAt(s, '27:02');
    await s.shows({
      'outfit-title': 'The saved outfits are damaged',
      'outfit-sentence': `None can be shown. The app starts over, and asks again when ${ISA.name} is awake.`,
    });
    await s.day.put(FILES.OUTFIT, outfits);
    await s.until('31:33');
    await says('The app asks again after the next reply.'); // awake, and the question failed again
    goesToBed(s);
    await s.until('32:33');
    s.same('awake', (await s.day.texts())['outfit-sentence'].includes('The app asks again'), false);
  },
  async 61(s) {
    goesToBed(s);
    await openAt(s, '23:40');
    await s.shows(RESTS);
  },
  ...DREAMS,
  ...LATER_DREAMS,
  /** The no of the morning is not saved, so the card tells what was saved in the evening, with an hour that is over. */
  async lost(s) {
    goesToBed(s);
    await s.until('31:00');
    s.world.plan = (call, path) => (call === 'write' && path === SLEEP_FILE ? OFFLINE() : {});
    await openAt(s, '31:33');
    await s.shows(theSleep('Sleep not confirmed', `The 07:30 reply could not be saved. This is from 00:15: asleep. ${SINCE} Was to wake up at 07:30.`));
  },
  /**
   * `same` for the place: from a question that went without the saved one it says nothing, and was not left unsaved. Left out is
   * the known limit of docs/modules/place.md: a `same` alone, without an action, about a place not confirmed, that was not saved.
   */
  async same(s) {
    goesToBed(s);
    await s.until('22:18');
    const says = (action) => s.kinIs((n, question) => (
      { text: topicOf(question) === PLACE ? `{"place":"Same.","action":"${action}","asleep":"no"}` : '{"same_outfit":"yes"}' }));
    says('unknown');
    let reads = 0;
    s.world.plan = (call, path) => (call === 'read' && path === FILES.PLACE && (reads += 1) === 1 ? OFFLINE() : {});
    await openAt(s, '23:18');
    await s.shows(thePlace('Place not confirmed', 'The last reply was not clear about the place. Last confirmed at 22:15. The app asks again at the next send.'));
    says('reading');
    s.world.plan = (call, path) => (call === 'write' && path === FILES.PLACE ? OFFLINE() : {});
    await openAt(s, '24:18');
    await s.shows(thePlace('Place not confirmed', 'The 00:15 reply could not be saved. This is from 4 Aug, 22:15.'));
    s.world.plan = () => ({});
    await openAt(s, '25:18');
    await s.shows(thePlace('Place confirmed', 'Confirmed at 01:15. The same since 4 Aug, 22:15.'));
  },
  /**
   * A yes with an explanation beside another place is no clear answer: the panel reads it as the run does, saved or not. Without an
   * action nothing but that tells it that the reply was saved.
   */
  async doubt(s) {
    goesToBed(s);
    await s.until('22:18');
    const says = (said) => s.kinIs((n, question) => (
      { text: topicOf(question) === PLACE ? JSON.stringify({ action: 'reading', ...said, asleep: 'no' }) : '{"same_outfit":"yes"}' }));
    const moved = { same_place: 'yes, just moved to the garden', place: 'garden' };
    says({ ...moved, action: 'unknown' });
    await openAt(s, '23:18');
    const unclear = 'The last reply was not clear about the place. Last confirmed at';
    await s.shows({ ...thePlace('Place not confirmed', `${unclear} 22:15. The app asks again at the next send.`), place: 'bedroom' });
    says(moved);
    await openAt(s, '24:18');
    const again = thePlace('Place not confirmed', `${unclear} 4 Aug, 22:15. The app asks again at the next send.`);
    await s.shows({ ...again, place: 'bedroom', action: 'reading' });
    s.world.plan = (call, path) => (call === 'write' && path === FILES.PLACE ? OFFLINE() : {});
    await openAt(s, '25:18');
    await s.shows(thePlace('Place not confirmed', 'The 01:15 reply could not be saved. This is from 00:15.'));
    s.world.plan = () => ({});
    says({ same_place: 'yes, still here', place: 'bedroom' });
    await openAt(s, '26:18');
    await s.shows(thePlace('Place confirmed', 'Confirmed at 02:15. The same since 4 Aug, 22:15.'));
  },
  /**
   * Badly written JSON: the panel reads what the run read. So it says that a reply could not be saved only when that is so, and shows
   * one of which nothing was read.
   */
  async slips(s) {
    const NOT_SAVED = 'could not be saved';
    const says = (text) => s.kinIs((n, question) => ({ text: topicOf(question) === PLACE ? text : '{"same_outfit":"yes"}' }));
    const isTold = async (right) => s.same(`"${NOT_SAVED}" on the panel`, Object.values(await s.day.texts()).some((text) => text.includes(NOT_SAVED)), right);
    const place = "Isa's room";
    const roomBy = (slip) => withSlips(Object.entries({ same_place: 'no', place, action: 'reading "Dune" again', asleep: 'no' }), SLIPS[slip]);
    goesToBed(s);
    await s.until('22:18');
    let hour = 23;
    for (const slip of Object.keys(SLIPS)) {
      says(roomBy(slip));
      await s.until(`${hour}:18`);
      await s.shows({ 'place-title': 'Place confirmed', place, action: 'reading "Dune" again', 'sleep-title': 'Awake', 'reply-text': '' });
      await isTold(false);
      hour += 1;
    }
    for (const same of ["'same_place':'no'", "'same_place':'yes'", "'same_place':'no','same_place':'no'"]) { // it was not asked for
      await s.day.put(FILES.PLACE, '{"v":1,"places":{}}');
      says(`{${same},'place':'Isa's room','action':'reading "Dune" again','asleep':'no'}`);
      await s.until(`${hour}:18`);
      await s.shows({ place, action: 'reading "Dune" again' });
      await isTold(false);
      hour += 1;
    }
    says("{'same_place':'no','place':'garden','action':'cooking','asleep':'no'}");
    s.world.plan = (call, path) => (call === 'write' && path === FILES.PLACE ? OFFLINE() : {});
    await s.until(`${hour}:18`);
    await s.shows({ place, 'reply-text': '' });
    await isTold(true);
    s.world.plan = () => ({});
    for (const unread of ["{'same_place':'no','place':'garden','action':'cook", '{same_place:"no",place:"garden",place:"sofa",asleep:"no"}']) {
      hour += 1;
      says(unread);
      await s.until(`${hour}:18`);
      await s.shows({ 'place-title': 'Place not confirmed', place, 'reply-text': unread });
      await isTold(false);
    }
  },
  /** What the table "In the panel" of docs/modules/sleep.md says beside what the stories do. */
  async cards(s) {
    const failToSave = (isFailing) => { s.world.plan = (call, path) => (isFailing && call === 'write' && path === SLEEP_FILE ? OFFLINE() : {}); };
    const sees = async (clock, title, sentence) => { await s.until(clock); await s.shows(theSleep(title, sentence)); };
    goesToBed(s);
    await s.shows(NOBODY_KNOWS(ISA.name));
    failToSave(true);
    await sees('22:18', 'Sleep not known', 'The 22:15 reply could not be saved. The app asks again at the next send.');
    failToSave(false);
    await s.day.until(s.at('22:30'));
    await s.tap('stop');
    await s.tap('play');
    await sees('22:48', 'Awake', 'No sleep is known yet.');
    await s.until('23:47');
    failToSave(true);
    await sees('24:48', 'Sleep not confirmed', 'The 00:45 reply could not be saved. This is from 23:45: asleep. Since about 23:45. Wakes up at 07:30.');
    failToSave(false);
    await s.day.put(SLEEP_FILE, '{');
    await openAt(s, '24:55');
    await s.shows(theSleep('The saved sleeps are damaged', 'None can be shown. The app starts over, and asks again at the next send.'));
    goesToBed(s, { ways: { [WAKING]: { text: '{"wake_at":"unknown"}' } } });
    await s.tap('play'); // it rests, by the last reply
    await sees('25:03', 'Asleep', 'Since about 01:00. The time to wake up is not known.');
  },
};

/**
 * Story 62: a choice is not saved, for Kindroid takes 11 seconds, and the slider is back where it was. The person chooses that value,
 * which a key cannot move any further. It is saved, or the panel tells that it was not.
 */
const backAgain = (hand) => async (s) => {
  const { intervalMin: chosen } = await s.choices();
  const [there, back] = hand(s, chosen);
  await s.panel.setTrouble({ 'files.write': { ms: 11 * SECOND } });
  await there();
  await s.day.wait(9 * SECOND);
  s.same('"was not saved" on the panel', (await s.day.texts())['notice-text'].includes('was not saved'), true);
  await s.panel.setTrouble({});
  await back();
  s.same('the slider', (await readChoice(s.panel)).every, chosen);
  await s.day.wait(2 * MINUTE);
  const [{ intervalMin: saved }, { every: shown }, texts] = [await s.choices(), await readChoice(s.panel), await s.day.texts()];
  const isTold = texts['notice-text'].includes('was not saved');
  s.same(`${chosen} ${hand.name}, saved or told that it was not`, isTold || saved === chosen, true);
  s.same('the slider shows what is saved', shown, saved);
};
const byKey = (s, chosen) => (chosen === 15 ? ['ArrowRight', 'ArrowLeft'] : ['ArrowLeft', 'ArrowRight']).map((key) => () => s.panel.slide(key));
const byHomeAndEnd = (s, chosen) => (chosen === 15 ? ['End', 'Home'] : ['Home', 'End']).map((key) => () => s.panel.slide(key));
/** The notice moves the slider, so its place is looked up before each tap. */
const byFinger = (s, chosen) => (chosen === 15 ? [30, 15] : [45, 60]).map((every) => async () => {
  const THUMB = 36; // its centre runs from half its width to half its width before the end
  const { x, y, width, height } = await s.panel.frame.locator('#track').boundingBox();
  await s.panel.page.mouse.click(x + THUMB / 2 + ((width - THUMB) * EVERY.indexOf(every)) / (EVERY.length - 1), y + height / 2);
});

/** How the day of a story begins, where it is not as usual. */
const PLAY = { 43: '13:02' };
const HOW = { 18: { panels: 2 }, 27: { isRunning: true, trouble: { kins: { silent: true } } } };

const RUNS = [
  ...Object.entries({ ...LOCKS, ...PERSON, ...PANEL, ...LISTS, ...TESTS }).map(([number, tell]) => [number, tell, HOW[number] ?? {}]),
  ['7', night, { play: '00:20' }],
  ...[AHEAD.fast, AHEAD.slow].map((ahead) => ['20', wrongClock, { play: '10:03', isRunning: true, ahead }]),
  ...Object.entries(NIGHTS).map(([number, tell]) => [number, tell, { play: PLAY[number] ?? '22:02', every: OF_THE_SLEEP[number] }]),
  ['42', afterTheThird, { play: '22:02', every: 60 }], ['44', asleepAgain, { play: '22:02', every: 60 }],
  ...unreadable.map((tell) => ['41', tell, { play: '22:02', every: 60 }]),
  ...[stopIsLost, choicesAreLost, damagedInPause].map((tell) => ['dream-54', tell, { play: '22:02', every: 60 }]), ['dream-55', anotherKin, { every: 15 }],
  ['dream-52', napsOverMidnight, { play: '13:02', every: 60 }], ['dream-55', nobodyChosen(ISA.name)], ['dream-55', nobodyChosen('Another Kin'), { isRunning: true, trouble: { kins: { silent: true } } }],
  ...STRANGE.map((dream) => ['45', shownAsText(dream), { play: '22:02', every: 60 }]),
  ...[byKey, byHomeAndEnd, byFinger].flatMap((hand) => [15, 60].map((every) => ['62', backAgain(hand), { every }])),
];
await tellStories(part, RUNS);
