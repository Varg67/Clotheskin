// What `regress.mjs --explain dream` knows of the dream: Kins that sleep, for both versions, and what the older one is given by
// docs/modules/dream.md. Four things may differ, and nothing else:
//   1. a sleep in sleep.json has the fields `dream` and `dreamQuestions`
//   2. after a no, when the last sleep has a dream that is due, the question for it goes out in place of the one about the outfit: to the
//      same Kin, at the same moment and with the same time to answer. So outfit.json stays as it was in that start
//   3. while the Kin is awake it is told its dream as well, and that note is taken back as the one of the sleep is
//   4. so the outfit is asked one send later, and until the dream has its reply, three sends later at most
import { FILES } from '../../src/core/saved.js';
import { DREAM } from './notes-model.mjs';
import {
  DREAMING, NO, OUTFIT, PLACE, SLEEP_FILE, WAKING, afterAnswer, followsAfter, notesAt, recordOf, sleepsIn, topicOf,
} from './sleep-model.mjs';
import { Sleeper } from './sleeper.mjs';
import { inSlip } from './slips.mjs';
import { chanceOf } from './trouble.mjs';
import { KINS } from './world.mjs';

const NO_TIME = { ms: 0 };
/** What the two versions tell apart of a start, by the numbers above. */
export const [TOLD, IN_PLACE] = ['the Kin is told its dream', 'the dream is asked in place of the outfit'];

const OF_A_DREAM = ['dream', 'dreamQuestions'];
/** What sleep.json holds, without the dreams in it. */
export function withoutDreams(text) {
  const { sleeps } = JSON.parse(text ?? '{"sleeps":{}}');
  const fieldsOf = (sleep) => Object.entries(sleep).filter(([name]) => !OF_A_DREAM.includes(name)).sort();
  return JSON.stringify(Object.entries(sleeps).sort().map(([kin, sleep]) => [kin, fieldsOf(sleep)]));
}

/** The Kins of a world, and the trouble for both versions. `n` is the number of the start, `t` its moment and `kin` the chosen one. */
export class Dreams {
  constructor(seed, { from, days, tz }) {
    const sleepers = Object.fromEntries(KINS.map(({ id }) => [id, new Sleeper(chanceOf(seed, id), { from, days, tz })]));
    // `isInPlace`: the older version runs with what the newer one did in place of the outfit. `isAnswered`: that question is over
    Object.assign(this, { seed, sleepers, n: 0, t: from, said: NO, isInPlace: false, isAnswered: false });
  }

  /** A start of one of both begins. */
  begin(isInPlace = false) { Object.assign(this, { isInPlace, isAnswered: false }); }

  /** Once the dream was asked nothing goes wrong any more, nor with outfit.json where the outfit stands for it. */
  plan(usual, [call, path, nth]) {
    return this.isAnswered || (this.isInPlace && path === FILES.OUTFIT) ? NO_TIME : usual(call, path, nth);
  }

  /** What the Kin writes to the nth question of a start: the same in both versions, or null when the outfit is asked. */
  reply(nth, question) {
    const topic = topicOf(question);
    this.isAnswered = topic === DREAMING || (this.isInPlace && topic === OUTFIT);
    if (topic === OUTFIT) return null;
    const random = chanceOf(this.seed, this.n, topic, nth);
    const sleeper = Object.assign(this.sleepers[this.kin], { random });
    const said = {
      [PLACE]: () => this.asleep(sleeper), [WAKING]: () => ({ wake_at: sleeper.hour(this.t) }), [DREAMING]: () => sleeper.dream().fields,
    }[topic]();
    return inSlip(random, sleeper.habit.slip, { said, last: Object.keys(said).at(-1) }).text;
  }

  asleep(sleeper) {
    const { means, written } = sleeper.answer(this.t);
    this.said = means;
    return { place: 'bedroom', action: 'resting', asleep: written };
  }

  /** Whether the dream of this Kin is what follows the reply that it gave, with these files. */
  isDue(files, kin, slot) {
    const saved = recordOf(sleepsIn(files.get(SLEEP_FILE) ?? null)?.[kin] ?? null);
    const start = { slot, tz: null };
    return this.said === NO && followsAfter(afterAnswer(saved, NO, slot), NO, start) === DREAMING;
  }
}

/** In a world without dreams all goes as usual. */
export const NO_DREAMS = { begin() {}, plan: (usual, call) => usual(...call) };

/** What the older version wants the Kin to know, and the dream with it. */
export const withTheDream = (wantedNotes) => (known) => {
  const notes = wantedNotes(known);
  const { [DREAM]: dream } = notesAt(recordOf(known.sleepOf(known.kinId)), { t: known.now.getTime(), tz: known.tz });
  return { ...notes, ...(dream && { [DREAM]: dream }) };
};

/** A start of the older version in which its outfit question stands for the dream. `file`: outfit.json as it was before. */
export const inPlaceOfTheOutfit = ({ outfit, also, ...start }, file) => ({
  ...start, outfit: { asks: [], saves: 0, file }, also: { ...also, dreams: outfit.asks.map((ask) => ask.slice(0, 3)) },
});
