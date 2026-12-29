// Dead things of the panel: every sentence in its source must be shown at some moment, every id of the page must be asked
// for, every rule of the style must match something, and every class must have one. The moments are made here one by one,
// so a new sentence without a way to it is found.
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { FILES } from '../../src/core/saved.js';
import { openPanel, readTexts } from './browser.mjs';
import { appAt } from './day.mjs';
import {
  EMPTY_GROUP, EMPTY_LIST, GOES_ON, GONE, GROUP, LOCK, NEXT_START, NOT_KNOWN, NOT_NEEDED, NO_ACCESS, NO_ANSWER, NO_LIST, SOONER, UNREAD,
} from './light-model.mjs';
import { MINUTE, QUARTER } from './model.mjs';
import { inParallel } from './parallel.mjs';
import { APP, openPart } from './part.mjs';
import { KINS, failure, loadApp } from './world.mjs';

const { parse } = createRequire(new URL('../../../tools/', import.meta.url))('acorn'); // it comes with ESLint
const part = openPart({ app: APP });
const app = await loadApp(part.app);
const AT = Date.parse('2026-08-07T11:20:00Z');
const TOGETHER = 6;
const wrong = (what) => part.note(null, what);

const words = new Set(); // everything that was on the page
const seen = { ids: new Set(), selectors: new Set(), classes: new Set() };
const known = { ids: new Set(), selectors: new Set() };

/** What the page holds now: the selectors of the style that match, the classes in use, the ids that the panel asked for. */
const lookAt = ({ frame }) => frame.evaluate(() => {
  const { document } = globalThis;
  const rulesIn = (list) => [...list].flatMap((rule) => (rule.selectorText ? rule.selectorText.split(',').map((one) => one.trim()) : rulesIn(rule.cssRules ?? [])));
  const all = rulesIn([...document.styleSheets].flatMap(({ cssRules }) => [...cssRules]));
  // What only a pointer, the focus or a part of a control makes true is left out of the question.
  const plain = (selector) => selector.replace(/::[\w-]+|:(focus-visible|hover|active)/g, '') || '*';
  return {
    ids: [...document.querySelectorAll('[id]')].map(({ id }) => id),
    asked: [...globalThis.asked],
    selectors: all,
    matching: all.filter((selector) => document.querySelector(plain(selector)) || globalThis.beforeScript.querySelector(plain(selector))),
    classes: [...document.querySelectorAll('[class]')].flatMap(({ classList }) => [...classList]),
    texts: [...document.querySelectorAll('p, h2, h3, dd, dt, li, button, option, label, blockquote')].map(({ textContent }) => textContent),
  };
});

async function note(panel) {
  const now = await lookAt(panel);
  Object.values(await readTexts(panel)).concat(now.texts).forEach((text) => words.add(text));
  const add = (set, items) => items.forEach((item) => set.add(item));
  add(known.ids, now.ids);
  add(known.selectors, now.selectors);
  add(seen.ids, now.asked);
  add(seen.selectors, now.matching);
  add(seen.classes, now.classes);
}

/** Before the page: notes which ids the panel asks for, and keeps the page as it is before its script. */
const watch = (context) => context.addInitScript(() => {
  const { Document, DOMParser, document, fetch, location } = globalThis;
  if (!location.pathname.endsWith('.html')) return; // the page around the panel
  const { getElementById } = Document.prototype;
  globalThis.asked = new Set();
  Document.prototype.getElementById = function ask(id) { globalThis.asked.add(id); return getElementById.call(this, id); };
  globalThis.beforeScript = document;
  const keep = (text) => { globalThis.beforeScript = new DOMParser().parseFromString(text, 'text/html'); };
  fetch('/index.html').then((page) => page.text()).then(keep);
});

const fails = (fields) => () => ({ fails: failure(fields) });
const LOST = { silent: true };
const answer = (result, ms, ready) => ({ action: { ms: 2000, summary: JSON.stringify({ result, ms, ready }) } });
const PROBLEMS = {
  connection: { offline: true }, updating: { status: 503 }, busy: { status: 429, retryAfterMs: 1100 }, denied: { status: 403 },
  failed: { status: 500 },
};
const BO = KINS[1];
const GROUP_CHAT = { group: { id: 'g1', name: 'Friends' } };

/** Changes the choices or the record of the app before the panel opens. */
const edit = (files, path, change) => { files[path] = JSON.stringify({ ...JSON.parse(files[path] ?? '{"v":1}'), ...change }); };
const CHOICES = [FILES.RUN, FILES.INTERVAL, FILES.CHOSEN_KIN];
const runIs = (run) => (files) => edit(files, FILES.RUN, { run });
const [isStopped, isPaused] = ['stopped', 'paused'].map(runIs);
const record = (change) => (files) => edit(files, FILES.STATE, change);
const iso = (t) => new Date(t).toISOString();
const slot = AT - (AT % QUARTER);

const wait = (ms) => (panel) => panel.pass(ms);
const test = (trouble, ms = 4000) => async (panel) => {
  await panel.setTrouble(trouble);
  await panel.tap('test-kin');
  await panel.pass(1000);
  await note(panel);
  await panel.pass(ms);
};
const testPanel = (trouble) => async (panel) => {
  await panel.setTrouble(trouble);
  await panel.tap('test-panel');
  await panel.pass(20000);
};
const lose = (ms) => async (panel) => {
  await panel.setTrouble({ 'files.read': LOST });
  await panel.pass(ms);
};
/** A sleep, and then readings that take their time: the panel cannot tell yet what happened meanwhile. */
const sleep = (ms) => async (panel) => {
  await panel.sleep();
  await panel.setTrouble({ 'files.read': { ms: 5000 } });
  await panel.wake(AT + 3000 + ms);
};
/** A choice that is not saved, and then Stop, which is not saved either. */
const loseTwo = (trouble, choice) => async (panel) => {
  await panel.setTrouble({ 'files.write': trouble });
  await choice(panel);
  await panel.pass(20000);
  await note(panel);
  await panel.tap('stop');
  await panel.pass(20000);
};
/** Presses these one after another, with so many ms after each. */
const press = (...steps) => async (panel) => {
  for (const [id, ms] of steps) {
    if (id) await panel.tap(id);
    await panel.pass(ms);
    await note(panel);
  }
};
/** The panel's page by itself, outside Kindroid. */
const openAlone = async ({ page }) => {
  await page.goto(new URL('/index.html', page.url()).href);
  await note({ frame: page.mainFrame() });
};
const missed = (n, count) => ({ slot: iso(slot - n * QUARTER), at: iso(slot), ms: null, result: 'missed', count, kinId: null });
const without = (...names) => (files) => { for (const name of names) delete files[name]; };
const damage = (...names) => (files) => { for (const name of names) files[name] = '{'; };
const both = (...changes) => (files) => changes.forEach((change) => change(files));
const isOutTo = (kinId) => record({ sending: { slot: iso(slot), at: iso(AT - 10000), kinId } });
const isOut = isOutTo('k1');
const editKin = (path, key) => (saved) => (files) => edit(files, path, { [key]: { k1: { ...JSON.parse(files[path])[key].k1, ...saved } } });
const place = editKin(FILES.PLACE, 'places');
const outfit = editKin(FILES.OUTFIT, 'outfits');

const HOUR = 60 * MINUTE;
/** The Kin sleeps, waking up in an hour; `saved` changes what is saved of that. */
const asleep = (saved) => (files) => {
  const usual = {
    isAsleep: true, status: 'confirmed', checkedAt: iso(slot), since: iso(slot - 8 * HOUR), until: null, wakeAt: iso(slot + HOUR),
    wakeQuestions: 1, isOutfitAsked: true, dream: null, dreamQuestions: 0, earlierDream: null,
  };
  files[FILES.SLEEP] = JSON.stringify({ v: 1, sleeps: { k1: { ...usual, ...saved } } });
};
const DREAM = { said: 'yes', text: 'I was flying' };
const isAwake = { isAsleep: false, until: iso(slot - HOUR) };
const rests = record({ restUntil: iso(slot + HOUR) });

const asked = (last) => (files) => edit(files, FILES.OUTFIT, { lastQuestion: { k1: last } });

const WORN = { upper: 'a white shirt', lower: 'jeans', shoes: 'boots', accessories: 'none' };
const said = (more) => (n, question) => ({ text: JSON.stringify(question.includes('"upper"') ? { ...WORN, ...more } : { place: 'the kitchen', action: 'cooking', asleep: 'no' }) });

/** The moments: `saved` as appAt() has it, `files` changes the files, and `act` is what happens on the panel. */
const MOMENTS = [
  { saved: { onAsk: said() } },
  { saved: { onAsk: said({ lower: 'one piece' }) }, files: outfit({ since: iso(slot - QUARTER) }) },
  { saved: { onAsk: said() }, files: both(place({ status: 'changed' }), outfit({ status: 'changed' })) },
  { saved: { onAsk: said() }, files: both(place({ status: 'unconfirmed' }), outfit({ status: 'unconfirmed' })) },
  { saved: { onAsk: said() }, files: place({ place: null, checkedAt: null, since: null, status: 'unconfirmed' }) },
  { saved: { onAsk: said(), sends: 4 }, act: lose(2 * MINUTE) },
  ...[() => {}, isPaused].map((run) => ({ files: both(run, damage(FILES.PLACE, FILES.SLEEP, FILES.OUTFIT)) })),
  { files: both(asleep({}), rests) }, { files: both(asleep({}), rests), kins: [] }, { files: asleep({ wakeAt: null, status: 'unconfirmed' }) },
  { files: asleep({ wakeAt: iso(slot - HOUR) }) }, { files: both(asleep({}), outfit({ status: 'unconfirmed' }), asked('failed')) },
  ...[null, DREAM, { said: 'no', text: null }, { said: 'unknown', text: null }].map((dream) => ({ files: asleep({ ...isAwake, dream }) })), { files: asleep({ ...isAwake, since: null, until: null }) },
  { files: asleep({ ...isAwake, since: iso(slot - 2 * HOUR), earlierDream: { text: DREAM.text, until: iso(slot - 8 * HOUR) } }) },
  { saved: { onAsk: said() }, files: asleep({ checkedAt: iso(slot - QUARTER) }), act: wait(5 * MINUTE) },
  { trouble: { kins: LOST }, files: both(asleep({}), rests) },
  { saved: { onAsk: said() }, files: both(place({ checkedAt: iso(slot - QUARTER), actionAt: iso(slot - QUARTER) }), asked('failed')), act: wait(5 * MINUTE) },
  { saved: { onAsk: said() }, files: without(FILES.PLACE, FILES.OUTFIT), act: wait(5 * MINUTE) },
  ...['failed', 'unreadable', 'read'].map((last) => ({ files: asked(last) })),
  ...Object.values(PROBLEMS).flatMap((fields) => [1, 8].map((sends) => ({ saved: { sends, onAsk: fails(fields) } }))),
  { saved: { onAsk: () => ({ text: '' }) } },
  { saved: { onAsk: () => ({ ms: 10 * MINUTE }) } },
  { saved: { onAsk: () => ({ ms: 45000 }) } },
  { kins: [BO] }, ...[[], [BO], KINS].map((kins) => ({ saved: { kins: [BO] }, kins })),
  { kins: [BO], files: isStopped }, { kins: [] }, { kins: [], files: isStopped },
  { kins: [{ id: 'k1' }], files: without(...CHOICES, FILES.STATE) },
  { trouble: { 'files.read': LOST }, act: wait(MINUTE) },
  { trouble: { kins: LOST }, files: without(...CHOICES, FILES.STATE), act: wait(10000) },
  { kins: [], files: without(...CHOICES, FILES.STATE) }, { kins: [BO], current: GROUP_CHAT }, { kins: [], current: GROUP_CHAT },
  { kins: [], current: GROUP_CHAT, files: without(...CHOICES, FILES.STATE) },
  { act: async (panel) => { await panel.setTrouble({ 'files.write': LOST }); await press(['stop', 1000])(panel); } },
  { act: openAlone },
  ...CHOICES.map((path) => ({ files: damage(path) })), { files: damage(FILES.STATE) }, { files: both(damage(FILES.STATE), isPaused) },
  { files: isOut, act: wait(5 * MINUTE) },
  { saved: { sends: 2, onAsk: fails({ offline: true }) }, files: isOut },
  { saved: { onAsk: fails({ offline: true }) }, act: wait(11 * MINUTE) },
  { files: isOut, act: (panel) => panel.tap('stop') },
  { files: isOut, act: (panel) => panel.frame.selectOption('#kin', BO.id) }, { files: isOutTo('k9') },
  { files: isOut, act: lose(4 * MINUTE) },
  { files: record({ log: [missed(1, 3), missed(2, 1)] }) },
  { files: record({ log: [{ slot: iso(slot), at: iso(AT), ms: 4000, result: 'discarded', kinId: 'k9' }] }) },
  { act: press(['', 10 * MINUTE + 20000], ['', 4 * MINUTE], ['', 4 * MINUTE]) },
  { act: lose(16 * MINUTE) }, { act: sleep(16 * MINUTE) }, { files: isOut, act: sleep(4 * MINUTE) },
  { act: press(['pause', 2000], ['', 14 * MINUTE], ['stop', 2000]) },
  { saved: { every: 60 }, act: press(['pause', 2000]) },
  { act: loseTwo({ fails: true }, (panel) => panel.slide('End')) },
  { act: loseTwo({ fails: true }, (panel) => panel.frame.selectOption('#kin', BO.id)) },
  { files: isStopped, act: loseTwo(LOST, (panel) => panel.tap('play')) },
  { act: loseTwo(LOST, (panel) => panel.tap('pause')) },
  { act: async (panel) => { await panel.setTrouble({ 'files.read': { ms: 3000 } }); await panel.pass(70000); } },
  { act: testPanel({}) }, { act: testPanel({ 'files.read': { ms: 3000 } }) }, { act: testPanel({ 'files.read': LOST }) },
  { act: test(answer('no_kin', 900, false)) }, { act: test(answer('ok', 4000, true)) }, { act: test(answer('ok', 45000, true)) }, { act: test(answer('ok', 4000, false)) },
  { act: test(answer('slow', 49000, false)) }, { act: test(answer('connection', 900, false)) }, { act: test(answer('denied', 900, false)) },
  { act: test({ action: { fails: true } }) }, { act: test({ action: LOST }, 4 * MINUTE) },
];

async function visit({ saved = {}, files: change = () => {}, kins = KINS, current, trouble, act = async () => {} }) {
  const world = await appAt(app, AT, { kins: KINS, ...saved });
  const files = Object.fromEntries(world.files);
  change(files);
  const onError = (message) => wrong(`an error in the page: ${message}`);
  const panel = await openPanel(part.app, { t: AT, files, kins, current, trouble, prepare: watch, onError });
  await note(panel);
  await panel.pass(3000);
  await note(panel);
  await act(panel);
  if (act !== openAlone) {
    await panel.pass(2000);
    await note(panel);
  }
  await panel.close();
}

/** What the app uses, by docs/modules/dream.md. */
const USED = 'then what they are wearing, when they will wake up or what they dreamed.';

/** The browser's names of keys. Nobody reads those. */
const KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'];

/** The parts of the sentences in a source file: what stands between the values that are put in. */
function sentencesOf(source) {
  const found = [];
  const walk = (node) => {
    if (node === null || typeof node !== 'object') return;
    if (node.type === 'ImportDeclaration' || node.callee?.name === 'Error') return; // nobody reads those
    if (node.type === 'Literal' && typeof node.value === 'string') found.push(node.value);
    if (node.type === 'TemplateElement') found.push(node.value.cooked);
    Object.values(node).flat().forEach(walk);
  };
  walk(parse(source, { ecmaVersion: 'latest', sourceType: 'module' }));
  return found.map((text) => text.trim()).filter((text) => /[a-z]/.test(text) && (/\s/.test(text) || /^[A-Z]/.test(text)) && !KEYS.includes(text));
}

// Used in the page itself: by a label, for a description or in the style.
const html = readFileSync(join(part.app, 'screen/index.html'), 'utf8');
const css = readFileSync(join(part.app, 'screen/clock.css'), 'utf8');
const js = readFileSync(join(part.app, 'screen/app.js'), 'utf8');
const isNamed = (id) => new RegExp(`(for|aria-\\w+)="([^"]* )?${id}[ "]`).test(html) || css.includes(`#${id}`);

await inParallel(MOMENTS, visit, TOGETHER);

const shown = [...words].join('\n');
const folder = join(part.app, 'src/screen');
const sentences = readdirSync(folder).flatMap((file) => sentencesOf(readFileSync(join(folder, file), 'utf8')).map((text) => [file, text]));
const approved = [
  EMPTY_GROUP, EMPTY_LIST, GOES_ON, GONE, GROUP, LOCK, NEXT_START, NOT_KNOWN, NOT_NEEDED, NO_ACCESS, NO_ANSWER, NO_LIST,
  SOONER, UNREAD, USED,
].map((one) => ['the approved texts', one]);
for (const [file, text] of [...sentences, ...approved]) if (!shown.includes(text)) wrong(`never shown, of ${file}: ${text}`);
for (const id of known.ids) if (!seen.ids.has(id) && !isNamed(id)) wrong(`nothing uses the id ${id}`);
for (const selector of known.selectors) if (!seen.selectors.has(selector)) wrong(`nothing matches ${selector}`);
for (const name of seen.classes) if (!css.includes(`.${name}`) && !js.includes(`'${name}'`)) wrong(`nothing uses the class ${name}`);
part.finish({ moments: MOMENTS.length, sentences: sentences.length, ids: known.ids.size, 'rules of style': known.selectors.size });
