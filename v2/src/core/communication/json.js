// Finding the JSON in what a Kin replies, with anything around it.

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

/** The objects of a reply. One that is broken or cut off is passed over whole: what is nested in it is not an answer. */
export function objectsIn(text) {
  const found = [];
  for (let start = text.indexOf('{'); start >= 0;) {
    const source = objectAt(text, start);
    const object = source && parse(source);
    if (object) found.push(object);
    const isJson = object || LOOKS_LIKE_JSON.test(text.slice(start, start + BEGINNING));
    if (isJson && !source) break;
    start = text.indexOf('{', isJson ? start + source.length : start + 1);
  }
  return found;
}
