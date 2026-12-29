// The stories of docs/guides/cenarios-sono.md, by their numbers and with their times. A time after midnight counts on: 31:30 is
// 07:30. How one is lived is in stories.mjs. The stories 49 to 53 and 59 to 62 are about the panel: their place is panel-stories.mjs.
import { FILES } from '../../src/core/saved.js';
import { MINUTE, quarterOf } from './model.mjs';
import { DREAM, HOUR, SLEEP } from './notes-model.mjs';
import { SLIPS, withSlips } from './slips.mjs';
import { DREAMING, NO, OUTFIT, PLACE, SLEEP_COPY, SLEEP_FILE, UNCLEAR, WAIT_MAX, WAKING, YES, topicOf } from './sleep-model.mjs';
import { KINS, PRIVATE, failure } from './world.mjs';

export const [A, B] = KINS.map(({ id }) => id);
const NAMES = { [A]: 'A', [B]: 'B' };
export const OFFLINE = failure({ offline: true });
const SLOW_FILE = 9000;
const LONGEST_REST = 12.5 * HOUR;
const SOON = 5000; // in ms from a start to its question, when nothing is slow
const SHORT = { [OUTFIT]: 'outfit', [WAKING]: 'hour', [DREAMING]: 'dream' };
const WORN = { same_outfit: 'no', upper: 'shirt', lower: 'jeans', shoes: 'boots', accessories: 'none' };
const NO_DREAM = { dreamed: 'no', dream: 'none' };

/** What the Kin says, by the time from which it does. Before the first it is awake, and knows no hour. */
export const USUAL = { '23:15': YES, '31:30': NO };
const RESTS_FROM = '24:15';
const WAKES = '31:30';

/** What a file holds of Kin A. */
const savedOf = ({ files }, path, key) => JSON.parse(files.get(path) ?? '{}')[key]?.[A];
function sameIn(story, saved, right) {
  for (const [name, value] of Object.entries(right)) story.same(`the saved ${name}`, saved?.[name], value);
}

/** What Kin A wears in the stories of a yes with an explanation, and says of it. */
const SNEAKERS = {
  worn: { upper: 'shirt', lower: 'jeans', shoes: 'sneakers', accessories: 'none' }, wears: (more) => JSON.stringify({ ...SNEAKERS.worn, ...more }),
};
const placed = (said) => JSON.stringify({ asleep: 'no', ...said });
/** A story from the moment on at which the kitchen is saved, at 22:15. */
async function inTheKitchen(story) {
  const night = nightOf(story, { sleeps: {}, place: { place: 'kitchen' } });
  await story.until('22:15');
  night.place({ place: 'kitchen', status: 'confirmed' });
  return night;
}

/** A note without the words that are always the same. */
function inShort({ key, text, hours }) {
  if (![SLEEP, DREAM].includes(key)) return key;
  if (!hours) return 'back';
  const what = text.replace(/^Your last sleep was from about (.*) to about (.*)\.$/, '$1 to $2').replace(/^Earlier, while you slept, you dreamed this: /, 'dreamed: ');
  return `${what} for ${hours} h`;
}

/**
 * A story as the guide begins it: Play at 22:02, the slider at an hour, and Kin A that goes to bed at 23:15 and wakes up at 07:30.
 * `sleeps`, `hours` and `dreams`: what it says, by the time; without `dreams` it remembers none. `place`: what it says of its place, and
 * `worn` of its outfit. `write`: how it writes.
 */
export function nightOf(story, {
  sleeps = USUAL, hours = { '00:00': '07:30' }, dreams = { '00:00': NO_DREAM }, place = {}, worn = {}, write = JSON.stringify, ...begin
} = {}) {
  story.begin({ play: '22:02', every: 60, isWhole: true, ...begin });
  const { world } = story;
  const at = (list, t) => Object.entries(list).findLast(([time]) => story.at(time) <= quarterOf(t))?.[1];
  const clock = (t) => { // counts on after midnight
    const minutes = Math.floor((quarterOf(t) - story.at('00:00')) / MINUTE);
    return [Math.floor(minutes / 60), minutes % 60].map((n) => String(n).padStart(2, '0')).join(':');
  };
  const shown = (time) => {
    const t = Date.parse(time);
    return t === quarterOf(t) ? clock(t) : `${clock(t)}+${(t - quarterOf(t)) / MINUTE}`;
  };
  const says = { [A]: sleeps, [B]: {} };
  const ends = {}; // of a question, by its topic
  world.onAsk = (n, question) => {
    const topic = topicOf(question);
    const { kinId } = world.asks.at(-1);
    const said = at(says[kinId], world.t) ?? NO;
    const texts = {
      [PLACE]: () => write({ place: 'bedroom', action: 'resting', ...place, ...(said !== UNCLEAR && { asleep: said }) }),
      [WAKING]: () => write({ wake_at: at(hours, world.t) }), [OUTFIT]: () => write({ ...WORN, ...worn }),
      [DREAMING]: () => write(at(dreams, world.t)),
    };
    return { text: texts[topic](), ...ends[topic] };
  };
  world.during = (question) => ends[topicOf(question)]?.during?.();
  const asks = (topic) => world.asks.filter(({ question }) => topicOf(question) === topic);
  const placeAt = (time) => asks(PLACE).find(({ startedAt }) => clock(startedAt) === time);
  return {
    says, clock, placeAt,
    /** What becomes of the questions about this from now on: as world.onAsk gives it, and what the person does `during` it. */
    end(topic, how) { ends[topic] = how; },
    /** From now on every call that is `isOne` goes so, or as always again. */
    calls(isOne, how) { world.plan = isOne ? (call, path, n) => (isOne(call, path, n) ? how : {}) : () => ({}); },
    /** The starts with a question about the place, such as "22:15 23:15". */
    asked: (right) => story.same('the questions', [...new Set(asks(PLACE).map(({ startedAt }) => clock(startedAt)))].join(' '), right),
    /** What followed them, such as "22:15 outfit, 23:15 hour". */
    followed: (right) => story.same('what follows', world.asks.filter(({ question }) => topicOf(question) !== PLACE)
      .map(({ question, startedAt }) => `${clock(startedAt)} ${SHORT[topicOf(question)]}`).join(', '), right),
    /** What the question of this time says of the saved sleep: '' for nothing. */
    names(time, right) {
      const { question } = placeAt(time) ?? { question: 'no question' };
      story.same(`the saved sleep in the question of ${time}`, /Your saved sleep: [^.]*\./.exec(question)?.[0] ?? '', right);
    },
    /** What is saved of the sleep, such as "awake 23:15-31:30". Minutes in a quarter hour are told after a plus. */
    sleep(right, kin = A) {
      const { sleeps: saved } = JSON.parse(world.files.get(SLEEP_FILE) ?? '{"sleeps":{}}');
      const { isAsleep, since, until } = saved[kin] ?? {};
      story.same(`the sleep of ${NAMES[kin]}`, saved[kin] ? `${isAsleep ? 'asleep' : 'awake'} ${since ? `${shown(since)}-${isAsleep ? '' : shown(until)}` : ''}`.trim() : 'none', right);
    },
    field(name, right) {
      story.same(name, JSON.parse(world.files.get(SLEEP_FILE) ?? '{"sleeps":{}}').sleeps[A]?.[name], right);
    },
    /** What is saved of the place, and of the outfit, in the fields that `right` names. */
    place: (right) => sameIn(story, savedOf(world, FILES.PLACE, 'places'), right),
    outfit: (right) => sameIn(story, savedOf(world, FILES.OUTFIT, 'outfits'), right),
    /** The notes, such as "31:45 A 23:15 to 07:30, 43:30 A back", and those of a dream, such as "31:45 A dreamed: I fell. for 12 h". */
    notes(right, ofDreams = '') {
      const written = (note) => `${clock(note.startedAt)} ${NAMES[note.kinId]} ${inShort(note)}`;
      const [dreamt, others] = [true, false].map((isDream) => world.notes.filter(({ key }) => (key === DREAM) === isDream));
      story.same('notes', others.map(written).join(', '), right);
      story.same('notes of a dream', dreamt.map(written).join(', '), ofDreams);
    },
    missed: (right) => story.same('missed sends', story.record().log.reduce((sum, { result, count }) => sum + (result === 'missed' ? count : 0), 0), right),
  };
}

/** The usual night until it rests. */
export async function atRest(story, more) {
  const night = nightOf(story, more);
  await story.until(RESTS_FROM);
  story.next('07:30');
  return night;
}
const BEFORE = '22:15 23:15 24:15';
export const FOLLOWED = '22:15 outfit, 23:15 hour, 24:15 outfit';
/** A whole night of a Kin that always writes its JSON wrong, in one way or more: it is as any other, and all that it says is saved. */
async function badlyWritten(story, slips, { place = {}, worn = {} } = {}) {
  for (const slip of [slips].flat()) {
    const night = await atRest(story, { place, worn, write: (said) => withSlips(Object.entries(said), SLIPS[slip]) });
    night.place({ place: 'bedroom', action: 'resting', ...place, status: 'confirmed' });
    night.outfit({ upper: 'shirt', shoes: 'boots', ...worn, status: 'confirmed' });
    await story.until('31:45');
    night.asked(`${BEFORE} 31:30`);
    night.followed(`${FOLLOWED}, 31:30 dream`);
    night.sleep('awake 23:15-31:30');
    night.notes('31:45 A 23:15 to 07:30 for 12 h');
  }
}
/** In the kitchen the Kin gives each of these replies to the question about the place, once. The kitchen stays, not confirmed. */
async function saysNothing(story, replies) {
  for (const text of replies) {
    const night = await inTheKitchen(story);
    night.end(PLACE, { text });
    await story.until('23:15');
    night.place({ place: 'kitchen', status: 'unconfirmed', action: null });
  }
}
const isSave = (file) => (call, path) => call === 'write' && path === file;
export const isRead = (file) => (call, path) => call === 'read' && path === file;
export const savesSleep = isSave(SLEEP_FILE);

export const SLEEP_STORIES = {
  1: async (story) => {
    const night = nightOf(story);
    await story.until('23:15');
    night.followed('22:15 outfit, 23:15 hour');
    night.sleep('asleep 23:15-');
    story.next('00:15');
  },
  2: async (story) => {
    const night = await atRest(story);
    night.followed(FOLLOWED);
  },
  3: async (story) => {
    const night = await atRest(story);
    await story.until('31:15');
    night.asked(BEFORE);
    await story.until('31:30');
    night.missed(0);
  },
  4: async (story) => {
    const night = await atRest(story);
    await story.until('31:30');
    night.asked(`${BEFORE} 31:30`);
    night.sleep('awake 23:15-31:30');
    night.followed(`${FOLLOWED}, 31:30 dream`);
    story.next('08:30');
  },
  5: async (story) => {
    const night = await atRest(story);
    await story.until('31:30');
    night.notes('');
    await story.until('31:45');
    night.notes('31:45 A 23:15 to 07:30 for 12 h');
  },
  6: async (story) => {
    const night = await atRest(story);
    await story.until('45:00');
    night.notes('31:45 A 23:15 to 07:30 for 12 h, 43:30 A back');
  },
  7: async (story) => {
    const night = await atRest(story);
    await story.until('32:30');
    night.names('23:15', '');
    night.names('24:15', 'Your saved sleep: asleep since 23:15, waking up at 07:30.');
    night.names('31:30', 'Your saved sleep: asleep since 23:15, waking up at 07:30.');
    night.names('32:30', '');
  },
  8: async (story) => {
    const night = nightOf(story, { every: 15 });
    await story.until('23:30');
    night.followed('22:15 outfit, 22:30 outfit, 22:45 outfit, 23:00 outfit, 23:15 hour, 23:30 outfit');
    story.next('07:30');
  },
  9: async (story) => {
    const night = await atRest(story, { hours: { '00:00': '07:20' } });
    await story.until('31:30');
    night.asked(`${BEFORE} 31:30`);
    night.sleep('awake 23:15-31:15+5');
  },
  10: async (story) => {
    const night = nightOf(story, { sleeps: { '23:15': YES, '24:15': NO } });
    await story.until('24:15');
    night.sleep('awake 23:15-24:15');
    story.next('01:15');
    night.followed(FOLLOWED);
  },
  11: async (story) => {
    const night = nightOf(story, { sleeps: { '23:15': YES, '24:15': NO, '25:15': YES, '31:30': NO } });
    await story.until('25:15');
    night.sleep('asleep 23:15-');
    night.field('wakeAt', new Date(story.at(WAKES)).toISOString());
    story.next('02:15');
    await story.until('25:30');
    night.notes('24:30 A 23:15 to 00:15 for 12 h, 25:30 A back');
    await story.until('26:15');
    story.next('07:30');
    night.followed(`${FOLLOWED}, 25:15 outfit`);
  },
  12: async (story) => {
    const night = nightOf(story, { sleeps: { '23:15': YES, '24:15': NO, '26:15': YES, '31:30': NO } });
    await story.until('26:15');
    night.sleep('asleep 26:15-');
    night.followed(`${FOLLOWED}, 25:15 outfit, 26:15 hour`);
  },
  13: async (story) => {
    const night = await atRest(story, { sleeps: { '23:15': YES }, hours: { '00:00': '07:30', '31:30': '09:00' } });
    await story.until('31:30');
    night.followed(`${FOLLOWED}, 31:30 hour`);
    story.next('08:30');
    await story.until('32:30');
    story.next('09:00');
    night.sleep('asleep 23:15-');
    night.followed(`${FOLLOWED}, 31:30 hour`);
  },
  14: async (story) => {
    const night = nightOf(story, { sleeps: { '23:15': YES }, hours: { '00:00': '22:00' } });
    await story.until('33:15');
    night.asked('22:15 23:15 24:15 25:15 26:15 27:15 28:15 29:15 30:15 31:15 32:15 33:15');
    night.followed('22:15 outfit, 23:15 hour, 24:15 hour, 25:15 hour, 26:15 outfit');
  },
  15: async (story) => {
    const night = nightOf(story, { play: '13:02', sleeps: { '14:15': YES, '15:15': NO }, hours: { '00:00': '15:00' } });
    await story.until('15:30');
    night.sleep('awake 14:15-15:00');
    night.followed('13:15 outfit, 14:15 hour, 15:15 outfit');
    night.notes('15:30 A 14:15 to 15:00 for 12 h');
  },
  16: async (story) => {
    for (const hour of ['unknown', '7', 'in the morning', '07:00-07:30', '7 or 07:30', '25:00']) {
      const night = nightOf(story, { sleeps: { '23:15': YES }, hours: { '00:00': hour } });
      await story.until('27:15');
      night.field('wakeAt', null);
      night.asked('22:15 23:15 24:15 25:15 26:15 27:15');
      night.followed('22:15 outfit, 23:15 hour, 24:15 hour, 25:15 hour, 26:15 outfit');
    }
  },
  17: async (story) => {
    const ways = ['7:30', '07:30', '07:30 AM', '7:30 a.m.', '07:30.', '07:30:00', '07h30', '[07:30]'];
    for (const [hour, next] of [...ways.map((way) => [way, '07:30']), ['7 AM', '07:00']]) {
      nightOf(story, { hours: { '00:00': hour } });
      await story.until(RESTS_FROM);
      story.next(next);
    }
  },
  18: async (story) => {
    for (const [hour, next] of [['11:15', '01:15'], ['11:20', '01:15'], ['11:14', '11:15']]) { // the last one is not so far away
      nightOf(story, { hours: { '23:15': hour, '24:15': 'unknown' } });
      await story.until('24:15');
      story.next(next);
    }
  },
  19: async (story) => {
    const night = nightOf(story, { sleeps: { ...USUAL, '24:15': UNCLEAR, '25:15': YES } });
    await story.until('24:15');
    night.sleep('asleep 23:15-');
    night.field('status', 'unconfirmed');
    night.followed('22:15 outfit, 23:15 hour');
    story.next('01:15');
    await story.until('25:15');
    story.next('07:30');
  },
  20: async (story) => {
    const night = nightOf(story, { play: '14:02', sleeps: { '15:15': YES, '16:15': NO }, hours: { '00:00': '23:00' } });
    await story.until('16:30');
    night.asked('14:15 15:15 16:15');
    night.followed('14:15 outfit, 15:15 hour, 16:15 outfit');
    night.sleep('awake 15:15-16:15');
    night.notes('16:30 A 15:15 to 16:15 for 12 h');
  },
  21: async (story) => { // how it was before this module is compared by regress.mjs
    const night = nightOf(story, { sleeps: {} });
    await story.until('26:15');
    night.asked('22:15 23:15 24:15 25:15 26:15');
    night.followed('22:15 outfit, 23:15 outfit, 24:15 outfit, 25:15 outfit, 26:15 outfit');
    night.notes('');
    night.names('26:15', '');
  },
  22: async (story) => {
    const night = await atRest(story, { place: { place: `${PRIVATE} kitchen`, action: 'cooking' } });
    night.sleep('asleep 23:15-');
  },
  23: async (story) => {
    const night = await atRest(story);
    await story.until('27:00');
    story.press('27:05', 'play');
    story.next('03:15');
    await story.until('27:15');
    night.asked(`${BEFORE} 27:15`);
  },
  24: async (story) => {
    const night = await atRest(story);
    await story.until('27:00');
    story.press('27:05', 'play');
    await story.until('27:15');
    story.next('07:30');
    night.followed(FOLLOWED);
  },
  25: async (story) => {
    const night = await atRest(story);
    await story.until('27:00');
    story.press('27:05', 'pause');
    await story.until('27:15');
    story.press('27:20', 'play');
    story.next('07:30');
    await story.until('31:30');
    night.asked(`${BEFORE} 31:30`);
  },
  26: async (story) => {
    const night = await atRest(story);
    await story.until('27:00');
    story.press('27:05', 'pause');
    await story.until('33:00');
    story.press('33:05', 'play');
    story.next('09:15');
    await story.until('33:15');
    night.asked(`${BEFORE} 33:15`);
    night.sleep('awake 23:15-31:30');
  },
  27: async (story) => {
    const night = await atRest(story);
    await story.until('27:00');
    story.press('27:05', 'slide', 15);
    story.next('07:30');
    await story.until('31:30');
    night.asked(`${BEFORE} 31:30`);
  },
  28: async (story) => {
    const night = await atRest(story);
    await story.until('27:00');
    story.press('27:05', 'stop');
    await story.until('27:15');
    story.press('27:20', 'play');
    await story.until('27:30');
    night.asked(`${BEFORE} 27:30`);
    night.names('27:30', 'Your saved sleep: asleep since 23:15, waking up at 07:30.');
  },
  29: async (story) => {
    const night = await atRest(story);
    await story.until('27:00');
    story.press('27:05', 'choose', B);
    await story.until('27:15');
    night.asked(`${BEFORE} 27:15`);
    story.same('who is asked', NAMES[night.placeAt('27:15')?.kinId], 'B');
    night.names('27:15', '');
    night.sleep('asleep 23:15-');
  },
  30: async (story) => {
    const night = await atRest(story);
    await story.until('27:00');
    story.press('27:05', 'choose', B);
    await story.until('28:00');
    story.press('28:05', 'choose', A);
    await story.until('28:15');
    story.same('who is asked', NAMES[night.placeAt('28:15')?.kinId], 'A');
    night.names('28:15', 'Your saved sleep: asleep since 23:15, waking up at 07:30.');
  },
  31: async (story) => {
    for (const says of [NO, YES]) {
      const night = await atRest(story, { sleeps: { ...USUAL, '75:00': says } });
      await story.until('27:00');
      story.press('27:05', 'stop');
      await story.until('75:00');
      story.press('75:05', 'play');
      await story.until('75:30');
      night.names('75:15', '');
      night.sleep(says === YES ? 'asleep 75:15-' : 'awake');
      night.notes('');
    }
  },
  32: async (story) => {
    const night = nightOf(story);
    await story.until('24:00');
    const saved = story.world.files.get(SLEEP_FILE);
    night.end(PLACE, { during: () => story.press('24:16', 'stop') });
    await story.until('24:15');
    story.same(SLEEP_FILE, story.world.files.get(SLEEP_FILE), saved);
    story.same('the rest', story.record().restUntil, null);
    night.followed('22:15 outfit, 23:15 hour');
    night.end(PLACE);
    story.press('24:20', 'play');
    await story.until('24:30');
    night.asked(`${BEFORE} 24:30`);
  },
  33: async (story) => {
    for (const choice of [['stop'], ['choose', B]]) {
      const night = nightOf(story);
      await story.until('23:00');
      night.end(WAKING, { during: () => story.press('23:16', ...choice) });
      await story.until('23:15');
      night.field('wakeAt', null);
      night.sleep('asleep 23:15-');
      night.sleep('none', B);
    }
  },
  34: async (story) => {
    const night = await atRest(story);
    await story.until('34:00');
    story.press('34:05', 'stop');
    await story.until('35:00');
    night.notes('31:45 A 23:15 to 07:30 for 12 h, 34:15 A back');
  },
  35: async (story) => {
    const night = nightOf(story, { sleeps: { '23:15': YES }, hours: { '00:00': 'unknown' } });
    night.end(WAKING, { fails: OFFLINE });
    await story.until('23:15');
    story.next('00:15');
    story.same('failures', story.record().failures, 0);
    night.end(WAKING);
    await story.until('28:15');
    night.followed('22:15 outfit, 23:15 hour, 24:15 hour, 25:15 hour, 26:15 hour, 27:15 outfit');
  },
  36: async (story) => {
    const night = nightOf(story);
    await story.until('24:00');
    night.end(OUTFIT, { fails: OFFLINE });
    await story.until(RESTS_FROM);
    story.next('07:30');
    night.end(OUTFIT);
    await story.until('27:00');
    story.press('27:05', 'play');
    await story.until('27:15');
    night.asked(`${BEFORE} 27:15`);
    night.followed(FOLLOWED);
  },
  37: async (story) => {
    const night = await atRest(story);
    await story.until('31:15');
    night.end(PLACE, { fails: OFFLINE });
    await story.until('32:15');
    night.asked([BEFORE, '31:30', '31:45', '32:15'].join(' '));
  },
  38: async (story) => {
    for (const [every, missed] of [[60, 1], [15, 6]]) {
      const night = await atRest(story, { every });
      await story.until('30:45');
      story.missesUntil('32:45');
      await story.until('33:00');
      story.same('the send that comes late', Boolean(night.placeAt('33:00')), true);
      night.missed(missed);
    }
  },
  39: async (story) => {
    const night = nightOf(story);
    await story.until('24:00');
    const saved = story.world.files.get(SLEEP_FILE);
    night.calls(isRead(SLEEP_FILE), { fails: OFFLINE });
    await story.until('24:15');
    night.names('24:15', '');
    story.same(SLEEP_FILE, story.world.files.get(SLEEP_FILE), saved);
    story.next('01:15');
    night.followed('22:15 outfit, 23:15 hour');
  },
  40: async (story) => {
    const night = nightOf(story);
    await story.until('24:00');
    night.calls(isRead(SLEEP_FILE), { ms: SLOW_FILE });
    await story.until('24:15');
    const { at, startedAt } = night.placeAt('24:15');
    story.same('the question waits no longer', at - startedAt <= SOON + WAIT_MAX, true);
    night.names('24:15', '');
  },
  41: async (story) => {
    const night = nightOf(story);
    await story.until('23:45');
    const damaged = `${story.world.files.get(SLEEP_FILE)}}`;
    story.world.save({ [SLEEP_FILE]: damaged });
    await story.until('24:00');
    story.same('left as it is until the next answer', story.world.files.get(SLEEP_FILE), damaged);
    await story.until('24:15');
    night.names('24:15', '');
    story.same(SLEEP_COPY, story.world.files.get(SLEEP_COPY), damaged);
    night.sleep('asleep 24:15-');
    night.followed('22:15 outfit, 23:15 hour, 24:15 hour');
  },
  42: async (story) => {
    const night = nightOf(story);
    await story.until('24:00');
    night.calls(savesSleep, { kill: 'before' });
    await story.until(RESTS_FROM);
    night.calls();
    story.next('07:30');
    await story.until('31:45');
    night.asked(`${BEFORE} 31:30`);
    night.sleep('awake 23:15-31:30');
    night.followed('22:15 outfit, 23:15 hour, 31:30 dream');
    night.notes('31:45 A 23:15 to 07:30 for 12 h');
    story.next('08:30');
  },
  43: async (story) => {
    const night = nightOf(story);
    await story.until('23:00');
    night.calls(savesSleep, { kill: 'before' });
    await story.until('23:15');
    night.calls();
    await story.until('24:15');
    night.sleep('asleep 24:15-');
    night.followed('22:15 outfit, 24:15 hour');
    story.next('01:15');
  },
  44: async (story) => {
    const night = await atRest(story);
    await story.until('27:00');
    story.world.save({ [FILES.STATE]: '{' });
    await story.until('27:15');
    night.asked(`${BEFORE} 27:15`);
  },
  45: async (story) => {
    // the second yes in a row, and the first one
    for (const [asleepFrom, next] of [['23:15', '07:30'], ['26:00', '03:00']]) {
      const night = nightOf(story, { sleeps: { [asleepFrom]: YES } });
      await story.until('24:00');
      night.end(PLACE, { fails: OFFLINE });
      await story.until('25:00');
      story.is({ locked: true, next: '02:00', failures: 3 });
      night.end(PLACE);
      await story.until('26:00');
      story.is({ locked: false, next, failures: 0 });
    }
  },
  46: async (story) => {
    const night = nightOf(story, { sleeps: { '23:15': YES, '26:15': NO } });
    story.world.tz = undefined;
    await story.until('26:30');
    night.asked('22:15 23:15 24:15 25:15 26:15');
    night.names('24:15', '');
    night.followed('22:15 outfit, 23:15 outfit, 26:15 dream');
    night.notes('');
  },
  47: async (story) => {
    // when it is 21:02, 23:15 and 07:30 there, in UTC: 7 hours and 15 minutes of sleep, and 9 hours and 15 minutes
    const nights = [['2026-03-08', '02:02', '04:15', '05:15', '11:30', '11:45'], ['2026-11-01', '01:02', '03:15', '04:15', '12:30', '12:45']];
    for (const [day, play, asleep, second, awake, told] of nights) {
      const night = nightOf(story, { day, play, tz: 'America/New_York', sleeps: { [asleep]: YES, [awake]: NO } });
      await story.until(second);
      story.next(awake);
      await story.until(awake);
      night.names(awake, 'Your saved sleep: asleep since 23:15, waking up at 07:30.');
      night.sleep(`awake ${asleep}-${awake}`);
      await story.until(told);
      night.notes(`${told} A 23:15 to 07:30 for 12 h`);
    }
  },
  48: async (story) => {
    const night = nightOf(story, { sleeps: { '23:15': YES, '31:30': NO, '95:00': YES } });
    await story.until('22:15');
    await story.startAt('95:15'); // three days ahead, for two sends
    await story.startAt('96:15');
    story.same('it rests there', story.record().restUntil !== null, true);
    const back = '24:15';
    await story.startAt(back);
    const before = story.asks().length;
    if (night.placeAt(back)) night.names(back, '');
    await story.until('38:45');
    const first = night.placeAt(back) ?? story.asks()[before];
    story.same('asked again in time', first?.startedAt - story.at(back) <= LONGEST_REST, true);
    night.names(night.clock(first.startedAt), '');
  },
  54: async (story) => {
    const night = nightOf(story, { play: '13:32', every: 30, sleeps: { '14:15': YES, '15:30': NO }, hours: { '14:15': '3:20', '14:45': '15:20' } });
    await story.until('14:15');
    night.field('wakeAt', null);
    story.next('14:45');
    await story.until('15:15');
    story.next('15:30');
    night.followed('13:45 outfit, 14:15 hour, 14:45 hour, 15:15 outfit');
    await story.until('15:30');
    night.asked('13:45 14:15 14:45 15:15 15:30');
    night.sleep('awake 14:15-15:15+5');
  },
  55: async (story) => {
    const night = nightOf(story);
    await story.until('24:00');
    night.end(PLACE, { text: JSON.stringify({ same_place: 'No.', place: `${PRIVATE} kitchen`, action: 'cooking', asleep: 'No.' }) });
    await story.until('24:15');
    night.place({ place: `${PRIVATE} kitchen`, status: 'confirmed' });
    night.sleep('awake 23:15-24:15');
    night.followed(FOLLOWED);
  },
  56: async (story) => {
    const night = nightOf(story);
    night.end(PLACE, { text: JSON.stringify({ place: '[my bedroom]', action: 'resting', asleep: '[yes]' }) });
    await story.until('22:15');
    night.place({ place: 'my bedroom', status: 'confirmed' });
    night.sleep('asleep 22:15-');
    night.followed('22:15 hour');
  },
  57: async (story) => {
    const night = nightOf(story, { every: 30, sleeps: { ...USUAL, '38:45': YES } });
    await story.until('23:45');
    story.next('07:30');
    story.press('23:50', 'pause');
    await story.until('37:30');
    story.press('37:40', 'play');
    await story.until('37:45');
    night.sleep('awake 23:15-31:30');
    await story.until('38:45');
    night.sleep('asleep 38:45-');
    night.asked('22:15 22:45 23:15 23:45 37:45 38:15 38:45');
  },
  58: async (story) => { // the zone that was saved stays when Kindroid does not tell it, so it must be gone from the record too
    const night = nightOf(story);
    await story.until('24:00');
    story.world.tz = undefined;
    story.world.save({ [FILES.STATE]: JSON.stringify({ ...story.record(), tz: null }) });
    await story.until(RESTS_FROM);
    story.next('01:15');
    night.names('24:15', '');
    story.world.tz = 'UTC';
    await story.until('25:15');
    story.next('07:30');
    night.asked(`${BEFORE} 25:15`);
  },
  63: async (story) => {
    const says = { '22:00': 'no, just resting', '23:15': 'yes, sleeping', [RESTS_FROM]: 'yes (deeply)', [WAKES]: 'no, just resting' };
    const night = await atRest(story, { sleeps: says });
    await story.until('31:45');
    night.asked(`${BEFORE} 31:30`);
    night.followed(`${FOLLOWED}, 31:30 dream`);
    night.sleep('awake 23:15-31:30');
    night.notes('31:45 A 23:15 to 07:30 for 12 h');
  },
  64: async (story) => {
    const night = nightOf(story, { sleeps: {} });
    await story.until('23:00');
    night.end(PLACE, { text: JSON.stringify({ same_place: 'no, I moved', place: 'garden', action: 'reading', asleep: 'no' }) });
    await story.until('23:15');
    night.place({ place: 'garden', status: 'confirmed' });
  },
  65: async (story) => {
    for (const unclear of ['yes, no longer awake', 'yes, no, unknown', 'yes sleeping', 'no-one']) {
      const night = nightOf(story, { sleeps: { ...USUAL, '24:15': unclear } });
      await story.until('24:15');
      night.sleep('asleep 23:15-');
      night.field('status', 'unconfirmed');
      night.followed('22:15 outfit, 23:15 hour');
      story.next('01:15');
    }
  },
  66: async (story) => {
    for (const hour of ['about 07:30', 'tomorrow 07:30', '07:30 (alarm)', 'Wednesday, 07:30', '07:30 (7:30 AM)']) {
      const night = await atRest(story, { hours: { '00:00': hour } });
      night.field('wakeAt', new Date(story.at(WAKES)).toISOString());
    }
  },
  67: async (story) => {
    const night = nightOf(story, { sleeps: {} });
    const wears = (outfit) => night.end(OUTFIT, { text: JSON.stringify(outfit) });
    wears({ upper: 'white shirt', lower: 'jeans', shoes: 'sneakers', accessories: 'none' });
    await story.until('22:15');
    wears({ same_outfit: 'no', upper: 'same', lower: 'black skirt', shoes: 'Same.', accessories: 'none' });
    await story.until('23:15');
    night.outfit({ upper: 'white shirt', lower: 'black skirt', shoes: 'sneakers', accessories: 'none', status: 'confirmed' });
    wears({ same_outfit: 'yes' });
    await story.until('24:15');
    const { question } = story.world.asks.findLast((one) => topicOf(one.question) === OUTFIT);
    story.same('the saved outfit in the question', question.includes('white shirt, black skirt, sneakers'), true);
  },
  68: async (story) => {
    const night = nightOf(story, { sleeps: {}, place: { same_place: 'yes', place: 'bedroom' } });
    await story.until('22:15');
    night.end(PLACE, { text: JSON.stringify({ same_place: 'no', place: 'same', action: 'reading', asleep: 'no' }) });
    await story.until('23:15');
    night.place({ place: 'bedroom', status: 'confirmed', action: 'reading' });
    story.same('it counts from now on', night.clock(Date.parse(savedOf(story.world, FILES.PLACE, 'places').since)), '23:15');
    story.world.save({ [FILES.PLACE]: '{"v":1,"places":{}}' });
    await story.until('24:15');
    night.place({ place: null, action: 'reading' });
  },
  69: async (story) => {
    const first = nightOf(story, { sleeps: {} });
    await story.until('22:15');
    first.end(PLACE, { text: '{"same\\_place":"no","place":"garden","action":"reading","asleep":"no"}' });
    first.end(OUTFIT, { text: '{"same\\_outfit":"no","upper":"robe","lower":"none","shoes":"none","accessories":"none"}' });
    await story.until('23:15');
    first.place({ place: 'garden', status: 'confirmed' });
    first.outfit({ upper: 'robe', status: 'confirmed' });
    const night = nightOf(story);
    await story.until('22:15');
    night.end(PLACE, { text: '{"Place":"garden","Action":"resting","ASLEEP":"yes"}' });
    night.end(WAKING, { text: '{"Wake_At":"07:30"}' });
    await story.until(RESTS_FROM);
    story.next('07:30');
    night.place({ place: 'garden' });
  },
  70: async (story) => {
    const night = await atRest(story, { place: { place: '[my bedroom].' }, hours: { '00:00': '[07:30].' } });
    night.place({ place: 'my bedroom', status: 'confirmed' });
  },
  71: async (story) => {
    const [night, { wears }] = [nightOf(story, { sleeps: {} }), SNEAKERS];
    night.end(OUTFIT, { text: wears() });
    await story.until('22:15');
    night.end(OUTFIT, { text: wears({ same_outfit: 'yes, but I took off my shoes', shoes: 'none' }) });
    await story.until('23:15');
    night.outfit({ ...SNEAKERS.worn, status: 'unconfirmed' });
    await story.until('24:15');
    night.followed('22:15 outfit, 23:15 outfit, 24:15 outfit');
    const { question } = story.world.asks.findLast((one) => topicOf(one.question) === OUTFIT);
    story.same('the saved outfit in the question', question.includes('shirt, jeans, sneakers'), true);
  },
  72: async (story) => {
    const night = await inTheKitchen(story);
    night.end(PLACE, { text: placed({ same_place: 'yes, just moved to the garden', place: 'garden', action: 'reading' }) });
    await story.until('23:15');
    night.place({ place: 'kitchen', status: 'unconfirmed', action: 'reading' });
    await story.until('24:15');
    const { question } = story.world.asks.findLast((one) => topicOf(one.question) === PLACE);
    story.same('the kitchen in the question', question.includes('kitchen'), true);
  },
  73: async (story) => {
    for (const place of ['kitchen', 'Kitchen.', 'same', 'unknown', undefined]) {
      const night = await inTheKitchen(story);
      night.end(PLACE, { text: placed({ same_place: 'yes, still here', place, action: 'reading' }) });
      await story.until('23:15');
      night.place({ place: 'kitchen', status: 'confirmed', action: 'reading' });
      story.same('confirmed at', night.clock(quarterOf(Date.parse(savedOf(story.world, FILES.PLACE, 'places').checkedAt))), '23:15');
    }
    for (const beside of [{}, { upper: 'same', shoes: 'Sneakers.' }, { upper: undefined, lower: 'unknown' }]) {
      const [night, { wears, worn }] = [nightOf(story, { sleeps: {} }), SNEAKERS];
      night.end(OUTFIT, { text: wears({ accessories: 'unknown' }) });
      await story.until('22:15');
      night.outfit({ ...worn, accessories: null });
      night.end(OUTFIT, { text: wears({ same_outfit: 'yes (still)', accessories: 'ring', ...beside }) });
      await story.until('23:15');
      night.outfit({ ...worn, accessories: 'ring', status: 'confirmed' });
    }
  },
  74: async (story) => {
    for (const yes of ['yes', 'yes,']) { // a sign without a word is no explanation
      const night = await inTheKitchen(story);
      night.end(PLACE, { text: placed({ same_place: yes, place: 'garden', action: 'reading' }) });
      await story.until('23:15');
      night.place({ place: 'kitchen', status: 'confirmed', action: 'reading' });
    }
  },
  75: async (story) => {
    for (const unclear of ['yes, false', 'true, no']) {
      const night = nightOf(story, { sleeps: { ...USUAL, '24:15': unclear } });
      await story.until('24:15');
      night.sleep('asleep 23:15-');
      night.field('status', 'unconfirmed');
      story.next('01:15');
    }
  },
  76: (story) => badlyWritten(story, 'quotes in the texts', { place: { action: 'reading "Dune" on the sofa' }, worn: { upper: 'white "NASA" shirt' } }),
  77: (story) => badlyWritten(story, 'single quotes', { place: { place: "Isa's room" } }),
  78: async (story) => {
    await badlyWritten(story, 'names without quotes');
    const night = nightOf(story);
    await story.until('22:15');
    night.end(PLACE, { text: '{place: "sofa", asleep: true}' });
    await story.until('23:15');
    night.place({ place: 'sofa', status: 'confirmed' });
    night.sleep('asleep 23:15-');
  },
  79: (story) => badlyWritten(story, ['no first brace', 'no last brace', 'no braces']),
  80: (story) => badlyWritten(story, 'inside another object'),
  81: (story) => saysNothing(story, [
    '{"same_place":"no","place":"the gar', '{"same_place":"no","place":"garden"', "{'same_place':'no','place':'garden'", '{same_place:"no",place:"garden",', '"same_place":"no","place":"garden"',
  ]),
  82: (story) => saysNothing(story, [
    `${placed({ same_place: 'no', place: 'garden', action: 'reading' })}\n{"same_place":"no","place":"sofa","action":"cooking","asleep":"no"`,
  ]),
  83: (story) => saysNothing(story, [
    "{'same_place':'no','place':'garden','place':'sofa','asleep':'no'}", '{same_place:"no",place:"garden",place:"garden",asleep:"no"}',
    "{'same_place':'no','place':'garden', (I think) 'asleep':'no'}", '{same_place:"no",place:"garden",mood:7,asleep:"no"}', "{'same_place':'no','place':'garden' and 'asleep':'no'}",
  ]),
  84: async (story) => {
    const night = await inTheKitchen(story);
    const template = '{"same_place":"[yes|no|unknown]","place":"[...]","action":"[...]","asleep":"[yes|no|unknown]"}';
    night.end(PLACE, { text: `${template}\n{'same_place':'no','place':'garden','action':'reading','asleep':'yes'}` });
    await story.until('23:15');
    night.place({ place: 'garden', action: 'reading', status: 'confirmed' });
    night.sleep('asleep 23:15-');
  },
};
