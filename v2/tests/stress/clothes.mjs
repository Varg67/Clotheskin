// Weeks of Kins that go about, change their clothes and answer well or badly, each kind of Kin in its own way, while the person presses
// buttons and Kindroid fails: after every start place.json, outfit.json and the words of both questions must be what the documents say,
// by answers.mjs and kept-model.mjs, and all else what sleep-judge.mjs says. With --quiet nobody presses and nothing fails, for months.
// With --kins 100 there are so many, and the person goes from one to the next.
import { ASK, CALL_MAX_MS } from '../../run/limits.js';
import { START_DELAY_MS } from '../../src/core/kindroid.js';
import { FILES } from '../../src/core/saved.js';
import { ClothesLife, KINDS, KIND_NAMES, unread } from './clothes-life.mjs';
import { KEPT, keptIn } from './kept-model.mjs';
import { EVERY, MINUTE, QUARTER, quarterOf } from './model.mjs';
import { HOUR } from './notes-model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { NOTHING_WRONG } from './sleep-life.mjs';
import { OUTFIT, PLACE } from './sleep-model.mjs';
import { Sleeper } from './sleeper.mjs';
import { KINS, PRIVATE, PROCESS_MS, failure, loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 140, days: 7, kins: 2, quiet: false, kind: ['any', ...KIND_NAMES] });
const app = await loadApp(part.app);
const DAY = 24 * HOUR;
const YEAR = Date.parse('2026-01-01T00:00:00Z');
const FULL = 60; // worlds: among so many there is everything
const ZONES = ['America/Sao_Paulo', 'UTC', 'Asia/Kathmandu', undefined];
const LONGEST_GAP = 40; // quarter hours in which Kindroid does not start the app
const CALLS_OF_A_START = 20;
/** How the Kins sleep: most as they should, some in many pieces, some never, and some are hard to understand. */
const SLEEPS = ['honest', 'honest', 'up again and again', 'often honest', 'never sleeps', 'never sleeps', 'forgetful', 'says yes too easily'];

const OFFLINE = failure({ offline: true });
const FAILURES = [OFFLINE, failure({ timedOut: true }), ...[403, 404, 429, 500, 503].map((status) => failure({ status }))];
const LATE = [64000, 82000]; // ms: a reply after which there is little time, or none
const between = (random, [least, most]) => least + random.below(most - least);
const isOf = (what, ...files) => (call, path) => call === what && files.includes(path);
const [SAVES, COPIES] = [Object.values(KEPT).map(({ path }) => path), Object.values(KEPT).map(({ copy }) => copy)];
/** Every such call goes so, or only the nth. */
const planned = (isOne, how, nth) => ({ plan: (call, path, n) => (isOne(call, path) && (!nth || n === nth) ? how : {}) });
const asked = (topic, how) => ({ onAsk: (one) => (one === topic ? how : {}) });
/** A trouble with either file, or either question. */
const eitherFile = (what, how, nth) => (random) => planned(isOf(what, random.pick(SAVES)), how(random), nth);
const eitherQuestion = (how) => (random) => asked(random.pick([PLACE, OUTFIT]), how(random));
const fails = (random) => ({ fails: random.pick(FAILURES) });
const kills = (random) => ({ kill: random.pick(['before', 'after']) });

const TROUBLES = {
  'a question fails': eitherQuestion((random) => ({ ...fails(random), ms: 1000 })),
  // the choices, a save and the list of Kins come before the question. After it the choices and the record still fit, and no more
  'the latest reply that counts, and slow calls': (random) => {
    const [ms, isLost] = [CALL_MAX_MS - 1 - random.below(1200), random.is(0.5)];
    return {
      plan: (call, path, n) => ({ ms, ...(isLost && call === 'read' && path === KEPT.place.path && n === 1 && { fails: OFFLINE }) }),
      onAsk: (topic) => (topic === PLACE ? { ms: ASK.UNTIL_MS - PROCESS_MS - 3 * ms - random.below(1000) } : {}),
    };
  },
  'a reply comes late': eitherQuestion((random) => ({ ms: between(random, LATE) })),
  'nothing in a reply can be read': eitherQuestion(unread),
  'a reply is empty': eitherQuestion(() => ({ text: '', how: 'unreadable' })),
  'the run ends in a question': eitherQuestion(kills),
  'a file is not read at first': eitherFile('read', () => ({ fails: OFFLINE }), 1),
  'a file is never read': eitherFile('read', fails),
  'a file comes late': eitherFile('read', (random) => ({ ms: 400 + random.below(8000) })),
  'a file is not saved': eitherFile('write', fails),
  'a file is saved without an answer': eitherFile('write', (random) => ({ ...fails(random), lands: true })),
  'a file is saved slowly': eitherFile('write', (random) => ({ ms: 3000 + random.below(6000) })),
  'the run ends at a save': eitherFile('write', kills),
  'the record is not saved after the reply': (random) => planned(isOf('write', FILES.STATE), { ...fails(random), lands: random.is(0.5) }, 2),
  'the choices are not read again': () => ({ plan: (call, path, n) => (isOf('read', FILES.RUN, FILES.CHOSEN_KIN)(call, path) && n > 1 ? { fails: OFFLINE } : {}) }),
  'every call may fail or be slow': (random) => {
    const share = random.pick([0.1, 0.3]);
    const anyOf = (longest) => ({ ms: 1 + random.below(longest), ...(random.is(share) && { ...fails(random), lands: random.is(0.5) }) });
    return { plan: () => anyOf(1000), onAsk: () => anyOf(20000) };
  },
  'the run ends anywhere': (random) => {
    let left = random.below(CALLS_OF_A_START);
    return { plan: () => { left -= 1; return left === 0 ? kills(random) : {}; } };
  },
};
const DAMAGED = 'a damaged file';
const NO_COPY = 'a damaged file that cannot be copied';
const RECORD = { place: `${PRIVATE} hall`, since: iso(YEAR), checkedAt: iso(YEAR), status: 'confirmed', action: null, actionAt: null };
const WORN = { upper: 'a', lower: null, shoes: null, accessories: null, since: iso(YEAR), checkedAt: iso(YEAR), status: 'confirmed' };
/** What nobody can use: no JSON, another version, and a record with a field that is missing or wrong. */
const DAMAGES = [
  '', '{', 'null', '[]', '{"v":2}', `${PRIVATE} "`, '{"v":1,"places":[1],"outfits":{"k1":{}}}',
  ...[{ status: 'x' }, { since: 1 }, { checkedAt: '2026-13-45' }].map((wrong) => JSON.stringify({ v: 1, places: { k1: { ...RECORD, ...wrong } }, outfits: { k1: { ...WORN, ...wrong } } })),
];

const JUDGED = 'answers judged without a yes or no';
const totals = { starts: 0, sends: 0, 'questions about the outfit': 0, [JUDGED]: 0 };
/** What an answer made of what was saved, for either file. */
const MADE = ['the first', 'another one', 'confirmed again', 'changed', 'not confirmed', 'found after a change', 'no answer after a change'];
const FATES = ['saved', 'no answer counts', 'the run ended', 'it could not be saved', 'the damaged file could not be copied'];
const OF_THE_OUTFIT = ['one piece', 'a part filled in', 'last question read', 'last question unreadable', 'last question failed'];
const happened = Object.fromEntries([
  ...['place', 'outfit'].flatMap((topic) => [...MADE, ...FATES].map((name) => `${topic}: ${name}`)), ...OF_THE_OUTFIT, ...Object.keys(TROUBLES), DAMAGED, NO_COPY,
  'place: the reply came late', 'a choice during a question about the place', 'a choice during a question about the outfit',
].map((name) => [name, 0]));
const count = (what, times = 1) => { happened[what] = (happened[what] ?? 0) + Number(times); };

const PRESSES = {
  play: () => [], pause: () => [], stop: () => [], slide: (random) => [random.pick(EVERY)], 
  choose: (random, kins) => [random.pick(kins).id],
};
function press(life, random) {
  const what = random.pick(['play', 'play', 'play', 'play', 'pause', 'stop', 'slide', 'choose', 'choose']);
  life.press(what, ...PRESSES[what](random, life.world.kins));
}

/** Which row of the tables an answer was, by what was saved before it and after it. */
function madeOf(before, after) {
  if (!before || before.place === null) return 'the first';
  if (after.since !== before.since) return before.status === 'changed' ? 'found after a change' : 'another one';
  if (before.status === 'changed') return 'no answer after a change';
  return { confirmed: 'confirmed again', changed: 'changed', unconfirmed: 'not confirmed' }[after.status];
}

/** Counts what became of the answers of a start. */
function countAnswers(life, { start: { kin, placeText, outfitText }, trace }) {
  for (const [topic, text, fate] of [['place', placeText, life.placeIs], ['outfit', outfitText, life.outfitIs]]) {
    if (fate !== 'nothing new') count(`${topic}: ${fate}`);
    if (fate !== 'saved') continue;
    const [before, after] = [text, life.world.files.get(KEPT[topic].path)].map((one) => keptIn(one, topic)?.byKin[kin] ?? null);
    if (after && (topic === 'outfit' || after.place)) count(`${topic}: ${madeOf(before, after)}`);
    if (topic === 'place') continue;
    count('one piece', after?.lower === 'one piece');
    count('a part filled in', before && after && before.since === after.since && ['upper', 'lower', 'shoes', 'accessories'].some((name) => before[name] === null && after[name] !== null));
    count(`last question ${keptIn(life.world.files.get(KEPT.outfit.path), 'outfit').lastQuestion[kin]}`);
  }
  totals['questions about the outfit'] += trace.follows.filter(({ topic }) => topic === OUTFIT).length;
}

/** Damages a file that is there, and perhaps the way to its copy. Returns the plan of the start, or null. */
function damage({ world }, random) {
  const { path } = random.pick(Object.values(KEPT));
  if (!world.files.has(path)) return null;
  world.files.set(path, random.pick(DAMAGES));
  count(DAMAGED);
  if (!random.is(0.3)) return null;
  count(NO_COPY);
  return planned(isOf('write', ...COPIES), { fails: OFFLINE });
}

async function startOnce(life, random, { share, pressing }) {
  const damaged = random.is(share / 8) ? damage(life, random) : null;
  const name = !damaged && random.is(share) ? random.pick(Object.keys(TROUBLES)) : null;
  life.trouble = damaged ? NO_COPY : name;
  const mayPress = random.is(pressing);
  const during = (topic) => {
    if (!mayPress) return;
    count(`a choice during a question about the ${topic}`);
    press(life, random);
  };
  const facts = await life.start({ ...NOTHING_WRONG, ...damaged, ...(name && TROUBLES[name](random)), during });
  totals.starts += 1;
  totals.sends += facts.start.isDue;
  if (name && facts.start.isDue) count(name);
  if (facts.how === 'reply') countAnswers(life, facts);
}

/** The Kins of a world, each with its own way to sleep, to dress and to write. Now and then one has no name. */
function kinsOf(random, { seed, lives }) {
  const kins = part.kins === KINS.length ? KINS : Array.from({ length: part.kins }, (_, i) => ({ id: `kin-${i}`, name: `${PRIVATE} Kin ${i}` }));
  const kind = part.kind === 'any' ? KIND_NAMES[seed % KIND_NAMES.length] : part.kind;
  const kindOf = (i) => (i === 0 || part.kind !== 'any' ? kind : random.pick(KIND_NAMES));
  const sleepers = Object.fromEntries(kins.map(({ id }, i) => (
    [id, Object.assign(new Sleeper(random, { ...lives, style: random.pick(SLEEPS) }), { habit: KINDS[kindOf(i)] })])));
  return { kind, sleepers, kins: random.is(0.1) ? kins.map(({ id, name }, i) => (i % 2 ? { id, name } : { id })) : kins };
}

async function live(seed) {
  const random = chance(seed);
  const tz = random.pick(ZONES);
  const t = YEAR + random.below(300 * DAY);
  const { kind, kins, sleepers } = kinsOf(random, { seed, lives: { from: t, days: part.days, tz } });
  const wrong = (what) => part.note(seed, `${iso(life.world.t)} ${kind}, ${tz}${life.trouble ? `, ${life.trouble}` : ''}: ${what}`);
  const life = new ClothesLife(app, { t, tz, every: random.pick(EVERY), random, sleepers, seed, wrong });
  life.world.kins = kins;
  life.press('choose', kins[0].id);
  life.press('play');
  const share = part.quiet ? 0 : random.pick([0, 0.1, 0.4]);
  const pressing = part.quiet ? 0 : random.pick([0, 0.02, 0.1]);
  let next = 1; // of many Kins: the person goes from one to the next, once in two hours
  let missing = 0;
  for (let slot = quarterOf(t) + QUARTER; slot < t + part.days * DAY; slot += QUARTER) {
    if (random.is(pressing)) {
      life.world.t = Math.max(life.world.t, slot - random.below(QUARTER));
      press(life, random);
    }
    if (kins.length > KINS.length && slot % (2 * HOUR) === 0) {
      life.press('choose', kins[next % kins.length].id);
      next += 1;
    }
    if (!part.quiet && random.is(0.01)) missing = random.below(LONGEST_GAP);
    missing -= 1;
    if (missing > 0) continue;
    life.world.t = Math.max(life.world.t, slot + (random.is(0.03) ? QUARTER - 1 - random.below(MINUTE) : random.below(START_DELAY_MS + 1)));
    await startOnce(life, random, { share, pressing });
  }
  totals[JUDGED] += life.answers.judged + life.clothes.judged;
}

for (let seed = part.seed; seed < part.seed + part.worlds; seed += 1) {
  await live(seed).catch((error) => part.note(seed, `it threw ${error.stack}`));
}
const isFull = part.worlds >= FULL && part.kind === 'any' && !part.quiet;
part.finish({ worlds: part.worlds, ...totals, ...(isFull && happened) }, isFull ? {} : happened);
