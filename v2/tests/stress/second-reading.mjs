// The second reading of a reply that is not quite JSON, written from the section "A reply that is not quite JSON" of
// docs/modules/communication.md: which right JSON a badly written reply stands for, if any. It imports nothing of the app.

const CLOSING = { '"': '"', "'": "'", '“': '”', '‘': '’' };
const ESCAPED = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
const NAME = /\s*(?:"([^"\n]*)"|'([^'\n]*)'|“([^“”\n]*)”|‘([^‘’\n]*)’|([\p{L}\p{N}_]+))\s*:/uy;
/** Several words before a colon: whether that is a name without quotes is not said. */
const WORDS = /\s*[\p{L}\p{N}_][\p{L}\p{N}_ -]*:/uy;
const CLOSED = /\s*(,?)\s*\}/y;
const LINE_ENDS = /[ \t]*(?:\r?\n|```|$)/y;
const LITERAL = /\s*(true|false|null)(?![\p{L}\p{N}_])/iuy;
const WORD = /^[\p{L}\p{N}_]+$/u;
/** A quote inside a text of its kind with a comma, a colon, or a word and a colon behind it, or a colon before it: a sign is wrong. */
const BEHIND_A_QUOTE = Object.fromEntries(Object.entries({ '"': '"', "'": "'", '“': '“”', '‘': '‘’' }).map(([quote, own]) => (
  [quote, new RegExp(`[${own}]\\s*(?:[,:]|[\\p{L}\\p{N}_]+\\s*:)|:\\s*[${own}]`, 'u')])));

const matchAt = (pattern, text, at) => {
  pattern.lastIndex = at;
  return pattern.exec(text);
};

/** Without the backslashes of Markdown, that never cost an answer. */
const withoutMarkdown = (reply) => reply.replace(/\\{1,2}_/g, '_');

/** How often a reply names a field with a colon behind it, in any form. */
export const timesNamed = (reply, name) => (
  [...withoutMarkdown(reply).matchAll(new RegExp(`(?<![\\p{L}\\p{N}_])${name}["'“”‘’]?\\s*:`, 'giu'))].length);

/** One reading of a text. `isOpen`: something stood in the way of which the document does not say what it is. */
class Row {
  constructor(text, last) { Object.assign(this, { text, last, isOpen: false }); }

  doubt() { this.isOpen = true; }

  /** The name that begins at a place, as { name, end }, or null. */
  nameAt(at) {
    const match = matchAt(NAME, this.text, at);
    if (!match) {
      if (matchAt(WORDS, this.text, at)) this.doubt();
      return null;
    }
    const name = match.slice(1).find((one) => one !== undefined);
    if (!WORD.test(name)) this.doubt();
    return { name: name.toLowerCase(), end: NAME.lastIndex };
  }

  /** What stands behind a value: `}`, the comma before the `next` name, the end of the `line`, or null. With its `end`. */
  behind(at) {
    const { text } = this;
    if (matchAt(CLOSED, text, at)) return { how: '}', end: CLOSED.lastIndex };
    const comma = /\s*,/y;
    if (matchAt(comma, text, at) && this.nameAt(comma.lastIndex)) return { how: 'next', end: comma.lastIndex };
    return matchAt(LINE_ENDS, text, at) ? { how: 'line', end: LINE_ENDS.lastIndex } : null;
  }

  /** The sign that a backslash at a place stands for, as { sign, end }. */
  escapedAt(at) {
    const sign = this.text[at + 1];
    const [, hex] = /^u([\da-f]{4})/i.exec(this.text.slice(at + 1, at + 6)) ?? [];
    if (hex) return { sign: String.fromCharCode(parseInt(hex, 16)), end: at + 6 };
    if (sign === "'" || sign in ESCAPED) return { sign: ESCAPED[sign] ?? sign, end: at + 2 };
    this.doubt(); // no escape of JSON
    return { sign: `\\${sign ?? ''}`, end: at + 2 };
  }

  /** Whether a text ended in the wrong place, by the quotes that it holds. `raw`: as it is written, with its escapes. */
  isMisread(value, raw, quote) {
    const has = (text) => text.split('"').length % 2 === 0 || BEHIND_A_QUOTE[quote].test(text);
    const isIt = has(raw.replace(/\\./gs, '')); // an escaped quote ends nothing
    if (isIt !== has(value) || has(value.replace(/[“”]/g, '"')) !== has(value)) this.doubt(); // whether an escaped or a curly one counts is not said
    return isIt;
  }

  /** A text that begins behind its first quote, as { value, how, end }, or null. */
  textAt(from, quote, isLast) {
    const { text } = this;
    const own = [quote, CLOSING[quote]];
    const closed = (value, at, behind) => (this.isMisread(value, text.slice(from, at), quote) ? null : { value, ...behind });
    let value = '';
    let quotes = 0; // of its own kind, inside
    for (let at = from; at < text.length;) {
      if (text[at] === '\\') {
        const { sign, end } = this.escapedAt(at);
        value += sign;
        quotes += own.includes(sign);
        at = end;
        continue;
      }
      if (own.includes(text[at])) {
        const behind = this.behind(at + 1);
        if (behind && behind.how !== 'line') return closed(value, at, behind);
        if (behind && isLast && this.endsAt(text[at], quote, quotes)) return closed(value, at, behind);
        quotes += 1;
      }
      if (text[at] < ' ' && !'\n\r\t'.includes(text[at])) this.doubt();
      value += text[at];
      at += 1;
    }
    return null;
  }

  /** Whether the last text may end at this quote without a brace behind it: in double or curly quotes, with none of them inside. */
  endsAt(sign, quote, quotes) {
    if (!['"', '“'].includes(quote)) return false;
    if (sign !== CLOSING[quote]) this.doubt();
    return quotes === 0;
  }

  valueAt(at, isLast) {
    const quote = /\s*(["'“‘])/y;
    const match = matchAt(quote, this.text, at);
    if (match) return this.textAt(quote.lastIndex, match[1], isLast);
    const literal = matchAt(LITERAL, this.text, at);
    const behind = literal && this.behind(LITERAL.lastIndex);
    return behind && (behind.how !== 'line' || isLast) ? { value: JSON.parse(literal[1].toLowerCase()), ...behind } : null;
  }

  /** The fields of the row that begins at a place, as [name, value], or null when anything in it does not fit. */
  fieldsAt(from) {
    const fields = [];
    for (let at = from; ;) {
      const one = this.nameAt(at);
      const said = one && this.valueAt(one.end, one.name === this.last);
      if (!said) return null;
      fields.push([one.name, said.value]);
      if (said.how !== 'next') return fields;
      at = said.end;
    }
  }
}

/** Right JSON, also with the slips that never cost an answer, or null. */
function parsed(text) {
  const whole = text.replace(/("(?:[^"\\]|\\.)*")|,(\s*[}\]])/gs, (all, string, end) => (
    string ? string.replace(/[\n\r\t]/g, (sign) => JSON.stringify(sign).slice(1, -1)) : end));
  try { return JSON.parse(whole); } catch { return null; }
}

/** Where the object that begins at a place ends, by its braces outside texts, or -1. */
function endOf(text, from) {
  let depth = 0;
  for (const match of text.slice(from).matchAll(/"(?:[^"\\]|\\.)*"|[{}]/gs)) {
    depth += { '{': 1, '}': -1 }[match[0]] ?? 0;
    if (depth === 0) return from + match.index + 1;
  }
  return -1;
}

/** The objects in a text that are right JSON and in no other one, as { value, from, end }. */
function objectsIn(text) {
  const found = [];
  const straight = text.replace(/[“”]/g, '"');
  for (let from = text.indexOf('{'); from >= 0; from = text.indexOf('{', from)) {
    const [plain, curly] = [text, straight].map((one) => endOf(one, from));
    const read = ([one, end]) => (end < 0 ? null : { value: parsed(one.slice(from, end)), from, end });
    const object = [[text, plain], [straight, curly]].map(read).find((one) => one?.value);
    if (object) object.isOpen = object.end !== plain; // a brace in curly quotes: whether that is right JSON is not said
    if (object) found.push(object);
    from = object ? object.end : from + 1;
  }
  return found;
}

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const entriesOf = (object) => Object.entries(object).map(([name, value]) => [name.toLowerCase(), value]);
const isSlot = (value) => value === '[...]' || /^\[[^\][|]+(?:\|[^\][|]+)+\]$/.test(value);

/** Every place where a row may begin: behind a `{`, at the beginning of a line or of a code block. `braces`: those still open there. */
function beginningsIn(text) {
  const [beginnings, braces] = [[], []]; // `braces`: the places of those that are open
  for (const { 0: sign, index } of text.matchAll(/[{}]|```\w*|^|(?<=\n)/g)) {
    if (sign === '}') braces.pop();
    else beginnings.push({ at: index + sign.length, braces: [...braces] });
    if (sign === '{') braces.push(index);
  }
  return beginnings;
}

/** The rows of a text, outside its right objects. */
function rowsIn(text, { last, objects }) {
  const rows = [];
  let isOpen = false;
  for (const { at, braces } of beginningsIn(text)) {
    if (objects.some(({ from, end }) => at > from && at < end)) continue;
    const row = new Row(text, last);
    const fields = row.fieldsAt(at);
    const isInSmile = braces.length > 0 && !braces.some((brace) => new Row(text, last).nameAt(brace + 1)); // it opens no object
    const isRow = text[at - 1] === '{' || new Row(text, last).nameAt(at) !== null; // and not the words of a line
    isOpen ||= (isRow && row.isOpen) || (fields !== null && isInSmile);
    if (fields && !braces.length) rows.push(fields);
  }
  return { rows, isOpen };
}

/**
 * What a reply to a question with these names, in the order of the question, stands for: { isFirst: true } when it holds right JSON
 * with one of them, so that there is no second reading. Otherwise { json, isOpen }: the same answer as right JSON, or null when
 * nothing may be read. With `isOpen` the document does not settle it.
 */
export function secondReading(reply, names) {
  let text = withoutMarkdown(reply);
  const asked = (fields) => fields.filter(([name]) => names.includes(name));
  const objects = objectsIn(text).map((object) => ({ ...object, fields: isObject(object.value) ? entriesOf(object.value) : [] }));
  const isTemplate = ({ fields }) => asked(fields).length > 0 && asked(fields).every(([, value]) => isSlot(value));
  const right = objects.filter((object) => asked(object.fields).length && !isTemplate(object));
  if (right.length) return right.some((object) => object.isOpen) ? { json: null, isOpen: true } : { isFirst: true };
  for (const { from, end } of objects.filter(isTemplate)) text = `${text.slice(0, from)}${'#'.repeat(end - from)}${text.slice(end)}`;

  const within = objects.filter(({ fields }) => fields.length === 1 && isObject(fields[0][1])).map(({ fields }) => entriesOf(fields[0][1]));
  const { rows, isOpen } = rowsIn(text, { last: names.at(-1), objects });
  const isAlone = (fields) => names.every((name) => timesNamed(text, name) === fields.filter(([one]) => one === name).length)
    && new Set(asked(fields).map(([name]) => name)).size === asked(fields).length;
  const fields = [...within, ...rows].find((one) => asked(one).length && isAlone(one));
  return { json: fields ? JSON.stringify(Object.fromEntries(fields)) : null, isOpen };
}
