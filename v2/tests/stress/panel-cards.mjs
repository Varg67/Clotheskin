// The cards of place and outfit on the real panel, in everything that their files can hold: each status, how each last question went, one
// piece, parts that nobody knows, a Kin that sleeps, a file that is damaged and a reply that could not be saved, while the app runs, is
// paused or stopped. Each must say what card-model.mjs says. Then the longest texts on the smallest phone, with letters twice as large.
// `--share 2 --of 3` is the second third: in a slow browser all of it takes longer than a part may.
import { FILES } from '../../src/core/saved.js';
import { BIG_TEXT, checkPage, checkTexts, enlarge } from './fit.mjs';
import { ENGINES, openPanel, promisesIn, readTexts } from './browser.mjs';
import { cardLines, cardText } from './card-model.mjs';
import { appAt } from './day.mjs';
import { FAILED, KEPT, READ, UNREADABLE } from './kept-model.mjs';
import { MINUTE, QUARTER } from './model.mjs';
import { inParallel } from './parallel.mjs';
import { APP, iso, openPart } from './part.mjs';
import { KINS, loadApp } from './world.mjs';

const part = openPart({ app: APP, engine: ENGINES, share: 1, of: 1 }, { shown: 30 });
if (part.share > part.of) throw new Error(`--share ${part.share}: there are only ${part.of}`);
const app = await loadApp(part.app);
const NOW = Date.parse('2026-08-07T11:20:00Z');
const HOUR = 60 * MINUTE;
const TOGETHER = 4;
const [{ id: KIN, name: NAME }, { id: OTHER }] = KINS;
const REPLY = { place: 'garden', action: 'digging', asleep: 'no' };
/** An app whose last send was at 11:15 and got a reply, a few seconds later. */
const base = await appAt(app, NOW, { onAsk: () => ({ text: JSON.stringify(REPLY) }) });
const LATEST = JSON.parse(base.files.get(FILES.STATE)).reply.at;
/** When the files were saved: a moment after that reply, a few sends before it, and the evening before. */
const [SAVED, EARLIER, YESTERDAY] = [400, -6 * QUARTER, -14 * HOUR].map((ms) => iso(Date.parse(LATEST) + ms));

// What the two files can hold

const [SHIRT, DRESS, NOTHING_ON] = [['white shirt', 'jeans', 'boots', 'ring'], ['red dress', 'one piece', 'none', 'none'], ['none', 'none', 'none', 'none']];
const [HALF, HALF_ONE_PIECE] = [['white shirt', null, null, 'none'], ['red dress', 'one piece', null, null]];
const PARTS = Object.keys(KEPT.outfit.fields).slice(0, 4);
const wears = (texts) => Object.fromEntries(PARTS.map((name, i) => [name, texts[i]]));
/** Since when, last confirmed when, and the status. */
const HOW = {
  'confirmed now': [SAVED, SAVED, 'confirmed'], 'confirmed again': [EARLIER, SAVED, 'confirmed'], 'the same since yesterday': [YESTERDAY, SAVED, 'confirmed'],
  'not confirmed': [EARLIER, EARLIER, 'unconfirmed'], 'not confirmed since yesterday': [YESTERDAY, YESTERDAY, 'unconfirmed'], changed: [EARLIER, EARLIER, 'changed'],
};
const recordOf = (how, texts) => { const [since, checkedAt, status] = HOW[how]; return { ...texts, since, checkedAt, status }; };
const LAST = [READ, UNREADABLE, FAILED];
/** What outfit.json may hold: a question that did not give an outfit leaves none confirmed. */
const OUTFITS = [
  ...[undefined, ...LAST].map((last) => ({ saved: null, last })),
  ...Object.entries(HOW).flatMap(([how, [, , status]]) => (status === 'confirmed' ? [READ] : LAST).flatMap((last) => (
    [SHIRT, DRESS, NOTHING_ON, HALF, HALF_ONE_PIECE].map((texts) => ({ saved: recordOf(how, wears(texts)), last }))))),
  { isDamaged: true },
];
/** What the Kin replied to come to a record that holds it. */
const replyTo = ({ status, action }) => (
  { same_place: { confirmed: 'yes', changed: 'no', unconfirmed: 'unknown' }[status], place: 'unknown', action: action ?? 'unknown', asleep: 'no' });
const told = (saved) => ({ saved, reply: replyTo(saved) });
const UNKNOWN = { place: 'unknown', action: 'unknown', asleep: 'no' };
const HERE = { place: 'kitchen', action: 'cooking', actionAt: SAVED };
const BEFORE = { ...HERE, actionAt: EARLIER };
/** What place.json may hold after the last `reply`. `isUnsaved`: that reply is not in it. */
const PLACES = [
  { saved: null, reply: REPLY, isUnsaved: true },
  { saved: null, reply: UNKNOWN },
  ...Object.keys(HOW).map((how) => told(recordOf(how, HERE))),
  told(recordOf('confirmed again', { ...HERE, action: null, actionAt: null })),
  told({ place: null, since: null, checkedAt: null, status: 'unconfirmed', action: 'cooking', actionAt: SAVED }),
  ...['confirmed now', 'changed', 'not confirmed'].map((how) => {
    const [, , status] = HOW[how];
    return { saved: { ...BEFORE, since: YESTERDAY, checkedAt: EARLIER, status }, reply: REPLY, isUnsaved: true };
  }),
  // it says that the place is the same, though the question went without one: a new place, and it is not in the file
  { saved: recordOf('changed', { ...HERE, action: null, actionAt: null }), reply: { ...REPLY, same_place: 'yes', action: 'unknown' }, isUnsaved: true },
  { saved: recordOf('not confirmed since yesterday', BEFORE), reply: REPLY, isUnsaved: true }, // the action is the latest that is known
  { saved: recordOf('not confirmed', BEFORE), reply: null }, // a reply that says nothing is none that could not be saved
  { isDamaged: true, reply: REPLY },
];
const RUNS = ['running', 'paused', 'stopped'];
/** The Kin is awake, or it sleeps and was asked for the outfit in this sleep, or was not yet. */
const SLEEPS = [null, { isOutfitAsked: true }, { isOutfitAsked: false }];
const STATES = OUTFITS.flatMap((outfit) => RUNS.flatMap((run) => SLEEPS.map((sleep) => ({ outfit, run, sleep }))))
  .map((state, i) => ({ ...state, place: PLACES[i % PLACES.length] }));

// The files

/** What each file holds of another Kin, in front of the chosen one. */
const OF_ANOTHER = {
  place: { place: 'beach', action: 'swimming', since: YESTERDAY, checkedAt: YESTERDAY, actionAt: YESTERDAY, status: 'changed' },
  outfit: recordOf('changed', wears(['swimsuit', 'one piece', 'flip-flops', 'towel'])),
};
const fileOf = (topic, { isDamaged, saved, last }) => {
  if (isDamaged) return '{';
  const { key } = KEPT[topic];
  const notes = topic === 'outfit' && { lastQuestion: { [OTHER]: FAILED, ...(last && { [KIN]: last }) } };
  return JSON.stringify({ v: 1, [key]: { [OTHER]: OF_ANOTHER[topic], ...(saved && { [KIN]: saved }) }, ...notes });
};
const sleepFile = ({ isOutfitAsked }) => JSON.stringify({ v: 1, sleeps: { [KIN]: {
  isAsleep: true, status: 'confirmed', checkedAt: LATEST, since: EARLIER, until: null, wakeAt: null, wakeQuestions: 3, isOutfitAsked,
  dream: null, dreamQuestions: 0, earlierDream: null,
} } });

/** The files of the app with these two instead of its own. */
function filesOf({ place, outfit, run, sleep }) {
  const files = Object.fromEntries(base.files);
  const state = JSON.parse(files[FILES.STATE]);
  state.reply.text = place.reply ? JSON.stringify({ ...place.reply, ...(sleep && { asleep: 'yes' }) }) : `${NAME} smiles.`;
  const choice = JSON.parse(files[FILES.RUN]);
  const more = sleep ? { [FILES.SLEEP]: sleepFile(sleep) } : {};
  return {
    ...files, [FILES.STATE]: JSON.stringify(state), [FILES.RUN]: JSON.stringify({ ...choice, run }),
    [FILES.PLACE]: fileOf('place', place), [FILES.OUTFIT]: fileOf('outfit', outfit), ...more,
  };
}

// Whether the cards are right

const checked = { cards: 0, 'cards of one piece': 0, 'replies that could not be saved': 0, 'promises after Stop or in Pause': 0, looks: 0, texts: 0 };
const seen = new Set(); // the titles and the kinds of sentences that were shown

/** The words of a file as the model takes them. */
const factsOf = ({ run, sleep }, { saved = null, last, isUnsaved, isDamaged = false }) => ({
  kin: NAME, saved, last, isDamaged, now: NOW, unsaved: isUnsaved ? LATEST : null, isRunning: run === 'running', isAskedAsleep: Boolean(sleep?.isOutfitAsked),
});

function compareCard(texts, topic, facts, where) {
  const [title, sentence] = cardText(topic, facts);
  const right = { [`${topic}-title`]: title, [`${topic}-sentence`]: sentence, ...cardLines(topic, facts) };
  for (const [id, text] of Object.entries(right)) if (texts[id] !== text) part.note(null, `${where}: ${id} says "${texts[id]}", right is "${text}"`);
  checked.cards += 1;
  seen.add(title);
}

async function checkState(state) {
  const { place, outfit, run, sleep } = state;
  const where = `${run}${sleep ? `, asleep and ${sleep.isOutfitAsked ? '' : 'not '}asked` : ''}, ${JSON.stringify({ place, outfit })}`;
  const onError = (message) => part.note(null, `${where}: an error in the page: ${message}`);
  const panel = await openPanel(part.app, { t: NOW, files: filesOf(state), engine: part.engine, onError });
  await panel.pass(3000);
  const texts = await readTexts(panel);
  for (const [topic, held] of Object.entries({ place, outfit })) compareCard(texts, topic, factsOf(state, held), where);
  if (run === 'running' && texts.light !== 'green') part.note(null, `${where}: the light is ${texts.light}`);
  if (run !== 'running') {
    checked['promises after Stop or in Pause'] += 1;
    for (const text of promisesIn(texts)) part.note(null, `${where}: "${text}"`);
  }
  checked['cards of one piece'] += outfit.saved?.lower === 'one piece';
  checked['replies that could not be saved'] += Boolean(place.isUnsaved);
  await panel.close();
}

// The longest texts

const LONGEST = 300;
const long = (word) => `${word.repeat(LONGEST).slice(0, LONGEST - 1)}…`;
const HARD = {
  'long texts': ['white linen shirt ', 'jeans ', 'boots ', 'ring, '].map(long),
  'words without an end': ['shirt', 'Donaudampfschifffahrt', 'W', 'i'].map(long),
  'other scripts': ['👗'.repeat(140), 'חולצה '.repeat(45), '台所'.repeat(140), 'саксофон-'.repeat(33)],
  'signs of a page': ['<b>red</b><img src=x>', '&amp; "x"', '<!--', '</dd>'],
};
const LONG_NAMES = [{ id: KIN, name: 'Maximiliana Wolkenstein-Trostburg von und zu Hohenzollern' }, KINS[1]];
const LOOKS = {
  usual: {}, small: { screen: { width: 320, height: 568 } }, 'large letters': { text: BIG_TEXT },
  'large letters on a small phone': { text: BIG_TEXT, screen: { width: 320, height: 568 } },
};

async function checkLook([name, texts], [look, { text, screen }]) {
  const where = `${name}, ${look}`;
  const [place, action, ...more] = texts;
  const outfit = { saved: recordOf('changed', wears(texts)), last: FAILED };
  const state = { place: told(recordOf('changed', { ...HERE, place, action })), outfit, run: 'running', sleep: SLEEPS[1] };
  const onError = (message) => part.note(null, `${where}: an error in the page: ${message}`);
  const panel = await openPanel(part.app, { t: NOW, files: filesOf(state), kins: LONG_NAMES, engine: part.engine, screen, onError });
  if (text) await enlarge(panel, text);
  await panel.pass(3000);
  const shown = await readTexts(panel);
  const right = { place, action, upper: place, lower: action, shoes: more[0], accessories: more[1] };
  for (const [id, said] of Object.entries(right)) if (shown[id] !== said) part.note(null, `${where}: ${id} is not shown as it is saved`);
  const { count, found } = await checkTexts(panel);
  for (const what of [...found, ...(await checkPage(panel)).found]) part.note(null, `${where}: ${what}`);
  checked.looks += 1;
  checked.texts += count;
  await panel.close();
}

/** A run of neighbours, so that each share has every run of the app and every sleep. */
const shareOf = (list) => list.slice(...[part.share - 1, part.share].map((n) => Math.round((n * list.length) / part.of)));
await inParallel(shareOf(STATES), checkState, TOGETHER);
const HARD_LOOKS = Object.entries(HARD).flatMap((hard) => Object.entries(LOOKS).map((look) => [hard, look]));
await inParallel(shareOf(HARD_LOOKS), ([hard, look]) => checkLook(hard, look), TOGETHER);
part.finish(checked, { titles: seen.size });
