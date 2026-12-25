// The stories of docs/guides/cenarios-comunicacao.md, by their numbers and with their times. A time after midnight counts on:
// 25:15 is 01:15. How one is lived is in stories.mjs. A Kindroid may answer in more ways than one where nobody knows it: each
// story holds in all of them.
import { FILES } from '../../src/core/saved.js';
import { MINUTE, QUARTER, quarterOf } from './model.mjs';
import { DREAM, HOUR, LATER_MAX, LONGEST_HOURS, LONGEST_TEXT, SLEEP } from './notes-model.mjs';
import { BREAKS } from './notes-module.mjs';
import { iso } from './part.mjs';
import { KINS, PRIVATE, failure } from './world.mjs';

const OFFLINE = failure({ offline: true });
const REFUSED = failure({ status: 403 });
const NAMES = { [KINS[0].id]: 'A', [KINS[1].id]: 'B', [SLEEP]: 'sleep', [DREAM]: 'dream' };
const [A, B] = KINS.map(({ id }) => id);
const CHANGE_OF_HOUR = { zone: 'America/New_York', nights: ['2026-03-08', '2026-11-01'] }; // at 06:00 or 07:00 UTC
const SLOW_REPLY = 70000;
const isNote = (call) => ['tell', 'takeBack'].includes(call);

const note = (text, hours = 8) => ({ text: `${PRIVATE} ${text}`, hours });
const ASLEEP = { [SLEEP]: note('asleep') };
const DEEP = { [SLEEP]: note('deep') };
const DREAMT = { [DREAM]: note('dreamt') };

/** A story from Play at 10:02 with the slider at an hour. The module wants `wishes`, by the time from which it does. */
function nightOf(story, wishes = { '22:00': ASLEEP }, begin = {}) {
  story.begin({ every: 60, ...begin });
  const { world } = story;
  const times = Object.keys(wishes).map((time) => [story.at(time), wishes[time]]).sort(([a], [b]) => a - b);
  const starts = []; // in which the module was asked
  world.wantedNotes = () => {
    starts.push(world.t);
    const wish = times.findLast(([from]) => from <= quarterOf(world.t))?.[1] ?? {};
    return typeof wish === 'function' ? wish() : wish;
  };
  const clock = (t) => { // counts on after midnight
    const minutes = Math.round((quarterOf(t) - story.at('00:00')) / MINUTE);
    return [Math.floor(minutes / 60), minutes % 60].map((n) => String(n).padStart(2, '0')).join(':');
  };
  const written = ({ startedAt, kinId, key, text, hours }) => `${clock(startedAt)} ${NAMES[kinId]} ${hours ? text.replace(`${PRIVATE} `, '') : `-${NAMES[key]}`}`;
  const night = {
    starts,
    /** The calls of notes, such as "22:00 A asleep, 23:15 A -sleep". A second try in the same start is not told. */
    calls: (right, isOne = () => true) => story.same('notes', [...new Set(world.notes.filter(isOne).map(written))].join(', '), right),
    /** What the Kins know now, in the same words. */
    known: (right) => story.same('what the Kins know', world.drawers.at(world.t).map(({ kinId, text }) => `${NAMES[kinId]} ${text.replace(`${PRIVATE} `, '')}`).sort().join(), right),
    told: () => JSON.parse(world.files.get(FILES.SCENE) ?? '{"told":{}}').told,
    nothingWritten: () => story.same('scene.json', JSON.stringify(night.told()), '{}'),
    /** From now on every call that is `isOne` fails, or none any more. */
    fail(isOne, fails = REFUSED, more = {}) { world.plan = (...call) => (isOne(...call) ? { fails, ...more } : {}); },
    /** While the Kin has the clock's question, from now on. */
    whileAsked(look) { world.onAsk = () => { look(); return {}; }; },
    heal() { Object.assign(world, { plan: () => ({}), onAsk: () => ({}) }); },
  };
  return night;
}

/** The quarter hours from the first send to this one, each hour. */
const sendsUntil = (hour) => hour - 10 + 1;

/** That the clock sent at every hour, whatever became of the notes. */
function allSent(story, hour) {
  story.same('sends', story.asks().map(({ startedAt }) => iso(startedAt).slice(14, 16) >= '15').filter(Boolean).length, sendsUntil(hour));
  story.same('failed sends', story.record().log.filter(({ result }) => result !== 'ok').length, 0);
}

const withoutTime = ({ question }) => question.replace(/, \d\d:\d\d\./, '');
/** How long after its start the last question went out. */
const askedAfter = (story) => { const { at, startedAt } = story.asks().at(-1); return at - startedAt; };

/** One life with the note told at 22:00, and then what the person does. */
async function toldAt22(story, wishes) {
  const night = nightOf(story, wishes);
  await story.until('23:00');
  return night;
}

export const NOTES_STORIES = {
  1: async (story) => {
    const night = nightOf(story);
    await story.until('22:00');
    night.calls('22:00 A asleep');
    const [{ until }] = story.world.drawers.at(story.world.t);
    story.same('it lasts until about 06:00', until >= story.at('30:00') && until < story.at('30:05'), true);
  },
  2: async (story) => {
    const night = nightOf(story);
    await story.until('29:45');
    night.calls('22:00 A asleep');
    night.known('A asleep');
  },
  3: async (story) => {
    const night = nightOf(story);
    await story.until('22:00');
    const [{ until }] = story.world.drawers.at(story.world.t);
    await story.until('31:00');
    const [, again, ...more] = story.world.notes;
    story.same('told again', [again?.text, more.length], [ASLEEP[SLEEP].text, 0]);
    story.same('it had ended', again?.at >= until, true);
    story.same('the start in which it is told again', iso(quarterOf(again?.startedAt ?? 0)), iso(quarterOf(night.starts.find((at) => at >= until))));
  },
  4: async (story) => {
    const night = await toldAt22(story, { '22:00': ASLEEP, '23:00': DEEP });
    night.calls('22:00 A asleep, 23:00 A deep');
    night.known('A deep');
  },
  5: async (story) => {
    const night = await toldAt22(story, { '22:00': ASLEEP, '23:00': {} });
    night.calls('22:00 A asleep, 23:00 A -sleep');
    night.known('');
    night.nothingWritten();
  },
  6: async (story) => {
    const night = nightOf(story, { '22:00': ASLEEP, '30:00': {} });
    await story.until('29:45');
    story.missesUntil('30:00'); // in this one it may not have ended yet
    await story.until('30:15');
    night.calls('22:00 A asleep');
    night.nothingWritten();
  },
  7: async (story) => {
    const night = nightOf(story, { '22:00': ASLEEP, '31:00': DREAMT });
    await story.until('31:00');
    night.calls('31:00 A -sleep, 31:00 A dreamt', ({ startedAt }) => startedAt >= story.at('31:00'));
    night.known('A dreamt');
  },
  8: async (story) => {
    const night = nightOf(story, {});
    await story.until('34:00');
    night.calls('');
    story.same('saves of scene.json', story.world.writes.filter(({ path }) => path === FILES.SCENE).length, 0);
  },
  9: async (story) => {
    for (const day of CHANGE_OF_HOUR.nights) {
      const night = nightOf(story, { '03:00': ASLEEP }, { day, play: '01:02', tz: CHANGE_OF_HOUR.zone });
      await story.until('10:45');
      night.calls('03:00 A asleep');
      const [{ at }] = story.world.notes;
      story.same('hours that it lasts', Math.round((story.world.drawers.at(story.world.t)[0].until - at) / QUARTER) / 4, 8);
    }
  },
  10: async (story) => {
    const night = await toldAt22(story);
    story.press('23:05', 'stop');
    await story.until('24:00');
    night.calls('22:00 A asleep, 23:15 A -sleep');
    night.known('');
  },
  11: async (story) => {
    const night = await toldAt22(story);
    story.press('23:05', 'pause');
    await story.until('24:45');
    night.known('A asleep');
    story.press('24:50', 'play');
    await story.until('29:45');
    night.calls('22:00 A asleep');
    night.known('A asleep');
  },
  12: async (story) => {
    const night = await toldAt22(story, { '22:00': ASLEEP, '23:30': DEEP });
    story.press('23:05', 'pause');
    await story.until('25:00');
    night.calls('22:00 A asleep');
    story.press('25:05', 'play');
    await story.until('25:30');
    night.calls('22:00 A asleep, 25:15 A deep');
  },
  13: async (story) => {
    const night = await toldAt22(story);
    story.press('23:05', 'pause');
    await story.until('30:15');
    night.calls('22:00 A asleep');
    night.nothingWritten();
  },
  14: async (story) => {
    const night = await toldAt22(story);
    story.press('23:05', 'choose', B);
    await story.until('24:00');
    night.calls('22:00 A asleep, 23:15 A -sleep, 23:15 B asleep');
    night.known('B asleep');
  },
  15: async (story) => {
    const night = await toldAt22(story);
    story.press('23:05', 'pause');
    story.press('23:06', 'choose', B);
    await story.until('24:00');
    night.calls('22:00 A asleep, 23:15 A -sleep');
    story.press('24:05', 'play');
    await story.until('24:15');
    night.calls('22:00 A asleep, 23:15 A -sleep, 24:15 B asleep');
  },
  16: async (story) => {
    const night = await toldAt22(story);
    story.press('23:05', 'stop');
    story.press('23:10', 'play');
    await story.until('26:00');
    night.calls('22:00 A asleep');
    night.known('A asleep');
  },
  17: async (story) => {
    const night = nightOf(story);
    await story.until('21:45');
    story.world.plan = (call, path) => { // right before the note
      if (call === 'read' && path === FILES.SCENE) story.press('22:00', 'stop');
      return {};
    };
    await story.until('23:00');
    night.calls('');
  },
  18: async (story) => {
    const night = await toldAt22(story);
    const end = night.told()[A][SLEEP].until;
    story.world.kins = KINS.filter(({ id }) => id === B);
    story.press('23:05', 'choose', B);
    await story.until('23:45');
    night.calls('22:00 A asleep, 23:15 B asleep', ({ hours }) => hours > 0);
    const [accepted] = story.world.notes.filter((one) => one.hours === 0 && one.end === 'ok');
    story.same('the end of the note of A in scene.json', night.told()[A]?.[SLEEP].until, accepted ? undefined : end);
    await story.until('30:15');
    story.same('the note of A in scene.json after its end', night.told()[A], undefined);
  },
  19: async (story) => {
    for (const [fails, tries] of [[REFUSED, 1], [OFFLINE, 2]]) {
      const night = nightOf(story);
      night.fail((call) => call === 'tell', fails);
      await story.until('26:00');
      night.calls('22:00 A asleep, 22:15 A asleep, 22:45 A asleep, 23:45 A asleep, 24:45 A asleep, 25:45 A asleep');
      story.same('calls in all', story.world.notes.length, 6 * tries);
    }
  },
  20: async (story) => {
    const night = nightOf(story, { '22:00': ASLEEP, '23:00': DEEP });
    night.fail((call) => call === 'tell');
    await story.until('25:00');
    night.calls('22:00 A asleep, 22:15 A asleep, 22:45 A asleep, 23:00 A deep, 23:15 A deep, 23:45 A deep, 24:45 A deep');
  },
  21: async (story) => {
    const night = nightOf(story, { '22:00': ASLEEP, '23:00': {} });
    night.fail((call) => call === 'takeBack');
    await story.until('25:00');
    night.calls('22:00 A asleep, 23:00 A -sleep, 23:15 A -sleep, 23:45 A -sleep, 24:45 A -sleep');
    await story.until('30:15');
    const { length } = story.world.notes;
    await story.until('32:00');
    story.same('calls after its end', story.world.notes.length - length, 0);
    night.nothingWritten();
  },
  22: async (story) => {
    const night = nightOf(story);
    night.fail((call) => call === 'tell', OFFLINE, { lands: true });
    await story.until('22:00');
    night.known('A asleep');
    night.heal();
    await story.until('23:00');
    night.calls('22:00 A asleep, 22:15 A asleep');
    night.known('A asleep');
  },
  23: async (story) => {
    for (const kill of ['before', 'after']) {
      const night = nightOf(story);
      story.world.plan = (call) => (call === 'tell' ? { kill } : {});
      await story.until('22:00');
      story.same('it is written as perhaps told', night.told()[A]?.[SLEEP].sure, false);
      night.heal();
      await story.until('23:00');
      night.calls('22:00 A asleep, 22:15 A asleep');
      night.known('A asleep');
    }
  },
  24: async (story) => {
    const night = nightOf(story);
    await story.until('21:45');
    night.fail(isNote, OFFLINE);
    await story.until('25:00');
    night.heal();
    await story.until('26:15');
    const back = story.world.notes.find(({ end }) => end === 'ok');
    story.same('told at', back && iso(quarterOf(back.startedAt)) <= iso(story.at('26:00')), true);
    allSent(story, 26);
  },
  25: async (story) => {
    const night = nightOf(story);
    await story.until('22:45');
    story.world.save({ [FILES.SCENE]: '{"v":1,"told":' });
    await story.until('23:00');
    night.calls('22:00 A asleep, 23:00 A -dream, 23:00 A asleep');
    story.same('the copy', story.world.files.get(FILES.SCENE_DAMAGED), '{"v":1,"told":');
    await story.until('24:15');
    allSent(story, 24);
  },
  26: async (story) => {
    const night = nightOf(story);
    await story.until('21:45');
    night.fail((call, path) => call === 'read' && path === FILES.SCENE, OFFLINE);
    await story.until('22:00');
    night.calls('');
    night.heal();
    await story.until('22:30');
    night.calls('22:15 A asleep');
  },
  27: async (story) => {
    const night = nightOf(story, { '22:15': ASLEEP });
    await story.until('22:00');
    story.world.onAsk = () => ({ ms: SLOW_REPLY });
    await story.until('22:15');
    night.calls('');
    night.heal();
    await story.until('22:45');
    night.calls('22:30 A asleep');
    allSent(story, 22);
  },
  28: async (story) => {
    const night = nightOf(story, { '21:00': DREAMT, '22:00': ASLEEP });
    await story.until('21:45');
    night.fail((call) => call === 'takeBack');
    await story.until('22:00');
    night.calls('21:00 A dreamt, 22:00 A -dream, 22:00 A asleep');
    night.heal();
    await story.until('22:15');
    night.known('A asleep');
  },
  29: async (story) => {
    for (const path of [FILES.RUN, FILES.INTERVAL, FILES.CHOSEN_KIN]) for (const wish of [DEEP, {}]) {
      const night = nightOf(story, { '22:00': ASLEEP, '23:00': wish });
      await story.until('22:45');
      const saved = story.world.files.get(path);
      story.world.save({ [path]: '{' });
      await story.until('24:00');
      night.calls('22:00 A asleep');
      story.world.save({ [path]: saved });
      await story.until('24:15');
      night.known(wish === DEEP ? 'A deep' : '');
    }
  },
  30: async (story) => {
    const { text } = ASLEEP[SLEEP];
    const mistakes = [
      [SLEEP, { text: '', hours: 8 }], [SLEEP, { text: text.padEnd(LONGEST_TEXT + 1, 'x'), hours: 8 }], [SLEEP, { text, hours: 0 }],
      [SLEEP, { text, hours: LONGEST_HOURS + 1 }], ['clotheskin.mood', note('merry')],
    ];
    for (const [key, mistake] of mistakes) {
      const night = nightOf(story, { '22:00': { [key]: mistake, ...DREAMT } });
      await story.until('22:15');
      night.calls('22:00 A dreamt');
      story.same('the log names the key', story.world.lines.some((line) => line.includes(key)), true);
      story.same('a text in the log', story.world.lines.join().includes(PRIVATE), false);
      if (key !== SLEEP) continue;
      const later = await toldAt22(story, { '22:00': ASLEEP, '23:00': { [key]: mistake, ...DREAMT } });
      await story.until('29:45');
      later.calls('22:00 A asleep, 23:00 A dreamt');
      later.known('A asleep,A dreamt');
      await story.until('30:15');
      later.known('A dreamt');
      story.same('the note in scene.json after its end', later.told()[A][key], undefined);
    }
  },
  31: async (story) => {
    for (const breaks of BREAKS) {
      const wishes = { '22:00': ASLEEP, '23:00': breaks, '24:00': ASLEEP };
      const night = await toldAt22(story, wishes);
      story.same('the log says it', story.world.lines.length, story.asks().length + 1); // one line for each send, and this one
      for (const time of ['23:15', '23:30', '23:45', '24:00', '24:15']) {
        await story.until(time);
        night.known('A asleep');
      }
      night.calls('22:00 A asleep');
      allSent(story, 24);
      const stopped = await toldAt22(story, wishes);
      await story.until('23:15');
      story.press('23:20', 'stop');
      await story.until('23:45');
      stopped.calls('22:00 A asleep, 23:30 A -sleep');
      stopped.known('');
      story.same('a text in the log', story.world.lines.join().includes(PRIVATE), false);
    }
  },
  32: async (story) => {
    const night = nightOf(story);
    await story.until('21:45');
    night.fail(() => true, OFFLINE);
    story.world.onAsk = () => ({ fails: OFFLINE });
    await story.until('25:00');
    night.calls('');
    night.heal();
    await story.until('25:15');
    night.calls('25:15 A asleep');
    night.known('A asleep');
  },
  33: async (story) => {
    const night = nightOf(story, { '22:00': ASLEEP, '23:15': {} });
    await story.until('23:00');
    night.whileAsked(() => night.known(''));
    await story.until('23:15');
    night.calls('22:00 A asleep, 23:15 A -sleep');
    night.nothingWritten();
    allSent(story, 23);
  },
  34: async (story) => {
    for (const trouble of [{ fails: REFUSED }, { fails: OFFLINE }, { ms: Infinity }]) for (const ms of [300, 1000, 3000]) {
      story.begin({ every: 60 });
      await story.until('23:15', { callMs: ms });
      const [plain, plainTime] = [story.asks().at(-1), askedAfter(story)];
      const night = nightOf(story, { '22:00': ASLEEP, '23:15': {} });
      await story.until('23:00', { callMs: ms });
      story.world.plan = (call) => (call === 'takeBack' ? trouble : {});
      await story.until('23:15');
      night.known('A asleep');
      night.calls('22:00 A asleep, 23:15 A -sleep');
      story.same('the question', withoutTime(story.asks().at(-1)), withoutTime(plain));
      const later = askedAfter(story) - plainTime;
      story.same(`${later} ms later is at most 8 seconds`, later >= 0 && later <= LATER_MAX, true);
      night.heal();
      await story.until('23:30');
      night.calls('22:00 A asleep, 23:15 A -sleep, 23:30 A -sleep');
      night.known('');
      night.nothingWritten();
      allSent(story, 23);
    }
  },
  35: async (story) => {
    const night = nightOf(story);
    await story.until('21:45');
    story.world.skew = 3 * 24 * HOUR;
    await story.startAt('94:00'); // 22:00, three days ahead
    story.same('notes told by the wrong clock', story.world.notes.length, 1);
    Object.assign(story.world, { skew: 0, notes: [] });
    story.missesUntil('22:00');
    await story.until('29:45');
    night.calls('22:15 A asleep');
    const [{ until }] = story.world.drawers.at(story.world.t);
    const written = Date.parse(night.told()[A][SLEEP].until);
    story.same('it lasts until about 06:15', until >= story.at('30:15') && until < story.at('30:20'), true);
    story.same('the end in scene.json', written >= until && written < until + 5 * MINUTE, true);
  },
};
