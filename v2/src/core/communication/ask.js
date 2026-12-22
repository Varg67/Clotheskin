// Closed questions: the Kin completes one line of JSON, and only what it clearly filled in counts.

/** A field that takes a short text instead of one of a list of options. */
export const TEXT = 'text';

const QUESTION_MAX = 8000; // characters in one `kin ask`
const REPLY_MAX = 4000; // Kindroid promises about 1,900
const TEXT_MAX = 300;

const slot = (field) => (field === TEXT ? '[...]' : `[${field.join('|')}]`);

/** A line of a question. What a saved text brings cannot pass for JSON or a slot, and Kindroid removes angle brackets. */
const plainLine = (line) => line.replace(/"/g, "'").replace(/[<>[\]{}\s\p{Cc}]+/gu, ' ').trim();

/**
 * The text of a closed question.
 * @param {{ title: string, lines: string[], fields: Record<string, string[]|'text'> }} question
 *   `fields` maps a name to its options, or to TEXT. The option `unknown` is how the Kin says that it cannot tell
 */
export function closedPrompt({ title, lines, fields }) {
  const kinds = Object.values(fields);
  const how = [kinds.some((kind) => kind !== TEXT) && 'one of its options', kinds.includes(TEXT) && 'a short text'].filter(Boolean).join(' or ');
  const template = Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, slot(field)]));
  const prompt = [
    ...[title, ...lines].map(plainLine),
    `Replace each [...] with ${how}. Answer only with the JSON on one line.`,
    JSON.stringify(template),
  ].join('\n');
  if (prompt.length > QUESTION_MAX) throw new TypeError('the question is too long');
  return prompt;
}

/** The text of the object that opens at `start`, or null when it never closes. */
function objectAt(text, start) {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i += 1) {
    const char = text[i];
    if (inString && char === '\\') i += 1;
    else if (char === '"') inString = !inString;
    else if (!inString && char === '{') depth += 1;
    else if (!inString && char === '}') depth -= 1;
    if (depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

/** An object as JSON, also with the curly quotes that a phone or a model may put. */
function parse(text) {
  for (const candidate of [text, text.replace(/[“”]/g, '"')]) {
    try { return JSON.parse(candidate); } catch { /* the next one */ }
  }
  return null;
}

function objectsIn(text) {
  const found = [];
  for (let start = text.indexOf('{'); start >= 0;) {
    const source = objectAt(text, start);
    const object = source && parse(source);
    if (object) found.push(object);
    start = text.indexOf('{', object ? start + source.length : start + 1);
  }
  return found;
}

const isUnfilled = (value, field) => typeof value === 'string' &&
  (field === TEXT ? /^[\s[\].…]*$/.test(value) : value.trim().toLowerCase() === slot(field));

/** What one value says, or null when it says nothing that can be used. */
function understood(value, field) {
  if (field === TEXT) {
    const text = typeof value === 'string' ? value.trim() : 'unknown';
    return text.toLowerCase() === 'unknown' ? null : [...text].slice(0, TEXT_MAX).join('');
  }
  if (typeof value !== 'string' && typeof value !== 'boolean') return null;
  const said = String(value).trim().toLowerCase();
  const option = { true: 'yes', false: 'no' }[said] ?? said;
  return option !== 'unknown' && field.includes(option) ? option : null;
}

/**
 * The fields of a reply, each `null` when it is unknown. A field that is said twice with different values, or once more
 * in a part that is broken or cut off, is unknown too: choosing one would be a guess.
 * @param {string} reply
 * @param {Record<string, string[]|'text'>} fields the ones given to closedPrompt
 */
export function readAnswer(reply, fields) {
  const text = reply.slice(0, REPLY_MAX);
  const objects = objectsIn(text);
  return Object.fromEntries(Object.entries(fields).map(([name, field]) => {
    const said = objects.filter((object) => Object.hasOwn(object, name)).map((object) => object[name]);
    const mentions = [...text.matchAll(new RegExp(`["“”]${name}["“”]\\s*:`, 'g'))].length;
    const values = new Set(said.filter((value) => !isUnfilled(value, field)).map((value) => understood(value, field)));
    return [name, mentions === said.length && values.size === 1 ? [...values][0] : null];
  }));
}
