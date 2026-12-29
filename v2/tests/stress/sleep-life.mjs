// The life of a person whose Kins sleep, in a Kindroid in memory: buttons, starts and answers, each start judged by the rules. What
// goes wrong in a start comes from the part that lives it.
import { answersOf } from './answers.mjs';
import { DREAMT, dreamOf } from './dream-model.mjs';
import { meansIn } from './dreams.mjs';
import { Model } from './model.mjs';
import { judgeStart, openStart } from './sleep-judge.mjs';
import { HABITS, renamed } from './reading.mjs';
import { inSlip } from './slips.mjs';
import { DREAMING, NO, OUTFIT, PLACE, UNCLEAR, topicOf } from './sleep-model.mjs';
import { inWords } from './sleeper.mjs';
import { PRIVATE, createWorld } from './world.mjs';

const WORN = { same_outfit: 'no', upper: 'shirt', lower: 'jeans', shoes: 'none', accessories: 'none' };
const PLACE_FILE = 'place.json';
/** What a reply about a dream means that cannot be read: it is no reply. */
const NO_REPLY = null;
/** What a start is when nothing goes wrong in it. */
export const NOTHING_WRONG = { plan: () => ({}), onAsk: () => ({}), during: () => {} };

export class SleepLife {
  /**
   * `sleepers`: by Kin, who answers about its sleep: { answer(t), hour(t), dream() }, as sleeper.mjs has them. `hasPlace`: whether
   * place.json is judged too, which a part that writes the whole replies does not need. `wrong(what)` is told what is not as the rules say.
   */
  constructor(app, { t, tz, every = 60, random, sleepers, seed, wrong, hasPlace = true }) {
    const world = Object.assign(createWorld(app, { t, isWhole: true }), { tz }); // also when there is none
    const { place: answers } = answersOf(seed);
    Object.assign(this, { app, world, random, sleepers, wrong, hasPlace, clock: new Model({ every }), answers, said: null });
  }

  /** The person presses something, and it is saved. */
  press(what, ...values) {
    this.clock[what](...values, this.world.t);
    this.world.save(this.clock.files());
  }

  /** What the Kin says to a question. `said` keeps what it meant: with the sleep, with the hour as it was written, and with a dream. */
  answerTo(question) {
    const { world, clock: { kin }, random } = this;
    const topic = topicOf(question);
    const sleeper = this.sleepers[kin];
    const { renames, slip } = sleeper.habit;
    if (topic === OUTFIT) return inSlip(random, slip, { said: WORN, last: 'accessories' }).text;
    if (topic === PLACE) {
      const { means, written } = sleeper.answer(world.t);
      const place = this.answers.answer(kin, { asleep: written, habit: sleeper.habit });
      Object.assign(this.said, { said: means, place });
      return place.text;
    }
    const dreamt = topic === DREAMING ? sleeper.dream() : null;
    const said = dreamt?.fields ?? this.hourTo(sleeper);
    const { text, slips } = inSlip(random, slip, { said, last: Object.keys(said).at(-1) });
    if (dreamt) this.said.dreams = [meansIn(text, dreamt)];
    return inWords(random, random.is(renames) ? renamed(random, text) : text, slips);
  }

  hourTo(sleeper) {
    this.said.hours = [sleeper.hour(this.world.t)];
    return { wake_at: this.said.hours[0] };
  }

  /** What the Kin may have meant in this start: more than one when a part wrote a reply that nobody can be sure of. */
  readings() {
    const { said, hours, dreams } = this.said;
    return [said].flat().flatMap((one) => hours.flatMap((hour) => dreams.map((dream) => ({ said: one, hour, dream }))));
  }

  /**
   * One start of the app now. `onAsk(topic)` may give another end to a question, also another `text`: then it says nothing clear,
   * or what `say` tells. When it may mean more than one thing the first counts that explains all that the app did.
   */
  async start({ plan, onAsk, during } = NOTHING_WRONG) {
    const { app, world, clock } = this;
    // `said` is a list too when it may be more than one thing
    this.said = { said: UNCLEAR, hours: [undefined], dreams: [NO_REPLY], place: undefined };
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
    const judged = this.readings().map((reading) => ({ reading, ...judgeStart(start, { clock, end, reading }) }));
    const { reading, wrongs, clock: after, facts } = judged.find((one) => !one.wrongs.length) ?? judged[0];
    this.said.said = reading.said;
    Object.assign(clock, after);
    for (const what of wrongs) this.wrong(what);
    if (this.hasPlace) this.checkPlace(start, facts);
    return facts;
  }

  /** The part wrote this reply itself: `means`, or a list of what that may be, and the lists `hours` and `dreams` tell what it says. */
  say(topic, { means = UNCLEAR, hours = [undefined], dreams = [NO_REPLY] }) {
    if (topic === PLACE) Object.assign(this.said, { said: means, place: undefined });
    else Object.assign(this.said, topic === DREAMING ? { dreams } : { hours });
  }

  /** The sleep never changes what is saved of the place. When that could not be saved, or read before, it stays as it was. */
  checkPlace({ t, kin }, { how, goesOn, trace }) {
    const { answers, world } = this;
    const old = Object.fromEntries(Object.entries(answers.byKin).map(([one, record]) => [one, { ...record }]));
    const wrongIn = () => answers.wrongIn(world.files, { from: t, to: world.t });
    const reads = trace.reads(PLACE_FILE).filter(({ end }) => end === 'ok');
    if (how === 'reply') answers.after(kin, this.said.place, !reads.some(({ endedAt }) => endedAt <= trace.asked));
    const saves = trace.saves(PLACE_FILE);
    const what = wrongIn();
    if (!what || saves.some(({ isDone }) => isDone)) { if (what) this.wrong(what); return; }
    answers.byKin = old;
    const isAgain = ({ at }) => at >= trace.last?.endedAt; // the reply is over, and the file came too late or not at all before
    const isLost = trace.reads(PLACE_FILE).some(isAgain) && !reads.some(isAgain);
    const isExcused = saves.length > 0 || !goesOn || trace.isCut || !reads.length || isLost;
    if (!isExcused || wrongIn()) this.wrong(what);
  }
}

/** The dream of the guide, as the Kin writes it and as it is saved. */
const ON_A_BEACH = `${PRIVATE} was walking on a beach`;
const TOLD = { fields: { dreamed: 'yes', dream: ON_A_BEACH }, means: dreamOf(DREAMT, ON_A_BEACH) };
/** A Kin that says what the part wants, by the time: `asleep(t)` one of the answers, and `hour(t)`. `dream()`: as dreams.mjs gives it. */
export const scripted = ({ asleep = () => NO, hour = () => 'unknown', dream = () => TOLD }) => ({
  habit: HABITS.usual,
  answer: (t) => ({ means: asleep(t), written: asleep(t) === UNCLEAR ? undefined : asleep(t) }), hour, dream,
});
