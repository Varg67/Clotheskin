// People who press anything, and a Kindroid that fails in every known way: each start must do what the rules say, and the
// panel must promise it. With --outfit the Kin is asked about its outfit too, and place.json and outfit.json must hold what its
// answers say. With --quiet nobody presses and nothing fails: a year in which every gap is the interval.
import { START_DELAY_MS } from '../../src/core/kindroid.js';
import { FILES } from '../../src/core/saved.js';
import { answersOf } from './answers.mjs';
import { EVERY, LOG_LENGTH, MINUTE, Model, QUARTER, quarterOf } from './model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { KINS, PRIVATE, createWorld, failure, loadApp, settingsIn } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 150, days: 5, outfit: false, quiet: false });
const app = await loadApp(part.app);
const DAY = 96; // quarter hours
const YEAR = Date.parse('2026-01-01T00:00:00Z');
const ENDLESS = 1e10;
const MANY = 10; // worlds: among so many there is always a lock

const OFFLINE = failure({ offline: true });
const status = (code) => failure({ status: code });
const isState = (call, path) => call === 'write' && path === FILES.STATE;
const always = (answer) => () => answer;
const once = (answer) => (n) => (n === 1 ? answer : {});

/**
 * What can happen to a start. `leaves`: what the rules make of it: a reply, a failure of that kind, `cut` (the send stays
 * open until the next start) or `nothing` (nothing could be saved). `asks`: the most questions it may ask. While the
 * safety lock holds there is no second try: then `alone` is what the first one
 * leaves, with `asksAlone` questions.
 * `endsThere`: the start fails after the send was saved, so what the Kin said about its place is lost.
 * `unread`: the file of the choices that cannot be read again after the question, so a change in it is not seen.
 * `plan` also gets whether a send is due and how many questions went out.
 */
const OUTCOMES = {
  ok: {},
  late: { onAsk: always({ ms: 74000 }) },
  offlineOnce: { onAsk: once({ ms: 1000, fails: OFFLINE }), asks: 2, alone: 'other' },
  unavailableOnce: { onAsk: once({ ms: 500, fails: status(503) }), asks: 2, alone: 'updating' },
  offline: { onAsk: always({ ms: 1000, fails: OFFLINE }), asks: 2, leaves: 'other' },
  serverError: { onAsk: always({ ms: 500, fails: status(500) }), asks: 2, leaves: 'other' },
  badGateway: { onAsk: always({ ms: 500, fails: status(502) }), asks: 2, leaves: 'updating' },
  unavailable: { onAsk: always({ ms: 500, fails: status(503) }), asks: 2, leaves: 'updating' },
  gatewayTimeout: { onAsk: always({ ms: 60000, fails: status(504) }), leaves: 'other' },
  tooMany: { onAsk: always({ ms: 500, fails: status(429) }), leaves: 'other' },
  forbidden: { onAsk: always({ ms: 300, fails: status(403) }), leaves: 'person' },
  notSignedIn: { onAsk: always({ ms: 300, fails: status(401) }), leaves: 'person' },
  notFound: { onAsk: always({ ms: 300, fails: status(404) }), leaves: 'other' },
  empty: { onAsk: always({ ms: 3000, text: '' }), leaves: 'other' },
  tooSlow: { onAsk: always({ ms: ENDLESS }), leaves: 'other' },
  notAttached: { kins: [{ id: 'other', name: 'Other' }], asks: 0, leaves: 'person' },
  noList: { plan: (call) => call === 'kins' && { fails: OFFLINE }, asks: 0, leaves: 'other' },
  noListOnce: { plan: (call, path, n) => call === 'kins' && n === 1 && { fails: OFFLINE }, alone: 'other', asksAlone: 0 },
  readFailsOnce: { plan: (call, path, n) => call === 'read' && path !== FILES.PLACE && n === 1 && { fails: status(503) } },
  noRun: { plan: (call, path) => call === 'read' && path === FILES.RUN && { fails: OFFLINE }, asks: 0, leaves: 'nothing' },
  noInterval: { plan: (call, path) => call === 'read' && path === FILES.INTERVAL && { fails: status(500) }, asks: 0, leaves: 'nothing' },
  noKin: { plan: (call, path) => call === 'read' && path === FILES.CHOSEN_KIN && { fails: status(503) }, asks: 0, leaves: 'nothing' },
  runNotReadAgain: { plan: (call, path, n, { asked }) => call === 'read' && path === FILES.RUN && asked > 0 && { fails: OFFLINE }, unread: 'run' },
  kinNotReadAgain: { plan: (call, path, n, { asked }) => call === 'read' && path === FILES.CHOSEN_KIN && asked > 0 && { fails: status(500) }, unread: 'kin' },
  noRead: { plan: (call, path) => call === 'read' && path === FILES.STATE && { fails: OFFLINE }, asks: 0, leaves: 'nothing' },
  noSaveBefore: { plan: (call, path) => isState(call, path) && { fails: status(500) }, asks: 0, leaves: 'nothing' },
  cutBefore: { plan: (call, path, n, { isDue }) => isState(call, path) && isDue && { kill: 'after' }, asks: 0, leaves: 'cut' },
  cutDuring: { onAsk: always({ kill: 'before' }), leaves: 'cut' },
  cutAfter: { onAsk: always({ kill: 'after' }), leaves: 'cut' },
  cutAtTheSave: { plan: (call, path, n, { asked }) => isState(call, path) && asked > 0 && { kill: 'before' }, leaves: 'cut' },
  noSaveAfter: { plan: (call, path, n, { asked }) => isState(call, path) && asked > 0 && { fails: status(500) }, leaves: 'cut' },
  savedButFailed: {
    plan: (call, path, n, { asked }) => isState(call, path) && asked > 0 && { fails: status(500), lands: true }, endsThere: true,
  },
};
/**
 * What the Kin or Kindroid may do with the question about the outfit, and what of it outfit.json must note. With nothing
 * beside that it is an answer from answers.mjs, and the others say nothing clear about the outfit.
 */
const UNKNOWN = JSON.stringify({ same_outfit: 'unknown', upper: 'unknown', lower: 'unknown', shoes: 'unknown', accessories: 'unknown' });
const OUTFIT_ANSWERS = [
  ['read'], ['read'], ['read'], ['read'], ['read'], ['read', { text: UNKNOWN }],
  ['unreadable', {}], ['unreadable', { text: '' }], ['unreadable', { text: `{"upper":"${PRIVATE} ro` }],
  ['unreadable', { text: '{"same_outfit":"[yes|no|unknown]","upper":"[...]","lower":"[...]","shoes":"[...]","accessories":"[...]"}' }],
  ['failed', { ms: 1000, fails: OFFLINE }], ['failed', { fails: status(403) }], ['failed', { fails: status(404) }], ['failed', { ms: ENDLESS }],
  [null, { kill: 'before' }], [null, { kill: 'after' }], // the run ends there
];
const NAMES = [...Object.keys(OUTCOMES), 'ok', 'ok', 'ok'];

/** The time on the phone of the person: right, or up to half an hour behind or almost a quarter hour ahead. */
const phoneAt = (random, t) => t + random.pick([0, 0, 0, 0, 0, 0, 0, 0, -30, 15]) * random.below(MINUTE);

/**
 * The person presses something, and it is saved. While the lock holds that is often a Play. Now and then what comes is an
 * older run.json instead, from a phone that slept: `world.buttons` holds all that were saved.
 */
function press(world, model, random) {
  const isHeld = model.lockHolds();
  if (random.is(0.06)) {
    model.putBack(random.pick(world.buttons));
    presses.late += 1;
  } else {
    const t = phoneAt(random, world.t);
    const what = isHeld && random.is(0.4) ? 'play' : random.pick(['play', 'play', 'pause', 'stop', 'slide', 'slide', 'choose']);
    const wasRunning = model.run === 'running';
    model[what](...{ slide: [random.pick(EVERY), t], choose: [random.pick(KINS).id, t] }[what] ?? [t]);
    if (what === 'play' && wasRunning && isHeld && !model.lockHolds()) presses[world.isAsking ? 'endedInATry' : 'ended'] += 1;
  }
  world.buttons.push(model.buttons());
  world.save(model.files());
}

/** What the rules make of a start at `t`: the model afterwards, whether a send was due, and whether it was a try of the safety lock. */
function follow(model, { leaves, alone }, t) {
  const { kin } = model;
  if (leaves === 'nothing') {
    const later = new Model(model);
    later.closeCut();
    return { isDue: later.isDue(t), isLocked: false, settle: () => {} };
  }
  model.closeCut();
  if (!model.isDue(t)) return { isDue: false, isLocked: false, settle: () => {} };
  model.began(t);
  const { isLocked } = model;
  const result = (isLocked && alone) || leaves;
  const settle = () => { // after the person may have pressed something during the question
    if (result === 'cut') model.cutOff(quarterOf(t), kin);
    else if (result) model.failed(quarterOf(t), result);
    else model.replied();
  };
  return { isDue: true, isLocked, settle, isReply: !result };
}

/** What the record holds and what the panel promises, against the model. */
function compareRecord(world, model, state, wrong) {
  if (state.log.length > LOG_LENGTH) wrong(`a log of ${state.log.length}`);
  if (JSON.stringify(state.log).includes(PRIVATE)) wrong('the reply is in the log');
  const time = (value) => (value === null ? null : Date.parse(value));
  if (state.sending !== null || model.cut !== null) {
    const said = [time(state.sending?.slot ?? null), state.sending?.kinId, time(state.lastSlot)];
    const right = [model.cut, model.cutKin, model.cut];
    if (said.join() !== right.join()) wrong(`the open send, its Kin and the last send are ${said}, the rules say ${right}`);
    return;
  }
  const promised = app.nextSlot(settingsIn(app, world.files), state, new Date(world.t));
  const said = [time(state.lastSlot), state.failures, time(promised)];
  const right = [model.last, model.failures, model.next()];
  if (said.join() !== right.join()) wrong(`last send, failures and next send are ${said}, the rules say ${right}`);
  if (app.isLocked && app.isLocked(state) !== model.isLocked) wrong(`locked: ${app.isLocked(state)}, the rules say ${model.isLocked}`);
}

/** What outfit.json notes of the last question about the outfit, by Kin. */
function compareOutfit(world, model, wrong) {
  const { lastQuestion } = app.readOutfits(world.files.get(FILES.OUTFIT) ?? null); // throws when the app wrote a damaged one
  const inOrder = (all) => JSON.stringify(Object.entries(all).sort());
  if (inOrder(lastQuestion) !== inOrder(model.lastQuestion)) wrong(`the last questions about the outfit went ${inOrder(lastQuestion)}, the rules say ${inOrder(model.lastQuestion)}`);
}

/** The files after a start that began at `from`. */
function compareFiles(world, model, { state, from }, wrong) {
  if (world.files.has(FILES.STATE)) compareRecord(world, model, state, wrong);
  if (!part.outfit) return;
  compareOutfit(world, model, wrong);
  for (const answers of Object.values(world.answers)) {
    const what = answers.wrongIn(world.files, { from, to: world.t });
    if (what) wrong(what);
  }
}

/** What went out in a start: `most` questions at the most, to the chosen Kin, and an end that tells nothing private. */
function compareAsks(asks, end, { most, kin }, wrong) {
  if (asks.length > most || (most > 0 && asks.length === 0)) wrong(`${asks.length} questions, the rules say ${most}`);
  if (asks.some(({ kinId }) => kinId !== kin)) wrong('asked another Kin');
  if (end && (typeof end.ok !== 'boolean' || !end.message || end.message.includes(PRIVATE))) wrong(`ended with ${JSON.stringify(end)}`);
}

/** Whether the reply of this start is kept: not after another choice, as far as that could be read. */
function compareReply(isKept, { isReply, hasChanged }, wrong) {
  if (hasChanged && isKept) wrong('a reply was kept after another choice');
  if (isReply && !hasChanged && !isKept) wrong('a reply was lost');
}

const isOutfit = (question) => question.includes('What are you wearing');
const JUDGED = 'answers judged without a yes or no';
const UNREAD = 'questions without the saved place, because place.json could not be read';
const totals = { starts: 0, sends: 0, ...(part.outfit && { 'questions about the outfit': 0, [JUDGED]: 0, [UNREAD]: 0 }) };

/** Every question that holds what is saved asks whether that is still the same, and no other. */
function compareQuestions(world, asks, { kin, isUnread }, wrong) {
  for (const { question } of part.outfit ? asks : []) {
    const isPlace = !isOutfit(question);
    const answers = world.answers[isPlace ? 'place' : 'outfit'];
    const what = answers.wrongWith(question, kin, isPlace && isUnread);
    if (isPlace && isUnread && answers.isAsked(kin)) totals[UNREAD] += 1;
    if (what) wrong(what);
  }
}

let triesOfTheLock = 0;
const presses = { ended: 0, endedInATry: 0, late: 0 }; // Plays that ended the lock, also while a try was out; older run.json saved late

/**
 * Answers the questions of a start: the clock's as its outcome says, and the one about the outfit in any way. Returns what the
 * Kin said in the last one about its `place` and its `outfit`, where that can be read, and `how` the one about the outfit went.
 * `isUnread`: place.json cannot be read before the question, and it can afterwards.
 */
function answerAll(world, { onAsk }, { random, kin }) {
  const said = { how: null, place: undefined, outfit: undefined, isUnread: part.outfit && world.answers.place.random.is(0.1) };
  world.onAsk = (n, question) => {
    if (!isOutfit(question)) {
      said.place = part.outfit ? world.answers.place.answer(kin) : undefined;
      return { text: said.place?.text, ...onAsk(n) };
    }
    const [how, answer] = random.pick(OUTFIT_ANSWERS);
    Object.assign(said, { how, outfit: answer ? undefined : world.answers.outfit.answer(kin) });
    return answer ?? { text: said.outfit.text };
  };
  return said;
}

/** What the answers of a start change, when they still count: the one about the place comes with the reply. */
function settleAnswers(world, model, said, { kin, isKept, unread }) {
  model.noted(kin, said.how, unread);
  if (!part.outfit) return;
  if (isKept) world.answers.place.after(kin, said.place, said.isUnread);
  if (said.how && !model.differs({ run: 'running', kin }, unread)) world.answers.outfit.after(kin, said.outfit);
}

/** One start with one outcome, compared with the rules. */
async function startOnce(world, model, name, { random, seed }) {
  const outcome = { onAsk: always({}), plan: always({}), kins: KINS, asks: 1, ...OUTCOMES[name] };
  const t = world.t;
  const { kin, run } = model;
  const wrong = (what) => part.note(seed, `${iso(t)} ${name}: ${what}`);
  const { isDue, isLocked, settle, isReply } = follow(model, outcome, t);
  let hasChanged = false; // to another choice, while the clock's own question was out
  world.kins = outcome.kins;
  const said = answerAll(world, outcome, { random, kin });
  world.plan = (call, path, n) => {
    if (said.isUnread && call === 'read' && path === FILES.PLACE && n === 1) return { fails: OFFLINE };
    return outcome.plan(call, path, n, { isDue, asked: world.asked }) || {};
  };
  world.during = (question) => {
    if (part.quiet || !random.is(isLocked ? 0.2 : 0.08)) return;
    world.isAsking = true;
    press(world, model, random);
    world.isAsking = false;
    if (!isOutfit(question)) hasChanged = model.differs({ run, kin }, outcome.unread);
  };
  const before = world.asks.length;
  const end = await world.start();
  const all = world.asks.slice(before);
  compareQuestions(world, all, { kin, isUnread: said.isUnread }, wrong);
  settle();
  settleAnswers(world, model, said, { kin, isKept: isReply && !hasChanged && !outcome.endsThere, unread: outcome.unread });

  totals.starts += 1;
  totals.sends += isDue;
  triesOfTheLock += isLocked;
  const asks = all.filter(({ question }) => !isOutfit(question));
  if (part.outfit) totals['questions about the outfit'] += all.length - asks.length;
  if (isLocked && world.tries > 1) wrong(`${world.tries} tries in one start while it was locked`);
  const mostNow = isLocked ? outcome.asksAlone ?? Math.min(1, outcome.asks) : outcome.asks;
  compareAsks(asks, end, { most: isDue ? mostNow : 0, kin }, wrong);
  const state = app.readState(world.files.get(FILES.STATE) ?? null); // throws when the app wrote a damaged one
  compareReply(state.reply?.at >= iso(t), { isReply, hasChanged }, wrong);
  compareFiles(world, model, { state, from: t }, wrong);
}

/** The person presses `n` buttons at moments before `until`. */
function pressSome(world, model, { random, n, until }) {
  for (let i = 0; i < n; i += 1) {
    world.t += random.below(Math.max(1, until - world.t));
    press(world, model, random);
  }
}

/** Presses one button around the quarter hour itself: before the start that belongs to it, but not always before the hour. */
function pressAtTheEdge(world, model, { random, slot }) {
  world.t = Math.max(world.t, slot + random.pick([-1, 0, 1]));
  press(world, model, random);
}

/** The quarter hours of a life in which Kindroid starts the app, and how often: some are lost, some come twice. */
function* startsOf(random, { from, isCalm }) {
  let missing = 0;
  for (let slot = quarterOf(from) + QUARTER; slot < from + part.days * DAY * QUARTER; slot += QUARTER) {
    if (!isCalm && random.is(0.02)) missing = random.below(24);
    if (missing > 0) missing -= 1;
    else yield { slot, times: !part.quiet && random.is(0.12) ? 2 : 1 };
  }
}

/** The first Play of a world. The Kin that goes with it may be saved some starts later: `beforeStart` saves it then. */
function firstPlay(world, model, random) {
  const { kin } = model;
  const { t } = world;
  let left = part.quiet ? 0 : random.pick([0, 0, 1, 1, 30]);
  model.play(t);
  if (left) model.kin = null;
  world.buttons = [model.buttons()];
  world.save(model.files());
  return function beforeStart() {
    left -= 1;
    if (left >= 0 || model.kin !== null) return;
    Object.assign(model, { kin, since: [model.since[0], t] });
    world.save(model.files());
  };
}

async function live(seed) {
  const random = chance(seed);
  const from = YEAR + random.below(365 * DAY) * QUARTER + random.below(QUARTER);
  const world = createWorld(app, { t: from, withOutfit: part.outfit });
  world.answers = answersOf(seed);
  const model = new Model({ every: EVERY[seed % EVERY.length] });
  const beforeStart = firstPlay(world, model, random);
  const isCalm = part.quiet || random.is(0.3);
  const pressing = part.quiet ? 0 : random.pick([0.06, 0.06, 0.5]);
  for (const { slot, times } of startsOf(random, { from, isCalm })) {
    if (random.is(pressing)) pressSome(world, model, { random, n: 1 + random.below(4), until: slot });
    if (random.is(pressing / 2)) pressAtTheEdge(world, model, { random, slot });
    beforeStart();
    for (let n = 0; n < times; n += 1) {
      world.t = Math.max(world.t, slot + random.below(START_DELAY_MS + 1));
      if (world.t > slot + 14 * MINUTE) break;
      await startOnce(world, model, isCalm ? 'ok' : random.pick(NAMES), { random, seed });
    }
  }
  if (part.outfit) totals[JUDGED] += world.answers.place.judged + world.answers.outfit.judged;
  if (world.lines.join().includes(PRIVATE)) part.note(seed, 'private text in the log lines');
  if (part.quiet) checkGaps(world, model, seed);
}

/** In a quiet world the sends alone must show the interval, without the model. */
function checkGaps(world, { every }, seed) {
  const slots = world.asks.map(({ startedAt }) => quarterOf(startedAt));
  const gaps = new Set(slots.slice(1).map((slot, i) => (slot - slots[i]) / MINUTE));
  if (slots.length < part.days * (DAY / 4) - 1 || [...gaps].join() !== String(every)) part.note(seed, `${slots.length} sends, every ${every} minutes, with gaps of ${[...gaps]}`);
}

if (!app.isLocked && !part.quiet) part.note(part.seed, 'the app has no isLocked() in src/core/clock/');
for (let seed = part.seed; seed < part.seed + part.worlds; seed += 1) {
  await live(seed).catch((error) => part.note(seed, `it threw ${error.stack}`));
}
part.finish({ worlds: part.worlds, days: part.worlds * part.days, ...totals, ...(part.worlds >= MANY && !part.quiet && {
  'tries of the lock': triesOfTheLock, 'Plays that ended it': presses.ended, 'more of them during a try': presses.endedInATry, 'older run.json saved late': presses.late,
}) });
