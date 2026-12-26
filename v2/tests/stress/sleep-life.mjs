// The life of a person whose Kins sleep, in a Kindroid in memory: buttons, starts and answers, each start judged by the rules. What
// goes wrong in a start comes from the part that lives it.
import { answersOf } from './answers.mjs';
import { Model } from './model.mjs';
import { judgeStart, openStart } from './sleep-judge.mjs';
import { NO, OUTFIT, PLACE, UNCLEAR, topicOf } from './sleep-model.mjs';
import { inWords } from './sleeper.mjs';
import { createWorld } from './world.mjs';

const WORN = JSON.stringify({ same_outfit: 'no', upper: 'shirt', lower: 'jeans', shoes: 'none', accessories: 'none' });
const PLACE_FILE = 'place.json';
/** What a start is when nothing goes wrong in it. */
export const NOTHING_WRONG = { plan: () => ({}), onAsk: () => ({}), during: () => {} };

export class SleepLife {
  /**
   * `sleepers`: by Kin, who answers about its sleep: { answer(t), hour(t) }, as sleeper.mjs has them. `answers`: what the Kins say of
   * their place, or null when a part writes the whole replies. `wrong(what)` is told what is not as the rules say.
   */
  constructor(app, { t, tz, every = 60, random, sleepers, seed, wrong }) {
    const world = createWorld(app, { t, tz, isWhole: true });
    Object.assign(this, { app, world, random, sleepers, wrong, clock: new Model({ every }), answers: answersOf(seed).place, said: null });
  }

  /** The person presses something, and it is saved. */
  press(what, ...values) {
    this.clock[what](...values, this.world.t);
    this.world.save(this.clock.files());
  }

  /** What the Kin says to a question. `said` keeps what it meant: with the sleep, and with the hour as it was written. */
  answerTo(question) {
    const { world, clock: { kin }, random } = this;
    const topic = topicOf(question);
    if (topic === OUTFIT) return WORN;
    const sleeper = this.sleepers[kin];
    if (topic === PLACE) {
      const { means, written } = sleeper.answer(world.t);
      const place = this.answers.answer(kin, { asleep: written });
      Object.assign(this.said, { said: means, place });
      return place.text;
    }
    this.said.hour = sleeper.hour(world.t);
    return inWords(random, JSON.stringify({ wake_at: this.said.hour }));
  }

  /** One start of the app now. `onAsk(topic)` may give another end to a question, also another `text`: then it says nothing clear. */
  async start({ plan, onAsk, during } = NOTHING_WRONG) {
    const { app, world, clock } = this;
    this.said = { said: UNCLEAR, hour: undefined, place: undefined };
    Object.assign(world, { lines: [], notes: [], asks: [], writes: [] });
    world.plan = plan;
    world.onAsk = (n, question) => {
      const topic = topicOf(question);
      const text = this.answerTo(question);
      const other = onAsk(topic) ?? {};
      if (other.text !== undefined) this.say(topic, other);
      return { text, ...other };
    };
    world.during = (question) => during(topicOf(question));
    const start = openStart(app, world, clock);
    const end = await world.start();
    const { wrongs, clock: after, facts } = judgeStart(start, { clock, end, ...this.said });
    Object.assign(clock, after);
    for (const what of wrongs) this.wrong(what);
    this.checkPlace(start, facts);
    return facts;
  }

  /** The part wrote this reply itself: with `means` and `hour` it tells what the Kin said in it. */
  say(topic, { means = UNCLEAR, hour }) {
    if (topic === PLACE) Object.assign(this.said, { said: means, place: undefined });
    else this.said.hour = hour;
  }

  /** The sleep never changes what is saved of the place. A start that ended before its time may not have come to it. */
  checkPlace({ t, kin }, { how, goesOn, trace }) {
    const { answers, world } = this;
    const old = Object.fromEntries(Object.entries(answers.byKin).map(([one, record]) => [one, { ...record }]));
    const wrongIn = () => answers.wrongIn(world.files, { from: t, to: world.t });
    if (how === 'reply') answers.after(kin, this.said.place);
    const what = wrongIn();
    const saves = trace.saves(PLACE_FILE);
    if (!what || (saves.length && saves.at(-1).end === 'failed')) return;
    answers.byKin = old;
    if ((goesOn && !trace.isCut) || wrongIn()) this.wrong(what);
  }
}

/** A Kin that says what the part wants, by the time: `asleep(t)` one of the answers, and `hour(t)`. */
export const scripted = ({ asleep = () => NO, hour = () => 'unknown' }) => ({
  answer: (t) => ({ means: asleep(t), written: asleep(t) === UNCLEAR ? undefined : asleep(t) }), hour,
});
