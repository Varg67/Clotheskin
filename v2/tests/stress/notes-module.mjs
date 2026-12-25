// A pretend module for what sleep and dream will be: it begins to want a note, changes its text or its hours, drops it, makes
// every mistake that a module can make, and breaks.
import { DREAM, KEYS, LONGEST_HOURS, LONGEST_TEXT, SLEEP, isGoodNote } from './notes-model.mjs';
import { PRIVATE } from './world.mjs';

const HOURS = [0.25, 1, 4, 8, LONGEST_HOURS];
const UNKNOWN_KEY = 'clotheskin.mood';
/** Notes outside the limits, by what is wrong with them. */
const MISTAKES = {
  'no text': { text: '', hours: 8 }, 'only spaces': { text: '  ', hours: 8 }, 'a text that is missing': { hours: 8 },
  'a text that is too long': { text: `${PRIVATE} ${'x'.repeat(LONGEST_TEXT)}`, hours: 8 }, 'two lines': { text: `${PRIVATE} one\ntwo`, hours: 8 },
  'no hours': { text: `${PRIVATE} asleep`, hours: 0 }, 'too many hours': { text: `${PRIVATE} asleep`, hours: LONGEST_HOURS + 1 },
  'hours that are no number': { text: `${PRIVATE} asleep`, hours: NaN }, 'no note': null,
};
/** What a module does that is no answer: it throws, or gives anything else than notes by key. */
export const BREAKS = [
  () => { throw new Error(`${PRIVATE} raw error`); }, () => null, () => undefined, () => [`${PRIVATE} asleep`], () => `${PRIVATE} asleep`,
  () => Promise.resolve({ [SLEEP]: { text: `${PRIVATE} asleep`, hours: 8 } }), () => Promise.reject(new Error(`${PRIVATE} raw error`)),
];
const LONGEST_GOOD = `${PRIVATE} `.padEnd(LONGEST_TEXT, 'x');

export class PretendModule {
  constructor(random) {
    // `done`: how often it did each thing
    const mistakes = Object.values(MISTAKES);
    Object.assign(this, { random, wanted: {}, isBroken: false, texts: 0, mistakes, breaks: [...BREAKS], done: {} });
  }

  newNote() {
    this.texts += 1;
    return { text: this.random.is(0.03) ? LONGEST_GOOD : `${PRIVATE} note ${this.texts}`, hours: this.random.pick(HOURS) };
  }

  /** What it can do next, by what it wants now. */
  choices() {
    const good = KEYS.filter((key) => isGoodNote(key, this.wanted[key]));
    const none = KEYS.filter((key) => !good.includes(key));
    const change = (keys, what) => (keys.length ? what(this.random.pick(keys)) : undefined);
    return {
      'wanted a note': () => change(none, (key) => { this.wanted[key] = this.newNote(); }),
      'changed a text': () => change(good, (key) => { this.wanted[key] = this.newNote(); }),
      'changed the hours alone': () => change(good, (key) => { this.wanted[key] = { ...this.wanted[key], hours: this.random.pick(HOURS) }; }),
      'dropped a note': () => change(good, (key) => { delete this.wanted[key]; }),
      'went from sleep to dream': () => { this.wanted = { [DREAM]: this.newNote() }; },
      'went from dream to sleep': () => { this.wanted = { [SLEEP]: this.newNote() }; },
      'made a mistake': () => {
        const mistake = this.mistakes.shift();
        this.mistakes.push(mistake); // each in its turn
        this.wanted[this.random.pick(KEYS)] = mistake;
      },
      'used a key that does not exist': () => { this.wanted[UNKNOWN_KEY] = this.newNote(); },
      broke: () => { this.isBroken = true; this.breaks.push(this.breaks.shift()); }, // each way in its turn
    };
  }

  /** Changes its mind in one way. A mistake and a break last until the next time. */
  change() {
    this.isBroken = false;
    this.wanted = Object.fromEntries(Object.entries(this.wanted).filter(([key, note]) => isGoodNote(key, note)));
    const choices = this.choices();
    const what = this.random.pick(Object.keys(choices));
    choices[what]();
    this.done[what] = (this.done[what] ?? 0) + 1;
  }

  /** What the app is given. */
  give() {
    if (this.isBroken) return this.breaks.at(-1)();
    return { ...this.wanted };
  }

  /** What it wants, mistakes too, for the rules: null when it breaks. */
  wishes() { return this.isBroken ? null : this.wanted; }

  /** The keys that the app must refuse now. */
  refused() { return this.isBroken ? [] : Object.keys(this.wanted).filter((key) => !isGoodNote(key, this.wanted[key])); }
}
