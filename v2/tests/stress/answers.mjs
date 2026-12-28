// A Kin that goes about and changes its clothes, and answers the questions about them in every way. And what place.json and
// outfit.json must hold after each answer, by the tables "What an answer does" in docs/modules/place.md and outfit.md. What an
// answer means is known before it is written, so nothing here reads one or compares its texts.
import { FILES } from '../../src/core/saved.js';
import { chance } from './part.mjs';
import { HABITS, NOT_CLEAR, NOT_KNOWN, SAME_WAYS, explainedWaysOf, renamed, waysOf, wrapped, wrappedAndStopped } from './reading.mjs';
import { fits, inSlip } from './slips.mjs';
import { PRIVATE } from './world.mjs';

const LEFT_OUT = 'left out';
/** What stands in the field "same", by what it means. */
const SAME = {
  yes: ['yes', ...waysOf('yes')], no: ['no', ...waysOf('no')], [LEFT_OUT]: [undefined],
  unclear: [...NOT_KNOWN, ...NOT_CLEAR],
};
const YES_EXPLAINED = explainedWaysOf('yes');
/** The field "same" in another spelling: it was not left out, and it is no clear answer. */
const MISSPELT = [(topic) => `same ${topic}`, (topic) => `same-${topic}`, (topic) => `same${topic}`, (topic) => `Same  ${topic.toUpperCase()}`];
const MEANINGS = ['yes', 'no', 'unclear', LEFT_OUT, LEFT_OUT];
const NOT_TOLD = [...NOT_KNOWN, '[...]', '', undefined];
/** One and the same thing: only capitals, spaces and full stops differ. */
const WAYS = [(thing) => thing, (thing) => thing.toUpperCase(), (thing) => `${thing}.`, (thing) => ` ${thing.replaceAll(' ', '  ')} `];

const ONE_PIECE = 'one piece';
/** What is `said` in a part that only says "same": what is saved there, where the question held it. */
const SAVED = { thing: 'what is saved' };
/** A dress, in each way that outfit.md reads as one piece. */
const AS_ONE_PIECE = [(dress) => [dress, 'One-Piece'], (dress) => ['one piece', dress], (dress) => [dress, '[one piece]'], (dress) => [dress, '[One piece].'], (dress) => [dress, dress]];
const DRESSES = ['red dress', 'long robe'];

const things = (...names) => names.map((name) => `${PRIVATE} ${name}`);
/** The same things with quotes in their names, for a Kin that writes its JSON wrong. */
const quoted = (all) => all.map((name) => (name.startsWith(PRIVATE) ? `${name}'s "old" one` : name));
/** `parts`: what the Kin may say in each field. `needs`: without any of these an answer names nothing new. */
const TOPICS = {
  place: { path: FILES.PLACE, key: 'places', needs: ['place'], parts: { place: things('kitchen', 'home_office', 'garden') } },
  outfit: {
    path: FILES.OUTFIT, key: 'outfits', needs: ['upper', 'lower'],
    parts: { upper: things('shirt', 'jacket'), lower: things('jeans', 'skirt'), shoes: things('boots', 'heels'), accessories: ['none', 'same ring'] },
  },
};
const ACTIONS = ['reading', 'cooking'];
const NOW = 'now'; // a time in the start of the last answer
const SURE = { since: NOW, checkedAt: NOW, status: 'confirmed' };
const NO_PLACE = { place: null, since: null, checkedAt: null, status: 'unconfirmed' };

/** What a Kin says and what is saved of it, about its `topic`: place or outfit. `habit`: how it writes, one of HABITS. */
class Answers {
  constructor(topic, random) {
    // `judged`: how many answers left out the field "same" and counted by what the Kin wrote. `slipped`: how many were no right JSON
    Object.assign(this, { ...TOPICS[topic], topic, random, byKin: {}, judged: 0, slipped: 0 });
    this.habit = HABITS[random.pick(Object.keys(HABITS))];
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
  tell(thing, { stops }) {
    const { random } = this;
    if (thing === null) return [random.pick(NOT_TOLD), null];
    const written = random.pick(WAYS)(thing);
    const said = { thing, text: written.trim() };
    if (random.is(stops)) return [wrappedAndStopped(written), said];
    return [random.is(0.1) ? wrapped(written) : written, said];
  }

  /** The answer of a Kin that always makes this slip: with the names of the question, and nothing beside it. */
  writeWrong(means, written, { slip }) {
    const value = this.random.pick(SAME[means]);
    const said = { [`same_${this.topic}`]: value, ...written };
    const { text, slips } = inSlip(this.random, slip, { said, last: this.topic === 'place' ? 'asleep' : 'accessories' });
    this.slipped += slips !== null;
    return { text, slips, isClear: true, isExplained: YES_EXPLAINED.includes(value) };
  }

  /**
   * The answer as the Kin writes it, and what it says in the field "same": whether that is clear, and a yes with an explanation. Now
   * and then that field has another spelling, or is named once more: in a part that is cut off, or in a second answer that differs in
   * the explanation alone.
   */
  write(means, written, { explains, renames }) {
    const { random, topic } = this;
    const name = `same_${topic}`;
    const isTwice = random.is(0.1);
    const field = means !== LEFT_OUT && random.is(0.2) ? random.pick(MISSPELT)(topic) : name;
    const same = ['yes', 'no'].includes(means) && random.is(explains) ? explainedWaysOf(means) : SAME[means];
    const value = random.pick(same);
    const whole = (one) => JSON.stringify({ [field]: one, ...written });
    const isExplained = YES_EXPLAINED.includes(value);
    const more = isTwice ? ` {"${name}": "no` : isExplained && random.is(0.1) ? ` ${whole('yes')}` : '';
    const json = `${whole(value)}${more}`;
    return { text: random.is(renames) ? renamed(random, json) : json, isClear: !isTwice && field === name, isExplained };
  }

  /**
   * Every part as the Kin writes it, and what is said by that. `old`: what it names again, or null. `saved`: what a Kin that never
   * copies does not name.
   */
  nameParts({ old, saved }, habit) {
    const { random, parts } = this;
    const [written, said] = [{}, {}];
    for (const [part, all] of Object.entries(parts)) {
      const others = (habit.slip ? quoted(all) : all).filter((one) => habit.copies || one !== saved?.[part]?.thing);
      const thing = random.is(0.15) ? null : (old?.[part]?.thing ?? random.pick(others));
      [written[part], said[part]] = random.is(habit.same) ? [random.pick(SAME_WAYS), SAVED] : this.tell(thing, habit);
    }
    return { written, said };
  }

  /**
   * An answer: its text, what it `means`, and what is `said` in each part. `isExplained`: a yes with an explanation. About the place
   * it holds the field `asleep` too: these Kins never sleep, unless a part says otherwise in `sleep`.
   */
  answer(kin, { habit = this.habit, ...sleep } = {}) {
    const { random, topic } = this;
    const saved = this.byKin[kin];
    const old = random.is(habit.copies) ? saved : null;
    const { written, said } = this.nameParts({ old, saved }, habit);
    if (topic === 'place') {
      [written.action, said.action] = this.tell(random.is(0.2) ? null : random.pick(ACTIONS), habit);
      Object.assign(written, { asleep: 'no' }, sleep); // left out when it is undefined
    } else this.dress(old, { written, said }, habit);
    if (Object.values(said).every((part) => part === null || part === SAVED)) { // so that it can be read, also with nothing saved
      const last = Object.keys(said).at(-1);
      [written[last], said[last]] = ['unknown', null];
    }
    const means = random.pick(MEANINGS);
    const write = habit.slip ? 'writeWrong' : 'write';
    const { text, slips = null, isClear, isExplained } = this[write](means, written, habit);
    const before = random.pick(['', 'Sure! ']);
    return { means: isClear ? means : 'unclear', said, isExplained, text: `${slips && !fits(slips, before, '') ? '' : before}${text}` };
  }

  /** Now and then the Kin wears one piece, and always when it names what is saved and that is one. */
  dress(old, { written, said }, habit) {
    const saved = old?.lower?.thing === ONE_PIECE ? old.upper.thing : null;
    if (!saved && !this.random.is(0.2)) return;
    if (saved && this.random.is(habit.same)) {
      Object.assign(written, { upper: this.random.pick(SAME_WAYS), lower: this.random.pick(['same', 'One-Piece']) });
      Object.assign(said, { upper: SAVED, lower: SAVED });
      return;
    }
    const [asWritten, piece] = this.tell(saved ?? this.random.pick(things(...DRESSES)), { stops: 0 });
    [written.upper, written.lower] = this.random.pick(AS_ONE_PIECE)(asWritten);
    Object.assign(said, { upper: piece, lower: { thing: ONE_PIECE, text: ONE_PIECE } });
  }

  /**
   * What an answer means for what is saved. When it left out whether that is the same, what the Kin names counts. A yes with an
   * explanation counts only when nothing that the Kin names beside it is another thing than the saved one.
   */
  judge(old, { means, said, isExplained }) {
    const isEach = (counts) => Object.keys(this.parts).every((part) => said[part] === null || counts(said[part].thing, old[part]?.thing));
    if (means === 'yes' && isExplained) return isEach((one, saved) => !saved || one === saved) ? 'yes' : 'unclear';
    if (means !== LEFT_OUT) return means;
    if (!this.names(said)) return 'unclear';
    this.judged += 1;
    return isEach((one, saved) => one === saved) ? 'yes' : 'no';
  }

  /** What is said in each part, with what is saved for a "same". One piece in `lower` alone says nothing. */
  resolved(said, old) {
    const all = Object.fromEntries(Object.entries(said).map(([part, one]) => [part, one === SAVED ? (old?.[part] ?? null) : one]));
    return all.lower?.thing === ONE_PIECE && !all.upper ? { ...all, lower: null } : all;
  }

  /**
   * An answer came and counts, or none that can be read. With `isUnread` the question went without what is saved: then a new
   * one replaces it, and without a new one it is not confirmed.
   */
  after(kin, { means, said: written, isExplained } = { means: 'unclear', said: {} }, isUnread = false) {
    const isCurrent = this.isAsked(kin);
    const held = isCurrent && !isUnread ? this.byKin[kin] : null; // what the question held
    const said = this.resolved(written, held);
    const right = held ? this.judge(held, { means, said, isExplained }) : this.names(said) ? 'no' : 'unclear';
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
