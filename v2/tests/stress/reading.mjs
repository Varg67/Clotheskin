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
/** A text without one pair of brackets around all of it, that is left from the template. */
export const unwrapped = (text) => (isInOnePair(text.trim()) ? text.trim().slice(1, -1) : text).trim();
export const wrapped = (text) => `[${text}]`;
/** An option without the full stop that a Kin may put behind it. */
export const withoutStop = (option) => option.replace(/\.$/, '');

/** An option of a question in each way that counts. */
const WAYS = [
  (option) => option, (option) => option.toUpperCase(), (option) => option.toLowerCase(), (option) => ` ${option} `,
  (option) => `${option}.`, (option) => ` ${option}. `, wrapped, (option) => ` ${wrapped(`${option}.`)} `,
];
const BOOLEANS = { yes: [true], no: [false] };
export const waysOf = (option) => [...WAYS.map((write) => write(option)), ...(BOOLEANS[option] ?? [])];

/** The Kin cannot tell, for a text and for an option. */
export const NOT_KNOWN = ['unknown', 'Unknown', 'Unknown.', '[unknown]'];
/** No clear answer to a question of yes or no: nothing is guessed from them. */
export const NOT_CLEAR = [
  '[yes|no|unknown]', '[yes|no]', '[yes or no]', 'yes and no', 'yes, sleeping', 'No, resting.', 'mostly', 'probably', 'no!', 'y', '', null, 1, ['yes'], { is: 'yes' },
];
