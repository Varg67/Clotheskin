// Finding the JSON in what a Kin replies, with anything around it. When there is none that is right, a second reading takes a
// row of names and values that is written wrong. It is all or nothing, so that the app never guesses.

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

/** What JSON has for a real line break or tab, and for the backslash that Markdown puts before an underscore. */
const mendedChar = (part) => (part.startsWith('\\') ? part.replace('\\_', '_') : JSON.stringify(part).slice(1, -1));
/** The three slips that leave no doubt: those inside a text or a name, and a comma after the last field. */
const mended = (text) => text.replace(/"(?:\\.|[^"\\])*"|,(?=\s*\})/g, (part) => (
  part === ',' ? '' : part.replace(/\\.|[\n\r\t]/g, mendedChar)));

/** An object as JSON, also with the curly quotes that a phone or a model may put. */
function parse(text) {
  for (const candidate of [text, mended(text), mended(text.replace(/[“”]/g, '"'))]) {
    try { return JSON.parse(candidate); } catch { /* the next one */ }
  }
  return null;
}

const LOOKS_LIKE_JSON = /^\{\s*(["“”']|[\w\\]+\s*:)/;
const BEGINNING = 100; // characters that tell

/** The objects of a reply, each with its source. A broken or cut off one is passed over whole: what is nested in it is no answer. */
export function objectsIn(text) {
  const found = [];
  for (let start = text.indexOf('{'); start >= 0;) {
    const source = objectAt(text, start);
    const object = source && parse(source);
    if (object) found.push({ object, source });
    const isJson = object || LOOKS_LIKE_JSON.test(text.slice(start, start + BEGINNING));
    if (isJson && !source) break;
    start = text.indexOf('{', isJson ? start + source.length : start + 1);
  }
  return found;
}

/** A name of a field in one form: the Kin may write it in other capitals, or with the backslash of Markdown. */
const plainName = (name) => name.replaceAll('\\_', '_').toLowerCase();
export const isSameName = (one, other) => plainName(one) === plainName(other);
/** The pattern of a name in the text of a reply, where JSON writes that backslash twice. */
export const nameIn = (name) => name.replaceAll('_', '\\\\{0,2}_');

const KINDS = ['"', "'", '“”', '‘’']; // of quotes: one of the same kind closes a text
const CLEAR_KINDS = ['"', '“”']; // the others stand in words too, as an apostrophe
const ANY_QUOTE = KINDS.join('');
const QUOTED = KINDS.map((kind) => `[${kind}][^${ANY_QUOTE}\\n]+[${kind}]`).join('|');
const NAMED = `\\s*(${QUOTED}|[\\p{L}_][\\p{L}\\p{N}_\\\\]*)\\s*:`; // a name, in quotes or not, with its colon
const NAME = new RegExp(`${NAMED}\\s*`, 'uy');
const NEXT_NAME = new RegExp(`\\s*,(?=${NAMED})`, 'uy');
const LAST_BRACE = /\s*(?:,\s*)?\}/y;
const END_OF_LINE = /[^\S\n]*(?:\n|`|$)/y;
const WORD_VALUE = /true|false|null/iy;
const ROW_ON_LINE = new RegExp(`(?:^|\\n|\`\`\`)[^\\S\\n\`]*(?=${NAMED}[^\\S\\n]*(?:[${ANY_QUOTE}]|true|false|null))`, 'iu'); // with a value

/** The match of a sticky pattern at a place in a text, or null. */
function matchAt(pattern, text, at) {
  pattern.lastIndex = at;
  return pattern.exec(text);
}

/** What follows a value that ends at `at`: { next }, where the next name is, or null when the row ends. Null when it is neither. */
function behind(text, at, mayBeLast) {
  const comma = matchAt(NEXT_NAME, text, at);
  if (comma) return { next: at + comma[0].length };
  return matchAt(LAST_BRACE, text, at) || (mayBeLast && matchAt(END_OF_LINE, text, at)) ? { next: null } : null;
}

/** By kind, the signs that a quote in a text is one of a value: a colon before it, or a comma, a colon or a word with a colon after it. */
const SIGNS = KINDS.map((kind) => new RegExp(`:\\s*[${kind}]|[${kind}]\\s*(?:[\\p{L}\\p{N}_\\\\]+\\s*)?:|[${kind}]\\s*,`, 'u'));

/** Whether the quotes in a text, without the escaped ones, tell that a comma, a colon or a quote is missing. */
const isBroken = (text, kind) => text.split('"').length % 2 === 0 || SIGNS[KINDS.indexOf(kind)].test(text);

/** A text as JSON reads it, from between its quotes, or null. */
function textOf(raw, kind) {
  if (isBroken(raw.replace(/\\[^]/g, ''), kind)) return null;
  const escaped = raw.replace(/\\[^]|"/g, (part) => (part === '"' ? '\\"' : part === "\\'" ? "'" : part));
  try { return JSON.parse(mended(`"${escaped}"`)); } catch { return null; }
}

/** The value that begins at `at`, as { value, next }, or null when it does not fit. `mayBeLast`: the row may end there without a brace. */
function valueAt(text, at, mayBeLast) {
  const word = matchAt(WORD_VALUE, text, at);
  if (word) {
    const after = behind(text, at + word[0].length, mayBeLast);
    return after && { value: JSON.parse(word[0].toLowerCase()), ...after };
  }
  const kind = KINDS.find((quotes) => quotes.includes(text[at]));
  if (!kind) return null;
  let isFirst = true; // of the quotes that may close it
  for (let i = at + 1; i < text.length; i += 1) {
    if (text[i] === '\\') i += 1;
    else if (kind.includes(text[i])) {
      const after = behind(text, i + 1, mayBeLast && isFirst && CLEAR_KINDS.includes(kind));
      if (after) {
        const value = textOf(text.slice(at + 1, i), kind);
        return value === null ? null : { value, ...after };
      }
      isFirst = false;
    }
  }
  return null;
}

/** The fields of the row that begins at `start`, as [name, value], or null when anything in it does not fit. */
function rowAt(text, start, lastName) {
  const fields = /** @type {[string, unknown][]} */ ([]);
  for (let at = start; at !== null;) {
    const named = matchAt(NAME, text, at);
    if (!named) return null;
    const name = named[1].replace(/["'“”‘’]/g, '').replace(/\\{2}_/g, '_');
    const said = valueAt(text, at + named[0].length, isSameName(name, lastName));
    if (!said) return null;
    fields.push([name, said.value]);
    at = said.next;
  }
  return fields;
}

/** A text with as many full stops in place of a part of it, so that every place in it stays. */
const without = (text, { source }) => text.replace(source, () => '.'.repeat(source.length));

/** Where a row begins, or null: after a brace that stands in no other object, or where a line or a code block begins and none is open. */
function startOfRow(text) {
  let outside = text;
  let open = text.length; // the first brace that never closes
  for (let brace = text.indexOf('{'); brace >= 0; brace = outside.indexOf('{', brace + 1)) {
    if (matchAt(NAME, text, brace + 1)) return brace + 1;
    const source = objectAt(outside, brace);
    if (source) outside = outside.slice(0, brace) + '.'.repeat(source.length) + outside.slice(brace + source.length);
    else open = Math.min(open, brace);
  }
  const line = ROW_ON_LINE.exec(outside);
  return line && line.index < open ? line.index + line[0].length : null;
}

/** How often a text names a field with a colon behind it, with or without quotes. */
export function timesNamed(text, name) {
  const quoted = `[${ANY_QUOTE}]${nameIn(name)}\\\\?[${ANY_QUOTE}]`;
  const plain = `(?:^|[^\\p{L}\\p{N}_\\\\])${nameIn(name)}`; // a word of its own
  return [...text.matchAll(new RegExp(`(?:${quoted}|${plain})\\s*:`, 'giu'))].length;
}

const valuesOf = (fields, name) => fields.filter((field) => isSameName(field[0], name)).map((field) => field[1]);

/**
 * The second reading, for a reply without an object that answers: its fields as [name, value], or null when there is any
 * doubt. Every asked name with a colon must be that of its own field.
 * @param {string} text
 * @param {{ object: object, source: string }[]} objects those of objectsIn
 * @param {string[]} names the asked ones, in the order of the question
 * @param {(name: string, value: unknown) => boolean} isRepeated whether a value only repeats the template
 * @returns {[string, unknown][]|null}
 */
export function readAgain(text, objects, names, isRepeated) {
  const isAsked = (fields) => names.some((name) => valuesOf(fields, name).length > 0);
  const isTemplate = (fields) => names.every((name) => valuesOf(fields, name).every((value) => isRepeated(name, value)));
  const asked = objects.filter(({ object }) => isAsked(Object.entries(object)));
  if (!asked.every(({ object }) => isTemplate(Object.entries(object)))) return null;
  const said = asked.reduce(without, text); // the template names nothing
  const alone = objects.map(({ object }) => Object.values(object)).filter((values) => values.length === 1);
  const inside = alone.map(([value]) => /** @type {[string, unknown][]} */ (Object.entries(value ?? {}))).find(isAsked);
  const start = startOfRow(objects.reduce(without, text));
  const fields = inside ?? (start === null ? null : rowAt(said, start, names[names.length - 1]));
  if (!fields) return null;
  const isOnce = (name) => valuesOf(fields, name).length < 2 && valuesOf(fields, name).length === timesNamed(said, name);
  return names.every(isOnce) ? fields : null;
}
