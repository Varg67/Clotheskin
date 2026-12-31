// The life of sleep-life.mjs in which place.json and outfit.json are judged too, after every start and to the last field. And the kinds of
// Kin that it is about: what each wears and says, and how it writes that.
import { LEFT_OUT, Truthful, answersOf } from './answers.mjs';
import { compareEnd, compareOutfitQuestion, judgeKept } from './kept-judge.mjs';
import { READ, UNREADABLE } from './kept-model.mjs';
import { HABITS } from './reading.mjs';
import { NOTHING_WRONG, SleepLife } from './sleep-life.mjs';
import { OUTFIT, PLACE } from './sleep-model.mjs';
import { SOME_SLIPS } from './slips.mjs';
import { PRIVATE } from './world.mjs';

// Not judged here: a list in a field, a copy of a text with double quotes as the question shows it, with single ones, and a reply that
// leaves out whether it is the same and has "same place" or "same outfit" in another field. So no Kin of these writes one.
const named = (names) => names.map((name) => `${PRIVATE} ${name}`);
const both = (names) => ({ upper: named(names), lower: named(names) });
/** Texts with signs that a question may not hold, or that look like something else. */
const ODD = {
  place: { place: named(['"Café" <Lua>, 2nd floor', "Isa's room {upstairs}", 'the [red] room', 'N/A', 'yes', '台所 👗', 'home\noffice']) },
  outfit: {
    upper: [...named(['one-piece swimsuit', 'shirt, blue; "NASA" print', 'T-shirt (none under it)', 'coat <3', 'long\ncoat']), 'none'],
    lower: [...named(['jeans [torn]', "Bo's trousers", 'none of the usual skirts', 'saia plissada ção']), 'none'],
    shoes: [...named(['All Star sneakers', 'boots {brown}']), 'none'], accessories: [...named(['ring, watch, scarf', '"old" ring', '💍']), 'none'],
  },
};
const long = (word, times) => `${PRIVATE} ${`${word} `.repeat(times)}`.trim();
/** Longer than the app keeps, as long as it can, and one word without an end. */
const LONG = {
  place: { place: [long('kitchen of the old house', 20), long('garden', 60), `${PRIVATE}-${'corridor'.repeat(50)}`, long('b', 100)] },
  outfit: {
    upper: [long('white shirt', 40), long('jacket with "NASA"', 25)], lower: [long('jeans', 70), long('skirt👗', 50)],
    shoes: [long('boots', 60), long('heels', 55)], accessories: [long('ring', 80), `${PRIVATE}${'chain'.repeat(80)}`],
  },
};
/** More than the word `same` alone: that is no saved text, and stays as the Kin wrote it (the owner's decision, 31 December 2026). */
const SAME_AND_MORE = {
  place: { place: ['same as before', 'same kitchen', 'the same room', `same ${PRIVATE} garden`] },
  outfit: {
    upper: ['same as before', 'same shirt', 'the same', `same ${PRIVATE} jacket, now wet`], lower: ['same as before', 'same jeans as earlier', 'Same skirt'],
    shoes: ['same as before', 'same boots', 'none'], accessories: ['same as before', 'same ring', 'none'],
  },
};
const MIXED = both(['shirt and jeans', 'jacket', 'red dress', 'skirt']);
const [YES, NO, UNCLEAR] = ['yes', 'no', 'unclear'];

/**
 * How each kind of Kin writes: a habit of reading.mjs, with more. `means`: what it says of whether it is the same. `forgets`: how many
 * parts it does not tell. `parts`: what it says in them. `cut`: how many replies cannot be read. `slow`: how long it may take, in ms.
 */
const KINDS_OF_KIN = {
  ordinary: HABITS.usual, 'explains now and then': HABITS.mixed,
  'says yes too easily': { ...HABITS.usual, means: [YES, YES, YES, YES, YES, LEFT_OUT], copies: 0.2 },
  'changes often': { ...HABITS.usual, means: [NO, NO, NO, NO, LEFT_OUT, YES], copies: 0.1, forgets: 0.3 },
  'cannot tell': { ...HABITS.usual, means: [UNCLEAR, NO, NO, YES], forgets: 0.8 },
  'forgets fields': { ...HABITS.usual, means: [LEFT_OUT, LEFT_OUT, LEFT_OUT, NO, YES], forgets: 0.5 },
  'writes bad JSON': { ...HABITS[SOME_SLIPS], cut: 0.3 },
  slow: { ...HABITS.usual, slow: 80000 },
  'mixes the parts': { ...HABITS.mixed, parts: { outfit: { ...MIXED, shoes: named(['boots', 'shirt and jeans']), accessories: ['none', ...named(['red dress'])] } } },
  'says same': HABITS.same, 'says same and more': { ...HABITS.mixed, parts: SAME_AND_MORE },
  'explains and strays': HABITS['explains and strays'], 'explains and copies': HABITS['explains and copies'],
  'writes odd texts': { ...HABITS.usual, parts: ODD }, 'writes very much': { ...HABITS.usual, parts: LONG, copies: 0.6 },
};
const PLAIN = { outfit: {
  upper: named(['shirt', 'jacket']), lower: named(['jeans', 'skirt']), shoes: named(['boots', 'heels']), accessories: ['none', 'ring'],
} };
const withParts = (habit) => ({ ...habit, parts: { ...PLAIN, ...habit.parts } });
export const KINDS = Object.fromEntries(Object.entries(KINDS_OF_KIN).map(([name, habit]) => [name, withParts(habit)]));
export const KIND_NAMES = Object.keys(KINDS);

/** Replies of which nothing can be read, for either question, and those that say nothing about the outfit in the right form. */
const NOT_READ = [
  `${PRIVATE} is wearing her red dress in the kitchen.`, `{"place":"${PRIVATE} ki`, `{"upper":"${PRIVATE} ro`, '{}', 'null', '```json\n```',
  '{"same_place":"[yes|no|unknown]","place":"[...]","action":"[...]","asleep":"[yes|no|unknown]"}',
  '{"same_outfit":"[yes|no|unknown]","upper":"[...]","lower":"[...]","shoes":"[...]","accessories":"[...]"}',
];
/** A question that gets such a reply: its text, and what outfit.json notes of it. */
export const unread = (random) => ({ text: random.pick(NOT_READ), how: UNREADABLE });

export class ClothesLife extends SleepLife {
  /** `sleepers`: as SleepLife has them, each with one of KINDS as its `habit`. `outfitIs`: the same as `placeIs`. */
  constructor(app, how) {
    super(app, how);
    Object.assign(this, { clothes: answersOf(how.seed).outfit, worn: undefined, how: READ, outfitIs: null });
  }

  /** From now on the Kins tell what is so. `truthOf(kin, topic)` as answers.mjs has it. */
  tellTruth(truthOf) {
    const tell = (topic) => new Truthful(topic, { truthOf, isAsked: () => this.world.asks.at(-1).question.includes(`"same_${topic}"`) });
    Object.assign(this, { answers: tell('place'), clothes: tell('outfit') });
  }

  wornBy({ habit }) {
    this.worn = this.clothes.answer(this.clock.kin, { habit });
    return this.worn.text;
  }

  /** A reply that a part wrote itself says nothing clear about either. */
  say(topic, more) {
    if (topic === OUTFIT) Object.assign(this, { worn: undefined, how: more.how ?? READ });
    else super.say(topic, more);
  }

  async start({ onAsk, ...how } = NOTHING_WRONG) {
    Object.assign(this, { worn: undefined, how: READ });
    const { random, clock: { kin } } = this;
    const { cut = 0, slow = 0 } = this.sleepers[kin]?.habit ?? {};
    const byHabit = () => ({ ...(random.is(cut) && unread(random)), ...(slow && random.is(0.7) && { ms: random.below(slow) }) });
    const isOfThem = (topic) => [PLACE, OUTFIT].includes(topic);
    const facts = await super.start({ ...how, onAsk: (topic) => ({ ...(isOfThem(topic) && byHabit()), ...onAsk(topic) }) });
    const { start } = facts;
    compareOutfitQuestion(start, facts, this.wrong);
    compareEnd(start, facts, this.wrong);
    this.outfitIs = judgeKept(this.clothes, { start, facts, said: this.worn, how: this.how }, this.wrong);
    return facts;
  }
}
