// A Kin that goes about and changes its clothes, and answers the questions about them in every way. And what place.json and
// outfit.json must hold after each answer, by the tables "What an answer does" in docs/modules/place.md and outfit.md. What an
// answer means is known before it is written, so nothing here reads one or compares its texts.
import { FILES } from '../../src/core/saved.js';
import { chance } from './part.mjs';
import { PRIVATE } from './world.mjs';

const LEFT_OUT = 'left out';
/** What stands in the field "same", by what it means. */
const SAME = {
  yes: ['yes', 'Yes', true, 'Yes.', '[yes]'], no: ['no', 'NO', false, 'No.', '[no]'], [LEFT_OUT]: [undefined],
  unclear: ['unknown', '[yes|no|unknown]', '[unknown]', 'yes, still there', 'mostly', '', null, ['yes']],
};
/** The field "same" in another spelling: it was not left out, and it is no clear answer. */
const MISSPELT = [(topic) => `same ${topic}`, (topic) => `same-${topic}`, (topic) => `same${topic}`, (topic) => `Same  ${topic.toUpperCase()}`];
const MEANINGS = ['yes', 'no', 'unclear', LEFT_OUT, LEFT_OUT];
const NOT_TOLD = ['unknown', 'Unknown.', '[unknown]', '[...]', '', undefined];
/** One and the same thing: only capitals, spaces and full stops differ. */
const WAYS = [(thing) => thing, (thing) => thing.toUpperCase(), (thing) => `${thing}.`, (thing) => ` ${thing.replaceAll(' ', '  ')} `];

const ONE_PIECE = 'one piece';
/** A dress, in each way that outfit.md reads as one piece. */
const AS_ONE_PIECE = [(dress) => [dress, 'One-Piece'], (dress) => ['one piece', dress], (dress) => [dress, '[one piece]'], (dress) => [dress, dress]];
const DRESSES = ['red dress', 'long robe'];

const things = (...names) => names.map((name) => `${PRIVATE} ${name}`);
/** `parts`: what the Kin may say in each field. `needs`: without any of these an answer names nothing new. */
const TOPICS = {
  place: { path: FILES.PLACE, key: 'places', needs: ['place'], parts: { place: things('kitchen', 'office', 'garden') } },
  outfit: {
    path: FILES.OUTFIT, key: 'outfits', needs: ['upper', 'lower'],
    parts: { upper: things('shirt', 'jacket'), lower: things('jeans', 'skirt'), shoes: things('boots', 'heels'), accessories: ['none', 'ring'] },
  },
};
const ACTIONS = ['reading', 'cooking'];
const NOW = 'now'; // a time in the start of the last answer
const SURE = { since: NOW, checkedAt: NOW, status: 'confirmed' };
const NO_PLACE = { place: null, since: null, checkedAt: null, status: 'unconfirmed' };

/** What a Kin says and what is saved of it, about its `topic`: place or outfit. */
class Answers {
  constructor(topic, random) {
    // `judged`: how many answers left out the field "same" and counted by what the Kin wrote
    Object.assign(this, { ...TOPICS[topic], topic, random, byKin: {}, judged: 0 });
  }

  names(said) { return this.needs.some((part) => said?.[part]); }

  /** Whether the question holds what is saved of this Kin, and asks whether it is still the same. */
  isAsked(kin) { return this.names(this.byKin[kin]) && this.byKin[kin].status !== 'changed'; }

  /** What is wrong with a question to this Kin, or null. `isUnread`: the file did not come in time, so it goes without what is saved. */
  wrongWith(question, kin, isUnread = false) {
    const isAsked = question.includes(`"same_${this.topic}"`);
    return isAsked === (this.isAsked(kin) && !isUnread) ? null : `the question ${isAsked ? 'asks' : 'does not ask'} whether the ${this.topic} is the same`;
  }

  /** A part as the Kin writes it, also in the brackets of the question, and as it is read: { thing, text }, or null when it is not told. */
  tell(thing) {
    if (thing === null) return [this.random.pick(NOT_TOLD), null];
    const written = this.random.pick(WAYS)(thing);
    return [this.random.is(0.1) ? `[${written}]` : written, { thing, text: written.trim() }];
  }

  /**
   * The answer as the Kin writes it, and whether what it says in the field "same" is clear. Now and then that has another
   * spelling, or is named once more in a part that is cut off.
   */
  write(means, written) {
    const { random, topic } = this;
    const name = `same_${topic}`;
    const isTwice = random.is(0.1);
    const field = means !== LEFT_OUT && random.is(0.2) ? random.pick(MISSPELT)(topic) : name;
    const text = `${JSON.stringify({ [field]: random.pick(SAME[means]), ...written })}${isTwice ? ` {"${name}": "no` : ''}`;
    return { text, isClear: !isTwice && field === name };
  }

  /**
   * An answer: its text, what it `means`, and what is `said` in each part. Half of them name what is saved. About the place it holds
   * the field `asleep` too: these Kins never sleep, unless a part says otherwise.
   */
  answer(kin, { asleep } = { asleep: 'no' }) {
    const { random, topic, parts } = this;
    const old = random.is(0.5) ? this.byKin[kin] : null;
    const [written, said] = [{}, {}];
    for (const [part, all] of Object.entries(parts)) {
      const thing = random.is(0.15) ? null : (old?.[part]?.thing ?? random.pick(all));
      [written[part], said[part]] = this.tell(thing);
    }
    if (topic === 'place') {
      [written.action, said.action] = this.tell(random.is(0.2) ? null : random.pick(ACTIONS));
      written.asleep = asleep;
    } else this.dress(old, { written, said });
    if (Object.values(said).every((part) => part === null)) written[Object.keys(said).at(-1)] = 'unknown'; // so that it can be read
    const means = random.pick(MEANINGS);
    const { text, isClear } = this.write(means, written);
    return { means: isClear ? means : 'unclear', said, text: `${random.pick(['', 'Sure! '])}${text}` };
  }

  /** Now and then the Kin wears one piece, and always when it names what is saved and that is one. */
  dress(old, { written, said }) {
    const saved = old?.lower?.thing === ONE_PIECE ? old.upper.thing : null;
    if (!saved && !this.random.is(0.2)) return;
    const [asWritten, piece] = this.tell(saved ?? this.random.pick(things(...DRESSES)));
    [written.upper, written.lower] = this.random.pick(AS_ONE_PIECE)(asWritten);
    Object.assign(said, { upper: piece, lower: { thing: ONE_PIECE, text: ONE_PIECE } });
  }

  /** What an answer means for what is saved. When it left out whether that is the same, what the Kin names counts. */
  judge(old, { means, said }) {
    if (means !== LEFT_OUT) return means;
    if (!this.names(said)) return 'unclear';
    this.judged += 1;
    return Object.keys(this.parts).every((part) => said[part] === null || said[part].thing === old[part]?.thing) ? 'yes' : 'no';
  }

  /**
   * An answer came and counts, or none that can be read. With `isUnread` the question went without what is saved: then a new
   * one replaces it, and without a new one it is not confirmed.
   */
  after(kin, { means, said } = { means: 'unclear', said: {} }, isUnread = false) {
    const isCurrent = this.isAsked(kin);
    const right = isCurrent && !isUnread ? this.judge(this.byKin[kin], { means, said }) : this.names(said) ? 'no' : 'unclear';
    if (this.names(said) && right === 'no') this.byKin[kin] = { ...said, ...SURE };
    else if (isCurrent) this.byKin[kin] = this.checked(this.byKin[kin], { right, said });
    if (this.topic === 'place') this.noteAction(kin, said.action ?? null);
  }

  /** What is saved stays, and only a part that was unknown is filled in, after a yes. One piece fills in nothing beside another. */
  checked(old, { right, said }) {
    if (right !== 'yes') return { ...old, status: right === 'no' ? 'changed' : 'unconfirmed' };
    const isBeside = said.lower?.thing === ONE_PIECE && said.upper.thing !== (old.upper ?? old.lower).thing;
    const filled = Object.keys(this.parts).filter((part) => !old[part] && !(isBeside && this.needs.includes(part)));
    return { ...old, ...Object.fromEntries(filled.map((part) => [part, said[part] ?? null])), checkedAt: NOW, status: 'confirmed' };
  }

  /** The action is always the one of the last answer. */
  noteAction(kin, action) {
    if (this.byKin[kin] || action) this.byKin[kin] = { ...NO_PLACE, ...this.byKin[kin], action, actionAt: action && NOW };
  }

  /** What is wrong in the file, or null. The last answer came in a start between `from` and `to`. */
  wrongIn(files, { from, to }) {
    const saved = JSON.parse(files.get(this.path) ?? '{}')[this.key] ?? {};
    const isNow = (value) => Date.parse(value) >= from && Date.parse(value) <= to;
    for (const [kin, record] of Object.entries(this.byKin)) {
      for (const [name, value] of Object.entries(record)) if (value === NOW && isNow(saved[kin]?.[name])) record[name] = saved[kin][name];
    }
    const inOrder = (all) => JSON.stringify(Object.entries(all).sort().map(([kin, record]) => [
      kin, ...Object.entries(record).map(([name, value]) => `${name}: ${value?.text ?? value}`).sort()]));
    const [is, right] = [inOrder(saved), inOrder(this.byKin)];
    return is === right ? null : `${this.path} holds ${is}, the rules say ${right}`;
  }
}

/** What the Kins of a world say about both. They have a chance of their own, so the rest of its days is the same without them. */
export function answersOf(seed) {
  const random = chance(~seed);
  return { place: new Answers('place', random), outfit: new Answers('outfit', random) };
}
