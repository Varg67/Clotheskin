// The same few nights again and again, each time with one thing gone wrong: every call of every start that matters fails in every
// way, comes late, lands without an answer, or is where the run ends. The start itself and all that follow it, until the next
// noon, must be as the rules in sleep-model.mjs and dream-model.mjs say.
import { UNKNOWN, dreamOf } from './dream-model.mjs';
import { MINUTE, QUARTER } from './model.mjs';
import { APP, chance, iso, openPart } from './part.mjs';
import { NOTHING_WRONG, SleepLife, scripted } from './sleep-life.mjs';
import { NO, YES } from './sleep-model.mjs';
import { KINS, failure, loadApp } from './world.mjs';

const part = openPart({ app: APP, night: ['all', 'usual', 'broken', 'still asleep', 'two halves', 'a nap'], start: 'all', fault: 'all' }, { shown: 20 });
const app = await loadApp(part.app);
const [{ id: A }, { id: B }] = KINS;
const DAY = Date.parse('2026-12-22T00:00:00Z');
const at = (time) => { const [hours, minutes] = time.split(':').map(Number); return DAY + (hours * 60 + minutes) * MINUTE; };
const DELAY = 1500; // of each start after its quarter hour

/**
 * Times count on after midnight. `asleep` and `hours`: what the Kin says from then on. `presses`: what the person does. `starts`:
 * those in which every call goes wrong once.
 */
const NIGHTS = {
  usual: {
    asleep: { '23:15': YES, '31:30': NO }, hours: { '00:00': '07:30' }, presses: { '27:05': ['play'], '33:05': ['choose', B], '34:05': ['choose', A] },
    starts: ['23:15', '24:15', '27:15', '30:00', '31:30', '31:45', '32:30', '33:15', '34:15'],
  },
  broken: { // up in the middle of the night: the note is told, and taken back before the next question
    asleep: { '23:15': YES, '24:15': NO, '24:30': YES, '31:30': NO }, hours: { '00:00': '07:30' }, presses: { '24:32': ['stop'], '24:40': ['play'], '32:50': ['stop'] },
    starts: ['24:15', '24:30', '24:45', '25:45', '33:00'],
  },
  'still asleep': { // no hour that helps, and then one that is over
    asleep: { '23:15': YES, '33:15': NO }, hours: { '00:00': 'unknown', '25:00': '01:30', '26:00': '09:00' }, presses: {},
    starts: ['24:15', '25:15', '26:15', '27:15', '33:15'],
  },
  'two halves': { // the dream of the first half is told, taken back, and told again: it was the same sleep
    asleep: { '23:15': YES, '27:15': NO, '28:15': YES, '31:30': NO }, hours: { '00:00': '07:30' }, presses: { '27:05': ['play'] },
    starts: ['27:15', '27:30', '28:15', '28:30', '31:30', '31:45'],
  },
  'a nap': { // the dream of the sleep before it is told, taken back, and told again
    asleep: { '23:15': YES, '27:15': NO, '29:15': YES, '30:15': NO }, hours: { '00:00': '03:15', '28:00': '06:15' }, presses: {},
    starts: ['29:15', '29:30', '30:15', '30:30'],
  },
};
const END = at('36:00');
const AFTER = 32; // starts after the trouble: a whole rest, and what comes of it

const OFFLINE = failure({ offline: true });
const TIMED_OUT = failure({ timedOut: true });
const STATUSES = [403, 404, 429, 500, 503]; // one of each kind: the statuses that the app takes for the same are with the official `kin`
const FAILURES = { offline: OFFLINE, 'timed out': TIMED_OUT, ...Object.fromEntries(STATUSES.map((status) => [status, failure({ status })])) };
const fails = Object.entries(FAILURES).map(([name, fault]) => [name, { fails: fault }]);
const SLOW = [1500, 1990, 2010, 5000, 9000]; // ms: around the longest that a start waits for sleep.json, that of a note, and that of a call
const KILLS = [['the run ends before it', { kill: 'before' }], ['the run ends after it', { kill: 'after' }]];
/** What can go wrong with a call, and with a question. */
const OF_A_CALL = Object.fromEntries([
  ...fails, ...KILLS, ...SLOW.map((ms) => [`${ms} ms`, { ms }]), ...[['offline, landed', OFFLINE], ['timed out, landed', TIMED_OUT]].map(([name, fault]) => [name, { fails: fault, lands: true }]),
]);
const OF_A_QUESTION = Object.fromEntries([
  ...fails, ...KILLS, ...[30000, 73000, 90000].map((ms) => [`${ms} ms`, { ms }]), // in time, too late for anything after it, and never
  ...['', 'I am asleep.', '{"asleep":', '{}', 'null'].map((text) => [`it says ${JSON.stringify(text)}`, { text }]),
  // lists and objects: a reply about the dream, which says that the Kin cannot tell
  ['it says no texts', { text: '{"asleep":{"asleep":"yes"},"wake_at":["07:30"],"dreamed":["yes"],"dream":{"text":"I fell"}}', dreams: [dreamOf(UNKNOWN, null)] }],
]);

/** What may also go on for some starts. */
const LASTING = ['offline', '403', '9000 ms', '73000 ms', 'it says ""'];

const latest = (list, t) => Object.entries(list).findLast(([time]) => at(time) <= t)?.[1];

/**
 * One night. In the start `where.start` the call number `where.n` goes wrong as `where.how` says, and with `isEvery` each such call
 * in that start and in the two after it. Returns the calls of each start by its quarter hour, as [name, isQuestion].
 */
async function live(night, where = {}) {
  const wrong = (what) => part.note(null, `${where.name ?? 'nothing wrong'}, ${iso(life.world.t)}: ${what}`);
  const sleeper = scripted({ asleep: (t) => latest(night.asleep, t) ?? NO, hour: (t) => latest(night.hours, t) });
  const life = new SleepLife(app, { t: at('22:02'), tz: 'UTC', random: chance(1), sleepers: { [A]: sleeper, [B]: scripted({}) }, seed: 1, wrong });
  life.press('play');
  const presses = Object.entries(night.presses);
  const callsBy = {};
  const troubles = where.start ? [at(where.start), at(where.start) + (where.isEvery ? 2 * QUARTER : 0)] : [Infinity, -Infinity];
  const end = where.start ? Math.min(END, at(where.start) + AFTER * QUARTER) : END;
  for (let slot = at('22:15'); slot <= end; slot += QUARTER) {
    while (presses.length && at(presses[0][0]) < slot) {
      const [time, press] = presses.shift();
      life.world.t = Math.max(life.world.t, at(time));
      life.press(...press);
    }
    life.world.t = Math.max(life.world.t, slot + DELAY);
    const calls = callsBy[slot] = [];
    const isTroubled = slot >= troubles[0] && slot <= troubles[1];
    const next = (name, isQuestion) => {
      calls.push([name, isQuestion]);
      return isTroubled && (where.isEvery ? name === where.call : calls.length - 1 === where.n) ? where.how : {};
    };
    await life.start({ ...NOTHING_WRONG, plan: (call, path) => next(`${call} ${path}`.trim(), false), onAsk: (topic) => next(topic, true) });
  }
  return callsBy;
}

const totals = { nights: 0 };
const byCall = {};

/** Every fault at every call of one start, as live() takes them. */
function* troublesAt(start, calls) {
  for (const [n, [call, isQuestion]] of calls.entries()) {
    const isFirst = calls.findIndex(([one]) => one === call) === n;
    for (const [fault, how] of Object.entries(isQuestion ? OF_A_QUESTION : OF_A_CALL)) {
      const where = { start, n, call, how, name: `--start ${start} --fault '${fault}', call ${n}, ${call}` };
      if (part.fault !== 'all' && part.fault !== fault) continue;
      yield where;
      if (isFirst && LASTING.includes(fault)) yield { ...where, isEvery: true, name: `${where.name}, every time` };
    }
  }
}

for (const night of part.night === 'all' ? Object.values(NIGHTS) : [NIGHTS[part.night]]) {
  const callsBy = await live(night);
  for (const start of night.starts.filter((one) => part.start === 'all' || part.start === one)) {
    for (const where of troublesAt(start, callsBy[at(start)])) {
      await live(night, where);
      totals.nights += 1;
      byCall[where.call] = (byCall[where.call] ?? 0) + 1;
    }
  }
}
part.finish(totals, byCall);
