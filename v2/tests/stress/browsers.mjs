// The panel in one browser, on small and large phones, sideways, with text twice as large, dark, without motion and in other
// time zones: always the same light and the same words, and nothing cut off. Then its buttons and the slider by finger, by
// mouse and by keyboard alone, what a screen reader gets, and the nights in which the clocks change.
import { createHash } from 'node:crypto';
import { FILES } from '../../src/core/saved.js';
import { ENGINES, openPanel, readChoice, readTexts, savedIn } from './browser.mjs';
import { appAt } from './day.mjs';
import { TITLES } from './light-model.mjs';
import { MINUTE, QUARTER } from './model.mjs';
import { inParallel } from './parallel.mjs';
import { APP, iso, openPart } from './part.mjs';
import { KINS, failure, loadApp } from './world.mjs';

const part = openPart({ app: APP, engine: ENGINES }, { shown: 48 });
const app = await loadApp(part.app);
const AT = Date.parse('2026-08-07T11:20:00Z');
const HOUR = 60 * MINUTE;
const TOGETHER = 4;
const TOUCH = 44; // the smallest side of what a finger must hit, in points
const BIG_TEXT = '200%';
const WORD = 12; // letters: a longer word may go over two lines

const LOOKS = {
  usual: {},
  small: { screen: { width: 320, height: 568 } },
  large: { screen: { width: 430, height: 932 } },
  sideways: { screen: { width: 844, height: 390 } },
  'large text': { text: BIG_TEXT },
  'large text on a small phone': { text: BIG_TEXT, screen: { width: 320, height: 568 } },
  dark: { look: { colorScheme: 'dark' } },
  'no motion': { look: { reducedMotion: 'reduce' } },
  'high contrast': { look: { forcedColors: 'active' } },
  'São Paulo': { look: { timezoneId: 'America/Sao_Paulo' } },
  Auckland: { look: { timezoneId: 'Pacific/Auckland', locale: 'pt-BR' } },
};

const fails = (fields) => () => ({ fails: failure(fields) });
const longName = [{ id: 'k1', name: 'Maximiliana Wolkenstein-Trostburg von und zu Hohenzollern' }, KINS[1]];
/** The files of an app that rests while the Kin sleeps, not confirmed: the longest words of the card. */
const resting = (files) => {
  const [slot, until] = [AT - (AT % QUARTER), AT + 6 * HOUR].map((t) => iso(t - (t % QUARTER)));
  const sleep = {
    isAsleep: true, status: 'unconfirmed', checkedAt: slot, since: iso(AT - 20 * HOUR), until: null, wakeAt: until,
    wakeQuestions: 1, isOutfitAsked: true, dream: null, dreamQuestions: 0, earlierDream: null,
  };
  const state = { ...JSON.parse(files[FILES.STATE]), restUntil: until };
  return { ...files, [FILES.STATE]: JSON.stringify(state), [FILES.SLEEP]: JSON.stringify({ v: 1, sleeps: { k1: sleep } }) };
};
const agoOf = (ms) => iso(AT - ms - (AT % QUARTER));
/** A dream with a word that has no end. */
const LONG_DREAM = `I was on a ${'Donaudampfschifffahrtsgesellschaft'.repeat(8)}`;
/** The Kin woke up from a sleep an hour ago. */
const awake = (sleep) => (files) => {
  const usual = {
    isAsleep: false, status: 'confirmed', checkedAt: agoOf(0), until: agoOf(HOUR), wakeAt: null, wakeQuestions: 1,
    isOutfitAsked: true,
  };
  return { ...files, [FILES.SLEEP]: JSON.stringify({ v: 1, sleeps: { k1: { ...usual, ...sleep } } }) };
};
const dreamt = awake({ since: agoOf(9 * HOUR), dream: { said: 'yes', text: LONG_DREAM }, dreamQuestions: 1, earlierDream: null });
const ofTheNight = { text: LONG_DREAM, until: agoOf(8 * HOUR) };
const napped = awake({ since: agoOf(2 * HOUR), dream: null, dreamQuestions: 0, earlierDream: ofTheNight });
/** Another Kin was just chosen: the sends to the first one have its name. */
const chosenAnother = ({ [FILES.CHOSEN_KIN]: chosen, ...files }) => (
  { ...files, [FILES.CHOSEN_KIN]: JSON.stringify({ ...JSON.parse(chosen), kinId: 'k2' }) });
/** What the panel can show: how the app got there, the light, and what the person did. */
const STATES = {
  good: { light: 'green', title: TITLES.good, saved: {} },
  failing: { light: 'yellow', saved: { sends: 1, onAsk: fails({ offline: true }) } },
  'failing for long': { light: 'red', saved: { sends: 8, every: 30, onAsk: fails({ status: 503 }) } },
  'no access': { light: 'red', saved: { onAsk: fails({ status: 403 }) } },
  'not attached': { light: 'red', title: TITLES.not_attached, saved: {}, kins: [KINS[1]] },
  'from a group chat': { light: 'green', title: TITLES.good, saved: {}, kins: [KINS[1]], current: { group: { id: 'g1', name: 'Friends' } } },
  'no Kin chosen': { light: 'none', saved: {}, without: [FILES.CHOSEN_KIN] },
  'in a group without any Kin of the app': {
    light: 'none', saved: {}, without: [FILES.CHOSEN_KIN], kins: [], current: { group: { id: 'g1', name: 'Friends' } },
  },
  offline: {
    light: 'red', title: TITLES.panel_lost, saved: {}, later: { 'files.read': { fails: true } }, act: (panel) => panel.pass(MINUTE),
  },
  'not saved': {
    light: 'yellow', title: TITLES.not_saved, saved: {}, later: { 'files.write': { fails: true } }, act: (panel) => panel.slide('ArrowRight'),
  },
  asleep: { light: 'green', title: TITLES.good, saved: {}, files: resting },
  'asleep, with long names': { light: 'green', saved: {}, files: resting, kins: longName },
  'awake, with a long dream': { light: 'green', title: TITLES.good, saved: {}, files: dreamt },
  'awake after a nap, with the dream of the night': { light: 'green', title: TITLES.good, saved: {}, files: napped },
  'sends to another Kin': { light: 'green', saved: { sends: 8 }, files: chosenAnother, kins: longName },
  paused: { light: 'none', saved: {}, act: (panel) => panel.tap('pause') },
  'long texts': { light: 'green', saved: { onAsk: () => ({ text: 'Donaudampfschifffahrtsgesellschaft'.repeat(20) }) }, kins: longName },
  'a test without an answer': { light: 'green', saved: {}, later: { action: { fails: true } }, act: (panel) => panel.tap('test-kin') },
};

const checked = { looks: 0, texts: 0, 'things to press': 0, 'moments of the clock': 0 };
const wrong = (what) => part.note(null, what);

async function open(state, { screen, look, text } = {}, onError = wrong) {
  const { saved = {}, without = [], files: change = (files) => files, kins = KINS, current, later = {}, act = () => {} } = state;
  const world = await appAt(app, AT, { kins: KINS, ...saved });
  const files = change(Object.fromEntries([...world.files].filter(([name]) => !without.includes(name))));
  const panel = await openPanel(part.app, { t: AT, files, kins, current, engine: part.engine, screen, look, onError });
  if (text) await panel.frame.evaluate((size) => { globalThis.document.documentElement.style.fontSize = size; }, text);
  await panel.pass(3000);
  await panel.setTrouble(later);
  await act(panel);
  await panel.pass(20000); // it saves, and gives up where it must
  return panel;
}

/** The texts on the page that are cut off or on top of each other, as { count, found }. */
const checkTexts = ({ frame }, word) => frame.evaluate((longest) => {
  const { document, innerWidth, NodeFilter } = globalThis;
  const found = [];
  const boxes = [];
  const areOver = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom && a.bottom > b.top;
  /** The first short word of a text that is broken over two lines. */
  const brokenWord = (node, range) => [...node.textContent.matchAll(/\S+/g)].find(({ 0: text, index }) => {
    range.setStart(node, index);
    range.setEnd(node, index + text.length);
    return text.length <= longest && new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size > 1;
  });
  const walker = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node.parentElement;
    if (!node.textContent.trim() || element.closest('[hidden], .dial, select')) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const { left, right } = range.getBoundingClientRect();
    if (left < -1 || right > innerWidth + 1) found.push(`"${node.textContent}" goes over the edge`);
    const { left: from, right: to } = element.getBoundingClientRect();
    if (left < from - 1 || right > to + 1) found.push(`"${node.textContent}" does not fit its box`);
    const broken = brokenWord(node, range);
    if (broken) found.push(`"${broken[0]}" is broken over two lines`);
    range.selectNodeContents(node);
    // Line by line, because the next text may begin where this one ends. Letters are lower than their line.
    const lines = [...range.getClientRects()].map((line) => (
      { left: line.left, right: line.right, top: line.y + line.height * 0.2, bottom: line.y + line.height * 0.8 }));
    const below = boxes.filter((box) => box.lines.some((other) => lines.some((line) => areOver(line, other))));
    found.push(...below.map(({ text }) => `"${node.textContent}" is on top of "${text}"`));
    boxes.push({ text: node.textContent, lines });
  }
  return { count: boxes.length, found };
}, word);

/** What else is wrong with the page, and its colour: too wide, too small to hit, or moving. */
const checkPage = ({ frame }, touch) => frame.evaluate((smallest) => {
  const { document, innerWidth } = globalThis;
  const found = [];
  if (document.documentElement.scrollWidth > innerWidth) found.push('the page scrolls sideways');
  for (const element of document.querySelectorAll('button, select, input')) {
    const { width, height } = element.getBoundingClientRect();
    if (!element.closest('[hidden]') && Math.min(width, height) < smallest) found.push(`#${element.id} is ${width} by ${height}`);
  }
  for (const list of document.querySelectorAll('select:not([hidden])')) {
    if (list.value) continue; // a name may be cut off, a sentence may not
    const alone = list.cloneNode();
    alone.append(new globalThis.Option(list.selectedOptions[0].text));
    Object.assign(alone.style, { position: 'absolute', width: 'max-content', maxWidth: 'none' });
    list.after(alone); // as wide as the sentence needs
    const missing = alone.getBoundingClientRect().width - list.getBoundingClientRect().width;
    alone.remove();
    if (missing > 0.5) found.push(`"${list.selectedOptions[0].text}" does not fit its list by ${missing.toFixed(1)}`);
  }
  if (document.getAnimations().length) found.push('something moves');
  return { found, colour: globalThis.getComputedStyle(document.body).backgroundColor };
}, touch);

const faults = new Map(); // what does not fit in a look, and in which states
const usual = {}; // what the first look shows, by the state

async function checkLook(state, look) {
  const where = `${state}, ${look}`;
  const { light, title } = STATES[state];
  const panel = await open(STATES[state], LOOKS[look], (message) => wrong(`${where}: an error in the page: ${message}`));
  const texts = { ...await readTexts(panel), ping: '', 'line Panel to Kindroid': '' }; // the ping hangs on how fast this computer is
  if (texts.light !== light || (title && !title.includes(texts['light-title']))) wrong(`${where}: it shows ${texts.light}, ${texts['light-title']}`);
  const { count, found } = await checkTexts(panel, WORD);
  const { colour, found: more } = await checkPage(panel, TOUCH);
  for (const what of [...found, ...more]) faults.set(`${look}: ${what}`, new Set(faults.get(`${look}: ${what}`)).add(state));
  usual[state] ??= { texts, colour };
  const other = Object.keys(texts).filter((id) => texts[id] !== usual[state].texts[id]);
  if (other.length) wrong(`${where}: ${other[0]} says "${texts[other[0]]}", usually "${usual[state].texts[other[0]]}"`);
  if (look === 'dark' && colour !== usual[state].colour) wrong(`${where}: the page is ${colour}`); // it has one look only
  checked.looks += 1;
  checked.texts += count;
  await panel.close();
}

async function savedChoice(panel) {
  await panel.pass(3000);
  const { run, intervalMin } = savedIn(await panel.choices());
  return `${run} ${intervalMin}`;
}

async function expectChoice(panel, how, right) {
  checked['things to press'] += 1;
  const [saved, { run, every }] = [await savedChoice(panel), await readChoice(panel)];
  if (saved !== right || `${run} ${every}` !== right) wrong(`${how}: it shows ${run} ${every}, saved is ${saved}, right is ${right}`);
}

/** Everything by the keyboard alone, in the order of the page, always with a mark on what has the focus. */
async function byKeyboard() {
  const panel = await open({ later: { 'files.write': { fails: true } }, act: (it) => it.slide('ArrowRight') });
  await panel.setTrouble({});
  const { keyboard } = panel.page;
  const focused = () => panel.frame.evaluate(() => {
    const { activeElement } = globalThis.document;
    const { outlineStyle, outlineWidth } = globalThis.getComputedStyle(activeElement);
    return { id: activeElement.id, hasMark: outlineStyle !== 'none' && parseFloat(outlineWidth) >= 2 };
  });
  await panel.frame.evaluate(() => { globalThis.document.activeElement.blur(); globalThis.getSelection().removeAllRanges(); });
  await panel.frame.focus('#retry');
  await keyboard.press('Shift+Tab');
  const order = [];
  for (let n = 0; n < 9; n += 1) {
    await keyboard.press('Tab');
    const { id, hasMark } = await focused();
    if (!id || order.includes(id)) break;
    if (!hasMark) wrong(`by keyboard: no mark on ${id}`);
    order.push(id);
  }
  const right = ['retry', 'play', 'pause', 'stop', 'interval', 'kin', 'test-panel', 'test-kin'];
  if (String(order) !== String(right)) wrong(`by keyboard: the order is ${order}, right is ${right}`);
  await panel.frame.focus('#retry');
  await keyboard.press('Enter');
  await expectChoice(panel, 'Try again by keyboard', 'running 30');
  await panel.frame.focus('#pause');
  await keyboard.press('Space');
  await expectChoice(panel, 'Pause by keyboard', 'paused 30');
  await panel.frame.focus('#interval');
  for (const [key, every] of [['ArrowRight', 45], ['End', 60], ['ArrowLeft', 45], ['Home', 15]]) {
    await keyboard.press(key);
    await expectChoice(panel, `the slider with ${key}`, `paused ${every}`);
  }
  await panel.close();
}

/** Taps of a finger, and the slider drawn by the mouse. Where on the slider: 0 for its beginning, 1 for its end. */
async function byFinger() {
  const panel = await open({}, { look: { hasTouch: true } });
  const { page, frame } = panel;
  const spotOn = async (id, share = 0.5) => {
    await frame.locator(id).scrollIntoViewIfNeeded();
    const { x, y, width, height } = await frame.locator(id).boundingBox();
    return [x + 18 + share * (width - 36), y + height / 2]; // 18: half the thumb
  };
  const tap = async (id, share) => page.touchscreen.tap(...await spotOn(id, share));
  for (const [id, run] of [['#pause', 'paused'], ['#stop', 'stopped'], ['#play', 'running']]) {
    await tap(id);
    await expectChoice(panel, `a finger on ${id}`, `${run} 15`);
  }
  for (const [share, every] of [[1, 60], [1 / 3, 30], [0, 15], [2 / 3, 45]]) {
    await tap('#track', share);
    await expectChoice(panel, `a finger on the slider at ${share.toFixed(1)}`, `running ${every}`);
  }
  await page.mouse.move(...await spotOn('#track', 2 / 3));
  await page.mouse.down();
  await page.mouse.move(...await spotOn('#track', 0.4), { steps: 5 });
  await page.mouse.move(...await spotOn('#track', 0), { steps: 5 });
  await page.mouse.up();
  await expectChoice(panel, 'the slider drawn to its beginning', 'running 15');
  await panel.close();
}

/** Names, roles and live regions, as the browser gives them to a screen reader. */
async function byEar() {
  const panel = await open(STATES['not saved']);
  await panel.setTrouble({ action: { silent: true } });
  await panel.tap('test-kin');
  await panel.pass(1000);
  const byRole = (role, more) => panel.frame.getByRole(role, more);
  const texts = await readTexts(panel);
  const heard = {
    'the button Play, pressed': byRole('button', { name: 'Play', exact: true, pressed: true }),
    'the button Pause': byRole('button', { name: 'Pause', exact: true, pressed: false }),
    'the button Stop': byRole('button', { name: 'Stop', exact: true, pressed: false }),
    'the group of the buttons': byRole('group', { name: 'Play, pause or stop' }),
    'the slider': byRole('slider', { name: 'Send every' }),
    'the list of Kins': byRole('combobox', { name: 'Kin', exact: true }),
    'the button Try again': byRole('button', { name: 'Try again' }),
    'the connection test': byRole('button', { name: 'Test connection' }),
    'the Kin test, busy': byRole('button', { name: 'Test Kin', disabled: true }),
    'the state, by itself': byRole('status').filter({ hasText: texts.title }),
    'the light, by itself': byRole('status').filter({ hasText: texts['light-title'] }),
    'the test, by itself': byRole('status').filter({ hasText: 'Testing' }),
    'the notice, at once': byRole('alert').filter({ hasText: 'was not saved' }),
    ...Object.fromEntries(['Clock', 'Sending', 'Connection', 'Place and action', 'Outfit', 'Sends', 'Tests'].map((name) => [`the part ${name}`, byRole('region', { name, exact: true })])),
  };
  for (const [what, found] of Object.entries(heard)) {
    checked['things to press'] += 1;
    if (await found.count() !== 1) wrong(`for a screen reader there is no ${what}`);
  }
  if (await panel.frame.getAttribute('#interval', 'aria-valuetext') !== '15 minutes') wrong('the slider does not say its minutes');
  await panel.close();
}

/** One minute before and after the clocks change, in the zone of the app, on a phone somewhere else. */
const NIGHTS = [
  ['Europe/London', '2026-10-25T00:59:30Z', '01:59', '01:01'],
  ['Europe/London', '2027-03-28T00:59:30Z', '00:59', '02:01'],
  ['America/New_York', '2026-11-01T05:59:30Z', '01:59', '01:01'],
  ['America/New_York', '2027-03-14T06:59:30Z', '01:59', '03:01'],
];
async function night([tz, from, before, after]) {
  const t = Date.parse(from);
  const { files } = await appAt(app, t, { tz, every: 30 });
  const look = { timezoneId: 'Asia/Tokyo' };
  const panel = await openPanel(part.app, { t, files: Object.fromEntries(files), engine: part.engine, look, onError: wrong });
  await panel.pass(2000);
  for (const right of [before, after]) {
    const { time, zone, countdown } = await readTexts(panel);
    if (time !== right || zone !== tz) wrong(`${iso(t)} in ${tz}: it shows ${time}, ${zone}, right is ${right}`);
    if (!/^in \d+ min/.test(countdown)) wrong(`${iso(t)} in ${tz}: the countdown is ${countdown}`);
    checked['moments of the clock'] += 1;
    await panel.pass(90000);
  }
  await panel.close();
}

for (const state of Object.keys(STATES)) await checkLook(state, 'usual');
const others = Object.keys(LOOKS).slice(1).flatMap((look) => Object.keys(STATES).map((state) => [state, look]));
await inParallel(others, (one) => checkLook(...one), TOGETHER);
await Promise.all([byKeyboard(), byFinger(), byEar(), ...NIGHTS.map(night)]);
for (const [what, states] of faults) {
  const when = Object.keys(STATES).filter((state) => states.has(state)).join(', ');
  wrong(`${what} (${states.size === Object.keys(STATES).length ? 'always' : when})`);
}
// The same number in every browser means the same words.
const words = createHash('sha256').update(JSON.stringify(Object.values(usual).map(({ texts }) => texts))).digest('hex').slice(0, 8);
part.finish(checked, { [`(${part.engine})`]: `words ${words}` });
