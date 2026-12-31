// What `regress.mjs --explain dream`, `--explain fixes` and `--explain review` know: Kins that sleep, for both versions, and what the older
// one is given. With `review`, for a version that has all the rest, one thing may differ, and nothing else:
//   *  a yes in the same sleep, after a no, lets the outfit be asked once more (docs/modules/sleep.md)
// With `fixes`, for a version that has dreams, that and:
//   a. each send in the log of state.json names its Kin, and a missed one names none (docs/modules/clock.md)
//   b. a text of more than 300 characters ends after a whole word, with a sign for the rest (docs/modules/communication.md)
//   c. a sleep in sleep.json has the field `earlierDream`, right by dream-model.mjs, and the note of a dream has other words and may tell
//      of that one (docs/modules/dream.md)
//   d. a reply about a dream that cannot be read leaves no dream in sleep.json
// With `dream`, for a version without dreams, all of these and:
//   1. a sleep in sleep.json has the fields `dream` and `dreamQuestions`
//   2. after a no, when the last sleep has a dream that is due, the question for it goes out in place of the one about the outfit: to the
//      same Kin, at the same moment and with the same time to answer. So outfit.json stays as it was in that start
//   3. while the Kin is awake it is told its dream as well, and that note is taken back as the one of the sleep is
//   4. so the outfit is asked one send later, and until the dream has its reply, three sends later at most
import { FILES } from '../../src/core/saved.js';
import { isDeepStrictEqual } from 'node:util';
import { meansIn } from './dreams.mjs';
import { DREAM } from './notes-model.mjs';
import { TEXT_MAX, kept, unwrapped } from './reading.mjs';
import {
  DREAMING, NO, OUTFIT, PLACE, SLEEP_FILE, WAKING, YES, afterAnswer, followsAfter, notesAt, recordOf, sleepsIn, topicOf,
} from './sleep-model.mjs';
import { Sleeper } from './sleeper.mjs';
import { inSlip } from './slips.mjs';
import { chanceOf } from './trouble.mjs';
import { KINS } from './world.mjs';

const NO_TIME = { ms: 0 };
/** What the two versions tell apart of a start. */
export const [NAMED, CUT, NOTE, UNREADABLE] = [
  'a send in the log names its Kin', 'a long text ends after a word', 'the note of a dream is another', 'an unreadable reply about a dream is none'];
export const ONCE_MORE = 'the outfit may be asked once more in a sleep';
export const [TOLD, IN_PLACE] = ['the Kin is told its dream', 'the dream is asked in place of the outfit'];

/** The fields of a sleep that the older version does not have, by what is explained. Before the dream nothing of a sleep is compared. */
const ADDED = { dream: ['dream', 'dreamQuestions', 'earlierDream'], fixes: ['earlierDream'], sleep: [], review: [] };
const without = (value, names) => Object.fromEntries(Object.entries(value).filter(([name]) => !names.includes(name)));
const sleepsOf = (text) => JSON.parse(text ?? '{"v":1,"sleeps":{}}');

/** What sleep.json holds, without what is new in it. `forgets`: the Kin whose dream is not known here, whatever is saved. */
export function sleepsWithout(text, explain, forgets = null) {
  const { sleeps } = sleepsOf(text);
  const fieldsOf = (kin, sleep) => Object.entries(without(kin === forgets ? { ...sleep, dream: null } : sleep, ADDED[explain])).sort();
  return JSON.stringify(Object.entries(sleeps).sort().map(([kin, sleep]) => [kin, fieldsOf(kin, sleep)]));
}

/** An entry of the log as an older version writes it. */
export const withoutKin = (entry) => without(entry, ['kinId']);

/** The files as the older version writes them itself: it need not know what is new in them. */
export function olderFiles(files, explain) {
  const older = new Map(files);
  const change = (path, how) => {
    try { older.set(path, JSON.stringify(how(JSON.parse(files.get(path))))); } catch { /* damaged or not there: as it is */ }
  };
  if (explain === 'review') return older; // it has all that this one has
  change(FILES.STATE, (state) => ({ ...state, log: state.log.map(withoutKin) }));
  change(SLEEP_FILE, ({ sleeps, ...file }) => (
    { ...file, sleeps: Object.fromEntries(Object.entries(sleeps).map(([kin, sleep]) => [kin, without(sleep, ADDED[explain] ?? [])])) }));
  return older;
}

/**
 * The log of a record without its Kins, or as it is when one of them is wrong. An entry from before keeps its Kin, a new one has the
 * Kin that was asked, and a missed send has none. `found`: the record before the start, `chosen` the Kin.
 */
export function logWithoutKins(log, found, chosen) {
  const isSame = (one, other) => isDeepStrictEqual(withoutKin(one), withoutKin(other));
  const kinOf = (entry) => {
    const old = found.log.find((one) => isSame(one, entry));
    if (old) return old.kinId;
    if (entry.result === 'missed') return null;
    return found.sending?.at === entry.at ? found.sending.kinId : chosen;
  };
  return log.every((entry) => entry.kinId === kinOf(entry)) ? log.map(withoutKin) : log;
}

/** The end of a text that is too long, and of one for which there is just room. */
const LONG = [40, 20].map((times) => `${'over and over '.repeat(times)}again`);
/** A long text as this version keeps it, so that the older one has nothing left to cut. */
const shortOf = (value) => (typeof value === 'string' && [...unwrapped(value)].length > TEXT_MAX ? kept(unwrapped(value)) : value);
const shortened = (said) => Object.fromEntries(Object.entries(said).map(([name, value]) => [name, shortOf(value)]));

/** A Kin: half of them are up again and again in the night. */
const sleeperOf = (own, life) => new Sleeper(own, own.is(0.5) ? { ...life, style: 'up again and again' } : life);

/** The Kins of a world, and the trouble for both versions. `n` is the number of the start, `t` its moment and `kin` the chosen one. */
export class Dreams {
  constructor(seed, { from, days, tz }) {
    const sleepers = Object.fromEntries(KINS.map(({ id }) => [id, sleeperOf(chanceOf(seed, id), { from, days, tz })]));
    // `isInPlace`: the older version runs with what the newer one did in place of the outfit. `isAnswered`: that question is over.
    // `isShort`: the Kin writes long texts as this version keeps them. `dreamt` is its last reply about a dream, and `isUnread`: it
    // says nothing.
    Object.assign(this, { seed, sleepers, n: 0, t: from, said: NO, isInPlace: false, isAnswered: false, isShort: false });
    Object.assign(this, { isUnread: false, dreamt: null });
  }

  /** A start of one of both begins. */
  begin({ isInPlace = false, isShort = false } = {}) {
    Object.assign(this, { isInPlace, isShort, isAnswered: false, isUnread: false, written: new Map() });
  }

  /** Once the dream was asked nothing goes wrong any more, nor with outfit.json where the outfit stands for it. */
  plan(usual, [call, path, nth]) {
    return this.isAnswered || (this.isInPlace && path === FILES.OUTFIT) ? NO_TIME : usual(call, path, nth);
  }

  long() { return chanceOf(this.seed, this.n, 'long').pick(LONG); }

  /** What the Kin writes to the nth question of a start: the same in both versions, or null when the outfit is asked. */
  reply(nth, question) {
    const topic = topicOf(question);
    this.isAnswered = topic === DREAMING || (this.isInPlace && topic === OUTFIT);
    if (topic === OUTFIT) return null;
    const asWritten = this.answer(topic, nth, (said) => said);
    if (!this.isShort) return asWritten;
    const text = this.answer(topic, nth, shortened);
    this.written.set(text, asWritten);
    return text;
  }

  /** The answer of the Kin, `how` it writes its texts. */
  answer(topic, nth, how) {
    const random = chanceOf(this.seed, this.n, topic, nth);
    const sleeper = Object.assign(this.sleepers[this.kin], { random });
    const said = {
      [PLACE]: () => this.asleep(sleeper), [WAKING]: () => ({ wake_at: sleeper.hour(this.t) }), [DREAMING]: () => this.dream(sleeper),
    }[topic]();
    const { text } = inSlip(random, sleeper.habit.slip, { said: how(said), last: Object.keys(said).at(-1) });
    if (topic === DREAMING) this.isUnread = meansIn(text, this.dreamt) === null;
    return text;
  }

  asleep(sleeper) {
    const { means, written } = sleeper.answer(this.t);
    this.said = means;
    return { place: 'bedroom', action: chanceOf(this.seed, this.n, 'action').is(0.1) ? `resting ${this.long()}` : 'resting', asleep: written };
  }

  /** Its dream. Now and then it only repeats the template, which is no reply. */
  dream(sleeper) {
    const isRepeated = chanceOf(this.seed, this.n, 'repeated').is(0.2);
    this.dreamt = isRepeated ? { fields: { dreamed: '[yes|no|unknown]', dream: '[...]' }, means: null } : sleeper.dream();
    return this.dreamt.fields;
  }

  /** What the Kin says of its clothes: now and then a lot. */
  outfit(usual) {
    const worn = chanceOf(this.seed, this.n, 'worn').is(0.2) ? `a robe ${this.long()}` : 'a robe';
    return usual.replace('a robe', this.isShort ? shortOf(worn) : worn);
  }

  /** A start of the older version with a new reply in its record as the Kin wrote it. `found`: the record before. */
  asWritten({ state, ...start }, found) {
    const { reply } = state;
    const text = reply && reply.at !== found.reply?.at ? this.written.get(reply.text) : undefined;
    return { ...start, state: text === undefined ? state : { ...state, reply: { ...reply, text } } };
  }

  /**
   * Whether each `earlierDream` in sleep.json is right after a start: as it was while the sleep is the same, and as the model has it
   * when another one has begun. The rest of the file is compared.
   */
  isEarlierRight(before, after, slot) {
    const [was, is] = [before, after].map((text) => sleepsOf(text).sleeps);
    return Object.entries(is).every(([kin, sleep]) => {
      const now = recordOf(sleep);
      const old = recordOf(was[kin] ?? null);
      const right = old && old.since === now.since ? old : afterAnswer(old, this.said, slot);
      return isDeepStrictEqual(now.earlierDream, right?.earlierDream);
    });
  }

  /**
   * sleep.json for the older version, so that it asks for the outfit once more as well, when the yes of this Kin goes on with a sleep in
   * which that was asked. Null when it does not.
   */
  askedOnceMore(text, kin, slot) {
    const saved = recordOf(sleepsIn(text)?.[kin] ?? null);
    const goesOn = () => afterAnswer(saved, YES, slot).since === saved.since;
    const isBack = this.said === YES && saved?.isAsleep === false && saved.isOutfitAsked && goesOn();
    if (!isBack) return null;
    const file = JSON.parse(text);
    file.sleeps[kin].isOutfitAsked = false;
    return JSON.stringify(file);
  }

  /** Whether the dream of this Kin is what follows the reply that it gave, with these files. */
  isDue(files, kin, slot) {
    const saved = recordOf(sleepsIn(files.get(SLEEP_FILE) ?? null)?.[kin] ?? null);
    const start = { slot, tz: null };
    return this.said === NO && followsAfter(afterAnswer(saved, NO, slot), NO, start) === DREAMING;
  }
}

/** In a world without dreams all goes as usual. */
export const NO_DREAMS = { begin() {}, plan: (usual, call) => usual(...call), asWritten: (start) => start };

/** What the older version wants the Kin to know, and the dream with it. `text`: sleep.json before the start, of which it knows a part. */
export const withTheDream = (wantedNotes, text) => (known) => {
  const notes = without(wantedNotes(known), [DREAM]);
  const saved = known.sleepOf(known.kinId) && sleepsIn(text)[known.kinId];
  const { [DREAM]: dream } = notesAt(recordOf(saved ?? null), { t: known.now.getTime(), tz: known.tz });
  return { ...notes, ...(dream && { [DREAM]: dream }) };
};

/** A start of the older version in which its outfit question stands for the dream. `file`: outfit.json as it was before. */
export const inPlaceOfTheOutfit = ({ outfit, also, ...start }, file) => ({
  ...start, outfit: { asks: [], saves: 0, file }, also: { ...also, dreams: outfit.asks.map((ask) => ask.slice(0, 3)) },
});
