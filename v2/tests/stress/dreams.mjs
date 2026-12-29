// What a Kin writes when it is asked for a dream, in all the ways that count and in those that do not. What an answer means is known
// before it is written. It imports nothing of the app.
import { DREAMT, LEFT_OUT, NO_DREAM, UNKNOWN, dreamOf, dreamText, isLeftOut, isReply } from './dream-model.mjs';
import { NOT_CLEAR, NOT_KNOWN, TEXT_MAX, explainedWaysOf, waysOf, wrapped, wrappedAndStopped } from './reading.mjs';
import { secondReading, timesNamed } from './second-reading.mjs';
import { PRIVATE } from './world.mjs';

/** A beginning of so many signs, of words with one space between them. */
const startOf = (length) => `${PRIVATE} ran ${'on and '.repeat(TEXT_MAX)}`.slice(0, length - 1).replace(/ $/, 'x').concat('x');
/**
 * Dreams of more signs than are kept, cut in each way: in a word far behind the last space, right behind a word that just fits, one
 * sign too late for it, before spaces, at a line break, in a first word that has no end, and beside signs that take two places.
 */
const TOO_LONG = [
  `${PRIVATE} was in a maze ${'and turned left '.repeat(17)}${'x'.repeat(TEXT_MAX)}`, `${startOf(TEXT_MAX - 1)} and on`, `${startOf(TEXT_MAX)} and on`,
  `${startOf(TEXT_MAX - 5)}      and on`, `${startOf(TEXT_MAX - 9)}\nand on and on`, `${startOf(TEXT_MAX - 9)}\n${'x'.repeat(40)}`,
  `${PRIVATE}${'x'.repeat(TEXT_MAX)} and on`,
  `${PRIVATE} saw ${'👗 '.repeat(TEXT_MAX)}`, `${PRIVATE}${'👗'.repeat(TEXT_MAX)}`,
];
/** Dreams. All hold what may never stand in a log. */
export const DREAMS = [
  ...['was walking on a beach', 'was walking on a beach at night and the sea was made of glass.', 'flew over the town!', 'was late, but for what?'],
  ...['read "Dune" on the "sofa" again', "lost my dog's collar", 'dreamed of a dream, and dreamed on', 'saw a [red] door, {open}, and <b>bold</b> letters on it', 'fell; then: nothing'],
  ...['wrote 1\n2\n3 on a wall', 'said yes, no, unknown', 'had no dream'],
  ...['heard "Go."', 'fell (or did I?)', 'ran and ran…', 'read [the end.]'], // each has an end of its own
].map((what) => `${PRIVATE} ${what}`).concat(`Ed and ${PRIVATE} fell`, `Ed: ${PRIVATE} fell`, TOO_LONG, startOf(TEXT_MAX)); // the last has all the signs that there is room for
/** Words for no dream that the app does not read as such: they are a text like any other. */
export const OTHER_WORDS = ['nothing', 'Nothing.', 'no dream', 'nothing I remember'];
/** Dreams that hold the name of the other field as a name: beside no such field they are not known. */
const NAMING = ['"dreamed" of a beach', 'dreamed: of a beach', 'DREAMED : of a beach'].map((what) => `${PRIVATE} ${what}`);
export const NO_TEXT = ['none', 'none', 'None.', 'NONE', ' none ', '[none]', '[None].', ...NOT_KNOWN, '[...]', '', null, undefined];

/** What stands in the field `dreamed`, by what it means. */
export const WRITTEN = {
  [DREAMT]: ['yes', 'yes', 'yes', ...waysOf('yes'), 'yes, a strange one'], [NO_DREAM]: ['no', 'no', 'no', ...waysOf('no')],
  [UNKNOWN]: [...NOT_KNOWN, ...NOT_CLEAR.filter((text) => text !== '[yes|no]'), 'maybe', 'yes, no'], // whether half a slot is one is not said
  [LEFT_OUT]: [undefined],
};
const MEANINGS = [DREAMT, DREAMT, DREAMT, NO_DREAM, NO_DREAM, UNKNOWN, LEFT_OUT];

/** What a dream looks like in a field, by how often this Kin puts it in brackets with a full stop. */
function writeText(random, { stops }) {
  if (random.is(0.05)) return random.pick(OTHER_WORDS);
  const dream = random.pick(DREAMS);
  if (dream.length >= TEXT_MAX) return dream; // brackets would move the last sign
  return random.is(stops) ? wrappedAndStopped(dream) : random.is(0.1) ? wrapped(dream) : dream;
}

/**
 * An answer to the question for a dream: { fields, means }, the first as they are written, and the second as sleep.json holds it, or
 * null when it is no reply: nothing in it is filled in.
 * `habit`: one of HABITS. Now and then the two fields contradict each other.
 */
export function dreamAnswer(random, habit) {
  const dreamed = random.pick(MEANINGS);
  const isTold = random.is([DREAMT, LEFT_OUT].includes(dreamed) ? 0.85 : 0.2);
  const isNaming = isTold && dreamed === LEFT_OUT && random.is(0.15);
  const dream = isNaming ? random.pick(NAMING) : isTold ? writeText(random, habit) : random.pick(NO_TEXT);
  const ways = [DREAMT, NO_DREAM].includes(dreamed) && random.is(habit.explains) ? explainedWaysOf(dreamed) : WRITTEN[dreamed];
  const said = isNaming && !isLeftOut(dream) ? UNKNOWN : dreamed;
  const fields = { dreamed: random.pick(ways), dream };
  return { fields, means: isReply(fields) ? dreamOf(said, dreamText(dream)) : null };
}

/** What such an answer means as it is written in `text`: nothing is read of badly written JSON when the dream names a field too. */
export const meansIn = (text, { fields: { dream }, means }) => (
  timesNamed(String(dream), 'dreamed') && !secondReading(text, ['dreamed', 'dream']).isFirst ? null : means);
