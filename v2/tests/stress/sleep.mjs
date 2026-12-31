// Weeks in which the Kins sleep and wake up as they like, and answer well or badly, while the person presses buttons and Kindroid
// fails: after every start the questions, their words, sleep.json with its dreams, the rest, the notes to the Kin and the missed sends
// must be what the rules in sleep-model.mjs and dream-model.mjs say.
// In many worlds the clocks change on the way.
import { START_DELAY_MS } from '../../src/core/kindroid.js';
import { FILES } from '../../src/core/saved.js';
import { DREAMT, UNKNOWN, countingDream, dreamOf, isDreamDue } from './dream-model.mjs';
import { EVERY, MINUTE, QUARTER, quarterOf } from './model.mjs';
import { toldIn } from './notes-check.mjs';
import { DREAM, HOUR, KEYS } from './notes-model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { NOTHING_WRONG, SleepLife } from './sleep-life.mjs';
import {
  DREAMING, NO, OUTFIT, PLACE, QUESTIONS_MAX, SLEEP_COPY, SLEEP_FILE, UNCLEAR, WAKING, YES, afterAnswer, clockAt, hourIn, isCounted,
  isSleeping, notesAt, recordOf, sleepsIn,
} from './sleep-model.mjs';
import { STYLE_NAMES, Sleeper } from './sleeper.mjs';
import { KINS, PRIVATE, failure, isUsable, loadApp } from './world.mjs';

const part = openPart({ app: APP, seed: 1, worlds: 200, days: 7, style: ['any', ...STYLE_NAMES] });
const app = await loadApp(part.app);
const DAY = 24 * HOUR;
const HALF_DAY = 12 * HOUR;
const FULL = 60; // worlds: among so many there is everything
const YEAR = Date.parse('2026-01-01T00:00:00Z');
/** Zones with the days around which their clocks change in 2026, and some where they never do. Null: Kindroid does not tell it. */
const ZONES = [
  ['America/New_York', '2026-03-08', '2026-11-01'], ['Europe/Berlin', '2026-03-29', '2026-10-25'], ['Australia/Lord_Howe', '2026-04-04', '2026-10-03'],
  ['America/Santiago', '2026-04-04', '2026-09-05'], ['Asia/Kathmandu'], ['America/Sao_Paulo'], ['Pacific/Kiritimati'], [undefined],
];
const LONGEST_GAP = 40; // quarter hours in which Kindroid does not start the app
const NAP = 3 * HOUR;
const SAME_SLEEP = 90 * MINUTE; // after its end
const CALLS_OF_A_START = 24;

const OFFLINE = failure({ offline: true });
const FAILURES = [OFFLINE, failure({ timedOut: true }), ...[403, 404, 429, 500, 503].map((status) => failure({ status }))];
const [LATE, LATEST] = [64000, 72000]; // ms: replies after which there is little time for anything, or none
const NO_ZONES = [undefined, '', 'Nowhere/X'];
const LOST_FOR = 12; // starts
const isOf = (what, file) => (call, path) => call === what && path === file;
const [readsSleep, savesSleep, savesRecord] = [isOf('read', SLEEP_FILE), isOf('write', SLEEP_FILE), isOf('write', FILES.STATE)];
/** Every such call goes so, or only the nth. */
const planned = (isOne, how, nth) => ({ plan: (call, path, n) => (isOne(call, path) && (!nth || n === nth) ? how : {}) });
const asked = (topic, how) => ({ onAsk: (one) => (one === topic ? how : {}) });

/** What can go wrong with the question for a dream, which is asked after a long sleep. What cannot be read is no reply. */
const NOT_KNOWN = dreamOf(UNKNOWN, null);
const saidOfADream = (text, dreams) => () => asked(DREAMING, { text, dreams });
const OF_A_DREAM = {
  'the question about the dream fails': (random) => asked(DREAMING, { fails: random.pick(FAILURES), ms: 1000 }),
  'the dream is no JSON': () => asked(DREAMING, { text: `${PRIVATE} was walking on a beach` }),
  'the dream is said twice': () => asked(DREAMING, { text: `{"dreamed":"yes","dream":"${PRIVATE} fell"} {"dreamed":"no","dream":"none"}` }),
  'the dream is told with a yes and a no': saidOfADream(`{"dreamed":"yes","dream":"${PRIVATE} fell"} {"dreamed":"no","dream":"${PRIVATE} fell"}`, [NOT_KNOWN]),
  'the dream is told beside a damaged no': saidOfADream(`{"dream-ed":"no","dream":"${PRIVATE} fell"}`, [NOT_KNOWN]),
  'the dream gets a damaged no alone': saidOfADream('{"dream-ed":"no"}'),
  'the dream is cut': saidOfADream(`{"dreamed":"yes","dream":"${PRIVATE} fell`),
  'the dream gets the template back': saidOfADream('{"dreamed":"[yes|no|unknown]","dream":"[...]"}'),
  'the dream gets JSON that says nothing': saidOfADream('{"dreamed":null,"dream":null}', [NOT_KNOWN]),
  'the dream gets an empty reply': () => asked(DREAMING, { text: '' }),
  'the run ends in the question about the dream': (random) => asked(DREAMING, { kill: random.pick(['before', 'after']) }),
  'only the first save of sleep.json works': (random) => {
    const how = { fails: random.pick(FAILURES), lands: random.is(0.3) };
    return { plan: (call, path, n) => (savesSleep(call, path) && n > 1 ? how : {}) };
  },
};
const ALL_AT_ONCE = 'every call may fail or be slow';
/** What can go wrong in a start, by its name. Each makes it anew, with the chance of the world. */
const ONE_NOTE = 'one of the two notes fails';
const LATE_REPLY = 'the reply comes late';
const TROUBLES = {
  'the question of the clock fails': (random) => asked(PLACE, { fails: random.pick(FAILURES), ms: 1000 }),
  [LATE_REPLY]: (random) => asked(PLACE, { ms: LATE + random.below(LATEST - LATE) }),
  'the reply is no JSON': () => asked(PLACE, { text: `${PRIVATE} yes, asleep` }),
  'the reply is cut': () => asked(PLACE, { text: `{"place":"unknown","action":"${PRIVATE}` }),
  'the reply says two things': () => asked(PLACE, { text: '{"place":"unknown","asleep":"yes"} {"asleep":"no"}' }),
  'the question about the hour fails': (random) => asked(WAKING, { fails: random.pick(FAILURES), ms: 1000 }),
  'the hour is said twice': () => asked(WAKING, { text: '{"wake_at":"07:30"} {"wake_at":"08:30"}' }),
  'the hour gets an empty reply': () => asked(WAKING, { text: '' }),
  'the run ends in the question about the hour': (random) => asked(WAKING, { kill: random.pick(['before', 'after']) }),
  ...OF_A_DREAM,
  'the question about the outfit fails': (random) => asked(OUTFIT, { fails: random.pick(FAILURES), ms: 1000 }),
  'the run ends in the question about the outfit': (random) => asked(OUTFIT, { kill: random.pick(['before', 'after']) }),
  'sleep.json is not read at first': (random) => planned(readsSleep, { fails: random.pick([OFFLINE, failure({ status: 500 })]) }, 1),
  'sleep.json is never read': (random) => planned(readsSleep, { fails: random.pick(FAILURES) }),
  'sleep.json comes a little late': (random) => planned(readsSleep, { ms: 400 + random.below(1800) }),
  'sleep.json comes too late': (random) => planned(readsSleep, { ms: 2400 + random.below(5000) }),
  'sleep.json is not saved': (random) => planned(savesSleep, { fails: random.pick(FAILURES) }),
  'sleep.json is saved without an answer': (random) => planned(savesSleep, { fails: random.pick(FAILURES), lands: true }),
  'the run ends at a save of sleep.json': (random) => planned(savesSleep, { kill: random.pick(['before', 'after']) }, 1 + random.below(2)),
  'the record is not saved after the reply': (random) => planned(savesRecord, { fails: random.pick(FAILURES), lands: random.is(0.5) }, 2),
  'the run ends at a save of the record': (random) => planned(savesRecord, { kill: random.pick(['before', 'after']) }, 1 + random.below(2)),
  'a note fails': (random) => planned((call) => ['tell', 'takeBack'].includes(call), { fails: random.pick(FAILURES), lands: random.is(0.3) }),
  [ONE_NOTE]: (random) => {
    const key = random.pick(KEYS);
    return planned((call, path) => ['tell', 'takeBack'].includes(call) && path === key, { fails: random.pick(FAILURES), lands: random.is(0.3) });
  },
  'the buttons are not read again': () => ({ plan: (call, path, n) => (isOf('read', FILES.RUN)(call, path) && n > 1 ? { fails: OFFLINE } : {}) }),
  [ALL_AT_ONCE]: (random) => {
    const share = random.pick([0.1, 0.3]);
    const failing = () => (random.is(share) ? { fails: random.pick(FAILURES), lands: random.is(0.5) } : {});
    const anyOf = (longest) => ({ ms: 1 + random.below(longest), ...failing() });
    return { plan: () => anyOf(1000), onAsk: () => anyOf(20000) };
  },
  'the run ends anywhere': (random) => {
    let left = random.below(CALLS_OF_A_START);
    return { plan: () => { left -= 1; return left === 0 ? { kill: random.pick(['before', 'after']) } : {}; } };
  },
};
const NAMES = [...Object.keys(TROUBLES), ...Array.from({ length: 5 }, () => ALL_AT_ONCE)]; // it can be anything, so it comes more often
const IN_NO_SLEEP = {
  isAsleep: false, status: 'confirmed', checkedAt: iso(YEAR), since: null, until: null, wakeAt: null, wakeQuestions: 0, isOutfitAsked: false,
};
/** A whole sleep, but for the fields of its dream, or for that of an earlier one alone. */
const [WITHOUT_DREAM, WITHOUT_EARLIER] = [{}, { dream: null, dreamQuestions: 0 }].map((more) => (
  JSON.stringify({ v: 1, sleeps: { k1: { ...IN_NO_SLEEP, ...more } } })));
const DAMAGED = ['', '{', 'null', '[]', '{"v":2,"sleeps":{}}', '{"v":1,"sleeps":{"k1":{"isAsleep":"yes"}}}', WITHOUT_DREAM, WITHOUT_EARLIER];

const totals = { starts: 0, sends: 0 };
const GIVEN_UP = 'a dream given up after its questions, and not for its hours';
const EARLIER = {
  STAYS: 'a dream that a nap keeps', AGAIN: 'a dream that a second nap keeps', TOLD: 'earlier dreams told to the Kin',
  OVER: 'an earlier dream whose hours were over at the next sleep', ENDED: 'an earlier dream that a long sleep ended',
};
const MUST_HAPPEN = [...NAMES, ...Object.values(EARLIER), 'dreams saved', 'dreams told to the Kin', 'both notes told at once', 'one note told while the other fails', GIVEN_UP];
const happened = Object.fromEntries(MUST_HAPPEN.map((name) => [name, 0]));
const LOST_ZONE = 'a yes with a saved hour in a zone that is not known any more';
const count = (what, times = 1) => { if (times) happened[what] = (happened[what] ?? 0) + Number(times); };

/** What the person does, by what it is called when it ends or keeps a rest. */
const PRESSES = {
  Play: (life) => life.press('play'), Pause: (life) => life.press('pause'), Stop: (life) => life.press('stop'),
  'the slider': (life, random) => life.press('slide', random.pick(EVERY)), 'another Kin': (life, random) => life.press('choose', random.pick(KINS).id),
};
const PRESS_NAMES = ['Play', 'Play', 'Play', 'Play', 'Pause', 'Stop', 'the slider', 'another Kin'];

function press(life, random) {
  const { clock, world } = life;
  const name = random.pick(PRESS_NAMES);
  const [wasResting, wasOn] = [clock.isResting(world.t), clock.isOn()];
  PRESSES[name](life, random);
  if (!wasResting) return;
  if (name === 'Stop') count('a Stop in a rest', wasOn);
  else if (clock.isResting(world.t)) count(`a rest that ${name} keeps`);
  else count(`a rest that ${name} ends`);
}

function countNotes({ before, start: { slot, kin }, calls }) {
  const hasTakenBack = (isOne) => calls.some(({ kinId, hours }) => isOne(kinId) && hours === 0);
  count('notes told', calls.filter(({ hours }) => hours > 0).length);
  count('notes taken back because the Kin sleeps again', isSleeping(before, slot) && hasTakenBack((kinId) => kinId === kin));
  count('notes taken back after their time', before && !before.isAsleep && hasTakenBack((kinId) => kinId === kin));
  count('notes taken back from another Kin', hasTakenBack((kinId) => kinId !== kin));
}

/** By what the reply said, to a Kin that was saved as asleep and to one that was not. */
const COUNTS = {
  [`${YES} true`]: ({ before }, slot) => count('still asleep after the hour', before.wakeAt !== null && before.wakeAt <= slot),
  [`${YES} false`]: ({ before, after }) => count(before?.since && after.since === before.since ? 'the same sleep goes on' : 'a new sleep'),
  [`${NO} true`]: ({ after }, slot) => {
    count(after.until < slot ? 'a sleep until its hour' : 'a sleep until the send');
    count('naps', after.until - after.since < NAP);
  },
  [`${UNCLEAR} true`]: () => count('no clear answer in a sleep'),
};

function countDreamNotes({ before, start: { tz, kin }, calls }) {
  const told = calls.filter(({ key, hours }) => key === DREAM && hours > 0);
  count('dreams told to the Kin', told.length);
  count(EARLIER.TOLD, before?.dream === null && told.length);
  count('dreams told without a zone', tz === null && told.length);
  const isBack = (key) => calls.some((call) => call.key === key && call.hours === 0 && call.kinId === kin);
  count('both notes taken back at once', KEYS.every(isBack));
  const endOf = (one) => calls.find(({ key, hours, kinId }) => key === one && hours > 0 && kinId === kin)?.end;
  const ends = KEYS.map(endOf);
  count('both notes told at once', ends.every((end) => end === 'ok'));
  count('one note told while the other fails', ends.includes('ok') && ends.includes('failed'));
}

/** A dream without a reply that is not asked for any more. */
function countGivenUp(after, slot) {
  if (!after || after.isAsleep || isDreamDue(after, slot)) return;
  count('a dream that is not asked for any more', isDreamDue({ ...after, until: slot, dreamQuestions: 0 }, slot));
  count(GIVEN_UP, isDreamDue({ ...after, dreamQuestions: 0 }, slot));
}

/** What became of the dream of an earlier sleep in a start with a reply that counts. */
function countEarlier({ before, after }, slot) {
  if (after?.isAsleep && after.since === slot) {
    count(EARLIER.STAYS, after.earlierDream !== null);
    count(EARLIER.AGAIN, after.earlierDream !== null && before.dream === null);
    count(EARLIER.OVER, isCounted(before, slot) && before.dream === null && before.earlierDream !== null && after.earlierDream === null);
  }
  const hasWoken = isSleeping(before, slot) && after?.isAsleep === false; // null: a no, and no sleep that counts
  const wouldCount = hasWoken && countingDream({ ...after, since: after.until, dream: null }, slot); // after a nap
  count(EARLIER.ENDED, wouldCount && !countingDream(after, slot));
}

/** What came of a dream in a start with a reply that counts. `now`: what is saved after it. */
function countDream({ before, after, follow, start: { slot } }, now) {
  count('a dream asked for again', follow === DREAMING && !isSleeping(before, slot));
  countGivenUp(after, slot);
  count('a sleep goes on that has its dream', after?.isAsleep && !isSleeping(before, slot) && after.dream !== null);
  if (follow === DREAMING && now?.dream) count(now.dream.said === DREAMT ? 'dreams saved' : `dreams saved as "${now.dream.said}"`);
}

/** Whether the outfit was marked as asked in this start, and there was no time left to ask. */
function isOutfitLost({ before, trace, start: { kin } }) {
  if ((before?.isAsleep && before.isOutfitAsked) || trace.follows.length || trace.reads(FILES.OUTFIT).length || trace.isCut) return false;
  return trace.saves(SLEEP_FILE).some(({ text }) => { const now = sleepsIn(text)[kin]; return now?.isAsleep && now.isOutfitAsked; });
}

/** What the reply that counts did, with the zone of the start. */
function countZone({ before, after, start: { slot, tz } }, said) {
  if (tz !== null) return;
  count('a sleep in a zone that is not known', after?.isAsleep);
  count(LOST_ZONE, said === YES && isSleeping(before, slot) && before.wakeAt > slot);
}

/** A yes soon after the first no, when the sleep itself ended long before it: another sleep, though it looks like the same. */
function countNap({ before, start: { slot, kin } }, said, { firstNo }) {
  if (said === NO && isSleeping(before, slot)) firstNo[kin] = slot;
  const isAwake = said === YES && isCounted(before, slot) && !before.isAsleep && before.until !== null;
  count('a nap soon after the first no, long after the sleep', isAwake && slot - firstNo[kin] <= SAME_SLEEP && slot - before.until > SAME_SLEEP);
}

/** Counts what a start was, so that a rule which never came into play is seen. `hour`: what the Kin wrote. `saved`: its sleep now. */
function countStart(facts, { said, hour, rest, saved }) {
  const { before, after, follow, start: { slot, isDue, missed, wasResting } } = facts;
  totals.starts += 1;
  totals.sends += isDue;
  count('starts in a rest', wasResting && !isDue);
  if (facts.wanted) countNotes(facts);
  countDreamNotes(facts);
  if (!follow) return; // no reply that counts
  count('rests begun', rest !== null);
  count('missed sends', missed);
  count('an old sleep that does not count', before && !isCounted(before, slot));
  countZone(facts, said);
  countDream(facts, saved);
  countEarlier(facts, slot);
  count(`${follow} after ${said === UNCLEAR ? said : `"${said}"`}`);
  count('an outfit that the time ran out for', isOutfitLost(facts));
  count('an hour that is 12 hours away or more', follow === WAKING && after.wakeAt === null && hourIn(hour) !== null);
  count('the third question about an hour', follow === WAKING && after.wakeQuestions === QUESTIONS_MAX - 1);
  count('no more questions about an hour', said === YES && after.wakeAt === null && after.wakeQuestions === QUESTIONS_MAX);
  COUNTS[`${said} ${isSleeping(before, slot)}`]?.(facts, slot);
}

/**
 * A start at the end of its quarter hour: the Kin says in the next one that it wakes up as that began.
 * For the send, that hour is still to come.
 */
function beginsLate(slot, tz) {
  const hour = clockAt(slot + QUARTER, tz ?? 'UTC');
  return asked(WAKING, { text: JSON.stringify({ wake_at: hour }), hours: [hour] });
}

/** What is saved now of the sleep of the chosen Kin, or null. */
const savedOf = ({ clock, world }) => recordOf(sleepsIn(world.files.get(SLEEP_FILE) ?? null)?.[clock.kin] ?? null);

/** Whether the Kin may tell now that a long sleep is over. */
function mayTellADream(life) {
  const { clock, world, sleepers } = life;
  const saved = savedOf(life);
  if (!saved || sleepers[clock.kin].sleepAt(world.t)) return false;
  const slot = quarterOf(world.t);
  return isDreamDue(afterAnswer(saved, NO, slot), slot);
}

/** Whether the next start has both notes to tell. */
function hasBothToTell(life) {
  const { clock, world } = life;
  const told = toldIn(world)[clock.kin] ?? {};
  const wanted = notesAt(savedOf(life), { t: world.t, tz: isUsable(world.tz) ? world.tz : null });
  return KEYS.every((key) => wanted[key] && !told[key]);
}

/** What goes wrong in a start, or null. After a question about the hour the outfit is next, and there a late reply matters most. */
function troubleOf(life, random, share) {
  const { follow } = life;
  const isAgain = share > 0 && savedOf(life)?.dreamQuestions > 0; // so that some dreams go unanswered three times
  if (random.is(isAgain ? 0.8 : share) && mayTellADream(life)) return random.pick([...Object.keys(OF_A_DREAM), LATE_REPLY]);
  if (follow === WAKING && random.is(0.6)) return LATE_REPLY;
  if (random.is(share) && hasBothToTell(life)) return ONE_NOTE;
  return random.is(share) ? random.pick(NAMES) : null;
}

/** One start, with a trouble in some of them, over `usual`. Returns whether a sleep began in it. */
async function startOnce(life, random, share, usual = {}) {
  const { world } = life;
  const name = troubleOf(life, random, share);
  life.trouble = name; // for what is told of a failure
  const mayPress = random.is(0.05);
  if (random.is(share / 20) && life.world.files.has(SLEEP_FILE)) world.files.set(SLEEP_FILE, random.pick(DAMAGED));
  const during = (topic) => {
    if (!mayPress) return;
    count(`a choice during the question about the ${topic}`);
    press(life, random);
  };
  const facts = await life.start({ ...NOTHING_WRONG, ...usual, ...(name && TROUBLES[name](random)), during });
  if (name && facts.start.isDue) count(name);
  count('damaged files that start over', facts.trace.saves(SLEEP_COPY).length);
  life.follow = facts.follow;
  countStart(facts, { said: life.said.said, hour: life.said.hours[0], rest: life.clock.rest, saved: savedOf(life) });
  if (facts.follow) countNap(facts, life.said.said, life);
  return facts.after?.since === facts.start.slot; // it fell asleep now
}

/** The record is lost, as when it is damaged: the clock starts over, and what it knew of the zone is gone. */
function loseRecord({ world, clock }) {
  world.files.delete(FILES.STATE);
  Object.assign(clock, { last: null, retry: null, rest: null, failures: 0, isLocked: false, cut: null, sent: [] });
}

/**
 * Now and then Kindroid does not tell the zone of a life for some starts. The saved one stays, unless the record is lost too.
 * `untold`: so many starts more. Returns how many are left.
 */
function loseZone(life, random, { tz, untold }) {
  if (untold === 1) life.world.tz = tz;
  if (untold > 0 || !random.is(0.01)) return Math.max(0, untold - 1);
  life.world.tz = random.pick(NO_ZONES);
  if (random.is(0.5)) loseRecord(life);
  count('a zone that Kindroid stops to tell');
  return 1 + random.below(LOST_FOR);
}

/** The clock was ahead until now, and is put back, and the record is lost: so a Kin answers before the moment at which its sleep began. */
async function goBack(life, random) {
  const { world, clock } = life;
  const back = random.pick([QUARTER, QUARTER, 2 * QUARTER]); // so much a saved sleep still counts, and so much not
  const t = quarterOf(world.t) - back + random.below(START_DELAY_MS);
  const isChosenBefore = [...clock.since, ...clock.changed].every((time) => time < quarterOf(t));
  if (!clock.isOn() || !world.files.has(FILES.STATE) || !isChosenBefore) return;
  world.t = t;
  loseRecord(life);
  await startOnce(life, random, 0);
  count('a clock that was put back');
}

/**
 * Now and then the person pauses a rest, and plays again shortly before the next nap: so the app hears of the end of the night only
 * then.
 */
function pauseUntilNap(life, random) {
  const { clock, world, sleepers } = life;
  const saved = savedOf(life);
  if (!clock.isOn() || !clock.isResting(world.t) || !saved?.isAsleep || !random.is(0.05)) return;
  const nap = sleepers[clock.kin].sleeps.find(({ from }) => from > saved.wakeAt + SAME_SLEEP);
  if (!nap || nap.from > saved.wakeAt + HALF_DAY) return;
  life.press('pause');
  life.playAt = nap.from - random.below(HOUR);
}

/** What the person does before the start at `slot`. */
function pressBefore(slot, life, { random, pressing }) {
  if (random.is(pressing)) {
    life.world.t = Math.max(life.world.t, slot - random.below(QUARTER));
    press(life, random);
  }
  if (life.playAt > slot) return;
  life.world.t = Math.max(life.world.t, life.playAt);
  life.press('play');
  life.playAt = Infinity;
}

/** When a world begins, and where: in half of them just before the clocks change, when they do. */
function whereAndWhen(random) {
  const [tz, ...changes] = random.pick(ZONES);
  const isChange = changes.length > 0 && random.is(0.7);
  const change = isChange ? Date.parse(`${random.pick(changes)}T00:00:00Z`) : null;
  const day = isChange ? change - random.below(part.days) * DAY : YEAR + random.below(365) * DAY;
  return { tz, t: day + random.below(DAY) };
}

async function live(seed) {
  const random = chance(seed);
  const { tz, t } = whereAndWhen(random);
  const style = part.style === 'any' ? STYLE_NAMES[seed % STYLE_NAMES.length] : part.style;
  const lives = { from: t, days: part.days, tz };
  const sleepers = Object.fromEntries(KINS.map(({ id }, i) => [id, new Sleeper(random, { ...lives, style: i ? undefined : style })]));
  let slot = quarterOf(t) + QUARTER;
  const wrong = (what) => part.note(seed, `${iso(life.world.t)} ${style}, ${tz}${life.trouble ? `, ${life.trouble}` : ''}: ${what}`);
  const life = new SleepLife(app, { t, tz, every: random.pick(EVERY), random, sleepers, seed, wrong });
  life.press('play');
  const [share, pressing] = [random.pick([0, 0.1, 0.4]), random.pick([0, 0.02, 0.1])];
  Object.assign(life, { firstNo: {}, playAt: Infinity }); // the first no by Kin, for countNap(), and the end of a Pause
  let untold = 0;
  for (let missing = 0; slot < t + part.days * DAY; slot += QUARTER) {
    pressBefore(slot, life, { random, pressing });
    if (random.is(0.01)) missing = random.below(LONGEST_GAP);
    missing -= 1;
    if (missing > 0) continue; // Kindroid does not start the app
    untold = loseZone(life, random, { tz, untold });
    const isLate = random.is(0.03);
    count('starts that come late', isLate);
    life.world.t = Math.max(life.world.t, slot + (isLate ? QUARTER - 1 - random.below(MINUTE / 3) : random.below(START_DELAY_MS + 1)));
    const hasFallenAsleep = await startOnce(life, random, share, isLate ? beginsLate(slot, tz) : {});
    if (life.playAt === Infinity) pauseUntilNap(life, random);
    if (random.is(hasFallenAsleep ? 0.2 : 0.01)) await goBack(life, random);
    if (random.is(0.02) && life.world.t < slot + QUARTER - MINUTE) await startOnce(life, random, 0); // twice in a quarter hour
  }
}

for (let seed = part.seed; seed < part.seed + part.worlds; seed += 1) {
  await live(seed).catch((error) => part.note(seed, `it threw ${error.stack}`));
}
const isFull = part.worlds >= FULL && part.style === 'any';
part.finish({ worlds: part.worlds, ...totals, ...(isFull && happened) }, isFull ? {} : happened);
