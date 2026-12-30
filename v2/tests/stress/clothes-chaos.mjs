// Everything goes wrong at once: calls fail, land without an answer or are cut off, both files are damaged or lost, clocks jump, the person
// changes the Kin at any moment, and the Kins answer anything. After every start place.json and outfit.json are whole and hold of each
// Kin only what it said itself. Then all is well again, and the Kins tell what is so: the first reply must set both right, in time.
import { START_DELAY_MS } from '../../src/core/kindroid.js';
import { FILES } from '../../src/core/saved.js';
import { ONE_PIECE } from './answers.mjs';
import { KEPT, keptIn } from './kept-model.mjs';
import { EVERY, LOCKED_WAIT, MINUTE, Model, QUARTER, quarterOf } from './model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { OUTFIT, PLACE, topicOf } from './sleep-model.mjs';
import { SLIPS, withSlips } from './slips.mjs';
import { KINS, PRIVATE, createWorld, failure, loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 400 });
const app = await loadApp(part.app);
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const FIRST = Date.parse('2026-05-01T00:00:00Z');
const BAD_QUARTERS = 200;
/**
 * Minutes until the first question after all trouble, by clock.md: an hour, for the lock holds one. With a saved send ahead of the clock
 * it is 90, because the choice is made then: "a choice made during that time counts from its own quarter hour, so then it can be 90".
 */
const [BACK_MAX, BACK_FROM_AHEAD_MAX] = [LOCKED_WAIT, 90].map((minutes) => minutes + START_DELAY_MS / MINUTE);
const JUMPS = [0, 0, 0, HOUR, -HOUR, 20 * MINUTE, 3 * DAY, -3 * DAY];
const FAILURES = [{ offline: true }, { timedOut: true }, ...[403, 404, 429, 500, 503].map((status) => ({ status }))].map(failure);
const DAMAGED = ['', '{', 'null', '[]', '{"v":2}', '{"v":1,"places":{"k1":{}},"outfits":{"k1":{}}}', '\u0000', '{"v":1,"places":[1],"outfits":[1],"lastQuestion":{"k1":"x"}}'];
const PATHS = Object.values(KEPT).map(({ path }) => path);
const NONE = 'none';
const FIELDS = { place: ['place', 'action'], outfit: ['upper', 'lower', 'shoes', 'accessories'] };

const totals = { starts: 0, 'answers that were saved': 0, 'files damaged': 0, 'choices of a Kin during a question': 0, 'runs cut off': 0, 'places set right': 0, 'outfits set right': 0 };
const slowest = { usual: 0, ahead: 0 };

/** What a Kin says now, by topic: a text is told by one Kin at one moment only, so whose it is can always be seen. */
function saysNow(kin, random, topic) {
  const text = () => `${PRIVATE} ${kin} ${random.below(1e9)}`;
  if (topic === 'place') return { place: text(), action: text() };
  if (random.is(0.2)) return { upper: text(), lower: ONE_PIECE, shoes: text(), accessories: NONE };
  return { upper: text(), lower: random.pick([text(), NONE]), shoes: random.pick([text(), NONE]), accessories: text() };
}

/** A reply in trouble: whole, badly written, cut off, without a field, or nothing that can be read. */
function replyIn(random, said, topic) {
  const same = random.pick([undefined, 'yes', 'no', 'no', 'unknown', 'yes, more or less']);
  const fields = Object.entries({ [`same_${topic}`]: same, ...said, ...(topic === 'place' && { asleep: 'no' }) }).filter(([, value]) => value && !random.is(0.1));
  const whole = JSON.stringify(Object.fromEntries(fields));
  return random.pick([whole, whole, whole, whole.slice(0, random.below(whole.length)), `${PRIVATE} says nothing`, '', fields.length ? withSlips(fields, random.pick(Object.values(SLIPS))) ?? whole : whole]);
}

/** The files as they must always be: whole, and with nothing of a Kin that it did not say. `told`: by Kin, all that it ever said. */
function checkFiles(world, { told, put }, wrong) {
  for (const [topic, { path }] of Object.entries(KEPT)) {
    const text = world.files.get(path) ?? null;
    if (text !== null && text === put[path]) continue; // still as somebody else damaged it
    const kept = keptIn(text, topic);
    if (kept === null) { wrong(`${path} is saved as ${text}`); continue; }
    for (const [kin, record] of Object.entries(kept.byKin)) {
      const isOwn = (value) => [null, NONE, ONE_PIECE].includes(value) || told[kin].has(value);
      if (!FIELDS[topic].every((name) => isOwn(record[name]))) wrong(`${path} holds of ${kin} what it never said: ${JSON.stringify(record)}`);
      if (record.since > record.checkedAt && !world.hasJumped) wrong(`${path} holds of ${kin} a time before its beginning: ${JSON.stringify(record)}`);
    }
  }
}

/** Calls and questions that fail in a `share` of the cases, are slow, or are where the run ends. */
function makeTrouble(world, { random, share, told, choices }) {
  const fails = () => ({ fails: random.pick(FAILURES), lands: random.is(0.5) });
  world.plan = (call, path) => {
    const isOften = PATHS.includes(path) && random.is(share);
    if (isOften || random.is(share)) return random.is(0.2) ? { kill: random.pick(['before', 'after']) } : { ...fails(), ms: random.below(8000) };
    return { ms: random.below(1200) };
  };
  world.onAsk = (n, question) => {
    if (random.is(share)) return random.is(0.2) ? { kill: random.pick(['before', 'after']) } : { fails: random.pick(FAILURES) };
    const topic = topicOf(question);
    if (![PLACE, OUTFIT].includes(topic)) return {};
    const { kinId } = world.asks.at(-1);
    const said = saysNow(kinId, random, topic);
    for (const text of Object.values(said)) told[kinId].add(text);
    return { text: replyIn(random, said, topic), ms: random.below(random.is(0.1) ? 90000 : 15000) };
  };
  world.during = () => {
    if (!random.is(0.1)) return;
    choices.choose(random.pick(KINS).id, world.t);
    world.save(choices.files());
    totals['choices of a Kin during a question'] += 1;
  };
}

/** What changes before a start. */
function disturb(world, { random, choices, put }) {
  if (random.is(0.1)) choices.choose(random.pick(KINS).id, world.t);
  if (random.is(0.05)) choices[random.pick(['pause', 'stop'])]();
  else if (random.is(0.3)) choices.play(world.t);
  world.save(choices.files());
  if (random.is(0.05)) {
    const path = random.pick(PATHS);
    put[path] = random.pick(DAMAGED);
    world.files.set(path, put[path]);
    totals['files damaged'] += 1;
  }
  if (random.is(0.01)) world.files.delete(random.pick([...PATHS, FILES.STATE]));
}

async function liveBadly(world, life, wrong) {
  const { random } = life;
  let [now, skew] = [world.t, 0];
  for (let n = 0; n < BAD_QUARTERS; n += 1) {
    now += QUARTER;
    if (random.is(0.01)) { skew = random.pick(JUMPS); world.hasJumped = true; }
    world.t = now + skew + random.below(START_DELAY_MS + 1);
    disturb(world, life);
    world.writes.length = 0;
    totals['runs cut off'] += (await world.start()) === null;
    totals.starts += 1;
    totals['answers that were saved'] += world.writes.filter(({ path }) => PATHS.includes(path)).length;
    checkFiles(world, life, (what) => wrong(`${iso(world.t)} ${what}`));
  }
  return now + QUARTER;
}

/** Whether the record holds a send that is ahead of the clock. One that nobody can read holds none. */
function isAhead(world, t) {
  try { return Date.parse(JSON.parse(world.files.get(FILES.STATE)).lastSlot) > t; } catch { return false; }
}

/** Nothing fails and every clock is right. The chosen Kin tells what is so, and the other one's record stays word for word. */
async function liveWell(world, { random, told, choices }, from, wrong) {
  world.t = from;
  const kin = random.pick(KINS).id;
  const other = KINS.find(({ id }) => id !== kin).id;
  Object.assign(choices, new Model({ run: 'running', kin, every: random.pick(EVERY), since: from }));
  world.save(choices.files());
  const truth = Object.fromEntries(Object.keys(KEPT).map((topic) => [topic, saysNow(kin, random, topic)]));
  for (const text of Object.values(truth).flatMap(Object.values)) told[kin].add(text);
  const held = (topic) => keptIn(world.files.get(KEPT[topic].path) ?? null, topic)?.byKin ?? {};
  const ofOther = Object.keys(KEPT).map((topic) => JSON.stringify(held(topic)[other]));
  Object.assign(world, { plan: () => ({}), during: () => {} });
  world.onAsk = (n, question) => {
    const topic = topicOf(question) === OUTFIT ? 'outfit' : 'place';
    const isSame = Object.values(truth[topic]).every((text) => question.includes(text));
    return { text: JSON.stringify({ ...(question.includes(`"same_${topic}"`) && { [`same_${topic}`]: isSame ? 'yes' : 'no' }), ...truth[topic], ...(topic === 'place' && { asleep: 'no' }) }) };
  };
  const before = world.asks.length;
  const lateBy = isAhead(world, from) ? ['ahead', BACK_FROM_AHEAD_MAX] : ['usual', BACK_MAX];
  while (world.asks.length === before && world.t < from + 2 * BACK_FROM_AHEAD_MAX * MINUTE) {
    await world.start();
    if (world.asks.length === before) world.t = quarterOf(world.t) + QUARTER + random.below(START_DELAY_MS + 1);
  }
  const waited = Math.floor(((world.asks[before]?.startedAt ?? Infinity) - from) / MINUTE);
  const [which, most] = lateBy;
  slowest[which] = Math.max(slowest[which], waited);
  if (waited > most) wrong(`the first question came after ${waited} minutes, and not within ${most}`);
  checkFiles(world, { told, put: {} }, wrong);
  Object.keys(KEPT).forEach((topic, i) => {
    const record = held(topic)[kin];
    const isRight = record?.status === 'confirmed' && Object.entries(truth[topic]).every(([name, text]) => record[name] === text);
    if (!isRight) wrong(`after the first reply ${KEPT[topic].path} holds ${JSON.stringify(record)}, and what is so is ${JSON.stringify(truth[topic])}`);
    if (JSON.stringify(held(topic)[other]) !== ofOther[i]) wrong(`${KEPT[topic].path} changed for another Kin`);
    totals[`${topic}s set right`] += isRight;
  });
}

for (let seed = part.seed; seed < part.seed + part.worlds; seed += 1) {
  const random = chance(seed);
  const wrong = (what) => part.note(seed, what);
  const world = Object.assign(createWorld(app, { t: FIRST + random.below(100 * 96) * QUARTER, isWhole: true }), { hasJumped: false });
  const choices = new Model({ every: random.pick(EVERY) });
  choices.play(world.t);
  const life = { random, choices, put: {}, told: Object.fromEntries(KINS.map(({ id }) => [id, new Set()])), share: random.next() * 0.3 };
  makeTrouble(world, life);
  try {
    await liveWell(world, life, await liveBadly(world, life, wrong), wrong);
  } catch (error) {
    wrong(`it threw ${error.stack}`);
  }
  if (world.lines.join().includes(PRIVATE)) wrong('private text in the log lines');
}
part.finish({ worlds: part.worlds, ...totals }, { 'minutes at most until the first question': slowest.usual, 'with a saved send ahead of the clock': slowest.ahead });
