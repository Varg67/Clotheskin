// How a Kin may write an answer to a closed question, and what that says, by docs/modules/communication.md: all parts of the battery
// take the ways that count, and those that do not, from here. It imports nothing of the app.

/** Whether the first sign of a text opens a pair of brackets that its last sign closes: not so in "[a] or [b]". */
function isInOnePair(text) {
  let depth = 0;
  for (const [i, sign] of [...text].entries()) {
    depth += { '[': 1, ']': -1 }[sign] ?? 0;
    if (depth === 0) return i > 0 && i === [...text].length - 1;
  }
  return false;
}
/** A text without one pair of brackets around all of it, that is left from the template, and without a full stop after that. */
export function unwrapped(text) {
  const pair = text.trim().replace(/\]\.$/, ']');
  return (isInOnePair(pair) ? pair.slice(1, -1) : text).trim();
}
export const wrapped = (text) => `[${text}]`;
export const wrappedAndStopped = (text) => `[${text}].`;
/** An option without the full stop that a Kin may put behind it. */
export const withoutStop = (option) => option.replace(/\.$/, '');

/** An option of a question in each way that counts. */
const WAYS = [
  (option) => option, (option) => option.toUpperCase(), (option) => option.toLowerCase(), (option) => ` ${option} `,
  (option) => `${option}.`, (option) => ` ${option}. `, wrapped, (option) => ` ${wrapped(`${option}.`)} `, wrappedAndStopped,
];
/** The same with an explanation behind it, after a comma, a parenthesis or a dash. */
const EXPLAINED = [
  (option) => `${option}, just resting`, (option) => `${option.toUpperCase()}, as always.`, (option) => `${option},for a while`,
  (option) => `${option}, nothing special`, (option) => `${option} (deeply)`,
  (option) => `${option}, ${option} indeed`, (option) => `${option}, no-one is here`, (option) => `${option} - in bed`, (option) => `${option}- in bed`, (option) => `${option} -in bed`,
  (option) => `${option} – in bed`, (option) => `${option}—in bed`,
  (option) => wrapped(`${option}, as always`),
];
const allWays = (ways) => (option) => ways.map((write) => write(option));
export const explainedWaysOf = allWays(EXPLAINED);
const BOOLEANS = { yes: [true], no: [false] };
export const waysOf = (option) => [...allWays(WAYS)(option), ...explainedWaysOf(option), ...(BOOLEANS[option] ?? [])];

const wordsIn = (text) => text.toLowerCase().split(/[^\p{L}\d-]+/u);
/** What an option with an explanation says: the option alone. Any other text stays as it is, also when another option stands behind it. */
export function withoutExplanation(text, options) {
  const [, option, explanation] = /^\s*([^\s,(–—-]+)\s*(?:[,(–—]|-(?=\s)|(?<=\s)-)(.*)$/su.exec(text) ?? [];
  const said = option?.toLowerCase();
  return options.includes(said) && !wordsIn(explanation).some((word) => word !== said && options.includes(word)) ? option : text;
}

/** The Kin cannot tell, for a text and for an option. */
export const NOT_KNOWN = ['unknown', 'Unknown', 'Unknown.', '[unknown]', '[unknown].'];
/** No clear answer to a question of yes or no: nothing is guessed from them. */
export const NOT_CLEAR = [
  '[yes|no|unknown]', '[yes|no]', '[yes or no]', 'yes and no', 'mostly', 'probably', 'no!', 'y', '', null, 1, ['yes'], { is: 'yes' },
  'yes, no longer awake', 'yes, no, unknown', 'no (yes, a little)', 'Yes - unknown since when', 'yes, yes or no', 'yes sleeping', 'yes. Sleeping', 'yes; in bed',
  'no-one', 'yes-ish', 'not sure', 'sim', 'sure, yes',
];

/** The whole text of a field that stands for what is saved in it. */
export const SAME_WAYS = ['same', 'same', 'Same.', 'SAME', ' same ', '[same]', '[same].'];
export const isSame = (text) => /^same\.?$/i.test(unwrapped(text));

/** The name of a field in capitals that count too. */
const NAMES = [
  (name) => name.toUpperCase(), (name) => name[0].toUpperCase() + name.slice(1), (name) => name.replace(/(^|_)./g, (start) => start.toUpperCase()),
];
const named = (json, write) => json.replace(/"(\w+)"(?=\s*:)/g, (all, name) => `"${write(name)}"`);
/** The backslash that Markdown puts before an underscore, in a name and in a text. It is no part of the JSON, and makes it a wrong one. */
const asMarkdown = (json) => json.replaceAll('_', '\\_');
/** A reply with all its names in one other spelling. */
export function renamed(random, json) {
  const text = random.is(0.6) ? named(json, random.pick(NAMES)) : json;
  return text === json || random.is(0.3) ? asMarkdown(text) : text;
}
/** The same reply with its names as the question has them, and without those backslashes. */
export const withUsualNames = (json) => named(json.replaceAll('\\_', '_'), (name) => name.toLowerCase());

/** How a Kin always writes: the share of its answers in these forms. */
const SELDOM = { explains: 0, stops: 0.05, same: 0, renames: 0 };
export const HABITS = {
  usual: SELDOM, mixed: { explains: 0.2, stops: 0.1, same: 0.2, renames: 0.2 },
  explains: { ...SELDOM, explains: 1 }, stops: { ...SELDOM, stops: 1 }, same: { ...SELDOM, same: 0.7 }, renames: { ...SELDOM, renames: 1 },
};
