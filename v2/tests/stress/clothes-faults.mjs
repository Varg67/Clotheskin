// The same day and the same evening of two Kins that tell what is so, again and again, each time with one thing gone wrong: every call and
// every question of every start that matters fails in every way, comes late, lands without an answer, or is where the run ends. Or one of
// the two files is damaged before it. Every start must be as the documents say, no Kin ever has what is of the other, and the first
// reply after the trouble sets right the place, and the first one about the outfit that too.
import { ClothesLife } from './clothes-life.mjs';
import { KEPT, keptIn } from './kept-model.mjs';
import { MINUTE, QUARTER, quarterOf } from './model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { NOTHING_WRONG, scripted } from './sleep-life.mjs';
import { NO, OUTFIT, YES } from './sleep-model.mjs';
import { KINS, PRIVATE, failure, loadApp } from './world.mjs';

const part = openPart({ app: APP, day: ['all', 'a day', 'an evening'], start: 'all', fault: 'all' }, { shown: 20 });
const app = await loadApp(part.app);
const [{ id: A }, { id: B }] = KINS;
const MIDNIGHT = Date.parse('2026-12-22T00:00:00Z');
const at = (time) => { const [hours, minutes] = time.split(':').map(Number); return MIDNIGHT + (hours * 60 + minutes) * MINUTE; };
const DELAY = 1500; // of each start after its quarter hour

const [NONE, ONE_PIECE] = ['none', 'one piece'];
const PARTS = Object.keys(KEPT.outfit.fields).slice(0, 4);
/** A place with its action, and an outfit, each with the name of its Kin in it. */
const placeOf = (kin, place, action) => ({ place: `${PRIVATE} ${kin} ${place}`, action: `${PRIVATE} ${kin} ${action}` });
const wears = (kin, ...parts) => Object.fromEntries(PARTS.map((name, i) => (
  [name, [NONE, ONE_PIECE].includes(parts[i]) ? parts[i] : `${PRIVATE} ${kin} ${parts[i]}`])));
const ofB = { place: { '00:00': placeOf(B, 'bath', 'bathing') }, outfit: { '00:00': wears(B, NONE, NONE, NONE, 'ring') } };

/**
 * Times count on after midnight. `truth`: by Kin, where it is and what it wears from then on. `asleep`: whether A sleeps. `presses`: what
 * the person does. `starts`: those in which every call goes wrong once.
 */
const DAYS = {
  'a day': {
    play: '09:02', every: 30, end: '16:30', asleep: {},
    truth: {
      [A]: {
        place: { '00:00': placeOf(A, 'kitchen', 'cooking'), '10:00': placeOf(A, 'office', 'working'), '13:00': placeOf(A, 'garden', 'reading') },
        outfit: { '00:00': wears(A, 'shirt', 'jeans', 'boots', NONE), '10:30': wears(A, 'dress', ONE_PIECE, 'heels', 'ring'), '13:00': wears(A, 'robe', NONE, NONE, NONE) },
      },
      [B]: ofB,
    },
    presses: { '11:05': ['choose', B], '11:50': ['choose', A], '12:20': ['pause'], '12:40': ['play'], '13:20': ['stop'], '13:25': ['play'] },
    starts: ['09:15', '09:45', '10:15', '10:45', '11:15', '12:00', '12:45', '13:30'],
  },
  'an evening': { // the outfit is asked once in the sleep, and again after the question for the dream
    play: '22:02', every: 60, end: '35:15', asleep: { '23:15': YES, '31:30': NO },
    truth: {
      [A]: {
        place: { '00:00': placeOf(A, 'sofa', 'reading'), '23:15': placeOf(A, 'bed', 'sleeping'), '31:30': placeOf(A, 'kitchen', 'eating') },
        outfit: { '00:00': wears(A, 'shirt', 'jeans', NONE, NONE), '24:15': wears(A, 'pyjamas', ONE_PIECE, NONE, NONE), '32:00': wears(A, 'jacket', 'skirt', 'boots', 'watch') },
      },
      [B]: ofB,
    },
    presses: {}, starts: ['24:15', '31:30', '32:30'],
  },
};

const OFFLINE = failure({ offline: true });
const TIMED_OUT = failure({ timedOut: true });
const FAILURES = { offline: OFFLINE, 'timed out': TIMED_OUT, ...Object.fromEntries([403, 404, 429, 500, 503].map((status) => [status, failure({ status })])) };
const fails = Object.entries(FAILURES).map(([name, fault]) => [name, { fails: fault }]);
const KILLS = [['the run ends before it', { kill: 'before' }], ['the run ends after it', { kill: 'after' }]];
const OF_A_CALL = Object.fromEntries([
  ...fails, ...KILLS, ...[1500, 5000, 9000].map((ms) => [`${ms} ms`, { ms }]), ...[['offline, landed', OFFLINE], ['timed out, landed', TIMED_OUT]].map(([name, fault]) => [name, { fails: fault, lands: true }]),
]);
const OF_A_QUESTION = Object.fromEntries([
  ...fails, ...KILLS, ...[30000, 73000, 79000, 90000].map((ms) => [`${ms} ms`, { ms }]),
  ...['', 'She wears a red dress.', '{"upper":', '{}', 'null'].map((text) => [`it says ${JSON.stringify(text)}`, { text, how: 'unreadable' }]),
]);
/** What may also go on for some starts. */
const LASTING = ['offline', '403', '9000 ms', '73000 ms', 'it says ""'];
const DAMAGES = ['', '{', '{"v":2,"places":{},"outfits":{}}'];

const latest = (list, t) => Object.entries(list).findLast(([time]) => at(time) <= t)?.[1];
const totals = { days: 0, 'places set right': 0, 'outfits set right': 0 };

/** Whether a record is what is so now, and confirmed in this start. */
const isRight = (record, truth, t) => (
  record?.status === 'confirmed' && Date.parse(record.checkedAt) >= t && Object.entries(truth).every(([name, text]) => record[name] === text));

/** The Kins of a day: they tell what is so, and A sleeps when the day says so. */
function openLife(day, wrong) {
  const DREAMLESS = { fields: { dreamed: 'no', dream: NONE }, means: { said: 'no', text: null } };
  const sleepers = { [A]: scripted({ asleep: (t) => latest(day.asleep, t) ?? NO, hour: () => '07:30', dream: () => DREAMLESS }), [B]: scripted({}) };
  const life = new ClothesLife(app, { t: at(day.play), tz: 'UTC', every: day.every, random: chance(1), sleepers, seed: 1, wrong });
  life.tellTruth((kin, topic) => latest(day.truth[kin][topic], life.world.t));
  life.press('play');
  return life;
}

/** What each file holds after a start: nothing of another Kin, and after a reply what is so. `right`: the topics that were set right. */
function compareFiles({ world, clock: { kin } }, { day, t, facts, right }, wrong) {
  const other = kin === A ? B : A;
  for (const [topic, { path }] of Object.entries(KEPT)) {
    const record = keptIn(world.files.get(path) ?? null, topic)?.byKin[kin] ?? null;
    if (JSON.stringify(record).includes(` ${other} `)) wrong(`${path} holds of ${kin} what is of ${other}`);
    const isAnswered = facts.how === 'reply' && (topic === 'place' || facts.follow === OUTFIT);
    if (!isAnswered) continue;
    if (isRight(record, latest(day.truth[kin][topic], t), t)) right.add(topic);
    else wrong(`after a reply ${path} holds ${JSON.stringify(record)}`);
  }
}

/** What the person does in this day, each before the first quarter hour after its time. */
function pressesOf(day, life) {
  const presses = Object.entries(day.presses);
  return (slot) => {
    while (presses.length && at(presses[0][0]) < slot) {
      const [time, press] = presses.shift();
      life.world.t = Math.max(life.world.t, at(time));
      life.press(...press);
    }
  };
}

/**
 * One day. In the start `where.start` the call number `where.n` goes wrong as `where.how` says, and with `isEvery` each such call in that
 * start and in the two after it. `where.damaged`: a file and what it holds instead. Returns the calls of each start by its quarter hour.
 */
async function live(day, where = {}) {
  const wrong = (what) => part.note(null, `${where.name ?? 'nothing wrong'}, ${iso(life.world.t)}: ${what}`);
  const life = openLife(day, wrong);
  const pressUntil = pressesOf(day, life);
  const callsBy = {};
  const [from, to] = where.start ? [at(where.start), at(where.start) + (where.isEvery ? 2 * QUARTER : 0)] : [Infinity, -Infinity];
  const right = new Set(); // what was set right after the trouble
  for (let slot = quarterOf(at(day.play)) + QUARTER; slot <= at(day.end); slot += QUARTER) {
    pressUntil(slot);
    life.world.t = Math.max(life.world.t, slot + DELAY);
    if (slot === from && where.damaged) life.world.files.set(...where.damaged);
    const calls = callsBy[slot] = [];
    const isTroubled = slot >= from && slot <= to;
    const next = (name, isQuestion) => {
      calls.push([name, isQuestion]);
      return isTroubled && (where.isEvery ? name === where.call : calls.length - 1 === where.n) ? where.how : {};
    };
    const { t } = life.world;
    const facts = await life.start({ ...NOTHING_WRONG, plan: (call, path) => next(`${call} ${path}`.trim(), false), onAsk: (topic) => next(topic, true) });
    if (!isTroubled) compareFiles(life, { day, t, facts, right: slot > to ? right : new Set() }, wrong);
  }
  for (const topic of Object.keys(KEPT)) {
    if (!right.has(topic)) wrong(`the ${topic} is never set right again`);
    totals[`${topic}s set right`] += right.has(topic);
  }
  return callsBy;
}

const byCall = {};
/** Every trouble of one start, as live() takes them. */
function* troublesAt(start, calls) {
  for (const { path } of Object.values(KEPT)) {
    for (const text of DAMAGES) yield { start, call: `damaged ${path}`, fault: 'damaged', damaged: [path, text], name: `--start ${start} --fault damaged, ${path} holds ${JSON.stringify(text)}` };
  }
  for (const [n, [call, isQuestion]] of calls.entries()) {
    const isFirst = calls.findIndex(([one]) => one === call) === n;
    for (const [fault, how] of Object.entries(isQuestion ? OF_A_QUESTION : OF_A_CALL)) {
      const where = { start, n, call, how, fault, name: `--start ${start} --fault '${fault}', call ${n}, ${call}` };
      yield where;
      if (isFirst && LASTING.includes(fault)) yield { ...where, isEvery: true, name: `${where.name}, every time` };
    }
  }
}

for (const day of part.day === 'all' ? Object.values(DAYS) : [DAYS[part.day]]) {
  const callsBy = await live(day);
  for (const start of day.starts.filter((one) => part.start === 'all' || part.start === one)) {
    for (const where of troublesAt(start, callsBy[at(start)])) {
      if (part.fault !== 'all' && part.fault !== where.fault) continue;
      await live(day, where);
      totals.days += 1;
      byCall[where.call] = (byCall[where.call] ?? 0) + 1;
    }
  }
}
part.finish(totals, byCall);
