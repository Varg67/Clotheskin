// A Kin that writes its JSON wrong: the slips that docs/modules/communication.md names in "A reply that is not quite JSON", each alone
// or some at once, so that nothing in the reply leaves a doubt.

const CLOSING = { '"': '"', "'": "'", '“': '”', '': '' };
/** `names`, `texts`: the quotes around them. `isRaw`: a quote inside a text is not escaped. `first`, `last`: whether it has that brace. */
const RIGHT = { names: '"', texts: '"', isRaw: false, first: true, last: true, isWithin: false };
export const SLIPS = {
  'quotes in the texts': { ...RIGHT, isRaw: true }, 'single quotes': { ...RIGHT, names: "'", texts: "'", isRaw: true },
  'names without quotes': { ...RIGHT, names: '' }, 'no first brace': { ...RIGHT, first: false }, 'no last brace': { ...RIGHT, last: false },
  'no braces': { ...RIGHT, first: false, last: false }, 'inside another object': { ...RIGHT, isWithin: true },
};
export const SLIP_NAMES = Object.keys(SLIPS);

/** Several slips at once. Inside another object the rest must be right JSON, and without the last brace single quotes are not read. */
export function mixed(random) {
  const last = random.is(0.7);
  return {
    names: random.pick(['"', "'", '“', '']), texts: random.pick(last ? ['"', "'", '“'] : ['"', '“']), isRaw: random.is(0.7), first: random.is(0.7), last, isWithin: false,
  };
}

const hasOwn = (text, sign) => [sign, CLOSING[sign]].some((one) => text.includes(one));
/** A quote behind which the text could be over too: at the end of a line, before a brace, or before a comma and a colon. */
const ENDS_EARLY = /["'“”]\s*(?:,[^:]*:|,?\s*\}|\n|```)/;

const bodyOf = (text, { isRaw, texts }) => [...text].map((sign) => {
  if ([sign, texts].every((one) => one === "'")) return isRaw ? sign : "\\'";
  if (sign === '"') return isRaw || texts !== '"' ? sign : '\\"';
  return JSON.stringify(sign).slice(1, -1);
}).join('');

/** A quote with one of these beside it looks as the end of the text, or as the beginning of another. */
const LIKE_AN_END = /["'“”‘’]\s*(?:[,:]|[\p{L}\p{N}_]+\s*:)|:\s*["'“”‘’]/u;
/** Whether these fields can be written so without a doubt. A brace in curly quotes is one: whether that is right JSON is not said. */
function canWrite(fields, { texts, isRaw, last }) {
  const signs = [LIKE_AN_END, ...(isRaw || texts !== '"' ? [ENDS_EARLY] : []), ...(texts === '“' ? [/[{}“”]/] : [])];
  const isEven = (text) => text.split('"').length % 2 === 1;
  const isClear = (text) => isEven(text) && !signs.some((sign) => sign.test(text));
  const isPlain = ([, value]) => [null, true, false].includes(value) || (typeof value === 'string' && isClear(value));
  const [, end] = fields.at(-1);
  return fields.every(isPlain) && (last || typeof end !== 'string' || (texts !== "'" && !hasOwn(end, texts)));
}

/**
 * `fields` as [name, value], in the order of the question, written with these slips, or null when that cannot be done without a doubt.
 * `isCareless`: also then. `after`: what stands behind the last field. `asWord`: how a true, a false or a null is written.
 */
export function withSlips(fields, slips, { comma = ',', colon = ':', after = '', asWord = (word) => word, isCareless = false } = {}) {
  if (!isCareless && !canWrite(fields, slips)) return null;
  const { names, texts, first, last, isWithin } = slips;
  const valueOf = (value) => (typeof value === 'string' ? `${texts}${bodyOf(value, slips)}${CLOSING[texts]}` : asWord(String(value)));
  const row = fields.map(([name, value]) => `${names}${name}${CLOSING[names]}${colon}${valueOf(value)}`).join(comma);
  const text = `${first ? '{' : ''}${row}${after}${last ? '}' : ''}`;
  return isWithin ? `{"answer":${text}}` : text;
}

/** Whether words may stand in the same line, before the row and behind it. */
export const fits = ({ first, last }, before, after) => (first || /(^|\n)$/.test(before)) && (last || /^\s*(\n|$)/.test(after));

/** A Kin that makes some of these slips at once, others each time. */
export const SOME_SLIPS = 'some slips at once';
/** What a Kin says in these fields, with the slip that it always makes: { text, slips }. `slips` is null when it had to be right JSON. */
export function inSlip(random, slip, { said, last }) {
  const fields = Object.entries(said).filter(([, value]) => value !== undefined);
  const slips = slip === SOME_SLIPS ? mixed(random) : SLIPS[slip];
  const isWhole = slips?.last || fields.at(-1)?.[0] === last; // without its last brace a row ends with the last field of the question
  const text = slips && isWhole ? withSlips(fields, slips) : null;
  return text === null ? { text: JSON.stringify(said), slips: null } : { text, slips };
}
